// 每条链路的「首字超时」：无首字就换下一候选；出首字后不再计时；0 关闭。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { normalizeCombos, normalizeFirstTokenTimeout } from '../../lib/combo-store.js';

const NOW = 1_700_000_000_000;
const target = (provider, realId) => ({ provider, realId, efforts: [] });
const drain = async (it) => { const out = []; for await (const c of it) out.push(c); return out; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function adapterWith(scripted, timeoutMs) {
  const calls = [];
  const adapter = new AggregateAdapter({ logger: { warn() {} } },
    { comboStore: { load: () => [] }, now: () => NOW });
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

// 配置默认 20 秒，0 关闭，合法值夹在 1–600 秒。
const [normalized] = normalizeCombos([{ id: 'combo:x', name: 'x', models: [{ provider: 'a', model: 'm' }] }]);
assert.equal(normalized.firstTokenTimeoutMs, 20_000);
assert.equal(normalizeCombos([{ id: 'combo:x', name: 'x', models: [{ provider: 'a', model: 'm' }], firstTokenTimeoutMs: 0 }])[0].firstTokenTimeoutMs, 0);
assert.equal(normalizeCombos([{ id: 'combo:x', name: 'x', models: [{ provider: 'a', model: 'm' }], firstTokenTimeoutMs: 999999 }])[0].firstTokenTimeoutMs, 600_000);

// 1) 首选永不返回、也不理会 AbortSignal ⇒ 仍须按时换下一家（race 兜底）。
{
  const { adapter, calls } = adapterWith({
    'a/m1': async function* () { await new Promise(() => {}); },
    'b/m2': async function* () { yield { type: 'text-delta', index: 0, text: 'ok' }; yield { type: 'finish', reason: { kind: 'stop' } }; },
  }, 30);
  const chunks = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.deepEqual(calls, ['a/m1', 'b/m2']);
  assert.ok(chunks.some((c) => c.type === 'text-delta' && c.text === 'ok'));
}

// 2) 首字在超时之前 ⇒ 不再计时，后续慢响应不会被切换。
{
  const { adapter, calls } = adapterWith({
    'a/m1': async function* () {
      yield { type: 'reasoning-delta', index: 0, text: 'thinking' };
      await sleep(60);
      yield { type: 'text-delta', index: 1, text: 'done' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
    'b/m2': async function* () { yield { type: 'text-delta', index: 0, text: 'wrong' }; },
  }, 30);
  const chunks = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.deepEqual(calls, ['a/m1'], '有首字后不能因为后续慢而切换');
  assert.ok(chunks.some((c) => c.text === 'done'));
}

// 3) 0 关闭 ⇒ 不因首字慢而切换。
{
  const { adapter, calls } = adapterWith({
    'a/m1': async function* () { await sleep(50); yield { type: 'text-delta', index: 0, text: 'slow' }; yield { type: 'finish', reason: { kind: 'stop' } }; },
    'b/m2': async function* () { yield { type: 'text-delta', index: 0, text: 'wrong' }; },
  }, 0);
  const chunks = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.deepEqual(calls, ['a/m1']);
  assert.ok(chunks.some((c) => c.text === 'slow'));
}

// 4) usage / block-start 不算首字；最后候选超时仍报明确 TIMEOUT。
{
  const { adapter, calls } = adapterWith({
    'a/m1': async function* () {
      yield { type: 'usage', inputTokens: 1, outputTokens: 0 };
      yield { type: 'block-start', index: 0, blockType: 'text' };
      await new Promise(() => {});
    },
  }, 30);
  await assert.rejects(drain(adapter.dispatch([target('a', 'm1')], { messages: [] }, 'combo:x')),
    (e) => e.code === 'TIMEOUT');
  assert.deepEqual(calls, ['a/m1']);
}

// 5) 超时切换前，旧候选的 block-start 不能泄漏给下游。
{
  const { adapter } = adapterWith({
    'a/m1': async function* () {
      yield { type: 'block-start', index: 0, blockType: 'tool-call' };
      await new Promise(() => {});
    },
    'b/m2': async function* () {
      yield { type: 'block-start', index: 0, blockType: 'text' };
      yield { type: 'text-delta', index: 0, text: 'safe' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  }, 30);
  const chunks = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  const starts = chunks.filter((c) => c.type === 'block-start');
  assert.equal(starts.length, 1);
  assert.equal(starts[0].blockType, 'text', '不能把旧候选的 tool-call 块类型带给新候选');
}

// 6) 调用方取消必须立即传播，不能等首字超时，也不能切换候选。
{
  const controller = new AbortController();
  const { adapter, calls } = adapterWith({
    'a/m1': async function* () { await new Promise(() => {}); },
    'b/m2': async function* () { yield { type: 'text-delta', index: 0, text: 'wrong' }; },
  }, 5000);
  const pending = drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [], signal: controller.signal }, 'combo:x'));
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(pending, (e) => e.name === 'AbortError' || e.code === 'ABORTED');
  assert.deepEqual(calls, ['a/m1'], '调用方取消后不能切换候选');
  assert.equal(adapter.firstTokenCooldowns.size, 0, '用户取消不是「这家慢」，不能记冷却');
}

// 7) 首字超时换走的候选要记进「目标级冷却」，下一轮不再首发它。
{
  const { adapter, calls } = adapterWith({
    'a/m1': async function* () { await new Promise(() => {}); },
    'b/m2': async function* () { yield { type: 'text-delta', index: 0, text: 'ok' }; yield { type: 'finish', reason: { kind: 'stop' } }; },
  }, 30);
  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.equal(adapter.firstTokenCooldowns.size, 1, '超时换走要记冷却');
  calls.length = 0;
  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.deepEqual(calls, ['b/m2'], '冷却期内不再首发它');
}

// 8) 出过首字再变慢 ⇒ 不记冷却（那是「慢」，不是「不开口」）。
{
  const { adapter } = adapterWith({
    'a/m1': async function* () {
      yield { type: 'text-delta', index: 0, text: 'first' };
      await sleep(80);
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  }, 30);
  await drain(adapter.dispatch([target('a', 'm1')], { messages: [] }, 'combo:x'));
  assert.equal(adapter.firstTokenCooldowns.size, 0);
}

// 9) 末位候选超时无处可切 ⇒ 不记冷却（否则下一轮整条链一个候选都没有）。
{
  const { adapter } = adapterWith({
    'b/m2': async function* () { await new Promise(() => {}); },
  }, 30);
  await assert.rejects(drain(adapter.dispatch([target('b', 'm2')], { messages: [] }, 'combo:x')),
    (e) => e.code === 'TIMEOUT');
  assert.equal(adapter.firstTokenCooldowns.size, 0, '末位无处可切，记冷却只会把「慢」翻成「不可用」');
}

// 10) 归一化：只有真正的 0 关闭；null / 负数 / 非数字回默认，不能变成 1 秒。
{
  assert.equal(normalizeFirstTokenTimeout(0), 0);
  assert.equal(normalizeFirstTokenTimeout('0'), 0, '字符串 "0" 也是关闭');
  assert.equal(normalizeFirstTokenTimeout(null), 20_000, 'null 是「没设」，不是关闭');
  assert.equal(normalizeFirstTokenTimeout(undefined), 20_000);
  assert.equal(normalizeFirstTokenTimeout(''), 20_000);
  assert.equal(normalizeFirstTokenTimeout('   '), 20_000, '空白串是「没设」，不是关闭');
  assert.equal(normalizeFirstTokenTimeout('abc'), 20_000);
  assert.equal(normalizeFirstTokenTimeout(-5), 20_000, '负秒非法，回默认');
  assert.equal(normalizeFirstTokenTimeout(200), 1000, '不足 1 秒夹到 1 秒');
  assert.equal(normalizeFirstTokenTimeout(999_999), 600_000, '上限 10 分钟');
}

console.log('first-token-timeout ✓');
