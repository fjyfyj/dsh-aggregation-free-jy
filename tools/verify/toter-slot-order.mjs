// 肖恩账号调度用例：**从第一个号开始，报错才换下一个**。
// 运行：node tools/verify/toter-slot-order.mjs（需在隔离根下跑）
//
// 用户 2026-12-03 明确要求（原话）：
//   「先用默认排序的第一个账号，一般默认排序第一个账号是按到期来算的，
//    然后用到那个账号报错之后，就换到下一个账号。
//    而不是说每用一个账号就换一遍，降缓存命中率怎么办？速度怎么办？」
//
// ⚠️ 本用例守的是**两件事同时成立**：
//   1) 正常轮次**不得**每请求换号（否则每轮换上游主机，prompt 缓存白扔、首字变慢）；
//   2) 但**失败必须换号**（否则某个号额度尽了就整条链路卡死 —— 那正是用户
//      2026-12-02 报障的「一直锁在那个号，还报所有账号都没额度」）。
//
// 曾经写成过「成功一次就轮到下一个」（1.7.58 的首版），被用户当场否掉 ——
// 那条实现就是本用例第 1 段要防的形态。
import assert from 'node:assert/strict';
import { ToterAdapter } from '../../lib/toter-adapter.js';
import { TOTER } from '../../lib/toter-product.js';

/**
 * 造一个可编程的适配器：`slots` 返回固定账号表，`fetch` 由用例控制。
 * 只测「选号顺序」这件事，不碰真实网络。
 */
function makeAdapter(slotIds, handler) {
    const calls = [];
    const adapter = new ToterAdapter({
        slots: async () => slotIds.map((id) => ({
            id,
            credential: { apiKey: `key-${id}`, apiBaseUrl: `https://${id}.example` },
        })),
        accountPool: undefined,
        product: TOTER,
    });
    return { adapter, calls };
}

/**
 * 替换**全局** `fetch`（适配器直接调它，没有注入点）。
 * ⚠️ 必须还原：本文件里多个用例串联跑，漏还原会让后一个用例拿到前一个的桩。
 */
async function withFetch(handler, run) {
    const original = globalThis.fetch;
    globalThis.fetch = async (url, init) => handler(url, init);
    try {
        return await run();
    }
    finally {
        globalThis.fetch = original;
    }
}

/** 造一段最简 SSE 200 响应。 */
function sseOk(text) {
    const body = [
        `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
        'data: [DONE]\n\n',
    ].join('');
    return new Response(body, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
    });
}

/** 把 stream 抽干（只为触发逻辑，不关心内容）。 */
async function drain(adapter) {
    const out = [];
    for await (const chunk of adapter.stream({ model: 'm', messages: [{ role: 'user', content: 'hi' }] })) {
        out.push(chunk);
    }
    return out;
}

// ── 1) 正常轮次：每次都从**第一个号**开始，不得跳号 ─────────────────────
{
    const { adapter, calls } = makeAdapter(['a', 'b', 'c']);
    await withFetch((url) => {
        calls.push(/https:\/\/([^.]+)\.example/.exec(url)?.[1] ?? '?');
        return sseOk('好');
    }, async () => {
        await drain(adapter);
        await drain(adapter);
        await drain(adapter);
    });
    assert.deepEqual(calls, ['a', 'a', 'a'],
        '连续三轮都必须用第一个号（每请求换号会毁掉 prompt 缓存命中率与速度）');
}

// ── 2) 第一个号报错 ⇒ 换下一个；成功后**下一轮仍从第一个号**开始 ────────
{
    const { adapter, calls } = makeAdapter(['a', 'b', 'c']);
    const onlyA = (url) => {
        const id = /https:\/\/([^.]+)\.example/.exec(url)?.[1] ?? '?';
        calls.push(id);
        return id === 'a' ? new Response('quota', { status: 402 }) : sseOk('好');
    };
    await withFetch(onlyA, () => drain(adapter));
    assert.deepEqual(calls, ['a', 'b'], 'a 报 402 必须换到 b');

    calls.length = 0;
    await withFetch(onlyA, () => drain(adapter));
    // ⚠️ 第二轮**仍从 a 开始**：不做「上次成功就轮到下一个」的粘滞 ——
    //    那是用户否掉的形态。a 若还坏就再换，这是刻意接受的代价。
    assert.deepEqual(calls, ['a', 'b'], '下一轮仍从第一个号开始（不记忆上次成功）');
}

// ── 3) 第一个号「没响应/传输失败」⇒ 也要换下一个 ───────────────────────
{
    const { adapter, calls } = makeAdapter(['a', 'b']);
    await withFetch((url) => {
        const id = /https:\/\/([^.]+)\.example/.exec(url)?.[1] ?? '?';
        calls.push(id);
        if (id === 'a') throw new TypeError('fetch failed');
        return sseOk('好');
    }, () => drain(adapter));
    assert.deepEqual(calls, ['a', 'b'], '传输失败必须换下一个号，不能整条链路失败');
}

// ── 4) 额度广告（200 + 开卡文案）⇒ 也要换号 ─────────────────────────────
{
    const AD = '🔔 「m」标价 200 额度/次，你的可用额度已于当前到期，不够扣一次；'
        + '每日签到领额度；免登录直充原密钥购买请到 https://go.toter.me/q/x';
    const { adapter, calls } = makeAdapter(['a', 'b']);
    const chunks = await withFetch((url) => {
        const id = /https:\/\/([^.]+)\.example/.exec(url)?.[1] ?? '?';
        calls.push(id);
        return id === 'a' ? sseOk(AD) : sseOk('正常回答');
    }, () => drain(adapter));
    assert.deepEqual(calls, ['a', 'b'], '额度广告必须被判成额度尽并换号');
    const text = chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
    assert.ok(!text.includes('标价'), '广告文案绝不能透给用户');
    assert.equal(text, '正常回答', '应透出第二个号的正常回答');
}

// ── 5) 全员都坏 ⇒ 报错要能核对（试过几个 / 共几个） ────────────────────
{
    const { adapter, calls } = makeAdapter(['a', 'b']);
    await assert.rejects(withFetch((url) => {
        calls.push(/https:\/\/([^.]+)\.example/.exec(url)?.[1] ?? '?');
        return new Response('quota', { status: 402 });
    }, () => drain(adapter)), (error) => {
        const msg = String(error.message);
        assert.match(msg, /所有账号均不可用/, '必须保留「所有账号」四字（聚合层靠它记渠道冷却）');
        assert.match(msg, /试过 2 个/, '必须说出试过几个');
        assert.match(msg, /候选账号共 2 个/, '必须说出候选账号几个');
        // 用户 2026-12-04 报障：全员失败时文案写「可用账号共 5 个」自相矛盾。
        assert.match(msg, /可用 0 个/, '全员失败时必须说清「可用 0 个」');
        return true;
    });
    assert.deepEqual(calls, ['a', 'b'], '应把每个号都试过');
}

console.log('toter-slot-order ✓ 默认从第一个号 / 报错才换 / 传输失败换 / 广告换 / 全坏可核对');