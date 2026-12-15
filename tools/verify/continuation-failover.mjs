// 续写改道用例（用户 2026-12-01 要求：输出到一半断了，别中断任务，接着写）。
//
// 守五条：
//   1. 已吐正文后失败 ⇒ 下一候选**收到草稿**（assistant 历史 + 「接着写」指令）并续出正文；
//   2. 草稿内容必须真在 messages 里（不是空壳）；
//   3. 只吐过思考/工具块 ⇒ **不**续写（跨模型搬会被重复执行），照旧抛错；
//   4. 已是最后一个候选 ⇒ 照旧抛错（没地方续）；
//   5. 草稿超长时按**尾部**截断（越靠后越接近断点）。
// 运行：node tools/verify/continuation-failover.mjs
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';

const NOW = 1_700_000_000_000;

function makeAdapter(scripted, seen) {
    const calls = [];
    const adapter = new AggregateAdapter(
        { logger: { warn() {} } },
        { comboStore: { load: () => [] }, now: () => NOW },
    );
    adapter.ctx = {
        logger: { warn() {}, info() {}, error() {} },
        llm: {
            stream(request) {
                const key = `${request.provider}/${request.model}`;
                calls.push(key);
                /* ⚠️⚠️ **模拟宿主 `forAdapter` 的那两行**（真实故障，2026-12-08）。
                   宿主逐条扫 assistant 消息时写的是：
                   ```js
                   const source = message.source;
                   if (source.replayState === void 0) return message;   // 没有判空
                   ```
                   任何**没有 `source`** 的 assistant 消息一进 `ctx.llm.stream(...)`
                   就抛 `TypeError: Cannot read properties of undefined (reading 'replayState')`。
                   这条断言必须留在「建流」这一步 —— 那正是它真实抛出的位置。 */
                for (const message of request.messages ?? []) {
                    if (message?.role !== 'assistant') continue;
                    const source = message.source;
                    if (source.replayState === void 0) continue;
                }
                seen.push({ key, messages: request.messages });
                const chunks = scripted[key];
                return (async function* () {
                    for (const c of chunks) yield c;
                })();
            },
        },
    };
    return { adapter, calls };
}

const target = (provider, realId) => ({ provider, realId, efforts: [] });
const drain = async (it) => { const out = []; for await (const c of it) out.push(c); return out; };

const textThenBoom = (t) => [
    { type: 'text-delta', index: 0, text: t },
    { type: 'block-end', index: 0 },
];
const okTurn = (t) => [
    { type: 'text-delta', index: 0, text: t },
    { type: 'finish', reason: { kind: 'stop' } },
];

// 1+2) 首选吐了正文后失败 ⇒ 第二候选收到草稿并续写。
{
    const seen = [];
    const half = textThenBoom('前半段的答案。');
    const { adapter, calls } = makeAdapter({
        'a/m1': [...half, { type: 'finish', reason: { kind: 'error', failure: { message: 'upstream reset', code: 'TRANSPORT' } } }],
        'b/m2': okTurn('接着写完了。'),
    }, seen);
    const chunks = await drain(adapter.dispatch(
        [target('a', 'm1'), target('b', 'm2')],
        { messages: [{ role: 'user', content: '写一篇短文' }] },
        'combo:x',
    ));
    assert.deepEqual(calls, ['a/m1', 'b/m2'], '吐过正文后仍应尝试下一候选');
    const second = seen[1].messages;
    // ⚠️ 原消息只有 1 条 ⇒ 续写请求 = 原消息 + assistant 草稿 + user 指令 = 3 条。
    //    （前面第 5 条用 `messages: []`，所以那边是 2 条 —— 不是矛盾，是输入不同。）
    assert.equal(second.length, 3, '续写请求应为 原消息 + assistant 草稿 + user 指令');
    assert.equal(second[1].role, 'assistant');
    // 草稿用 OpenAI 兼容格式：content 是字符串（正文），reasoning_content 是独立字段。
    assert.equal(typeof second[1].content, 'string', '草稿正文必须是字符串');
    assert.equal(second[1].content, '前半段的答案。', '草稿正文必须是上一候选真正吐出的内容');
    assert.equal(second[2].role, 'user');
    assert.match(second[2].content, /接着|往下写/, '必须给新模型「接着写」的明确指令');
    /* ⚠️⚠️ 草稿**必须带 `source`**（真实故障，2026-12-08 用户报障：
       `aggregate: xlh（…）上游失败：Cannot read properties of undefined (reading 'replayState')`）。
       宿主 `forAdapter` 读 `message.source.replayState` 不判空 ⇒ 少了它就是 TypeError，
       而那个 TypeError 会被当成「本候选上游失败」，用户看到的文案还挂着渠道名。 */
    assert.ok(second[1].source, '草稿消息必须带 source —— 否则宿主 forAdapter 一读就抛 TypeError');
    assert.equal(second[1].source.kind, 'model', 'source.kind 必须是 model（宿主据此判断要不要剥重放状态）');
    assert.equal(second[1].source.replayState, undefined,
        '草稿不带 replayState —— 「有模型来源、但无可重放状态」正是如实回答');
    assert.notEqual(second[1].source.provider, 'b',
        '草稿的 source.provider 不得填成本轮真实候选（那会让宿主以为这条历史是本渠道产出的）');
    const allText = chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
    assert.ok(allText.includes('前半段的答案。'), '用户应能同时看到前后两段');
    assert.ok(allText.includes('接着写完了。'), '续写内容必须到用户手上');
}

// 3) 只吐过工具块 ⇒ 不续写，照旧抛错。
{
    const seen = [];
    const { adapter, calls } = makeAdapter({
        'a/m1': [
            { type: 'block-start', index: 0, blockType: 'tool-call' },
            { type: 'finish', reason: { kind: 'error', failure: { message: 'down', code: 'TRANSPORT' } } },
        ],
        'b/m2': okTurn('不该出现'),
    }, seen);
    await assert.rejects(
        drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x')),
        (e) => { assert.equal(e.code ?? e.reason, e.code ?? e.reason); return true; },
    );
    assert.deepEqual(calls, ['a/m1'], '开过工具块时绝不切换（避免重复执行）');
}

// 4) 已是最后一个候选 ⇒ 抛错，不做无意义的续写。
{
    const seen = [];
    const { adapter, calls } = makeAdapter({
        'a/m1': [...textThenBoom('半截'), { type: 'finish', reason: { kind: 'error', failure: { message: 'down', code: 'TRANSPORT' } } }],
    }, seen);
    await assert.rejects(
        drain(adapter.dispatch([target('a', 'm1')], { messages: [] }, 'combo:x')),
    );
    assert.deepEqual(calls, ['a/m1']);
}

// 5) 草稿超长 ⇒ 保留尾部（越靠后越接近断点）。
{
    const seen = [];
    const long = 'A'.repeat(59_990) + 'TAILMARK';
    const { adapter } = makeAdapter({
        'a/m1': [...textThenBoom(long), { type: 'finish', reason: { kind: 'error', failure: { message: 'down', code: 'TRANSPORT' } } }],
        'b/m2': okTurn('续'),
    }, seen);
    await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
    // ⚠️ 草稿是 messages[1]（assistant），messages[2] 才是那条「接着写」指令。
    // ⚠️ 本用例输入 `messages: []` ⇒ 草稿落在下标 0，指令在下标 1。
    // 草稿用 OpenAI 兼容格式：content 是字符串。
    const draftText = seen[1].messages[0].content;
    assert.equal(typeof draftText, 'string');
    assert.match(draftText, /TAILMARK$/, '超长草稿必须保留贴近断点的尾部');
    assert.ok(draftText.length <= 60_000, '草稿不得超过上限');
}

// 6) 思考块（reasoning-delta）必须被收进草稿，跨渠道搬运。
{
    const seen = [];
    const reasoningTurn = [
        { type: 'reasoning-delta', index: 0, text: '用户在问鲸鱼，我应该介绍它们的特征。' },
        { type: 'text-delta', index: 1, text: '鲸鱼是' },
        { type: 'block-end', index: 1 },
        { type: 'finish', reason: { kind: 'error', failure: { message: 'down', code: 'TRANSPORT' } } },
    ];
    const { adapter } = makeAdapter({
        'a/m1': reasoningTurn,
        'b/m2': okTurn('海洋中的大型哺乳动物。'),
    }, seen);
    await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
    // 草稿用 OpenAI 兼容格式：content 是字符串（正文），reasoning_content 是独立字段（思考）。
    const draftMsg = seen[1].messages[0];
    assert.equal(typeof draftMsg.content, 'string');
    assert.equal(draftMsg.content, '鲸鱼是');
    assert.equal(draftMsg.reasoning_content, '用户在问鲸鱼，我应该介绍它们的特征。', '思考内容必须放在 reasoning_content 字段');
}

// 7) 只有思考、没有正文 ⇒ 也应续写（思考本身就是有价值的中间产物）。
{
    const seen = [];
    const onlyReasoning = [
        { type: 'reasoning-delta', index: 0, text: '让我想想怎么回答。' },
        { type: 'finish', reason: { kind: 'error', failure: { message: 'down', code: 'TRANSPORT' } } },
    ];
    const { adapter, calls } = makeAdapter({
        'a/m1': onlyReasoning,
        'b/m2': okTurn('答案是42。'),
    }, seen);
    await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
    assert.deepEqual(calls, ['a/m1', 'b/m2'], '只有思考没有正文也应续写');
    // 草稿用 OpenAI 兼容格式：只有思考、没有正文时 content 为空字符串，reasoning_content 有值。
    const draftMsg = seen[1].messages[0];
    assert.equal(draftMsg.content, '');
    assert.equal(draftMsg.reasoning_content, '让我想想怎么回答。');
}

// 8) 开过 tool-call 块 ⇒ 不续写（工具调用跨模型搬会被重复执行）。
{
    const seen = [];
    const withToolCall = [
        { type: 'text-delta', index: 0, text: '让我查一下。' },
        { type: 'block-start', index: 1, blockType: 'tool-call' },
        { type: 'tool-call-delta', index: 1, id: 'call-1', name: 'search', argumentsDelta: '{"q":"whale"}' },
        { type: 'finish', reason: { kind: 'error', failure: { message: 'down', code: 'TRANSPORT' } } },
    ];
    const { adapter, calls } = makeAdapter({
        'a/m1': withToolCall,
        'b/m2': okTurn('不该出现'),
    }, seen);
    await assert.rejects(
        drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x')),
    );
    assert.deepEqual(calls, ['a/m1'], '开过工具调用块时绝不切换');
}

console.log('continuation-failover ✓');
