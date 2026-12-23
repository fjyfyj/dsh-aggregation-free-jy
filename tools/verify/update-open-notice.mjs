// 更新弹窗（打开插件时提示新版本 + 今日不再提醒 + 已知晓）守卫
// 2026-12-24 用户要求：
//   「打开插件的时候，就弹出个提示，提示有新版本更新，可去 DSH 插件 管理本插件组件与介绍处更新。
//     然后可以勾选今日不再提醒和点击已知晓。」
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const html = readFileSync(new URL('lib/ui/zhishu.html', root), 'utf8');
const server = readFileSync(new URL('lib/openai-gateway/server.js', root), 'utf8');
const index = readFileSync(new URL('lib/index.js', root), 'utf8');

// 1) 后端链路完整
assert.ok(/rawPath === '\/update\/check' && method === 'GET'/.test(server), '网关要有 GET /update/check');
assert.ok(/async updateCheck\(opts\)/.test(index), 'bridge 要有 updateCheck');
assert.ok(/checkForUpdate\(\{ force: opts\?\.force === true \}\)/.test(index), 'updateCheck 要复用 checkForUpdate');

// 2) DOM 与按钮文案
assert.match(html, /id="updModal"/, '要有 updModal');
assert.match(html, /id="updTodayNoMore"> 今日不再提醒/, '要有「今日不再提醒」勾选框');
assert.match(html, /id="updAck">已知晓</, '要有「已知晓」按钮');
assert.match(html, /管理本插件组件与介绍/, '提示里要写明去「管理本插件组件与介绍」处更新');

// 3) 行为：在 vm 里模拟 DOM + localStorage，真跑那段逻辑
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const target = scripts.find((s) => s.includes('window.checkUpdateOnOpen ='));
assert.ok(target, '要找到 checkUpdateOnOpen 的 script 块');

function runCase({ mutedDate, response }) {
  const store = new Map();
  if (mutedDate !== undefined) {
    store.set('fjy.updateNoticeMute.v1', JSON.stringify({ date: mutedDate }));
  }
  const listeners = {};
  const mk = () => ({
    textContent: '', checked: false, listeners: {},
    classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); } },
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
  });
  const els = { updModal: mk(), updTitle: mk(), updSub: mk(), updTodayNoMore: mk(), updAck: mk() };
  let fetched = 0;
  const ctx = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    setTimeout: (fn) => { /* 不自动跑 load 定时器，用显式调用测 */ return 1; },
    document: { getElementById: (id) => els[id] ?? null },
    window: {
      API_LIVE: () => true,
      dshCall: () => { fetched += 1; return Promise.resolve(response); },
      addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
    },
  };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(target, ctx);
  return { ctx, els, store, getFetched: () => fetched };
}

const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

// a) 有新版本且未静音 → 弹窗出现
{
  const t = runCase({ response: { newer: true, current: '2.5.17', latest: '2.5.18' } });
  const shown = await t.ctx.window.checkUpdateOnOpen(false);
  assert.equal(shown, true);
  assert.ok(t.els.updModal.classList.contains('show'), '有新版本应弹出');
  assert.ok(t.els.updSub.textContent.includes('管理本插件组件与介绍'), '正文要含更新入口指引');
}

// b) 今日已静音 → 不请求、不弹
{
  const t = runCase({ mutedDate: today, response: { newer: true, current: '2.5.17', latest: '2.5.18' } });
  const shown = await t.ctx.window.checkUpdateOnOpen(false);
  assert.equal(shown, false);
  assert.equal(t.getFetched(), 0, '今日静音时不应发请求');
  assert.ok(!t.els.updModal.classList.contains('show'));
}

// c) 勾选「今日不再提醒」再点「已知晓」→ 写入今天的静音记录并关闭
{
  const t = runCase({ response: { newer: true, current: '2.5.17', latest: '2.5.18' } });
  await t.ctx.window.checkUpdateOnOpen(false);
  t.els.updTodayNoMore.checked = true;
  t.els.updAck.listeners.click[0]();
  assert.ok(!t.els.updModal.classList.contains('show'), '点了已知晓要关闭');
  assert.equal(JSON.parse(t.store.get('fjy.updateNoticeMute.v1')).date, today, '要记今天日期');
  // 同页再次打开检查也不弹
  assert.equal(await t.ctx.window.checkUpdateOnOpen(false), false);
}

// d) 不勾选直接点「已知晓」→ 不写静音（下次打开还会提醒）
{
  const t = runCase({ response: { newer: true, current: '2.5.17', latest: '2.5.18' } });
  await t.ctx.window.checkUpdateOnOpen(false);
  t.els.updAck.listeners.click[0]();
  assert.equal(storeHas(t.store, 'fjy.updateNoticeMute.v1'), false, '未勾选时不写静音记录');
}
function storeHas(s, k) { return s.has(k); }

// e) 无新版本 / 检查失败 → 不弹
for (const resp of [{ newer: false, current: '2.5.18', latest: '2.5.18' }, { newer: false, error: 'x' }]) {
  const t = runCase({ response: resp });
  assert.equal(await t.ctx.window.checkUpdateOnOpen(false), false);
  assert.ok(!t.els.updModal.classList.contains('show'));
}

console.log('update-open-notice ✓ 打开弹窗 / 今日不再提醒 / 已知晓 / 无更新不弹 全部符合预期');
