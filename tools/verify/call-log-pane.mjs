// 「日志 → 调用记录」新开一页（用户 2026-12-08 要求）。
//
// 用户原话：
// > 「我说的搞那个调用记录，是把它放在那个日志里面，给它新开一页……记录它的那些成功调用
// >   或者失败调用，然后下面还显示原因的那种，格式就跟那个诊断差不多，但是它可以记录更多
// >   的。但是是新开一页哦，不要和其他的混在一起，也是有 500 个记录那样子，不要和那个
// >   原始的、原先有的那个日志的记录混在一起，这是两个不一样的容器……一个是插件的，
// >   一个是调用的。然后调用里面，它如果有相似相同的调用成功的一连串的话，就把它叠起来。」
//
// 本闸门盯四件事：
// ① 两个**独立容器**（op-log.json / call-log.json），互不复用文件、各自 500 条；
// ② 每次真实渠道调用都落一行（成功也落），失败带码与脱敏后的原因；
// ③ 链路上的调用能标出「属于哪条链路」（`aggregateRouteKey` 通道）；
// ④ 界面：两个 pane、失败行不被折进「连续成功」卡、错误文案真的渲染出来。
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), 'utf8');

// ── ① 独立容器 ───────────────────────────────────────────────────────────
{
  const { CALL_LOG_FILE, CALL_LOG_MAX, CallLog, normalizeCallEntry } = await import('../../lib/call-log.js');
  const settings = read('lib/ui-settings.js');
  assert.notEqual(CALL_LOG_FILE, 'op-log.json', '调用记录必须是**另一个文件**，不能和操作日志共用');
  assert.equal(CALL_LOG_MAX, 500, '调用记录保留 500 条（用户指定）');
  assert.match(settings, /new CallLog\(/, 'ui-settings 必须实例化独立容器');
  assert.match(settings, /calls:\s*new CallLog/, '装配层要按 `calls` 暴露，不能顶掉 `log`');
  assert.match(settings, /log:\s*new OpLog/, '操作日志仍然保留（两个都要有）');

  // 归一化：成功、失败、链路 / 单独
  const okRow = normalizeCallEntry({ via: 'route', route: 'combo:x', provider: 'xlh', model: 'm', ok: true, ms: 1200, inputTokens: 10, outputTokens: 20 });
  assert.equal(okRow.ok, true);
  assert.equal(okRow.route, 'combo:x', '链路上的调用要留下链路 id');
  assert.equal(okRow.tk, 30, 'token 合计要算出来');
  const badRow = normalizeCallEntry({ via: 'direct', provider: 'xlh', model: 'm', ok: false, code: 'TIMEOUT', error: 'Bearer sk-abcdefghijklmnop timed out' });
  assert.equal(badRow.ok, false);
  assert.equal(badRow.code, 'TIMEOUT');
  assert.doesNotMatch(badRow.error, /sk-abcdefghijklmnop/, '错误文案必须脱敏（不把 key 摆到屏幕上）');
  assert.equal(normalizeCallEntry({ provider: '', model: '' }), null, '空记录不入表');
  // 单独调用不带 route（避免误导）
  assert.equal(normalizeCallEntry({ via: 'direct', route: 'combo:x', provider: 'a', model: 'b', ok: true }).route, undefined);

  // 500 条上限 + 最新在前
  const dir = mkdtempSync(join(tmpdir(), 'call-log-'));
  const log = new CallLog(join(dir, 'call-log.json'), null);
  for (let i = 0; i < 520; i += 1) log.push({ provider: 'p', model: `m${i}`, ok: true, ms: i });
  assert.equal(log.rows.length, 500, '超过 500 条要裁掉最旧的');
  const page = log.list({ limit: 5 });
  assert.equal(page.items.length, 5);
  assert.equal(page.items[0].model, 'm519', '最新的排最前');
  assert.equal(page.total, 500);
  assert.equal(page.maxItems, 500);
  /**
   * ⚠️⚠️ **`push` 必须立即落盘，不能等去抖**（真实报障，2026-12-08）。
   *
   * 用户原话：「调用记录…为什么还是没有保存？我重启下 APP，它就没了。」
   * 上一版用 3 秒去抖 ⇒ App 重启（连带引擎）落在窗口里的最后几笔直接丢，
   * 而用户最想看的正是「刚刚那几笔」。
   *
   * ⇒ 这里**不调用 `persist()`**，直接 `push` 完就读盘：文件必须已经存在且含那条。
   */
  {
    const freshDir = mkdtempSync(join(tmpdir(), 'call-log-sync-'));
    const fresh = new CallLog(join(freshDir, 'call-log.json'), null);
    fresh.push({ provider: 'xlh', model: 'sync-probe', ok: true, ms: 42 });
    const f = join(freshDir, 'call-log.json');
    assert.ok(existsSync(f), 'push 之后必须**立刻**有文件（不能等去抖定时器）');
    const rows = JSON.parse(readFileSync(f, 'utf-8')).items;
    assert.equal(rows.length, 1, 'push 的那条必须已经在盘上');
    assert.equal(rows[0].model, 'sync-probe');
  }

  log.persist();
  assert.ok(existsSync(join(dir, 'call-log.json')), '必须真的落盘（重启后还能看）');
}

// ── ② 每次真实调用都落一行（recordThroughStream 单点） ────────────────────
{
  const compat = read('lib/llm-register-compat.js');
  assert.match(compat, /import \{ noteCall(?:, noteCallStart, noteCallEnd)? \} from '\.\/call-log\.js'/, '记账层要接到调用记录');
  assert.match(compat, /noteCall\(\{/, 'recordThroughStream 的 finally 里必须记一行');
  /* 成功也要记：不能只在 catch 里记（用户要的是完整流水）。 */
  assert.match(compat, /ok:\s*failure === undefined/, '成功与失败都要落一行');
  assert.match(compat, /aggregateRouteKey\(\)/, '链路 id 要走异步上下文通道下发');
  /* 聚合层不记账 ⇒ 一笔只记一次（与用量账本同一个坑）。 */
  assert.match(compat, /skipAccounting\s*=\s*provider === AGGREGATE_PROVIDER/);
  const idx = read('lib/index.js');
  assert.match(idx, /setCallLogSink\(callLog\)/, '装配层必须注册写入口');
  assert.match(idx, /async calls\(opts\)/, '必须暴露 /calls 这个接口');
  /* 两个接口读两个容器：调用记录不能偷偷读 /logs。 */
  assert.match(idx, /return callLog\.list\(/, '/calls 要读独立的调用记录容器');
}

// ── ③ 链路 id 通道 ───────────────────────────────────────────────────────
{
  const ctxMod = read('lib/aggregate-dispatch-context.js');
  assert.match(ctxMod, /export function aggregateRouteKey\(\)/, '需要读链路 id 的导出函数');
  assert.match(ctxMod, /bindAggregateDispatch\(open, firstTokenBudgetMs, queueWaitTimeoutMs, routeKey\)/, 'bindAggregateDispatch 要能接收 routeKey');
  assert.match(ctxMod, /\{ routeKey \}/, 'routeKey 要真的进上下文（不只是全一个参数）');
  const agg = read('lib/aggregate-adapter.js');
  assert.match(agg, /queueWaitMs > 0 \? queueWaitMs : undefined, modelKey\)/, '派发时要把它传下去（模型 id 就是链路 id）');
}

// ── ④ 界面：两个 pane + 折叠 + 失败原因 ──────────────────────────────────
const html = read('lib/ui/zhishu.html');
assert.match(html, /id="logTabs"/, '日志里要有两页的切换');
assert.match(html, /data-pane="call"/, '要有「调用记录」这一页');
assert.match(html, /id="logPaneCall"/, '调用记录必须是独立容器（不能塞进操作日志里）');
assert.match(html, /id="callBody"/, '调用记录要有自己的列表容器');
assert.match(html, /\/calls\?limit=/, '调用记录要读 /calls（不是 /logs）');
/* 调用记录那一页的容器内部不得混进操作日志的行（用户要求两个容器分开）。 */
{
  const pane = html.slice(html.indexOf('id="logPaneCall"'), html.indexOf('id="logPaneCall"') + 900);
  assert.ok(pane.includes('callBody'), '能截到调用记录这一页');
  assert.doesNotMatch(pane, /id="logBody"/, '调用记录里不能塞操作日志的列表容器');
  /* 读的是 /calls：把 callLoad 的函数体单独取出来断言，避免全文误匹配。 */
  const load = html.slice(html.indexOf('window.callLoad = function'), html.indexOf('window.callMore ='));
  assert.match(load, /'\/calls\?limit=/, '调用记录必须读 /calls');
  assert.doesNotMatch(load, /\/logs/, '调用记录不得读 /logs');
}
assert.match(html, /window\.logRefresh/, '顶栏刷新要按当前页刷（两页互不拖累）');

/** 极简 DOM 桩（只够跑日志块）。 */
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
    getElementById: (id) => { if (!byId.has(id)) byId.set(id, el()); return byId.get(id); },
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => el(),
    body: el(),
    documentElement: el(),
    addEventListener() {}, removeEventListener() {},
  };
}

const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const sandbox = {
  console, Date, Math, JSON, Number, String, Array, Object, Map, Set, RegExp,
  parseInt, parseFloat, isFinite, isNaN,
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  requestAnimationFrame: () => 0, performance: { now: () => 0 },
  document: makeDocument(),
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.addEventListener = () => {};
sandbox.removeEventListener = () => {};
sandbox.dispatchEvent = () => true;
sandbox.location = { href: '', hostname: '127.0.0.1', origin: 'http://127.0.0.1' };
sandbox.navigator = { userAgent: 'node' };
sandbox.DSH_API = { base: '', deviceKey: '' };
sandbox.dshCall = () => Promise.resolve({ items: [] });
sandbox.toast = () => {};
sandbox.CHANNELS = [];
sandbox.fmtTok = (v) => {
  const n = Number(v); if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'K';
  return String(Math.round(n));
};
vm.createContext(sandbox);

const logBlock = blocks.find((b) => b.includes('window.callRender'));
assert.ok(logBlock, '必须能找到调用记录所在的脚本块');
vm.runInContext(logBlock, sandbox, { timeout: 5000 });
assert.equal(typeof sandbox.callRender, 'function', '必须导出 callRender');
assert.equal(typeof sandbox.logPane, 'function', '必须能切换两页');

/* 链路名钩子：真实运行由链路面板那个 IIFE 赋值。 */
sandbox.__routeNameOf = (id) => (id === 'combo:deepseek-4-1-flash' ? 'Deepseek 4.1 Flash lian' : '');
sandbox.CALL.items = [
  /* 两笔连续成功的链路调用（应折叠） */
  { ts: 2000, via: 'route', route: 'combo:deepseek-4-1-flash', provider: 'xlh', model: 'm-a', ok: true, ms: 900, tk: 1200 },
  { ts: 1000, via: 'route', route: 'combo:deepseek-4-1-flash', provider: 'xlh', model: 'm-a', ok: true, ms: 800, tk: 900 },
  /* 一笔失败的链路调用（必须单独出现，且带原因） */
  { ts: 500, via: 'route', route: 'combo:deepseek-4-1-flash', provider: 'raccoon', model: 'm-b', ok: false, code: 'TIMEOUT', error: '59 秒未出首字', ms: 59000 },
  /* 一笔单独调用（不折叠） */
  { ts: 100, via: 'direct', provider: 'modelscope', model: 'm-c', ok: true, ms: 700, tk: 100 },
];
sandbox.callRender();
const out = String(sandbox.document.getElementById('callBody')?.innerHTML ?? '');

assert.ok(out.length > 0, '调用记录不能渲染成空');
assert.doesNotMatch(out, /还没有调用记录/, '有 4 条数据时不得显示空态');
assert.match(out, /2 次连续成功/, '连成一片的成功调用要叠起来');
assert.match(out, /dt-fold/, '折叠卡要用 details（点一下才展开）');
assert.match(out, /Deepseek 4\.1 Flash lian/, '折叠卡要说清是哪条链路（不是 id）');
assert.match(out, /dt-tag route/, '链路调用要标「链路」');
assert.match(out, /dt-tag single/, '单独调用要标「单独」');
assert.match(out, /m-b/, '失败的那笔必须单独列出来');
assert.match(out, /超时/, '错误码要翻成人话（TIMEOUT → 超时）');
assert.match(out, /59 秒未出首字/, '原因要显示在下面（用户明确要求）');
/* ⚠️ 失败的链路调用**不能**被折进那张卡：卡里只允许成功行。 */
const foldBlocks = [...out.matchAll(/<details[\s\S]*?<\/details>/g)].map((m) => m[0]);
assert.equal(foldBlocks.length, 1, '只有一段连续成功，应当只有一张折叠卡');
assert.doesNotMatch(foldBlocks[0], /m-b/, '失败的调用不得进「连续成功」卡');
assert.match(out, /cl-row bad/, '失败行要能被样式标出来（左侧红边）');

/* 空数据的空态必须说得清「还没有调用记录」，不能是空白页。 */
sandbox.CALL.items = [];
sandbox.callRender();
assert.match(String(sandbox.document.getElementById('callBody')?.innerHTML ?? ''), /还没有调用记录/);

// ── ⑤ 网关上 /dsh/calls 真的能通（真实 HTTP，不是只读源码） ─────────────────
{
  const { createOpenAiGateway } = await import('../../lib/openai-gateway/server.js');
  const home = mkdtempSync(join(tmpdir(), 'call-log-http-'));
  const bridge = {
    logs: async () => ({ items: [{ ts: 1, level: 'info', msg: '加号' }], nextCursor: null, total: 1, maxItems: 500, maxAgeDays: 30 }),
    calls: async () => ({
      items: [{ ts: 2, via: 'route', route: 'combo:x', provider: 'xlh', model: 'm', ok: true, ms: 900 }],
      nextCursor: null, total: 1, maxItems: 500,
    }),
  };
  const gw = createOpenAiGateway({
    home,
    allowLan: false,
    env: { DSH_HOME: home, DSH_OPENAI_GATEWAY_PORT: String(18923) },
    deviceKeys: () => [{ id: 'd1', key: 'dkey-1', enabled: true, scope: 'local' }],
    uiBridge: bridge,
    logger: { info() {}, warn() {}, error() {} },
  });
  try {
    await gw.start();
    const hits = await Promise.all([
      fetch('http://127.0.0.1:18923/dsh/logs?limit=5', { headers: { 'X-Device-Key': 'dkey-1' } }),
      fetch('http://127.0.0.1:18923/dsh/calls?limit=5', { headers: { 'X-Device-Key': 'dkey-1' } }),
    ]);
    const [logRes, callRes] = hits;
    assert.equal(logRes.status, 200, '/dsh/logs 必须仍然可用（不能因为加了 /calls 而挂）');
    assert.equal(callRes.status, 200, '/dsh/calls 必须真的通（用户点的是这个接口）');
    const logBody = await logRes.json();
    const callBody = await callRes.json();
    assert.equal(callBody.items[0].via, 'route', '/dsh/calls 要原样透出 via');
    assert.equal(callBody.maxItems, 500);
    /* ⚠️ 两个接口读的是两个容器：同样的调用不能因为 /logs 的口径被带偏。
       这里断言调用记录里带着调用才有的字段、而操作日志里没有。 */
    assert.ok(Array.isArray(callBody.items) && callBody.items.length === 1);
    assert.equal(logBody.items[0].msg, '加号');
  }
  finally {
    await gw.close();
  }
}

console.log('✓ 调用记录：独立容器 500 条 / 每次调用一行 / 链路归属 / 两页 UI + 折叠 + 失败原因 / /dsh/calls 实测');
