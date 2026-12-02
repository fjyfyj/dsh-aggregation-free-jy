// 肖恩账号轮换用例。
// 运行：node tools/verify/toter-rotation.mjs（需在隔离根下跑，要解析 @deepseek-ai/dsh-llm）
//
// 守的是 2026-12-02 用户报障：
//   「它好像一直都定在一个账号来使用模型了，它没有轮换到其他账号来使用模型」
//   「他一直给我报没额度了，但是实际上是有一个号没额度而已，其他的号都有额度」
//
// 根因：`stream()` 每轮都从 `slots[0]` 开始试，而 slots 就是账号池的手动顺序
// ⇒ 第一个号没坏就永远是它，另外三个号每天领的额度用不完就作废。
//
// 本用例锁三件事：
//   1) 成功一次后，下一轮**从它的下一个**开始（环形）；
//   2) 游标里的号本轮不在列表（删了/停用/该模型限流）⇒ 退回原序，不报错；
//   3) 重排只改顺序、不改集合（漏一个号比多试一个号严重得多）。
import assert from 'node:assert/strict';
import { ToterAdapter } from '../../lib/toter-adapter.js';
import { TOTER } from '../../lib/toter-product.js';

/** 只测轮换原语，不需要真网络：直接构造适配器。 */
function makeAdapter() {
    return new ToterAdapter({
        slots: async () => [],
        accountPool: undefined,
        product: TOTER,
    });
}

const slot = (id) => ({ id, credential: { apiKey: 'k', apiBaseUrl: 'https://x' } });

// ── 1) 环形推进：成功一次 ⇒ 下次从下一个开始 ──────────────────────────────
{
    const adapter = makeAdapter();
    const slots = [slot('a'), slot('b'), slot('c'), slot('d')];

    // 首轮没有游标 ⇒ 原序
    assert.deepEqual(adapter.rotateSlots(slots).map((s) => s.id), ['a', 'b', 'c', 'd'],
        '没有游标时保持原序');

    // a 成功后，下一轮从 b 开始
    adapter.noteSlotSucceeded(slot('a'));
    assert.deepEqual(adapter.rotateSlots(slots).map((s) => s.id), ['b', 'c', 'd', 'a'],
        'a 成功后下一轮应从 b 开始');

    // b 成功后，从 c 开始
    adapter.noteSlotSucceeded(slot('b'));
    assert.deepEqual(adapter.rotateSlots(slots).map((s) => s.id), ['c', 'd', 'a', 'b'],
        'b 成功后下一轮应从 c 开始');

    // d 成功后回绕到 a
    adapter.noteSlotSucceeded(slot('d'));
    assert.deepEqual(adapter.rotateSlots(slots).map((s) => s.id), ['a', 'b', 'c', 'd'],
        'd 成功后应回绕到 a');
}

// ── 2) 游标里的号本轮不在列表 ⇒ 退回原序，不报错 ─────────────────────────
{
    const adapter = makeAdapter();
    adapter.noteSlotSucceeded(slot('gone'));
    const slots = [slot('a'), slot('b')];
    assert.deepEqual(adapter.rotateSlots(slots).map((s) => s.id), ['a', 'b'],
        '游标账号已消失时应退回原序');
    // 脏游标必须被清掉，否则下一轮又白算一次
    assert.equal(adapter.rotationCursor.get('toter'), undefined, '失效游标应被清除');
}

// ── 3) 只改顺序、不改集合 ────────────────────────────────────────────────
{
    const adapter = makeAdapter();
    const slots = [slot('a'), slot('b'), slot('c')];
    adapter.noteSlotSucceeded(slot('b'));
    const out = adapter.rotateSlots(slots);
    assert.equal(out.length, slots.length, '长度不变');
    assert.deepEqual([...out].map((s) => s.id).sort(), ['a', 'b', 'c'], '集合不变');
    assert.equal(slots[0].id, 'a', '不得原地修改入参');
}

// ── 4) 单账号 ⇒ 原样返回（重排没有意义） ──────────────────────────────────
{
    const adapter = makeAdapter();
    adapter.noteSlotSucceeded(slot('solo'));
    const slots = [slot('solo')];
    assert.deepEqual(adapter.rotateSlots(slots).map((s) => s.id), ['solo'], '单账号保持原样');
}

console.log('toter-rotation ✓ 环形推进 / 失效游标退回 / 集合不变 / 单账号原样');