import { mkdtempSync as __mk } from 'node:fs';
import { tmpdir as __tmp } from 'node:os';
process.env.DSH_HOME = __mk(__tmp() + '/jy-test-dsh-home-'); // 强制隔离测试数据目录，绝禁写入真实用户目录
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
const mkCenter = async (fetchImpl, extra = {}) => await createNoticeCenter(
  { logger: { warn() {} } },
  { dataDir: home, fetchImpl, profileSpecVersion: '', ...extra },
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
  st.lastNotifiedVersion = '2.5.17';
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
  assert.deepEqual(t.acks[t.acks.length - 1], { kind: 'update', muteToday: true, version: '2.5.19' });
}

// b) 今日已静音更新提醒 → 不弹更新提醒
{
  const t = runUi({ updateMutedToday: true, update: { newer: true, latest: '2.5.19', current: '2.5.18' }, pendingVersion: null, pendingAnnouncement: null });
  assert.equal(await t.ctx.window.loadPluginNotices(false), false);
}


// ── 2.5) 专项回归：本次修的两个真实问题（2026-12-25）──
// 问题 A：从旧版本升级（notice-state.json 尚未存在），升级后第一次打开必须弹一次更新简介；点关闭后不再弹。
{
  const tmpA = mkdtempSync(join(tmpdir(), 'notice-upg-'));
  const mkUp = async (fetchImpl, extra = {}) => await createNoticeCenter(
    { logger: { warn() {} } },
    { dataDir: tmpA, fetchImpl, ...extra },
  );
  const c1 = await mkUp(fetchImpl, { profileSpecVersion: '2.5.18' });
  const r1 = await c1.getNotices(null);
  assert.equal(r1.pendingVersion?.version, currentVersion(), '从 2.5.18 升到当前版本后首次打开必须弹更新简介');

  // 未点关闭（重启引擎/重新打开）：仍应弹（不能被记成已读）
  const c2 = await mkUp(fetchImpl, { profileSpecVersion: '2.5.18' });
  assert.ok((await c2.getNotices(null)).pendingVersion !== null, '没点已知晓前重启仍要弹');

  // 点「知道了」落盘
  c2.ack({ kind: 'version' });
  const c3 = await mkUp(fetchImpl, { profileSpecVersion: currentVersion() });
  assert.equal((await c3.getNotices(null)).pendingVersion, null, '点过一次已知晓后重启不再弹');
  rmSync(tmpA, { recursive: true, force: true });
}
// 全新安装（profile 里没有旧版本号声明）不弹
{
  const tmpB = mkdtempSync(join(tmpdir(), 'notice-fresh-'));
  const c = await createNoticeCenter({ logger: { warn() {} } }, { dataDir: tmpB, profileSpecVersion: '' });
  assert.equal((await c.getNotices(null)).pendingVersion, null, '全新安装不弹更新简介');
  rmSync(tmpB, { recursive: true, force: true });
}

// 问题 B：公告拉取被 CDN 旧「空公告」缓存挡住时，自动继续查第二个源拿到真实公告；URL 带防缓存参数
{
  const urlsCalled = [];
  const cdnEmptyFetch = async (url) => {
    urlsCalled.push(url);
    if (url.includes('raw.githubusercontent.com')) {
      return { ok: true, json: async () => ({ id: 'fresh-1', title: '新公告', content: '内容' }) };
    }
    // jsDelivr 边缘缓存还返回空公告
    return { ok: true, json: async () => ({ id: '', title: '', content: '' }) };
  };
  const dirB = mkdtempSync(join(tmpdir(), 'notice-cdn-'));
  const c = await createNoticeCenter({ logger: { warn() {} } }, { dataDir: dirB, fetchImpl: cdnEmptyFetch });
  const ann = await c.fetchAnnouncement(true);
  assert.equal(ann?.id, 'fresh-1', '即便源返回空公告也不被挡住，能拿到真实公告');
  assert.ok(urlsCalled[0].includes('_t='), '请求带时间戳破缓存参数');

  // 反向：GitHub raw 也空、jsDelivr 有真实新公告 ⇒ 越过空公告拿到非空公告
  const dirB2 = mkdtempSync(join(tmpdir(), 'notice-cdn2-'));
  const c2 = await createNoticeCenter({ logger: { warn() {} } }, {
    dataDir: dirB2,
    fetchImpl: async (url) => url.includes('raw.githubusercontent.com')
      ? { ok: true, json: async () => ({ id: '' }) }
      : { ok: true, json: async () => ({ id: 'jsd-good', title: 'T', content: 'C' }) },
  });
  assert.equal((await c2.fetchAnnouncement(true))?.id, 'jsd-good', '第一个源空公告时继续查第二源，不漏公告');
  rmSync(dirB, { recursive: true, force: true });
  rmSync(dirB2, { recursive: true, force: true });
}

// 问题 C：GitHub Release API 失败时，自动用仓库 CHANGELOG.md 对应版本段落兜底出简介
{
  const dirC = mkdtempSync(join(tmpdir(), 'notice-cl-'));
  const c = await createNoticeCenter({ logger: { warn() {} } }, {
    dataDir: dirC,
    fetchImpl: async (url) => {
      if (url.includes('api.github.com')) throw new Error('HTTP 403 rate limit');
      if (url.includes('CHANGELOG.md')) {
        return { ok: true, text: async () => '# 变更记录\n\n## 9.9.9 — 2026-12-25\n\n- **新增 X 功能**：说明一\n- 修复 Y 问题\n\n## 9.9.8\n\n- 旧版本内容' };
      }
      throw new Error('unexpected ' + url);
    },
  });
  const notes = await c.fetchVersionNotes('9.9.9');
  assert.ok(notes.includes('新增 X 功能'), 'CHANGELOG 兜底能提取目标版本简介');
  assert.ok(!notes.includes('旧版本内容'), '不会混入其它版本内容');
  rmSync(dirC, { recursive: true, force: true });
}


// ── 稳妥双源与断网缓存专项测试（2026-12-25）──
// 1) raw 完全超时（挂起直到 AbortSignal 超时），jsDelivr 正常返回 → 5 秒内快速返回 jsDelivr 结果
{
  const d = mkdtempSync(join(tmpdir(), 'notice-fast-'));
  const t0 = Date.now();
  const c = await createNoticeCenter({ logger: { warn() {} } }, {
    dataDir: d,
    fetchImpl: (url, init) => {
      if (url.includes('raw.githubusercontent')) {
        return new Promise((_, rej) => {
          init.signal.addEventListener('abort', () => rej(new Error('aborted')));
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({ id: 'jsd-fast', title: '快', content: 'jsDelivr 秒回' }) });
    },
  });
  const ann = await c.fetchAnnouncement(true);
  const ms = Date.now() - t0;
  assert.equal(ann?.id, 'jsd-fast');
  assert.ok(ms < 2000, `jsDelivr 快时不应被 raw 超时拖慢（实际 ${ms}ms）`);
  rmSync(d, { recursive: true, force: true });
}

// 2) jsDelivr 返回旧缓存空公告、raw 慢但有新公告 → 必须等到 raw 并返回新公告
{
  const d = mkdtempSync(join(tmpdir(), 'notice-wait-'));
  const c = await createNoticeCenter({ logger: { warn() {} } }, {
    dataDir: d,
    fetchImpl: async (url) => {
      if (url.includes('raw.githubusercontent')) {
        await new Promise((r) => setTimeout(r, 300));
        return { ok: true, json: async () => ({ id: 'raw-real', title: '真', content: '新公告' }) };
      }
      return { ok: true, json: async () => ({ id: '', title: '', content: '' }) };
    },
  });
  const ann = await c.fetchAnnouncement(true);
  assert.equal(ann?.id, 'raw-real', '不能被 jsDelivr 旧缓存空公告糊弄');
  rmSync(d, { recursive: true, force: true });
}

// 3) 全部断网 + 重启（新建实例）→ 用上次的落盘公告缓存；简介也有本地缓存兜底
{
  const d = mkdtempSync(join(tmpdir(), 'notice-offline-'));
  const c1 = await createNoticeCenter({ logger: { warn() {} } }, {
    dataDir: d,
    fetchImpl: async () => ({ ok: true, json: async () => ({ id: 'keep-1', title: '保留', content: '断网前拉到的' }) }),
  });
  assert.equal((await c1.fetchAnnouncement(true))?.id, 'keep-1');
  // 模拟重启 + 完全断网（新实例、内存缓存为空）
  const c2 = await createNoticeCenter({ logger: { warn() {} } }, {
    dataDir: d,
    fetchImpl: async () => { throw new Error('network unreachable'); },
  });
  assert.equal((await c2.fetchAnnouncement(true))?.id, 'keep-1', '断网重启后仍能从本地落盘缓存拿到公告');

  // 简介断网缓存：先成功拉一次 Release，再断网拉同版本 → 仍返回缓存简介
  const d2 = mkdtempSync(join(tmpdir(), 'notes-offline-'));
  const n1 = await createNoticeCenter({ logger: { warn() {} } }, {
    dataDir: d2,
    fetchImpl: async (url) => url.includes('api.github.com')
      ? { ok: true, json: async () => ({ body: '## 亮点\n- 超强新功能' }) }
      : { ok: false },
  });
  assert.ok((await n1.fetchVersionNotes('9.9.9')).includes('超强新功能'));
  const n2 = await createNoticeCenter({ logger: { warn() {} } }, {
    dataDir: d2,
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.ok((await n2.fetchVersionNotes('9.9.9')).includes('超强新功能'), '断网时简介走本地缓存兜底，不显示空白');
  rmSync(d, { recursive: true, force: true });
  rmSync(d2, { recursive: true, force: true });
}


// ── 专项：「今日不再提醒」只对被点的那个版本生效（2.5.22）──
{
  const d = mkdtempSync(join(tmpdir(), 'notice-mute-ver-'));
  const mk = async () => createNoticeCenter({ logger: { warn() {} } }, { dataDir: d });
  // 用户点了对 2.5.20 今日不再提醒
  const c1 = await mk();
  c1.ack({ kind: 'update', muteToday: true, version: '2.5.20' });
  assert.equal((await c1.getNotices({ newer: true, latest: '2.5.20' })).updateMutedToday, true, '同一版本今日不再提醒应生效');
  assert.equal((await c1.getNotices({ newer: true, latest: '2.5.21' })).updateMutedToday, false, '线上出了新版本号必须重新提醒，不能被旧静音压住');
  assert.equal((await c1.getNotices({ newer: true, latest: '2.5.22' })).updateMutedToday, false);
  // 重启后依然如此
  const c2 = await mk();
  assert.equal((await c2.getNotices({ newer: true, latest: '2.5.21' })).updateMutedToday, false, '重启后新版本也不被压制');

  // 历史遗留的无版本号旧静音记录（只有 updateMuteDate）不应压制当前版本提醒
  const fs = await import('node:fs');
  const stPath = c2._statePath;
  const st = JSON.parse(fs.readFileSync(stPath, 'utf8'));
  st.updateMuteVersion = '';
  fs.writeFileSync(stPath, JSON.stringify(st));
  assert.equal((await c2.getNotices({ newer: true, latest: '2.5.20' })).updateMutedToday, false, '旧的纯日期静音记录不得误压版本提醒');
  rmSync(d, { recursive: true, force: true });
}

// ── 专项：版本回退（插件目录被 pnpm 按旧 spec 重装回旧版）时绝不弹「已更新到更旧的版本」──
// 2026-12-29 用户报障：Git 安装的手机偶发「跳回旧版 + 同屏弹 2.5.23 与 2.5.25 两个提示」。
{
  const d = mkdtempSync(join(tmpdir(), 'notice-revert-'));
  const fs = await import('node:fs');
  const mk = async () => createNoticeCenter({ logger: { warn() {} } }, { dataDir: d });
  const statePath = async () => { const c = await mk(); await c.getNotices(null); return c._statePath; };
  const setNotified = async (v) => {
    const p = await statePath();
    const st = JSON.parse(fs.readFileSync(p, 'utf8'));
    st.lastSeenVersion = v; st.lastNotifiedVersion = v;
    fs.writeFileSync(p, JSON.stringify(st));
  };

  // 已通知版本比当前磁盘版本更新（回退场景）⇒ 不得弹「已更新到旧版」
  await setNotified('2.5.99');
  const c1 = await mk();
  assert.equal((await c1.getNotices(null)).pendingVersion, null, '版本回退时绝不拿更旧的磁盘版本号弹「已更新」');

  // 已通知版本 == 当前版本 ⇒ 不弹（用当前版本号，避免硬编码随发版过期）
  await setNotified(currentVersion());
  const c2 = await mk();
  assert.equal((await c2.getNotices(null)).pendingVersion, null, '已通知版本与当前一致不弹');

  // 正常前向升级（已通知 < 当前）⇒ 弹一次当前版本
  await setNotified('2.5.0');
  const c3 = await mk();
  assert.equal((await c3.getNotices(null)).pendingVersion?.version, currentVersion(), '前向升级才弹当前版本简介');

  // 回退后用户重新更新到新版本：已通知 2.5.99 仍压着 ⇒ 等真正升过 2.5.99 才弹
  await setNotified('2.5.99');
  const c4 = await mk();
  assert.equal((await c4.getNotices(null)).pendingVersion, null);
  rmSync(d, { recursive: true, force: true });
}

console.log('update-open-notice ✓ 更新提醒带简介 / 更新后简介只弹一次 / 公告只弹一次（跨实例重启验证）+ 版本回退不误弹 全部通过');
