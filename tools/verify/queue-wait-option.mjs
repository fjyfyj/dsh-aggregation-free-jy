import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 「上游排队最长等待」可调 + 默认 20 秒（用户 2026-12-05 要求，2026-12-19 收紧）。
//
// ## 需求原文
//
// > 「在那个路由，然后高级模式那里添加一个高级功能，就是调整那个排队等待时间。
// >   30 分钟太久了。我要可以自己调，然后默认是 2 分钟。」
//
// 2026-12-19 用户再要求：「把那个排队默认等待时间改成 20 秒」。
//
// ## 为什么要专门做这个开关
//
// 排队期间渠道**不产出任何帧**，界面只显示「思考中」——与「进程挂死」完全同形。
// 原默认上限 30 分钟，等于让用户对着一个没有任何线索的界面干等半小时。
//
// ## 契约
//
// ① 链路字段 `queueWaitTimeoutMs` 默认 **20 秒**，`0` = 不等（立刻超时），上限 30 分钟；
// ② 经 AsyncLocalStorage 下推到渠道适配器（与「每账号首字预算」同一条通道）；
// ③ 取值优先级：**链路配置 > 环境变量 > 默认 20 秒**；
// ④ 高级模式面板要有可编辑的输入框（秒），保存走同一条 PATCH 通路。

const { normalizeQueueWaitTimeoutMs } = await import('../../lib/combo-store.js');
const { aggregateQueueWaitTimeoutMs } = await import('../../lib/aggregate-dispatch-context.js');

// ── ① 归一化 ──
{
  assert.equal(normalizeQueueWaitTimeoutMs(undefined), 20_000, '未设置 ⇒ 默认 20 秒');
  assert.equal(normalizeQueueWaitTimeoutMs(null), 20_000, 'null ⇒ 默认 20 秒');
  assert.equal(normalizeQueueWaitTimeoutMs(''), 20_000, '空白串 ⇒ 默认（不能被 Number("")=0 骗成「不等」）');
  assert.equal(normalizeQueueWaitTimeoutMs('   '), 20_000, '全空格 ⇒ 默认');
  assert.equal(normalizeQueueWaitTimeoutMs(0), 0, '0 是合法语义：不等，立刻判超时');
  assert.equal(normalizeQueueWaitTimeoutMs(90_000), 90_000, '合法值原样保留');
  assert.equal(normalizeQueueWaitTimeoutMs(500), 1_000, '低于 1 秒 ⇒ 抬到 1 秒（避免毫秒级空转）');
  assert.equal(normalizeQueueWaitTimeoutMs(9_999_999), 1_800_000, '超过 30 分钟 ⇒ 封顶 30 分钟');
  assert.equal(normalizeQueueWaitTimeoutMs(-5), 0, '负数 ⇒ 按 0 处理（与首字超时同一约定）');
  assert.equal(normalizeQueueWaitTimeoutMs('abc'), 20_000, '非数字 ⇒ 默认');
}

// ── ② 通道：默认不在上下文里就是 undefined ──
{
  assert.equal(aggregateQueueWaitTimeoutMs(), undefined,
    '不在聚合派发上下文里 ⇒ undefined（适配器要用自己家默认值）');
}

// ── ③ 适配器取值优先级 ──
{
  const src = readFileSync(new URL('../../lib/qoder-adapter.js', import.meta.url), 'utf8');
  assert.match(src, /const DEFAULT_QUEUE_TIMEOUT_MS = 20_000;/,
    '默认排队上限必须是 20 秒（不是 30 分钟，也不是 2 分钟）');
  assert.doesNotMatch(src, /return 30 \* 60_000;/,
    '不得再出现「默认 30 分钟」的直写字面量');

  // 链路配置优先于环境变量
  const fnAt = src.indexOf('function resolveQueueTimeoutMs()');
  assert.ok(fnAt > 0, '应能定位 resolveQueueTimeoutMs');
  const fn = src.slice(fnAt, fnAt + 1200);
  const comboAt = fn.indexOf('aggregateQueueWaitTimeoutMs()');
  const envAt = fn.indexOf('DSH_QODER_QUEUE_TIMEOUT_MS');
  assert.ok(comboAt > 0, 'resolveQueueTimeoutMs 必须读链路配置');
  assert.ok(envAt > 0, '仍要支持环境变量覆盖');
  assert.ok(comboAt < envAt, '链路配置必须**先于**环境变量（显式为这条链路调过就听他的）');
}

// ── ④ 下推链路：聚合派发要带上这个值 ──
{
  const agg = readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8');
  // ⚠️ 不能用 `[^)]*` 匹配：调用里嵌套了箭头函数，`)` 会在中途出现。
  const bindAt = agg.indexOf('bindAggregateDispatch(() =>');
  assert.ok(bindAt > 0, '应能定位 bindAggregateDispatch 调用');
  const callSlice = agg.slice(bindAt, bindAt + 400);
  assert.match(callSlice, /queueWaitMs/,
    '聚合派发必须把 queueWaitMs 传给 bindAggregateDispatch');

  const ctx = readFileSync(new URL('../../lib/aggregate-dispatch-context.js', import.meta.url), 'utf8');
  assert.match(ctx, /queueWaitTimeoutMs/, '上下文要承载 queueWaitTimeoutMs');
  assert.match(ctx, /export function aggregateQueueWaitTimeoutMs/, '要导出读取函数');
}

// ── ⑤ 后端 PATCH 必须接住这个字段 ──
{
  const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
  assert.match(idx, /normalizeQueueWaitTimeoutMs/, 'routes PATCH 要走同一份归一化');
  assert.match(idx, /patch\?\.queueWaitTimeoutMs !== undefined/, 'PATCH 要接受 queueWaitTimeoutMs');
}

// ── ⑥ UI：高级模式要有可编辑输入框 ──
{
  const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
  assert.match(html, /setRouteQueueWait/, '高级模式要有排队等待的 setter');
  assert.match(html, />排队等待</, '高级模式要有「排队等待」这一行');
  assert.match(html, /PATCH_ONLY=\[[^\]]*'queueWaitTimeoutMs'/, 'PATCH_ONLY 白名单要包含它');
  // 界面按秒填、落盘按毫秒（与其余超时字段一致）
  assert.match(html, /seconds===0\?0:Math\.max\(1000,Math\.round\(seconds\*1000\)\)/,
    '界面填秒、存盘存毫秒');
}

console.log('queue-wait-option ✓ 默认 20 秒 / 0=不等 / 链路优先于环境变量 / 下推 Qoder / UI 可调');