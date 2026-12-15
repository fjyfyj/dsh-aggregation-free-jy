// 用量明细**真的能渲染出记录**（用户 2026-12-08 报障：「你怎么把我用量改没了？
// 现在用量啥都看不到了」）。
//
// 真实缺陷（我自己 1.9.1 引入）：明细块的 `modelNameOf` 直接引用了 `ROUTES`，
// 而 `ROUTES` 声明在**另一个 `<script>` 的 IIFE 里** ⇒ 一执行就
// `ReferenceError: ROUTES is not defined`，且它处在 `forEach` 里 ⇒ **整个列表空白**。
//
// ⚠️ 光做静态检查抓不到这种错（`ROUTES` 这个名字确实"存在"于文件里，
//    只是不在那个作用域）。⇒ 这里在 vm 里**真跑一遍** `__feedRecords`，
//    断言记录数 > 0、模型名是人话、渠道名不是裸 id。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
assert.ok(blocks.length >= 5, '应当能切出多个 script 块');

/** 极简 DOM 桩：只够让这两个块跑起来。 */
function makeDocument() {
  const byId = new Map();
  const el = () => ({
    style: {}, dataset: {}, innerHTML: '', textContent: '', className: '',
    children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    getAttribute: () => null, setAttribute() {},
  });
  return {
    getElementById: (id) => {
      if (!byId.has(id)) byId.set(id, el());
      return byId.get(id);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => el(),
    body: el(),
    documentElement: el(),
    addEventListener() {}, removeEventListener() {},
  };
}

const sandbox = {
  console,
  Date,
  Math,
  JSON,
  Number,
  String,
  Array,
  Object,
  Map,
  Set,
  RegExp,
  parseInt,
  parseFloat,
  isFinite,
  isNaN,
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  requestAnimationFrame: () => 0,
  performance: { now: () => 0 },
  document: makeDocument(),
};
sandbox.window = sandbox;
sandbox.addEventListener = () => {};
sandbox.removeEventListener = () => {};
sandbox.dispatchEvent = () => true;
sandbox.location = { href: '', hostname: '127.0.0.1', origin: 'http://127.0.0.1' };
sandbox.navigator = { userAgent: 'node' };
/* 明细块初始化时读 `DSH_API.base`，缺了会抛 ⇒ 给个空壳（本闸门不真的联网）。 */
sandbox.DSH_API = { base: '', deviceKey: '' };
sandbox.dshCall = () => Promise.resolve({});
/* `render()` 会读总览的 POOL（合计、设备列表等）—— 给一份最小形状。 */
sandbox.POOL = {
  todayUsage: 0, localUsage: 0, lanUsage: 0, todayReqs: 0, localReqs: 0, lanReqs: 0,
  usageLimit: 0, accountCount: 0, remainCredits: 0, todayClaimed: 0, streakDays: 0,
};
sandbox.CHANNELS = [];
sandbox.API_LIVE = () => true;
sandbox.toast = () => {};
/* 明细渲染用到的一批格式化/工具函数，全局声明在别的块里 ⇒ 这里给等价实现。 */
sandbox.fmtTok = (v) => {
  const n = Number(v); if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'K';
  return String(Math.round(n));
};
sandbox.ks = (v) => String(Math.round(Number(v) || 0));
sandbox.fmtPts = sandbox.ks;
sandbox.avgFmt = sandbox.fmtTok;
sandbox.short = sandbox.fmtTok;
sandbox.fmtAmt = sandbox.ks;
sandbox.unitOf = () => 'pts';
sandbox.unitLabel = () => '积分';
sandbox.UNIT_SUFFIX = { pts: '', tok: '', money: '' };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

/* 只跑「明细块」和「链路块」—— 顺序按文件里的先后，模拟真实加载。 */
let loaded = 0;
for (const code of blocks) {
  const isDetail = code.includes('__feedRecords');
  const isRoutes = code.includes('__feedRoutes');
  if (!isDetail && !isRoutes) continue;
  try {
    vm.runInContext(code, sandbox, { timeout: 5000 });
    loaded += 1;
  } catch (error) {
    /* ⚠️ 这两个块在精简沙箱里可能因为缺少别的全局而抛错（与本缺陷无关）。
       只要「明细喂数据」这条路径能跑，本条闸门就达到目的。 */
    if (isDetail) throw new Error(`明细块初始化就抛错（这会直接让列表空白）：${error?.message ?? error}`);
  }
}
assert.ok(loaded >= 2, '明细块与链路块都应加载');
assert.equal(typeof sandbox.__feedRecords, 'function', '必须导出 __feedRecords');

/* 先喂一次链路列表，`__routeNameOf` 才有名字可查（真实运行由 GET /routes 填）。 */
sandbox.__feedRoutes([{ id: 'combo:deepseek-4-1-flash', name: 'Deepseek 4.1 Flash lian', on: true }], null);

/* 真实形状：今天的用量记录（`aggregate` 是内部 provider id，`combo:…` 是链路 id）。 */
const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const ts = Date.now();
const days = [{
  date: today,
  records: [
    { ts, kind: 'usage', channel: 'aggregate', model: 'combo:deepseek-4-1-flash', req: 1, tk: 393456, net: 'direct' },
    { ts, kind: 'usage', channel: 'xlh', model: 'DeepSeek-V4.1-Flash 小力孩AI', req: 1, tk: 1000, net: 'direct' },
  ],
}];

let ok;
try {
  ok = sandbox.__feedRecords('usage', days);
} catch (error) {
  throw new Error(`喂明细数据时抛错（用户看到的就是「用量啥都没有」）：${error?.message ?? error}`);
}
assert.equal(ok, true, '__feedRecords 必须接受这份真实形状的数据');

/* 渲染到 DOM，确认真的有行落进去。
   ⚠️ 明细的输出目标是 `#dtList`（不是 `dtBody`），`render()` 是块内私有函数 ——
      它由 `render()` 里的 `$( 'dtList' ).innerHTML = h` 写出来。
      本闸门通过 `__feedRecords`（公开）触发写入，再看 `#dtList`。 */
let rendered = '';
try {
  /**
   * ⚠️⚠️ **必须调 `openDetail('usage')`，不能写 `sandbox.DT = 'usage'`**。
   *
   * `DT` 是那个 IIFE 的**闭包局部变量**，从外部给它赋值只是往沙箱对象上挂了个
   * 新属性，闭包里的 `DT` 一点都不变 ⇒ `render()` 仍按默认的 `credits` 渲染，
   * 明细永远是空态。我第一版就是这么写的，断言「rendered.length > 0」被那行
   * 「还没有明细数据」占位串**假通过**了 —— 这种「测了个空壳」的绿比红更危险。
   */
  sandbox.openDetail('usage');
  rendered = String(sandbox.document.getElementById('dtList')?.innerHTML ?? '');
} catch (error) {
  throw new Error(`明细渲染抛错：${error?.message ?? error}`);
}

/* ⚠️ 至少要能看到记录。空串 = 用户报障的那个状态。 */
assert.ok(rendered.length > 0, '明细列表不能是空的（这就是「用量啥都看不到了」）');
assert.doesNotMatch(rendered, /还没有明细数据/, '不能只渲染出空态占位（那就是用户报障的样子）');
assert.match(rendered, /393[Kk]/, '必须真的把记录里的 token 数渲染出来（393456 → 393K）');
assert.match(rendered, /DeepSeek-V4\.1-Flash 小力孩AI/, '真实模型名要出现');
assert.doesNotMatch(rendered, /combo:deepseek-4-1-flash/, '链路 id 不得原样显示');
assert.match(rendered, /Deepseek 4\.1 Flash lian/, '必须显示用户起的链路名（不是 id）');
assert.doesNotMatch(rendered, />aggregate</, '明细里不得直接显示内部 provider id `aggregate`');
assert.doesNotMatch(rendered, /combo:deepseek-4-1-flash/, '明细里不得直接显示链路 id');

// ── 折叠 + 来源标记（用户 2026-12-08 要求）─────────────────────────────────
{
  /* 三段：① 2 笔连续成功的链路调用（应折叠）② 1 笔失败的链路（断开、单独列）
     ③ 1 笔单独调用（不折叠） */
  const base = { ts, kind: 'usage', req: 1, net: 'direct' };
  const days2 = [{
    date: today,
    records: [
      /* ⚠️ 顺序：明细按时间倒序（新的在上），这里给「先成功两次、再失败一次」 */
      { ...base, ts: ts - 1000, channel: 'xlh', model: 'm-a', tk: 100, via: 'route' },
      { ...base, ts: ts - 2000, channel: 'xlh', model: 'm-a', tk: 100, via: 'route' },
      { ...base, ts: ts - 3000, channel: 'xlh', model: 'm-b', tk: 100, via: 'route', error: 'boom' },
      { ...base, ts: ts - 4000, channel: 'modelscope', model: 'm-c', tk: 100, via: 'direct' },
    ],
  }];
  sandbox.__feedRecords('usage', days2);
  sandbox.openDetail('usage');
  const html2 = String(sandbox.document.getElementById('dtList')?.innerHTML ?? '');

  assert.match(html2, /dt-fold/, '连续成功的链路调用必须折叠成一张卡片');
  assert.match(html2, /2 次连续成功/, '折叠卡要说清是几次');
  assert.match(html2, /dt-tag route/, '链路调用要有「链路」标签');
  assert.match(html2, /dt-tag single/, '单独调用要有「单独」标签');
  /* 失败那笔必须**单独出现**（不被吞进折叠卡） */
  assert.match(html2, /m-b/, '失败的链路调用必须单独列出来');
  /* 折叠卡里必须能展开（用 details/summary，点一下才展开） */
  assert.match(html2, /<details class="dt-fold"/, '折叠卡要可点开（details）');
}

console.log('usage-detail-renders ✓');