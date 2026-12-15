// 准备阶段预热（用户 2026-12-07 要求）。
//
// 用户原话：「发消息卡十几二十秒，那个插件它就不能预先把那些准备给做好了吗？
//   比如已经准备好第一个候选了，然后就预先把那些给弄了，不是等我发消息的时候
//   才开始准备。」
//
// 实测依据：冷启发一条 = 3.98 秒（准备阶段依次做 目录读取 → 模型元数据 → 临期探测），
// 热路径 0.65 秒。差别全在缓存（choiceCache / 临期探测 60 秒 TTL）。
//
// 本闸门守四件事，缺一件预热就退化成「白预热」或「白烧上游」：
//   ① 发完一条**真的**排了预热；
//   ② 预热做的三步与 `prepareCall` **逐字对应**（少一步 = 预热了个空的）；
//   ③ 连续对话时**不重复打上游**（半个 TTL 内跳过）；
//   ④ 定时器必须 `unref`（否则撑住事件循环、引擎退不掉）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AggregateAdapter, PREPARE_PREWARM_DELAY_MS, AGGREGATE_TTL_MS } from '../../lib/aggregate-adapter.js';

const src = readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8');
const quiet = { warn() {}, info() {}, error() {} };

// ── 1) 常量取值：必须在缓存 TTL 之前，否则预热时缓存已过期 = 白做 ────────────
assert.ok(Number.isFinite(PREPARE_PREWARM_DELAY_MS), '间隔必须是有限数');
assert.ok(
  PREPARE_PREWARM_DELAY_MS > 0 && PREPARE_PREWARM_DELAY_MS < AGGREGATE_TTL_MS,
  `预热间隔（${PREPARE_PREWARM_DELAY_MS}ms）必须小于缓存 TTL（${AGGREGATE_TTL_MS}ms），`
  + '否则缓存先过期、预热才跑，等于没预热',
);
// 且要留出余量（不能贴着 TTL，否则网络抖动就直接失效）
assert.ok(PREPARE_PREWARM_DELAY_MS <= AGGREGATE_TTL_MS * 0.8, '要留 20% 余量');

// ── 2) 三步与 prepareCall 逐字对应（静态：少一步就是假预热）──────────────────
const warmBody = (() => {
  const start = src.indexOf('async warmNow()');
  assert.ok(start > 0, '要找到 warmNow()');
  const end = src.indexOf('\n    /**\n     * **不套黑名单**的全量目录', start);
  assert.ok(end > start);
  return src.slice(start, end);
})();
for (const [step, pattern] of [
  ['目录读取', /await this\.ensureCatalog\(/],
  ['模型元数据', /await this\.resolveModel\(AGGREGATE_PROVIDER, model\)/],
  ['候选排序', /await this\.candidatesFor\(model\)/],
]) {
  assert.match(warmBody, pattern, `预热必须做「${step}」这一步，否则缓存填不热`);
}
// 失败只能记 warn，不能抛（预热抛错会污染真实发消息路径）
assert.match(warmBody, /catch \(error\)/, '预热必须自己吞错');
assert.match(warmBody, /logger\?\.warn\?\./, '预热失败要留一条 warn，别静默');

// ── 3) 触发点：只在派发**成功**出口排预热 ──────────────────────────────────
const exitAt = src.indexOf("traceAttempt.settleOk();\n                    traceRound.end('completed');");
assert.ok(exitAt > 0, '要找到派发成功出口');
const okExit = src.slice(exitAt, exitAt + 400);
assert.match(okExit, /notePrewarm\(modelKey\)/, '派发成功后必须排预热');
// ⚠️ 要检查**出口处**的顺序（方法定义本身也叫 notePrewarm，不能拿全文件的
//    indexOf 比 —— 那会命中定义行，断言永远为假）。
assert.ok(
  okExit.indexOf('notePrewarm(modelKey)') > okExit.indexOf("traceRound.end('completed')"),
  '排预热必须在「记成功」之后，不能在失败路径上排',
);
// 失败路径（catch）里不得排预热
const catchAt = src.indexOf("catch (error) {\n                    lastError = error;");
assert.ok(catchAt > 0);
assert.doesNotMatch(
  src.slice(catchAt, catchAt + 1200),
  /notePrewarm\(/,
  '失败路径不得排预热（那会让一条坏链路在后台反复打上游）',
);

// ── 4) 定时器必须 unref（否则撑住事件循环）──────────────────────────────────
const schedBody = (() => {
  const start = src.indexOf('schedulePrewarm() {');
  assert.ok(start > 0);
  const end = src.indexOf('\n    /**', start);
  return src.slice(start, end);
})();
assert.match(schedBody, /unref\?\.\(\)/, '预热定时器必须 unref，否则引擎退不掉');

// ── 5) 行为：连续对话（半个 TTL 内）不重复打上游 ───────────────────────────
{
  let now = 1_000_000;
  const adapter = new AggregateAdapter({ logger: quiet }, {
    comboStore: { load: () => [] },
    now: () => now,
  });
  const calls = [];
  adapter.ensureCatalog = async () => { calls.push('catalog'); };
  adapter.resolveModel = async () => { calls.push('resolveModel'); };
  adapter.candidatesFor = async () => { calls.push('candidates'); };
  adapter.prewarmModel = 'combo:x';
  adapter.lastRealPrepareAt = now; // 刚发过消息

  await adapter.warmNow();
  assert.deepEqual(calls, [], '刚发过消息（半 TTL 内）不该预热 —— 缓存是热的，重复打上游纯浪费');

  // 过了半个 TTL ⇒ 该预热了，且三步都要跑
  now += AGGREGATE_TTL_MS / 2 + 1;
  await adapter.warmNow();
  assert.deepEqual(calls, ['catalog', 'resolveModel', 'candidates'], '过了半 TTL 必须三步全跑');

  // 单飞：同一轮在飞时不叠
  calls.length = 0;
  adapter.prewarmInFlight.add('combo:x');
  now += AGGREGATE_TTL_MS;
  await adapter.warmNow();
  assert.deepEqual(calls, [], '同一模型在飞时不得并发再跑一轮');
  adapter.prewarmInFlight.clear();

  // 没发过消息（prewarmModel 为空）⇒ 什么都不做
  calls.length = 0;
  adapter.prewarmModel = null;
  now += AGGREGATE_TTL_MS;
  await adapter.warmNow();
  assert.deepEqual(calls, [], '没发过消息时不该预热');
}

// ── 6) 行为：预热失败只记 warn，不抛 ────────────────────────────────────────
{
  const warns = [];
  const adapter = new AggregateAdapter({ logger: { warn: (m) => warns.push(m), info() {}, error() {} } },
    { comboStore: { load: () => [] }, now: () => 5_000_000 });
  adapter.prewarmModel = 'combo:x';
  adapter.lastRealPrepareAt = 0;
  adapter.ensureCatalog = async () => { throw new Error('上游挂了'); };
  await adapter.warmNow(); // 不得抛
  assert.equal(warns.length, 1, '失败要记恰好一条 warn');
  assert.match(warns[0], /预热/, 'warn 里要能认出是预热失败');
  assert.equal(adapter.prewarmInFlight.size, 0, '失败后必须清单飞标记，否则以后永不预热');
}

console.log('prepare-prewarm ✓');
