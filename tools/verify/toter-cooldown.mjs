// 肖恩「报错后冻结账号」用例。
// 运行：node tools/verify/toter-cooldown.mjs（需在隔离根下跑）
//
// 用户 2026-12-03 报障（原话）：
//   「它应该跟其他渠道一样，那个账号报错，换到下一个账号之后，应该会有冻结时间吧？」
//
// 实测确认：肖恩原本**一处** `updateModelRateLimit` 都没有（全仓 17 家有它），
// 后果是 —— 本轮虽然会换到下一个号，但**下一轮又从头开始**，因为没有任何
// 「这个号坏了」的事实被记下来 ⇒ 每轮都先撞一次那个坏号，白等一次往返，
// 界面上也永远看不到「限额重置」徽章。
//
// 本用例锁四件事：
//   1) quota（额度尽）⇒ 写到 **UTC+8 当日 24:00**（不是滑动 24h）；
//   2) rate（限流）⇒ 写到撞墙时刻 + 1 小时；
//   3) auth / server **不写**（认证失败是全池事故、5xx 是上游抖动，都不是这个号的错）；
//   4) 额度广告（200 + 开卡文案）这条**最容易漏**的路径也必须写。
import assert from 'node:assert/strict';
import {
    ToterAdapter,
    recordsToterRateLimit,
    toterCooldownResetAtMs,
} from '../../lib/toter-adapter.js';
import { TOTER } from '../../lib/toter-product.js';
import { nextUtc8DayStartMs } from '../../lib/model-queue.js';

/** 记录所有冻结写入的假账号池。 */
function makePool() {
    const writes = [];
    return {
        writes,
        async updateModelRateLimit(accountId, modelId, resetAtMs) {
            writes.push({ accountId, modelId, resetAtMs });
        },
    };
}

function makeAdapter(slotIds, pool) {
    return new ToterAdapter({
        slots: async () => slotIds.map((id) => ({
            id,
            credential: { apiKey: `key-${id}`, apiBaseUrl: `https://${id}.example` },
        })),
        accountPool: pool,
        product: TOTER,
    });
}

function sseOk(text) {
    const body = [
        `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
        'data: [DONE]\n\n',
    ].join('');
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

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

async function drain(adapter) {
    const out = [];
    for await (const chunk of adapter.stream({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: 'hi' }] })) {
        out.push(chunk);
    }
    return out;
}

const idOf = (url) => /https:\/\/([^.]+)\.example/.exec(url)?.[1] ?? '?';

// ── 1) 纯函数：哪些类别该写冻结 ─────────────────────────────────────────
{
    assert.equal(recordsToterRateLimit('quota'), true, '额度尽必须写');
    assert.equal(recordsToterRateLimit('rate'), true, '限流必须写');
    assert.equal(recordsToterRateLimit('auth'), false, '认证失败**不得**写（2026-10-06 全池冻结事故）');
    assert.equal(recordsToterRateLimit('server'), false, '5xx 不得写（上游抖动，不是这个号的错）');
    assert.equal(recordsToterRateLimit('other'), false);
}

// ── 2) 纯函数：冻结写到哪一刻 ───────────────────────────────────────────
{
    const NOW = Date.parse('2026-12-03T15:00:00+08:00');  // 下午 3 点
    assert.equal(toterCooldownResetAtMs('quota', NOW), nextUtc8DayStartMs(NOW),
        'quota 必须写到 UTC+8 当日 24:00（不是滑动 24 小时）');
    assert.equal(toterCooldownResetAtMs('rate', NOW), NOW + 3_600_000,
        'rate 必须写到 +1 小时');
}

// ── 3) 402 ⇒ 换号且给失败的号记冻结 ─────────────────────────────────────
{
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    const calls = [];
    await withFetch((url) => {
        const id = idOf(url);
        calls.push(id);
        return id === 'a' ? new Response('quota', { status: 402 }) : sseOk('好');
    }, () => drain(adapter));

    assert.deepEqual(calls, ['a', 'b'], '应换到 b');
    assert.equal(pool.writes.length, 1, '只应给失败的那个号写一次');
    assert.equal(pool.writes[0].accountId, 'a', '必须记在**刚失败**的 a 上，不是下一个号');
    assert.equal(pool.writes[0].modelId, 'deepseek-v4.1-flash', '必须按模型记账');
    assert.equal(pool.writes[0].resetAtMs, nextUtc8DayStartMs(),
        '402 是额度尽 ⇒ 写到当日 24:00');
}

// ── 4) 429 ⇒ 换号且写 +1 小时 ───────────────────────────────────────────
{
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    const before = Date.now();
    await withFetch((url) => {
        const id = idOf(url);
        return id === 'a' ? new Response('slow down', { status: 429 }) : sseOk('好');
    }, () => drain(adapter));

    assert.equal(pool.writes.length, 1);
    assert.equal(pool.writes[0].accountId, 'a');
    const delta = pool.writes[0].resetAtMs - before;
    assert.ok(delta >= 3_599_000 && delta <= 3_601_000,
        `429 应写 +1 小时（实测 ${Math.round(delta / 1000)} 秒）`);
}

// ── 5) 额度广告（200 + 开卡文案）⇒ 也必须记冻结（最易漏的一条） ─────────
{
    const AD = '🔔 「m」标价 200 额度/次，你的可用额度已于当前到期，不够扣一次；'
        + '每日签到领额度；免登录直充原密钥购买请到 https://go.toter.me/q/x';
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    const calls = [];
    const chunks = await withFetch((url) => {
        const id = idOf(url);
        calls.push(id);
        return id === 'a' ? sseOk(AD) : sseOk('正常回答');
    }, () => drain(adapter));

    assert.deepEqual(calls, ['a', 'b'], '额度广告必须被判成额度尽并换号');
    assert.equal(pool.writes.length, 1, '广告这条路径**也必须**写冻结');
    assert.equal(pool.writes[0].accountId, 'a');
    assert.equal(pool.writes[0].resetAtMs, nextUtc8DayStartMs());
    const text = chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
    assert.ok(!text.includes('标价'), '广告绝不能透给用户');
}

// ── 6) auth（401）⇒ 换号但**不写冻结** ──────────────────────────────────
{
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    await withFetch((url) => {
        const id = idOf(url);
        return id === 'a' ? new Response('unauthorized', { status: 401 }) : sseOk('好');
    }, () => drain(adapter));
    assert.equal(pool.writes.length, 0, '认证失败不得写冻结（会把一次授权故障放大成全池封禁）');
}

// ── 7) 池不可用/没实现 ⇒ 记账失败不得拖垮请求 ──────────────────────────
{
    const adapter = new ToterAdapter({
        slots: async () => [
            { id: 'a', credential: { apiKey: 'k', apiBaseUrl: 'https://a.example' } },
            { id: 'b', credential: { apiKey: 'k', apiBaseUrl: 'https://b.example' } },
        ],
        accountPool: { /* 故意不实现 updateModelRateLimit */ },
        product: TOTER,
    });
    const chunks = await withFetch((url) => (idOf(url) === 'a'
        ? new Response('quota', { status: 402 })
        : sseOk('好')), () => drain(adapter));
    assert.ok(chunks.length > 0, '记账不可用时请求仍须成功（少一层保护 ≠ 整体失败）');
}

console.log('toter-cooldown ✓ 402 当日24:00 / 429 +1h / 广告也记 / auth不记 / 池不可用不拖垮');