// 真测能力的并发与进度用例。运行：node tools/verify/capability-probe.mjs
import assert from 'node:assert/strict';
import { createCapabilityProbe } from '../../lib/capability-probe.js';

/** 记录每次真实「发请求」的时刻与归属，用来还原并发形态。 */
function harness() {
  const events = [];
  const activeByKey = new Map();
  const peak = { value: 0 };
  const stream = async function* (options) {
    const key = `${options.provider}/${options.model}`;
    const slot = options.messages[0].content[0].type === 'image' ? 'image' : 'reasoning';
    const id = `${key}#${slot}`;
    const running = (activeByKey.get(options.provider) ?? 0) + 1;
    activeByKey.set(options.provider, running);
    peak.value = Math.max(peak.value, running);
    events.push({ at: 'start', id, provider: options.provider });
    await new Promise((resolve) => setTimeout(resolve, 15));
    events.push({ at: 'end', id, provider: options.provider });
    activeByKey.set(options.provider, running - 1);
    if (options.messages[0].content[0].type === 'image') {
      yield { type: 'text-delta', index: 0, text: 'red' };
    } else {
      yield { type: 'reasoning-delta', index: 0, text: 'thinking' };
      yield { type: 'text-delta', index: 1, text: '391' };
    }
  };
  return {
    events,
    peak,
    context: { get: () => ({ saveImage: async () => ({ attachmentId: 'sha256:test' }) }), llm: { stream } },
  };
}

const route = [
  { provider: 'qodercn', model: 'dfmodel' },
  { provider: 'trae', model: 'flash' },
  { provider: 'loomy', model: 'v4' },
  { provider: 'qodercn', model: 'second' },
];

// 1) 同一渠道的两个模型不得同时发请求（qoder 并发=1 的闸门）；不同渠道应并行。
{
  const h = harness();
  const progress = [];
  const probe = createCapabilityProbe(h.context, null);
  const rows = await probe.probe(route, { force: true, onProgress: (row) => progress.push(row) });
  assert.equal(rows.length, 4);
  assert.equal(progress.length, 4);
  const perProvider = new Map();
  for (const event of h.events) {
    const n = (perProvider.get(event.provider) ?? 0) + (event.at === 'start' ? 1 : -1);
    perProvider.set(event.provider, n);
    assert.ok(n >= 0, `${event.provider} 的发请求/收请求不成对`);
    assert.ok(n <= 1, `${event.provider} 同一时刻有 ${n} 个请求在跑，会撞并发闸门`);
  }
  // 同一模型的两发必须先后：识图先结束，思考才开始。
  const firstImageEnd = h.events.findIndex((event) => event.id === 'qodercn/dfmodel#image' && event.at === 'end');
  const firstReasoningStart = h.events.findIndex((event) => event.id === 'qodercn/dfmodel#reasoning' && event.at === 'start');
  assert.ok(firstImageEnd >= 0 && firstReasoningStart >= 0);
  assert.ok(firstImageEnd < firstReasoningStart, '同模型两发必须串行');
  // 不同渠道并行：整体不是 8 发 × 15ms 的串行耗时。
  const started = Date.now();
  await probe.probe(route.map((item) => ({ ...item, model: `${item.model}-x` })), { force: true });
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 8 * 15 * 0.8, `并行后耗时 ${elapsed}ms，仍像串行`);
  // 进度逐条到达，且每条都带完整结论。
  for (const row of progress) {
    assert.equal(row.image.status, true);
    assert.equal(row.reasoning.status, true);
  }
}

// 2) 链路里重复的模型只测一次。
{
  const h = harness();
  const probe = createCapabilityProbe(h.context, null);
  const rows = await probe.probe([{ provider: 'a', model: 'm' }, { provider: 'a', model: 'm' }, { provider: 'a', model: 'm' }], { force: true });
  assert.equal(rows.length, 1);
  assert.equal(h.events.filter((event) => event.at === 'start').length, 2);
}

// 3) 单个模型失败（抛错）不拖垮整批，结论照常逐条回传。
{
  const progress = [];
  const context = {
    get: () => ({ saveImage: async () => ({ attachmentId: 'sha256:test' }) }),
    llm: {
      stream: async function* (options) {
        if (options.provider === 'bad') throw new Error('upstream 500');
        yield { type: 'text-delta', index: 0, text: 'red' };
      },
    },
  };
  const rows = await createCapabilityProbe(context, null).probe(
    [{ provider: 'bad', model: 'x' }, { provider: 'good', model: 'y' }],
    { force: true, onProgress: (row) => progress.push(row) },
  );
  assert.equal(rows.length, 2);
  assert.equal(rows.find((row) => row.provider === 'bad').image.status, null);
  assert.match(rows.find((row) => row.provider === 'bad').image.detail, /upstream 500/);
  assert.equal(rows.find((row) => row.provider === 'good').image.status, true);
  assert.equal(progress.length, 2);
}

console.log('PASS 真测能力：同渠道串行 / 不同渠道并行 / 同模型两发先后 / 去重 / 进度逐条 / 单点失败不拖垮');
