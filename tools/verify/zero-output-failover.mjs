// 零输出改道用例（用户 2026-11-30 报障的真实形态）。
//
// 上游是推理型模型时，思考与正文**共用** max_tokens。预算不足 ⇒ 上游回
// `finish_reason=length` + 正文零字，适配器映射成 `max-tokens` 终止帧。
// 改前：这个帧既不抛错（catch 里的失败切换永不触发），又被 isVisibleContent 算作
// 「已产出」⇒ 置 emitted 并 yield 出去、生成器 return ⇒ 顺位候选一次都没试，
// 用户只看到一条空回复。
//
// 守四条：
//   1. 首选「收下请求却零输出」⇒ 必须**换到下一个候选**并把完整答案给用户；
//   2. `max-tokens` + **有正文** = 答到半截 ⇒ **不得**切换（换目标会丢内容）；
//   3. 撞过的目标进**目标级冷却**（zero-output-guard 的 10 分钟表）；
//   4. 冷却中的目标在候选序里被剔除（下一轮不再先撞它）。
// 运行：node tools/verify/zero-output-failover.mjs（需在隔离根下跑）
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { ZERO_OUTPUT_COOLDOWN_MS } from '../../lib/zero-output-guard.js';

const NOW = 1_700_000_000_000;

function makeContext(calls, scripted) {
    return {
        logger: { warn() {}, info() {}, error() {} },
        llm: {
            stream(request) {
                const key = `${request.provider}/${request.model}`;
                calls.push(key);
                const chunks = scripted[key] ?? [{ type: 'text-delta', index: 0, text: `ok ${key}` }, { type: 'finish', reason: { kind: 'stop' } }];
                return (async function* () {
                    for (const c of chunks) yield c;
                })();
            },
        },
    };
}

function makeAdapter(ctx, now = NOW) {
    const a = new AggregateAdapter(
        { logger: { warn() {} } },
        { comboStore: { load: () => [] }, now: () => now },
    );
    a.ctx = ctx;
    return a;
}

const target = (provider, realId) => ({ provider, realId, efforts: [] });
const drain = async (it) => { const out = []; for await (const c of it) out.push(c); return out; };

// 空轮：只有 usage + finish(length)，正文一个字符都没有。
const emptyTurn = [
    { type: 'usage', inputTokens: 35, outputTokens: 64 },
    { type: 'finish', reason: { kind: 'max-tokens' } },
];
// 答到半截：有正文，同样 max-tokens。
const halfTurn = [
    { type: 'text-delta', index: 0, text: '半截答案' },
    { type: 'finish', reason: { kind: 'max-tokens' } },
];

// 1) 首选空轮 ⇒ 必须改道到第二个候选，最终拿到完整答案。
{
    const calls = [];
    const ctx = makeContext(calls, { 'a/m1': emptyTurn });
    const adapter = makeAdapter(ctx);
    const chunks = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
    assert.deepEqual(calls, ['a/m1', 'b/m2'], '首选空轮后必须尝试第二个候选');
    const text = chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
    assert.equal(text, 'ok b/m2', '用户应拿到第二个候选的完整正文');
    assert.ok(chunks.at(-1).type === 'finish' && chunks.at(-1).reason.kind === 'stop');
    // 3) 撞过的目标必须进冷却表。
    const until = adapter.zeroOutputCooldowns.get('a\u0000m1');
    assert.equal(until, NOW + ZERO_OUTPUT_COOLDOWN_MS, '零输出目标应记 10 分钟目标级冷却');
}

// 2) `max-tokens` + 有正文 ⇒ 不得切换（丢内容比少重试严重）。
{
    const calls = [];
    const ctx = makeContext(calls, { 'a/m1': halfTurn });
    const adapter = makeAdapter(ctx);
    const chunks = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
    assert.deepEqual(calls, ['a/m1'], '答到半截时绝不切换候选');
    assert.ok(chunks.some((c) => c.type === 'text-delta' && c.text === '半截答案'));
    assert.equal(adapter.zeroOutputCooldowns.size, 0, '有正文的空轮不是零输出，不该记冷却');
}

// 4) 冷却中的目标在最终候选序里被剔除：`candidatesFor` 层面验证过滤函数。
{
    const adapter = makeAdapter(makeContext([]), NOW);
    adapter.zeroOutputCooldowns.set('a\u0000m1', NOW + 1000);
    const { isTargetCoolingDown } = await import('../../lib/zero-output-guard.js');
    assert.equal(isTargetCoolingDown(adapter.zeroOutputCooldowns, 'a', 'm1', NOW), true);
    assert.equal(isTargetCoolingDown(adapter.zeroOutputCooldowns, 'a', 'm1', NOW + 1000), false, '边界：到点即解除');
}

// 5) 全部候选都空轮 ⇒ 抛 EMPTY_RESPONSE 且说真话（不是「没有任何可用候选」）。
{
    const calls = [];
    const ctx = makeContext(calls, { 'a/m1': emptyTurn, 'b/m2': emptyTurn });
    const adapter = makeAdapter(ctx);
    await assert.rejects(
        drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x')),
        (error) => {
            assert.equal(error.code, 'EMPTY_RESPONSE', '零输出全挂时应报 EMPTY_RESPONSE');
            assert.match(String(error.message), /零输出/, '报错必须点明「零输出」而不是「没有可用候选」');
            return true;
        },
    );
    assert.deepEqual(calls, ['a/m1', 'b/m2'], '应把每个候选都试过');
}

console.log('zero-output-failover ✓');
