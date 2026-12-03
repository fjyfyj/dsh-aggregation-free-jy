// 临时故障软降级：撞过 503/超时/传输错误的候选**排到队尾**，但**仍在候选里**，
// 并在一段时间后自动回到原位。用户原话：「不要一次不响应就彻底禁了，正常把它往后排就行」。
import assert from 'node:assert/strict';
import { AggregateAdapter, TRANSIENT_DEMOTION_TTL_MS } from '../../lib/aggregate-adapter.js';
import { LlmError } from '@deepseek-ai/dsh-llm';

const target = (provider, realId) => ({ provider, realId, efforts: [] });
const drain = async (it) => { const out = []; for await (const c of it) out.push(c); return out; };

function makeAdapter(scripted, nowRef) {
  const calls = [];
  const adapter = new AggregateAdapter({ logger: { warn() {} } },
    { comboStore: { load: () => [] }, now: () => nowRef.t });
  // ⚠️ `lockRounds: 0` 关掉「成功即锁定座位」——那条是**另一个**机制，
  //    会把上一轮成功的候选提到首位，混淆本用例要观测的「软降级恢复原序」。
  adapter.catalog = [{ id: 'combo:x', strategy: 'fallback', lockRounds: 0, firstTokenTimeoutMs: 0 }];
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

const ok = async function* () {
  yield { type: 'text-delta', index: 0, text: 'ok' };
  yield { type: 'finish', reason: { kind: 'stop' } };
};

// 1) 撞 503 的候选：本轮照旧被尝试（它排第一），失败后**不进任何冷却表**，只记软降级。
{
  const nowRef = { t: 1_700_000_000_000 };
  const { adapter, calls } = makeAdapter({
    'a/m': async function* () { throw new LlmError('fake: 503', 'SERVER', { status: 503 }); },
    'b/m': ok,
  }, nowRef);

  const chunks = await drain(adapter.dispatch([target('a', 'm'), target('b', 'm')], { messages: [] }, 'combo:x'));
  assert.ok(chunks.some((c) => c.text === 'ok'), '应回落到 b 并成功');
  assert.deepEqual(calls, ['a/m', 'b/m']);

  // 关键：**不许**写进任何「剔除」语义的表
  assert.equal(adapter.failureMemory.size, 0, '临时故障不得进 failureMemory（那是剔除语义）');
  assert.equal(adapter.firstTokenCooldowns.size, 0, '503 不是首字超时，不进首字冷却');
  assert.equal(adapter.zeroOutputCooldowns.size, 0, '503 不是零输出，不进零输出冷却');
  // 但**要**记软降级
  assert.equal(adapter.transientDemotions.size, 1, '应记一条软降级');
  const until = adapter.transientDemotions.get('a\u0000m');
  assert.equal(until, nowRef.t + TRANSIENT_DEMOTION_TTL_MS, '降级窗口 = TTL');
}

// 2) ★ 核心行为：下一次派发时，降级过的候选**仍在候选里**，只是排到队尾。
//    改前的缺陷：503 一点记忆都没有 ⇒ 重试 5 次全撞同一个首位。
{
  const nowRef = { t: 1_700_000_000_000 };
  const order = [];
  const { adapter } = makeAdapter({
    'a/m': async function* () { order.push('a'); throw new LlmError('fake: 503', 'SERVER', { status: 503 }); },
    'b/m': async function* () { order.push('b'); yield { type: 'text-delta', index: 0, text: 'ok' }; yield { type: 'finish', reason: { kind: 'stop' } }; },
  }, nowRef);

  // 第一次：a 排第一 ⇒ 撞 503 ⇒ 记降级
  await drain(adapter.dispatch([target('a', 'm'), target('b', 'm')], { messages: [] }, 'combo:x'));
  assert.deepEqual(order, ['a', 'b'], '首次按原序');

  // 第二次：仍传同样的候选序（a 在前），但 a 已被降级 ⇒ 实际应**先试 b**
  order.length = 0;
  const chunks = await drain(adapter.dispatch([target('a', 'm'), target('b', 'm')], { messages: [] }, 'combo:x'));
  assert.deepEqual(order, ['b'], '降级后应直接由 b 服务，不再先撞 a');
  assert.ok(chunks.some((c) => c.text === 'ok'));
  // ⚠️ 关键：a **没有被剔除**，它只是排在 b 后面（本轮 b 成功了所以没轮到它）
  assert.equal(adapter.transientDemotions.size, 1, 'a 仍在降级表里（不是被删除/禁用）');
}

// 3) ★ 自动恢复：TTL 过后回到原序（用户要的「过五六分钟它又好了」）
{
  const nowRef = { t: 1_700_000_000_000 };
  const order = [];
  const { adapter } = makeAdapter({
    'a/m': async function* () { order.push('a'); yield { type: 'text-delta', index: 0, text: 'a-ok' }; yield { type: 'finish', reason: { kind: 'stop' } }; },
    'b/m': async function* () { order.push('b'); yield { type: 'text-delta', index: 0, text: 'b-ok' }; yield { type: 'finish', reason: { kind: 'stop' } }; },
  }, nowRef);

  // 手工写入一条降级（模拟上一轮撞了 503）
  adapter.transientDemotions.set('a\u0000m', nowRef.t + TRANSIENT_DEMOTION_TTL_MS);
  await drain(adapter.dispatch([target('a', 'm'), target('b', 'm')], { messages: [] }, 'combo:x'));
  assert.deepEqual(order, ['b'], '窗口内 a 排后面');

  // 时钟推过 TTL ⇒ a 恢复原序
  nowRef.t += TRANSIENT_DEMOTION_TTL_MS + 1;
  order.length = 0;
  await drain(adapter.dispatch([target('a', 'm'), target('b', 'm')], { messages: [] }, 'combo:x'));
  assert.deepEqual(order, ['a'], 'TTL 到期后应恢复原序（a 重新排第一）');
  assert.equal(adapter.transientDemotions.size, 0, '过期条目应被顺手清掉');
}

// 4) 全都降级时保持原序（整体上诉抖动，重排毫无意义且会让顺序不可预测）
{
  const nowRef = { t: 1_700_000_000_000 };
  const order = [];
  const { adapter } = makeAdapter({
    'a/m': async function* () { order.push('a'); yield { type: 'text-delta', index: 0, text: 'ok' }; yield { type: 'finish', reason: { kind: 'stop' } }; },
    'b/m': async function* () { order.push('b'); yield { type: 'text-delta', index: 0, text: 'ok' }; yield { type: 'finish', reason: { kind: 'stop' } }; },
  }, nowRef);
  adapter.transientDemotions.set('a\u0000m', nowRef.t + TRANSIENT_DEMOTION_TTL_MS);
  adapter.transientDemotions.set('b\u0000m', nowRef.t + TRANSIENT_DEMOTION_TTL_MS);
  await drain(adapter.dispatch([target('a', 'm'), target('b', 'm')], { messages: [] }, 'combo:x'));
  assert.deepEqual(order, ['a'], '全都降级时保持原序（a 仍第一）');
}

// 5) 额度/鉴权这类「不会自己好」的失败**不进**软降级表（它们有自己的冷却表）
{
  const nowRef = { t: 1_700_000_000_000 };
  const { adapter } = makeAdapter({
    'a/m': async function* () { throw new LlmError('fake: quota', 'QUOTA_EXCEEDED'); },
    'b/m': ok,
  }, nowRef);
  await drain(adapter.dispatch([target('a', 'm'), target('b', 'm')], { messages: [] }, 'combo:x'));
  assert.equal(adapter.transientDemotions.size, 0, '额度失败不进软降级（走 failureMemory）');
}

// 6) round-robin 策略下不重排（用户显式指定的轮转顺序不能被擅自改动）
{
  const nowRef = { t: 1_700_000_000_000 };
  const order = [];
  const adapter = new AggregateAdapter({ logger: { warn() {} } },
    { comboStore: { load: () => [] }, now: () => nowRef.t });
  adapter.catalog = [{ id: 'combo:rr', strategy: 'round-robin', stickyLimit: 1, firstTokenTimeoutMs: 0,
    models: [{ provider: 'a', model: 'm' }, { provider: 'b', model: 'm' }] }];
  adapter.ctx = {
    logger: { warn() {}, info() {}, error() {} },
    llm: { stream(request) {
      order.push(request.provider);
      return (async function* () { yield { type: 'text-delta', index: 0, text: 'ok' }; yield { type: 'finish', reason: { kind: 'stop' } }; })();
    } },
  };
  adapter.transientDemotions.set('a\u0000m', nowRef.t + TRANSIENT_DEMOTION_TTL_MS);
  await drain(adapter.dispatch([target('a', 'm'), target('b', 'm')], { messages: [] }, 'combo:rr'));
  assert.deepEqual(order, ['a'], 'round-robin 下不得因软降级而重排');
}

console.log('✓ transient-demotion：只排队尾不剔除 / 自动恢复 / 全降级保序 / 不抢冷却表的活 / round-robin 免疫');
