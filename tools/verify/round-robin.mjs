// 路由链路 round-robin 轮转用例。
// 运行：node tools/verify/round-robin.mjs（需能解析 @deepseek-ai/dsh-llm，故在隔离根下跑）
//
// 守的是 2026-11-30 巡查发现：`strategy` / `stickyLimit` 此前只存进 combo 配置与指纹，
// `dispatch` 从未读取 ⇒ 用户设置的轮转策略实际不生效。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { LlmError } from '@deepseek-ai/dsh-llm';

function makeContext(calls) {
    return {
        logger: { warn() {}, info() {}, error() {} },
        llm: {
            stream(request) {
                calls.push(`${request.provider}/${request.model}`);
                return (async function* () {
                    yield { type: 'text-delta', index: 0, text: `from ${request.provider}` };
                    yield { type: 'finish', reason: { kind: 'stop' } };
                })();
            },
        },
    };
}

const combo = { id: 'combo:test', name: 'test', models: [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }], strategy: 'round-robin', stickyLimit: 2 };

// ---- 1) round-robin + stickyLimit=2：同一候选连续成功 2 次后才轮转 ----
{
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [combo] }, now: () => 1_700_000_000_000 },
    );
    adapter.catalog = [combo];
    const calls = [];
    adapter.ctx = makeContext(calls);

    // 请求 1：首次 ⇒ 用候选 a
    for await (const _ of adapter.dispatch([{ provider: 'a', realId: 'm1' }, { provider: 'b', realId: 'm2' }], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:test')) { }
    assert.equal(calls[0], 'a/m1', '首次应从候选 a 开始');

    // 请求 2：stick=1 < stickyLimit=2 ⇒ 仍用 a
    for await (const _ of adapter.dispatch([{ provider: 'a', realId: 'm1' }, { provider: 'b', realId: 'm2' }], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:test')) { }
    assert.equal(calls[1], 'a/m1', 'stick=1 < stickyLimit=2，仍应粘在 a');

    // 请求 3：stick=2 >= stickyLimit=2 ⇒ 轮转到 b
    for await (const _ of adapter.dispatch([{ provider: 'a', realId: 'm1' }, { provider: 'b', realId: 'm2' }], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:test')) { }
    assert.equal(calls[2], 'b/m2', 'stick 达到 stickyLimit，应轮转到 b');
}

// ---- 2) fallback 策略：不读不写 rotationState，行为与改前一致 ----
{
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [{ id: 'combo:fb', name: 'fb', models: [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }], strategy: 'fallback', stickyLimit: 1 }] }, now: () => 1_700_000_000_000 },
    );
    adapter.catalog = [{ id: 'combo:fb', name: 'fb', models: [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }], strategy: 'fallback', stickyLimit: 1 }];
    const calls = [];
    adapter.ctx = makeContext(calls);

    // 两次请求都应从 a 开始（fallback 不轮转）
    for await (const _ of adapter.dispatch([{ provider: 'a', realId: 'm1' }, { provider: 'b', realId: 'm2' }], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:fb')) { }
    for await (const _ of adapter.dispatch([{ provider: 'a', realId: 'm1' }, { provider: 'b', realId: 'm2' }], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:fb')) { }
    assert.equal(calls[0], 'a/m1');
    assert.equal(calls[1], 'a/m1', 'fallback 策略不轮转，两次都应从 a 开始');
    assert.equal(adapter.rotationState.size, 0, 'fallback 策略不应写 rotationState');
}

// ---- 3) round-robin 单候选：不轮转（没有下一个）----
{
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [{ id: 'combo:one', name: 'one', models: [{ provider: 'a', model: 'm1' }], strategy: 'round-robin', stickyLimit: 1 }] }, now: () => 1_700_000_000_000 },
    );
    adapter.catalog = [{ id: 'combo:one', name: 'one', models: [{ provider: 'a', model: 'm1' }], strategy: 'round-robin', stickyLimit: 1 }];
    const calls = [];
    adapter.ctx = makeContext(calls);
    for await (const _ of adapter.dispatch([{ provider: 'a', realId: 'm1' }], { messages: [{ role: 'user', content: 'hi' }] }, 'combo:one')) { }
    assert.equal(calls[0], 'a/m1', '单候选不轮转');
}

console.log('PASS 轮转：round-robin 按 stickyLimit 轮转 / fallback 不轮转 / 单候选不轮转');