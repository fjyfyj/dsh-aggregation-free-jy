// 聚合层的「静默失败」用例：空回答、只有思考、只有工具调用。
// 运行：node tools/verify/empty-answer.mjs
//
// 守的是 2026-12-01 实测复现的缺陷：
//   上游回 `block-start → block-end(text:'') → finish{stop}`（一整轮合法但空的回答）时，
//   聚合层把它当成成功 —— `emitted` 被 `block-end` 置真、`openedBlocks` 非空，
//   两道守卫都放行 ⇒ 用户看到**一条空白回复**，而链路上后续候选一次都没试。
//   更糟的是该渠道还会被记进 `activeProviderByModel`、round-robin 下加 `stick`。
//
// 修法：在 finish 帧**被 yield 之前**判「正文/思考/工具调用全为空」，抛 EMPTY_RESPONSE，
// 并在 catch 里为它放行那两道守卫（WeakSet 标记），顺位换下一候选。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';

const target = (provider, realId) => ({ provider, realId, efforts: [] });
const drain = async (it) => { const out = []; for await (const c of it) out.push(c); return out; };

function adapterWith(scripted) {
  const calls = [];
  const adapter = new AggregateAdapter({ logger: { warn() {} } },
    { comboStore: { load: () => [] }, now: () => Date.now() });
  adapter.catalog = [{ id: 'combo:x', strategy: 'fallback' }];
  adapter.ctx = {
    logger: { warn() {}, info() {}, error() {} },
    llm: {
      stream(request) {
        calls.push(`${request.provider}/${request.model}`);
        const fn = scripted[`${request.provider}/${request.model}`];
        return (async function* () { yield* fn(); })();
      },
    },
  };
  return { adapter, calls };
}

const emptyShell = async function* () {
  yield { type: 'block-start', index: 0, blockType: 'text' };
  yield { type: 'block-end', index: 0, block: { type: 'text', text: '' } };
  yield { type: 'finish', reason: { kind: 'stop' } };
};
const goodAnswer = async function* () {
  yield { type: 'text-delta', index: 0, text: '正常回答' };
  yield { type: 'finish', reason: { kind: 'stop' } };
};

// ── 1) 空回答必须改道到下一候选 ─────────────────────────────────────────
{
  const { adapter, calls } = adapterWith({ 'a/m1': emptyShell, 'b/m2': goodAnswer });
  const out = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  const text = out.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
  assert.deepEqual(calls, ['a/m1', 'b/m2'], '空回答必须换到下一候选');
  assert.equal(text, '正常回答', '用户拿到的是真回答，不是空白');
  assert.equal(adapter.activeProviderByModel.get('combo:x'), 'b',
    '不能把空回答的渠道记成「实际选中」');
}

// ── 2) 空回答不能被记进冷却表（它既不是「越墙」也不是「慢」） ──────────
{
  const { adapter } = adapterWith({ 'a/m1': emptyShell, 'b/m2': goodAnswer });
  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.equal(adapter.zeroOutputCooldowns.size, 0, '空回答不写零输出冷却');
  assert.equal(adapter.firstTokenCooldowns.size, 0, '空回答不写首字冷却');
}

// ── 3) 末位候选空回答 ⇒ 如实抛错，不假装成功 ────────────────────────────
{
  const { adapter } = adapterWith({ 'a/m1': emptyShell });
  await assert.rejects(
    drain(adapter.dispatch([target('a', 'm1')], { messages: [] }, 'combo:x')),
    (e) => e.code === 'EMPTY_RESPONSE');
}

// ── 4) 只有思考没有正文 ⇒ 是正常形态，不能改道 ──────────────────────────
{
  const { adapter, calls } = adapterWith({
    'a/m1': async function* () {
      yield { type: 'reasoning-delta', index: 0, text: '想了很多' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
    'b/m2': goodAnswer,
  });
  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.deepEqual(calls, ['a/m1'], '只有思考是正常形态，换候选会丢掉思考');
}

// ── 5) 只有工具调用没有正文 ⇒ 正常完成，不能改道（换掉会丢工具调用） ──
{
  const { adapter, calls } = adapterWith({
    'a/m1': async function* () {
      yield { type: 'tool-call-delta', index: 0, callId: 'c1', name: 'read', argumentsDelta: '{}' };
      yield { type: 'finish', reason: { kind: 'tool-calls' } };
    },
    'b/m2': goodAnswer,
  });
  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.deepEqual(calls, ['a/m1'], '只有工具调用是正常完成，不能换候选');
}

// ── 6) 空回答后不能把空块泄漏给下游（block-start 已发过） ───────────────
{
  const { adapter } = adapterWith({ 'a/m1': emptyShell, 'b/m2': goodAnswer });
  const out = await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  // 旧候选的 block-start/block-end 会先透出（无法收回），但正文必须是新候选的。
  const text = out.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
  assert.equal(text, '正常回答');
  assert.ok(out.some((c) => c.type === 'finish' && c.reason.kind === 'stop'), '必须正常收尾');
}

console.log('empty-answer ✓');