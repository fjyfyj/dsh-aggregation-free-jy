// 冷启动回归：uiLoading 清空 #bars 后，__feedSeries 必须重建柱子（2027-01-01 用户报障）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const block = blocks.find((b) => b.includes('__feedSeries'));

function makeDocument() {
  const byId = new Map();
  const el = () => {
    let h = '';
    const o = {
      style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' },
      dataset: {}, textContent: '', className: '', children: [],
      classList: (() => { const s = new Set(); return {
        add: (c) => s.add(c), remove: (c) => s.delete(c),
        toggle: (c, on) => (on === undefined ? (s.has(c) ? s.delete(c) : s.add(c)) : (on ? s.add(c) : s.delete(c))),
        contains: (c) => s.has(c) }; })(),
      appendChild(c) { this.children.push(c); return c; },
      insertBefore(c) { this.children.push(c); return c; }, remove() {},
      addEventListener() {}, removeEventListener() {},
      querySelector: () => null, querySelectorAll: () => [],
      getAttribute: () => null, setAttribute() {},
      getBoundingClientRect: () => ({ left: 0, width: 0, top: 0, height: 0 }),
    };
    Object.defineProperty(o, 'innerHTML', { get: () => h, set: (v) => { h = v; if (v === '') o.children.length = 0; } });
    return o;
  };
  return {
    getElementById: (id) => { if (!byId.has(id)) byId.set(id, el()); return byId.get(id); },
    querySelector: () => null, querySelectorAll: () => [],
    createElement: () => el(), body: el(), documentElement: el(),
    addEventListener() {}, removeEventListener() {},
  };
}

const sandbox = {
  console, Date, Math, JSON, Number, String, Array, Object, Map, Set, RegExp,
  parseInt, parseFloat, isFinite, isNaN, Promise,
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  requestAnimationFrame: () => 0, performance: { now: () => 0 }, document: makeDocument(),
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
sandbox.addEventListener = () => {}; sandbox.removeEventListener = () => {};
sandbox.location = { href: '', hostname: '127.0.0.1', origin: 'http://127.0.0.1' };
sandbox.navigator = { userAgent: 'node' };
sandbox.DSH_API = { base: '', deviceKey: '' };
sandbox.API_LIVE = () => false;
sandbox.dshCall = () => Promise.resolve({});
sandbox.toast = () => {};
sandbox.fmtTok = (v) => String(v); sandbox.ks = (v) => String(v); sandbox.money = (v) => String(v);
sandbox.short = sandbox.ks; sandbox.pad = (n) => (n < 10 ? '0' + n : '' + n);
sandbox.channelNameOf = (id) => id; sandbox.modelNameOf = (id) => id;
sandbox.paintBadge = () => {}; sandbox.creditTierOf = () => 'mid';
sandbox.pickBadge = () => ({ t: '', e: '' }); sandbox.usageTierOf = () => 'idle';
vm.createContext(sandbox);
const doc = sandbox.document;
vm.runInContext(block, sandbox, { timeout: 8000 });

Object.assign(sandbox.POOL, { todayUsage: 777, todayClaimed: 55, remainCredits: 1234, localUsage: 777, lanUsage: 0, todayReqs: 1, localReqs: 1, lanReqs: 0, usageLimit: 0, accountCount: 0, totalCredits: 0, streakDays: 0, autoClaimAt: '', lastUsageAt: 0 });

// 模拟冷启动：uiLoading() 已经把 #bars 清空（innerHTML = ''）、chartTitle 设成「加载中…」
const bars = doc.getElementById('bars');
bars.innerHTML = '';
const ct = doc.getElementById('chartTitle');
ct.textContent = '加载中…';

const d0 = new Date(); d0.setHours(0, 0, 0, 0);
const series = [];
for (let i = 89; i >= 0; i -= 1) {
  const d = new Date(d0); d.setDate(d.getDate() - i);
  series.push({ date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    usage: 1000000, claim: 100, credits: -50, localTokens: 1000000, lanTokens: 0, req: 10 });
}
sandbox.__feedSeries(series);

assert.equal(bars.children.length, 7, `冷启动后柱子必须重建（应 7 根，实际 ${bars.children.length} 根）`);
assert.ok(!/加载中/.test(ct.textContent), `标题不能停在「加载中」：${ct.textContent}`);
console.log('cold-start ✓ 冷启动清空 #bars 后 __feedSeries 会重建柱状图（7 根）');
