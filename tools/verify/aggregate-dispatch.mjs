// 聚合渠道的派发用例：直接驱动真实的 AggregateAdapter.dispatch，不经 ctx.llm 运行时。
// 运行：node tools/verify/aggregate-dispatch.mjs（需能解析 @deepseek-ai/dsh-llm，故在隔离根下跑）
//
// 守的是 2026-11-26 的真实故障：dispatch 的生成器函数体里把适配器写成了 `this`
//（生成器是普通 `async function*`，`this` 不是适配器）⇒ 每次请求都抛
// `Cannot read properties of undefined (reading 'options')`，七条候选一条都没发出去。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { LlmError } from '@deepseek-ai/dsh-llm';

/** 最小 ctx：只记录「哪个候选被真正调用了」。 */
function makeContext(sink, behaviour = {}) {
    const calls = [];
    const ctx = {
        logger: { warn() {}, info() {}, error() {} },
        llm: {
            stream(request) {
                calls.push(`${request.provider}/${request.model}`);
                sink.push(`${request.provider}`);
                return (async function* () {
                    if (behaviour.fail?.includes(request.provider)) {
                        // ⚠️ 真实的 ctx.llm.stream 把适配器异常**归一化成终止帧**而不是抛出
                        //    （dsh-llm `adapterStream`：`yield adapterFailureChunk(...)`）。
                        //    聚合只认帧 ⇒ 替身也必须产帧，否则走不进「失败记忆」那段。
                        const error = new LlmError(`upstream ${request.provider} down`, behaviour.code ?? 'QUOTA_EXCEEDED');
                        yield { type: 'finish', reason: { kind: 'error', failure: { message: error.message, code: 'QUOTA_EXCEEDED' } } };
                        return;
                    }
                    yield { type: 'text-delta', index: 0, text: `from ${request.provider}` };
                    yield { type: 'finish', reason: { kind: 'stop' } };
                })();
            },
        },
    };
    return { ctx, calls };
}

const adapter = new AggregateAdapter(
    { logger: { warn() {} } },
    { comboStore: { load: () => [] }, now: () => 1_700_000_000_000 },
);
const target = (provider, realId) => ({ provider, realId, efforts: [] });

// 1) 首选成功：只调第一个候选，正文原样透出。
{
    const sink = [];
    const { ctx, calls } = makeContext(sink);
    adapter.ctx = ctx;
    const chunks = [];
    for await (const chunk of adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:x')) {
        chunks.push(chunk);
    }
    assert.deepEqual(calls, ['a/m1'], '首选成功时不应再碰第二个候选');
    assert.ok(chunks.some((c) => c.type === 'text-delta' && c.text === 'from a'), '正文应原样透出');
    assert.ok(chunks.at(-1).type === 'finish' && chunks.at(-1).reason.kind === 'stop');
}

// 2) 首选失败：切到下一个候选，并把失败记进适配器的 failureMemory。
{
    const sink = [];
    const { ctx, calls } = makeContext(sink, { fail: ['a'] });
    adapter.ctx = ctx;
    adapter.failureMemory = new Map();
    const chunks = [];
    for await (const chunk of adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:x')) {
        chunks.push(chunk);
    }
    assert.deepEqual(calls, ['a/m1', 'b/m2'], '首选失败应切到下一个候选');
    assert.ok(chunks.some((c) => c.type === 'text-delta' && c.text === 'from b'));
    assert.ok(adapter.failureMemory.size > 0, '失败应记进 failureMemory（之前写错了 this，记到了 undefined 上）');
}

// 3) 全部失败：抛出带业务码的 LlmError（不是 native TypeError，更不能是 reading 'options'）。
{
    const sink = [];
    const { ctx } = makeContext(sink, { fail: ['a', 'b'] });
    adapter.ctx = ctx;
    let thrown;
    try {
        for await (const _chunk of adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:x')) {
            // 全败时不产出正文
        }
    }
    catch (error) {
        thrown = error;
    }
    assert.ok(thrown !== undefined, '全部候选失败时应报错，而不是静默结束');
    assert.equal(thrown.code, 'QUOTA_EXCEEDED', `应保留上游业务码，实际 ${thrown.code}`);
    assert.match(String(thrown.message), /上游失败/);
    assert.doesNotMatch(String(thrown.message), /reading 'options'/, '不得再出现 this 丢失的错误');
}

console.log('PASS 聚合派发：首选成功 / 失败切换并记失败记忆 / 全败报错且保留业务码');
