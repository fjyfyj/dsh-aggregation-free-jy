// 「前往更新」按钮：公告更新提醒里点它 → 跳本插件详情页（2027-01-02 用户要求。
// 参照 dsh-context 的 Update 按钮：它用 ctx.get('pluginNavigation').openBundle(pkg)。
//
// 判据三条：
//  1. iframe（账号中枢）弹窗里有「前往更新」按钮，点它 postMessage 出
//     { type:'fjy-open-plugin-detail', package:'dsh-aggregation-free-jy' }；
//  2. 宿主 client（jet-hub.js）收到这条消息调 openBundle(pkg)；
//  3. 拿不到 pluginNavigation 服务时不静默崩（返回 false，弹窗那边有 toast 兜底）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const html = readFileSync(new URL('lib/ui/zhishu.html', root), 'utf8');
const client = readFileSync(new URL('lib/client/jet-hub.js', root), 'utf8');

// ── 1) 前端弹窗里确实有「前往更新」按钮，且点击会 postMessage ──
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const target = scripts.find((s) => s.includes('window.loadPluginNotices ='));
assert.ok(target, '找到 loadPluginNotices script');

const els = {};
for (const id of ['updModal', 'updIcon', 'updTitle', 'updSub', 'updBtns']) {
  const el = {
    id, textContent: '', _html: '', children: [],
    classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); } },
    addEventListener(ev, fn) { (this['on_' + ev] ||= []).push(fn); },
    appendChild(c) { this.children.push(c); },
  };
  els[id] = el;
}
const posted = [];
const acks = [];
const ctx = {
  setTimeout: (fn) => { fn(); return 1; },
  toast: () => {},
  document: {
    getElementById: (id) => els[id] ?? null,
    createElement: () => ({
      textContent: '', className: '',
      addEventListener(ev, fn) { this.onClick = fn; },
    }),
  },
  window: {
    API_LIVE: () => true,
    addEventListener: () => {},
    parent: null,   // 下面替换成“有 parent 的窗口”
    dshCall: (path, opt) => {
      if (path.startsWith('/notices/ack')) { acks.push(opt.body); return Promise.resolve({ ok: true }); }
      if (path.startsWith('/notices/version-notes')) return Promise.resolve({ notes: '' });
      return Promise.resolve({
        updateMutedToday: false,
        update: { newer: true, current: '2.5.27', latest: '2.5.28', notes: '· 新按钮' },
        pendingVersion: null, pendingAnnouncement: null,
      });
    },
  },
};
vm.createContext(ctx);
vm.runInContext(target, ctx);
// 让 iframe 判断成立：parent != window，且 postMessage 记下来
const parentWin = { postMessage: (msg, origin) => posted.push([msg, origin]) };
ctx.window.parent = parentWin;

await ctx.window.loadPluginNotices(false);
assert.equal(els.updTitle.textContent, '发现新版本 v2.5.28');
const labels = els.updBtns.children.map((c) => c.textContent);
assert.ok(labels.includes('前往更新'), `更新提醒必须有「前往更新」按钮（实际：${labels.join('/')}）`);
const jumpBtn = els.updBtns.children[labels.indexOf('前往更新')];
assert.ok(jumpBtn.className.includes('primary'), '「前往更新」应是主按钮');

jumpBtn.onClick();
assert.equal(posted.length, 1, '点「前往更新」必须发出一条 postMessage');
const [msg, origin] = posted[0];
assert.equal(msg.type, 'fjy-open-plugin-detail', '消息类型必须是 fjy-open-plugin-detail');
assert.equal(msg.package, 'dsh-aggregation-free-jy', '要带上本插件包名');
assert.equal(origin, '*', '跨域 iframe 只能发 *');
assert.ok(!acks.some((a) => a.kind === 'update' && a.muteToday === true), '点前往更新不得记成「今日不再提醒」');

// ── 2) 宿主 client 收到消息会调 openBundle ──
assert.match(client, /fjy-open-plugin-detail/, 'client 必须处理 fjy-open-plugin-detail');
assert.match(client, /openBundle/, '必须调 pluginNavigation.openBundle');
assert.match(client, /ctx\.get\s*[?(]\s*['"]pluginNavigation['"]/, '要用 ctx.get(\'pluginNavigation\') 取服务');

// ── 3) client 里 openPluginDetail 的取值函数：拿不到服务也不崩 ──
{
  const i = client.indexOf('const openPluginDetail');
  assert.ok(i > 0, '找到 openPluginDetail 定义');
  const end = client.indexOf('ctx.slots.inject("main"', i);
  assert.ok(end > i, '找到 openPluginDetail 的结束边界');
  const seg = client.slice(i, end);
  // 有服务 → 调 openBundle，返回 true
  const calls = [];
  const s1 = { ctx: { get: (n) => n === 'pluginNavigation' ? { openBundle: (p) => calls.push(p) } : undefined }, console };
  vm.createContext(s1);
  vm.runInContext(seg + '\nout = openPluginDetail("dsh-aggregation-free-jy");', s1);
  assert.equal(s1.out, true, '有服务时应返回 true');
  assert.deepEqual(calls, ['dsh-aggregation-free-jy'], '必须把包名传给 openBundle');
  // 没有服务 → 不崩，返回 false
  const s2 = { ctx: { get: () => undefined }, console };
  vm.createContext(s2);
  vm.runInContext(seg + '\nout = openPluginDetail("x");', s2);
  assert.equal(s2.out, false, '没有 pluginNavigation 时返回 false（不 throw）');
  // openBundle 抛错 → 吞掉，返回 false
  const s3 = { ctx: { get: () => ({ openBundle() { throw new Error('boom'); } }) }, console };
  vm.createContext(s3);
  vm.runInContext(seg + '\nout = openPluginDetail("x");', s3);
  assert.equal(s3.out, false, 'openBundle 抛错时也不能崩，返回 false');
  // ctx.get 本身抛错 → 也不崩
  const s4 = { ctx: { get: () => { throw new Error('no service'); } }, console };
  vm.createContext(s4);
  vm.runInContext(seg + '\nout = openPluginDetail("x");', s4);
  assert.equal(s4.out, false, 'ctx.get 抛错时也要返回 false');
  // 空包名 → 不调 openBundle（否则插件页开到空详情）
  const callsEmpty = [];
  const s5 = { ctx: { get: () => ({ openBundle: (p) => callsEmpty.push(p) }) }, console };
  vm.createContext(s5);
  vm.runInContext(seg + '\nout = openPluginDetail("");', s5);
  assert.equal(s5.out, false, '空包名必须直接拒绝');
  assert.equal(callsEmpty.length, 0, '空包名不得传给 openBundle');
}

// ── 4) 前端「前往更新」防连点 + 无 parent 兜底 ──
{
  const mkUi = (opts) => {
    const els = {};
    for (const id of ['updModal', 'updIcon', 'updTitle', 'updSub', 'updBtns']) {
      els[id] = {
        id, textContent: '', _html: '', children: [],
        classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); } },
        addEventListener() {}, appendChild(c) { this.children.push(c); },
      };
    }
    const posted = []; const toasts = [];
    const parentWin = { postMessage: (m, o) => posted.push([m, o]) };
    const sandbox = {
      setTimeout: (fn) => { fn(); return 1; }, console,
      toast: (t) => toasts.push(t),
      document: { getElementById: (id) => els[id] ?? null,
        createElement: () => ({ textContent: '', className: '', addEventListener(ev, fn) { this.onClick = fn; } }) },
      window: { API_LIVE: () => true, addEventListener: () => {},
        parent: opts.hasParent === false ? null : parentWin,
        dshCall: (path, o) => {
          if (path.startsWith('/notices/ack')) return Promise.resolve({ ok: true });
          if (path.startsWith('/notices/version-notes')) return Promise.resolve({ notes: '' });
          return Promise.resolve(opts.response);
        } },
    };
    vm.createContext(sandbox); vm.runInContext(target, sandbox);
    return { sandbox, els, posted, toasts };
  };
  const UPD = { updateMutedToday: false, update: { newer: true, current: '2.5.26', latest: '2.5.27', notes: 'x' },
    pendingVersion: null, pendingAnnouncement: null };

  // 连点三次只发一条（close 有 150ms 延迟，期间按钮还活着）
  const t = mkUi({ response: UPD });
  await t.sandbox.window.loadPluginNotices(false);
  const idx = t.els.updBtns.children.map((c) => c.textContent).indexOf('前往更新');
  assert.ok(idx >= 0, '必须有「前往更新」按钮');
  const btn = t.els.updBtns.children[idx];
  btn.onClick(); btn.onClick(); btn.onClick();
  assert.equal(t.posted.length, 1, `连点只能触发一次（实际 ${t.posted.length} 次）`);

  // 没有 parent（原生内嵌）→ 不崩，给 toast 兜底
  const t2 = mkUi({ response: UPD, hasParent: false });
  await t2.sandbox.window.loadPluginNotices(false);
  const idx2 = t2.els.updBtns.children.map((c) => c.textContent).indexOf('前往更新');
  t2.els.updBtns.children[idx2].onClick();
  assert.equal(t2.posted.length, 0, '没有父窗口时不得发消息');
  assert.ok(t2.toasts.some((x) => /插件页/.test(x)), '没有父窗口时要提示去插件页手动更新');
}

console.log('update-jump-detail ✓ 更新提醒有「前往更新」按钮，点它 postMessage → 宿主 openBundle 跳插件详情页');
