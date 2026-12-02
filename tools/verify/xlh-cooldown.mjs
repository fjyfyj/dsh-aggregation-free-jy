// 小力孩AI「报错后冻结账号」用例。
// 运行：node tools/verify/xlh-cooldown.mjs（需在隔离根下跑）
//
// 与 `toter-cooldown.mjs` 同型：小力孩原先**一处** `updateModelRateLimit` 都没有
// （全仓 17 家都有），后果一样 —— 本轮换号、下一轮又从头撞坏号，界面上也看不到
// 「限额重置」徽章。用户 2026-12-03 点名要求「修一下」。
//
// 小力孩与肖恩的两处差异（用例必须覆盖到，否则是把肖恩用例照抄过来假装测了）：
//   1) 凭据是**登录态 token**（`slot.credential.token`），不是 apiKey；
//   2) 401 会先 `forgetXlhToken()` 再换号（自愈路径）⇒ 这种情形**绝不能**记冻结，
//      否则一次 token 过期会放大成整池封禁（2026-10-06 事故形态）。
import assert from 'node:assert/strict';
import {
    XlhAdapter,
    recordsXlhRateLimit,
    xlhCooldownResetAtMs,
} from '../../lib/xlh-adapter.js';
import { XLH } from '../../lib/xlh-product.js';
import { nextUtc8DayStartMs } from '../../lib/model-queue.js';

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
    return new XlhAdapter({
        slots: async () => slotIds.map((id) => ({
            id,
            credential: { token: `token-${id}`, username: `${id}@example` },
        })),
        accountPool: pool,
        product: XLH,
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

/** 从 Authorization 头里认出是哪个号（小力孩 baseUrl 固定，不能用主机名区分）。 */
const idOf = (init) => /Bearer token-([^"]*)/.exec(String(init?.headers?.authorization ?? ''))?.[1] ?? '?';

// ── 1) 纯函数：类别与时刻 ───────────────────────────────────────────────
{
    assert.equal(recordsXlhRateLimit('quota'), true, '额度尽必须写');
    assert.equal(recordsXlhRateLimit('rate'), true, '限流必须写');
    assert.equal(recordsXlhRateLimit('auth'), false,
        '认证失败不得写：小力孩 401 走 forgetXlhToken 自愈，写了会把 token 过期放大成整池封禁');
    assert.equal(recordsXlhRateLimit('server'), false, '5xx 不得写');

    const NOW = Date.parse('2026-12-03T23:50:00+08:00');  // 23:50，刻意贴着日界
    assert.equal(xlhCooldownResetAtMs('quota', NOW), nextUtc8DayStartMs(NOW),
        'quota 必须写到当日 24:00（若用滑动 24h，23:50 用光就要白等到次日 23:50）');
    assert.equal(xlhCooldownResetAtMs('rate', NOW), NOW + 3_600_000, 'rate 写到 +1 小时');
}

// ── 2) 402 ⇒ 换号且给失败的号记冻结 ────────────────────────────────────
{
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    const calls = [];
    await withFetch((url, init) => {
        const id = idOf(init);
        calls.push(id);
        return id === 'a' ? new Response('quota', { status: 402 }) : sseOk('好');
    }, () => drain(adapter));

    assert.deepEqual(calls, ['a', 'b'], '应换到 b');
    assert.equal(pool.writes.length, 1);
    assert.equal(pool.writes[0].accountId, 'a', '必须记在刚失败的 a 上');
    assert.equal(pool.writes[0].modelId, 'deepseek-v4.1-flash');
    assert.equal(pool.writes[0].resetAtMs, nextUtc8DayStartMs());
}

// ── 3) 429 ⇒ +1 小时 ───────────────────────────────────────────────────
{
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    const before = Date.now();
    await withFetch((url, init) => (idOf(init) === 'a'
        ? new Response('slow', { status: 429 })
        : sseOk('好')), () => drain(adapter));

    assert.equal(pool.writes.length, 1);
    const delta = pool.writes[0].resetAtMs - before;
    assert.ok(delta >= 3_599_000 && delta <= 3_601_000,
        `429 应写 +1 小时（实测 ${Math.round(delta / 1000)} 秒）`);
}

// ── 4) 200 + 额度提示文案 ⇒ 也必须记冻结（最易漏） ─────────────────────
{
    const AD = '免费模型个人每日额度已用完，请明天再来；每日签到领额度。'
        + '免登录直充原密钥购买请到 https://www.ygxnhzy.cn/x';
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    const calls = [];
    const chunks = await withFetch((url, init) => {
        const id = idOf(init);
        calls.push(id);
        return id === 'a' ? sseOk(AD) : sseOk('正常回答');
    }, () => drain(adapter));

    assert.deepEqual(calls, ['a', 'b'], '额度提示必须被判成额度尽并换号');
    assert.equal(pool.writes.length, 1, '200 + 文案这条路径也必须写冻结');
    assert.equal(pool.writes[0].accountId, 'a');
    const text = chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join('');
    assert.ok(!text.includes('额度已用完'), '提示文案绝不能透给用户');
    assert.equal(text, '正常回答');
}

// ── 5) 401 ⇒ 换号但**不写冻结**（自愈路径） ────────────────────────────
{
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    await withFetch((url, init) => (idOf(init) === 'a'
        ? new Response('unauthorized', { status: 401 })
        : sseOk('好')), () => drain(adapter));
    assert.equal(pool.writes.length, 0,
        '401 不得写冻结：它靠 forgetXlhToken + 重登自愈，写了会把 token 过期放大成整池封禁');
}

// ── 6) 池没实现该方法 ⇒ 请求仍须成功 ───────────────────────────────────
{
    const adapter = new XlhAdapter({
        slots: async () => [
            { id: 'a', credential: { token: 'token-a', username: 'a@e' } },
            { id: 'b', credential: { token: 'token-b', username: 'b@e' } },
        ],
        accountPool: {},
        product: XLH,
    });
    const chunks = await withFetch((url, init) => (idOf(init) === 'a'
        ? new Response('quota', { status: 402 })
        : sseOk('好')), () => drain(adapter));
    assert.ok(chunks.length > 0, '记账不可用时请求仍须成功');
}

// ── 7) 全员失败 ⇒ 报错保留「所有账号」且可核对 ─────────────────────────
{
    const pool = makePool();
    const adapter = makeAdapter(['a', 'b'], pool);
    await assert.rejects(withFetch(() => new Response('quota', { status: 402 }),
        () => drain(adapter)), (error) => {
        const msg = String(error.message);
        assert.match(msg, /所有账号均不可用/, '必须保留「所有账号」四字（聚合层冷却判定靠它）');
        assert.match(msg, /试过 2 个/, '必须说出试过几个');
        assert.match(msg, /共 2 个/, '必须说出可用账号几个');
        return true;
    });
}

console.log('xlh-cooldown ✓ 402 当日24:00 / 429 +1h / 文案也记 / 401不记 / 池不可用不拖垮');