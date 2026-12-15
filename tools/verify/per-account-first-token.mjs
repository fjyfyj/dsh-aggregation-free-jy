// 每账号首字预算：一个账号超时 ⇒ 换下一个账号（不是整条渠道出局）。
// 由 aggregate-dispatch-context 的 AsyncLocalStorage 下推，适配器自己按账号轮换。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { LlmError } from '@deepseek-ai/dsh-llm';
import { bindAggregateDispatch, aggregateFirstTokenBudgetMs, isInsideAggregateDispatch } from '../../lib/aggregate-dispatch-context.js';
import { toterCooldownResetAtMs, recordsToterRateLimit } from '../../lib/toter-adapter.js';
import { xlhCooldownResetAtMs, recordsXlhRateLimit } from '../../lib/xlh-adapter.js';

/**
 * ⚠️⚠️ **真实缺陷的回归点**（2026-12-08 用户报障）。
 *
 * 用户原话：
 * > 「我的那个账号就两个，两个 19 秒合起来就 38 秒，它为什么会等到 59 秒的？…
 * >   它不应该 38 秒后就直接跳过，而不是等 59 秒吗？因为它都没账号了呀。」
 *
 * 用户算得对。实测时间线 `waited 59006 ms` —— 正好卡在聚合层渠道级上限被切断。
 * 根因：`loomy` 的 `send()` 裸 `await fetch`、**没有超时**，而
 * `firstTokenTimeoutMs` 只在**拿到 HTTP 响应之后**的 SSE 消费里生效。
 * 上游完全可以「接受 TCP 连接、迟迟不返回响应头」⇒ 这一枪永久挂住 ⇒
 * 每账号预算一次都没机会执行。
 *
 * 下面这节直接压 `LoomyAdapter` 的 send 层（不经过聚合的 SSE），
 * 用 300ms 代表 19 秒，断言「两个账号各用一份预算」。在
 * `tools/verify/loomy-send-budget.mjs`，见那里的完整说明。
 */
const target = (provider, realId) => ({ provider, realId, efforts: [] });
const drain = async (it) => { const out = []; for await (const c of it) out.push(c); return out; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function adapterWith(scripted, timeoutMs) {
  const calls = [];
  const adapter = new AggregateAdapter({ logger: { warn() {} } },
    { comboStore: { load: () => [] }, now: () => Date.now() });
  adapter.catalog = [{ id: 'combo:x', strategy: 'fallback', firstTokenTimeoutMs: timeoutMs }];
  adapter.ctx = {
    logger: { warn() {}, info() {}, error() {} },
    llm: { stream(request) {
      const key = `${request.provider}/${request.model}`;
      calls.push(key);
      const fn = scripted[key];
      return (async function* () { yield* fn(request); })();
    } },
  };
  return { adapter, calls };
}

const seen = [];

// 0) 上下文契约：预算能下推；0 = 不设；派发外为 undefined
{
  assert.equal(isInsideAggregateDispatch(), false, '派发外不该有标记');
  assert.equal(aggregateFirstTokenBudgetMs(), undefined, '派发外不设预算');

  await drain(bindAggregateDispatch(() => (async function* () {
    seen.push({ inside: isInsideAggregateDispatch(), budget: aggregateFirstTokenBudgetMs() });
    yield { type: 'text-delta', index: 0, text: 'x' };
  })(), 20_000));
  assert.deepEqual(seen[0], { inside: true, budget: 20_000 }, '派发内应看到 20 秒每账号预算');

  await drain(bindAggregateDispatch(() => (async function* () {
    seen.push({ budget: aggregateFirstTokenBudgetMs() });
    yield { type: 'text-delta', index: 0, text: 'x' };
  })(), 0));
  assert.equal(seen[1].budget, undefined, '0 视为不设预算');
}

// 1) ★ 核心回归：适配器按账号轮换时，外层**不得**在第一个账号超时就 abort 整条流。
//    模拟真实 toter/xlh 改后的形态：内层 try/catch 捕获 TIMEOUT ⇒ 继续下一个账号。
{
  const tried = [];
  const { adapter, calls } = adapterWith({
    'ch/m': async function* () {
      const budget = aggregateFirstTokenBudgetMs();
      assert.equal(budget, 60, '适配器应拿到聚合下推的每账号预算');
      let lastError;
      for (const acct of ['A', 'B']) {
        tried.push(acct);
        try {
          await sleep(acct === 'A' ? budget + 20 : 5);
          if (acct === 'A') throw new LlmError('fake: first-token timeout after 60ms', 'TIMEOUT');
          yield { type: 'text-delta', index: 0, text: 'from-B' };
          yield { type: 'finish', reason: { kind: 'stop' } };
          return;
        }
        catch (e) {
          if (e instanceof LlmError && e.code === 'TIMEOUT') { lastError = e; continue; }
          throw e;
        }
      }
      throw lastError ?? new LlmError('fake: 所有账号均不可用', 'TIMEOUT');
    },
    'backup/m': async function* () {
      yield { type: 'text-delta', index: 0, text: 'backup' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  }, 60);

  const chunks = await drain(adapter.dispatch([target('ch', 'm'), target('backup', 'm')], { messages: [] }, 'combo:x'));
  const text = chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
  assert.deepEqual(tried, ['A', 'B'], '同一个渠道内必须试完两个账号');
  assert.equal(text, 'from-B', '应由第二个账号（B）产出答案');
  assert.deepEqual(calls, ['ch/m'], '第一个账号超时不该跳到下一渠道');
}

// 2) 该渠道所有账号都超时 ⇒ 此时才切下一候选（用户要的「没账号了才换渠道」）
{
  const tried = [];
  const { adapter, calls } = adapterWith({
    'ch/m': async function* () {
      const budget = aggregateFirstTokenBudgetMs();
      for (const acct of ['A', 'B']) {
        tried.push(acct);
        await sleep(budget);
        // 真实适配器在内层 catch 后继续下一个号；这里直接模拟「换完仍失败」
      }
      throw new LlmError('fake: 该模型 所有账号均不可用（首字超时）', 'TIMEOUT');
    },
    'backup/m': async function* () {
      yield { type: 'text-delta', index: 0, text: 'backup' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  }, 40);

  const chunks = await drain(adapter.dispatch([target('ch', 'm'), target('backup', 'm')], { messages: [] }, 'combo:x'));
  assert.deepEqual(tried, ['A', 'B'], '两个账号都要试过');
  assert.deepEqual(calls, ['ch/m', 'backup/m'], '账号都试完才切候选');
  assert.ok(chunks.some((c) => c.text === 'backup'));
}

// 3) 外层安全网仍存在：适配器整体卡死（不响应 abort）⇒ 外层终会到期并切下一候选
{
  const { adapter, calls } = adapterWith({
    'dead/m': async function* () { await new Promise(() => {}); },
    'ok/m': async function* () {
      yield { type: 'text-delta', index: 0, text: 'ok' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  }, 5);
  const started = Date.now();
  const chunks = await drain(adapter.dispatch([target('dead', 'm'), target('ok', 'm')], { messages: [] }, 'combo:x'));
  const elapsed = Date.now() - started;
  assert.deepEqual(calls, ['dead/m', 'ok/m'], '外层到期后仍须切到下一候选');
  assert.ok(chunks.some((c) => c.text === 'ok'));
  assert.ok(elapsed > 4000, `外层安全网应包含 slack（实测 ${elapsed}ms）`);
}

// 4) 首字超时**不得**给账号写冻结（慢不等于坏）
{
  assert.equal(recordsToterRateLimit('rate'), true, 'quota/rate 才记账');
  assert.equal(recordsToterRateLimit('other'), false, '其它类别不记账');
  assert.equal(recordsXlhRateLimit('other'), false);
  // 且 rate 的冻结时刻是 +1h，不是次日 0 点（证明「慢」不会被当成额度耗尽封一天）
  const now = 1_790_000_000_000;
  assert.equal(toterCooldownResetAtMs('rate', now), now + 3_600_000);
  assert.equal(xlhCooldownResetAtMs('rate', now), now + 3_600_000);
}

console.log('✓ per-account-first-token：预算下推 / 账号内轮换 / 全账号失败才换渠道 / 外层安全网 / 超时不冻结');
