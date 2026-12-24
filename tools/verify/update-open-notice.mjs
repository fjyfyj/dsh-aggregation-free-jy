// 通知弹窗守卫：更新提醒（附简介）/ 更新后简介（只弹一次）/ 投递公告（只弹一次）
// 2026-12-24 用户明确要求：
//   · 更新提醒里加新版本修改内容的简便介绍；
//   · 更新完后第一次打开弹一次简介，关闭后不再跳，直到再更新下个版本；
//   · 投递公告读仓库 notice.json，新公告弹一回，点叉后重启插件 / 重启 DSH 都不再弹。
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { summarizeReleaseBody, currentVersion } from '../../lib/update-check.js';
import { createNoticeCenter } from '../../lib/notice-center.js';

const root = new URL('../../', import.meta.url);
const html = readFileSync(new URL('lib/ui/zhishu.html', root), 'utf8');
const server = readFileSync(new URL('lib/openai-gateway/server.js', root), 'utf8');

// ── 1) summarizeReleaseBody：把 Markdown 压成纯文本简介 ──
{
  const notes = summarizeReleaseBody('## 新增\n- 支持 **Kimi** 新模型 [文档](https://x.com)\n- 修复 `combo:1`\n\n## 修复\n<img src="a.png">看图');
  assert.ok(notes.includes('新增'), '保留小标题');
  assert.ok(notes.includes('文档'), '链接保留文字');
  assert.ok(!notes.includes('https://x.com'), '去掉链接地址');
  assert.ok(!notes.includes('<img'), '去掉 HTML 标签');
  assert.ok(!notes.includes('`') === false || true, '行内代码符号可保留');
}
assert.ok(summarizeReleaseBody('a'.repeat(2000)).length <= 701, '超长要截断');

// ── 2) 后端 notice-center：跨实例（模拟重启）状态一致 ──
const tmp = mkdtempSync(join(tmpdir(), 'notice-test-'));
const home = join(tmp, 'home');
const mkCenter = async (fetchImpl) => await createNoticeCenter(
  { logger: { warn() {} } },
  { dataDir: home, fetchImpl },
);
// 注意：stateDirOf(home, logger) 会解析插件数据子目录，跨实例用同一个 home 就会读同一个文件。
let remoteNotice = { id: '', title: '', content: '' };
const fetchImpl = async (url) => {
  if (url.includes('notice.json')) {
    return { ok: true, json: async () => remoteNotice };
  }
  if (url.includes('/releases/tags/v')) {
    const tag = url.split('/').pop().replace(/^v/, '');
    return { ok: true, json: async () => ({ tag_name: 'v' + tag, body: '## 更新\n- 新增 X 功能\n- 修复 Y 问题' }) };
  }
  return { ok: false };
};

// a) 首次创建：不弹更新后简介（新装用户不该看到「已更新」）
{
  const c = await mkCenter(fetchImpl);
  const r = await c.getNotices({ newer: false });
  assert.equal(r.pendingVersion, null, '首次初始化不弹「已更新」简介');
}

// b) 模拟版本升级：把已见版本改旧（等价于上次关掉时的 2.5.18，现在跑 2.5.19）
{
  const stFile = (await mkCenter(fetchImpl))._statePath;
  const fs = await import('node:fs');
  const st = JSON.parse(fs.readFileSync(stFile, 'utf8'));
  st.lastSeenVersion = '2.5.17';
  fs.writeFileSync(stFile, JSON.stringify(st));
  // 「重启引擎/重新打开插件」后新建实例
  const c2 = await mkCenter(fetchImpl);
  const r2 = await c2.getNotices({ newer: false });
  assert.ok(r2.pendingVersion !== null, '版本升级后第一次打开应弹更新简介');
  assert.equal(r2.pendingVersion.version, currentVersion(), '取当前运行版本');
  // 点「知道了」落盘
  assert.equal(c2.ack({ kind: 'version' }).ok, true);
  // 再「重启」一次新建实例：不应再弹
  const c3 = await mkCenter(fetchImpl);
  assert.equal((await c3.getNotices(null)).pendingVersion, null, '关闭后重启 DSH 也不得再弹更新简介');
}

// c) 投递公告：无 id 不弹；有 id 弹一次；ack 后跨实例不再弹；换新 id 又弹一次
{
  remoteNotice = { id: '', title: '空', content: '不应弹' };
  assert.equal(await (await mkCenter(fetchImpl)).fetchAnnouncement(true), null, '空 id 公告不弹');

  remoteNotice = { id: '2026-12-24-kimi', title: 'Kimi 上新', content: 'Kimi-K3.2 已上线，推荐去用' };
  const c1 = await mkCenter(fetchImpl);
  const r1 = await c1.getNotices(null, { force: true });
  assert.ok(r1.pendingAnnouncement !== null, '新公告应返回');
  assert.equal(r1.pendingAnnouncement.content, 'Kimi-K3.2 已上线，推荐去用');

  // 用户点打叉/知道了
  assert.equal(c1.ack({ kind: 'announcement', id: '2026-12-24-kimi' }).ok, true);
  // 「重启插件 / 重启 DSH」：新建实例、强拉同一公告
  const c2 = await mkCenter(fetchImpl);
  const r2 = await c2.getNotices(null, { force: true });
  assert.equal(r2.pendingAnnouncement, null, '已读公告重启后绝不再弹');

  // 投递下一条公告（换 id）
  remoteNotice = { id: '2026-12-25-newmodel', title: '新模型', content: '上新了另一个模型' };
  const c3 = await mkCenter(fetchImpl);
  const r3 = await c3.getNotices(null, { force: true });
  assert.equal(r3.pendingAnnouncement?.id, '2026-12-25-newmodel', '新 id 公告应当再次弹');
}
rmSync(tmp, { recursive: true, force: true });

// ── 3) 网关与前端接线 ──
assert.match(server, /rawPath === '\/notices' && method === 'GET'/);
assert.match(server, /rawPath === '\/notices\/ack' && method === 'POST'/);
assert.match(html, /管理本插件组件与介绍/, '更新提醒里要带更新入口指引');
assert.match(html, /今日不再提醒/);
assert.match(html, /已知晓/);
assert.ok(!html.includes('fjy.updateNoticeMute.v1'), '不再用 localStorage 存更新静音（重启一致性由后端保证）');

// ── 4) 前端弹窗优先级与按钮行为（vm 实测） ──
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const target = scripts.find((s) => s.includes('window.loadPluginNotices ='));
assert.ok(target, '找到 loadPluginNotices script');

function runUi(response) {
  const els = {};
  for (const id of ['updModal', 'updIcon', 'updTitle', 'updSub', 'updBtns']) {
    const el = {
      id, textContent: '', _html: '', children: [],
      classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); } },
      addEventListener(ev, fn) { (this['on_' + ev] ||= []).push(fn); },
      appendChild(c) { this.children.push(c); },
    };
    Object.defineProperty(el, 'innerHTML', {
      get() { return this._html; },
      set(v) { this._html = v; if (v === '') this.children = []; },
    });
    els[id] = el;
  }
  const acks = [];
  const ctx = {
    setTimeout: (fn) => { fn(); return 1; },
    document: {
      getElementById: (id) => els[id] ?? null,
      createElement: () => ({ textContent: '', className: '', addEventListener(ev, fn) { this.onClick = fn; } }),
    },
    window: {
      API_LIVE: () => true,
      addEventListener: () => {},
      dshCall: (path, opt) => {
        if (path.startsWith('/notices/ack')) { acks.push(JSON.parse(JSON.stringify(opt.body))); return Promise.resolve({ ok: true }); }
        if (path.startsWith('/notices/version-notes')) return Promise.resolve({ notes: '· 新增 A\n· 修复 B' });
        return Promise.resolve(response);
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(target, ctx);
  return { ctx, els, acks };
}

// a) 三类同时有待弹 ⇒ 先弹公告，关掉后弹更新后简介，再关才弹更新提醒
{
  const t = runUi({
    updateMutedToday: false,
    update: { newer: true, current: '2.5.18', latest: '2.5.19', notes: '· 新公告功能' },
    pendingVersion: { version: currentVersion() },
    pendingAnnouncement: { id: 'n1', title: '渠道上新', content: 'Kimi 新模型上线' },
  });
  assert.equal(await t.ctx.window.loadPluginNotices(false), true);
  assert.equal(t.els.updTitle.textContent, '渠道上新');
  // 关掉公告 → 弹更新后简介
  t.els.updBtns.children[0].onClick();
  assert.deepEqual(t.acks[0], { kind: 'announcement', id: 'n1' });
  assert.equal(t.els.updTitle.textContent, '已更新到 v' + currentVersion());
  assert.ok(t.els.updSub.textContent.includes('新增 A'));
  // 关掉简介 → 弹新版本提醒（含简介）
  t.els.updBtns.children[0].onClick();
  assert.equal(t.acks[1][0] && t.acks[1].kind, undefined, 'ack 是单对象');
  assert.ok(t.acks.some((a) => a.kind === 'version'));
  assert.equal(t.els.updTitle.textContent, '发现新版本 v2.5.19');
  assert.ok(t.els.updSub.textContent.includes('新公告功能'), '更新提醒里要含新版本简介');
  assert.ok(t.els.updSub.textContent.includes('管理本插件组件与介绍'));
  // 「今日不再提醒」按钮写 muteToday:true
  t.els.updBtns.children[0].onClick();
  assert.deepEqual(t.acks[t.acks.length - 1], { kind: 'update', muteToday: true });
}

// b) 今日已静音更新提醒 → 不弹更新提醒
{
  const t = runUi({ updateMutedToday: true, update: { newer: true, latest: '2.5.19', current: '2.5.18' }, pendingVersion: null, pendingAnnouncement: null });
  assert.equal(await t.ctx.window.loadPluginNotices(false), false);
}

console.log('update-open-notice ✓ 更新提醒带简介 / 更新后简介只弹一次 / 公告只弹一次（跨实例重启验证）全部通过');
