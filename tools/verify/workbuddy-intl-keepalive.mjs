// WorkBuddy 国际版「保活对话」用例。
// 运行：node tools/verify/workbuddy-intl-keepalive.mjs
//
// 守的是 2026-12-10 的实测结论：国际版的「当日活跃」不认 `POST /v2/report`，也不认
// `POST /console/as/conversations/` —— 两发都回 `code:0`，而
// `POST /v2/billing/meter/checkin-activity-status` 仍回 `active:false` / `streak_days:0`
// / `total_credits:0`（`daily_credit` 却是 100）。实质触发点是：
//   `chat_request_send` 事件**嵌在** `/v2/chat/completions` 的 `extra_vars.growthEvent`
//   里随真实对话发出。
//
// 本用例只做**契约**校验（不发任何真实请求）：
//   1. 事件必须是**字符串**、`conversation_id` 与 `X-Conversation-ID` 逐字一致；
//   2. `message_length` 是 content 的真实字符数；`model_id` 与顶层 `model` 一致；
//   3. `stream:true`；
//   4. 额度耗尽（14018）**不判失败**（它是账号级状态，不是调用错误）；
//   5. 保活对话已计入时**不再**建网页会话（避免多留一条 `Hi` 会话）。
import assert from 'node:assert/strict';
import {
    errorCodeOf,
    keepAliveBodyOf,
    readableModelNameOf,
    sendWorkBuddyIntlKeepAliveChat,
    keepWorkBuddyIntlActivity,
    isFinishReasonSet,
} from '../../lib/workbuddy-intl-activity.js';

const INTL = {
    id: 'workbuddy',
    endpoint: 'https://www.workbuddy.ai',
    apiDomain: 'www.workbuddy.ai',
    productCode: 'workbuddy',
    userAgent: 'CodeBuddyIDE/4.12.2',
};
const CRED = { access_token: 'tok', user_id: 'uid-1', domain: 'www.workbuddy.ai' };

/**
 * 实测形态（2026-12-10，新账号 200 响应）：第一帧是**心跳注释**，随后 `data:` 帧的
 * `finish_reason` 是**空串**，最后一个 chunk 才给 `stop`。
 *
 * ⚠️ 桩给的是**完整**一条流：实现一旦退回「读到第一个 chunk 就断」，
 * 下面「必须消费到结束标记」那条断言就会红。
 */
const DEFAULT_SSE = [
    ': heartbeat\n\n',
    'data: {"choices":[{"index":0,"delta":{"role":"assistant","content":"","finish_reason":""}}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":"Hey"},"finish_reason":""}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{"content":"!"},"finish_reason":"stop"}]}\n\n',
    'data: [DONE]\n\n',
];

function sseFetcher(onCall, chunks = DEFAULT_SSE) {
    return async (url, init) => {
        onCall?.(url, init);
        let i = 0;
        return {
            status: 200,
            headers: { get: () => 'text/event-stream' },
            body: {
                getReader() {
                    return {
                        async read() {
                            if (i >= chunks.length)
                                return { done: true, value: undefined };
                            const out = { done: false, value: new TextEncoder().encode(chunks[i++]) };
                            return out;
                        },
                        async cancel() {},
                    };
                },
            },
        };
    };
}

/** JSON 响应桩（非 SSE ⇒ 走读文本取错误码那条路）。 */
function jsonFetcher(status, body, onCall) {
    const text = JSON.stringify(body);
    return async (url, init) => {
        onCall?.(url, init);
        return {
            status,
            headers: { get: () => 'application/json; charset=utf-8' },
            async text() { return text; },
        };
    };
}

// ---- 1) 请求体契约 ----
{
    const convId = '11111111-2222-3333-4444-555555555555';
    const body = keepAliveBodyOf('deepseek-v4.1-flash', convId);
    assert.equal(body.stream, true, 'stream 必须为 true（客户端从不发非流式）');
    assert.equal(body.model, 'deepseek-v4.1-flash');
    // ⚠️ 首条必须是 system：实测缺了它上游回 400 + 11128「first message is not system prompt」。
    assert.equal(body.messages.length, 2);
    assert.equal(body.messages[0].role, 'system', 'wire 首条必须是 system（11128 first message is not system prompt）');
    assert.equal(body.messages[0].content.length > 0, true);
    assert.deepEqual(body.messages[1], { role: 'user', content: 'hi' });
    const raw = body.extra_vars.growthEvent;
    assert.equal(typeof raw, 'string', 'growthEvent 必须是字符串，塞对象等于把事件丢掉（HTTP 仍 200）');
    const ev = JSON.parse(raw);
    assert.equal(ev.event, 'chat_request_send');
    assert.equal(ev.conversation_id, convId, 'conversation_id 必须与请求头 X-Conversation-ID 逐字一致');
    assert.equal(ev.message_length, 2, 'message_length 必须是 "hi" 的真实长度');
    assert.equal(ev.model_id, body.model, 'model_id 必须与顶层 model 一致');
    assert.equal(ev.mode, 'craft');
    assert.equal(Object.hasOwn(ev, 'command'), true, 'command 字段必须在（服务端按整份结构比对）');
    assert.equal(ev.command, null);
    assert.equal(body.extra_vars.initiator, 'user');
    // 自定义长度：message_length 必须跟着 content 走，不能写死 2。
    const ev2 = JSON.parse(keepAliveBodyOf('hy3', convId, 'hello').extra_vars.growthEvent);
    assert.equal(ev2.message_length, 5);
    assert.equal(ev2.model_name, readableModelNameOf('hy3'));
    assert.equal(readableModelNameOf('unknown-model'), 'unknown-model', '未知模型回原 id，不能编名字');
}

// ---- 1.5) finish_reason 判据：空串**不是**结束（这是「读到第一个 chunk 就断」的复发点） ----
{
    // 实测：流中每个 chunk 都带 finish_reason 字段，但值是空串。
    assert.equal(isFinishReasonSet('{"choices":[{"delta":{"content":""},"finish_reason":""}]}'), false,
        'finish_reason 为空串时**不能**判结束 —— 否则等于读到第一个 chunk 就断');
    assert.equal(isFinishReasonSet('{"choices":[{"finish_reason":null}]}'), false);
    assert.equal(isFinishReasonSet('{"choices":[]}'), false);
    assert.equal(isFinishReasonSet('{"choices":[{"delta":{"content":"x"}}]}'), false, '没有该字段也不结束');
    assert.equal(isFinishReasonSet('[DONE]'), false, '[DONE] 由调用方单独判');
    assert.equal(isFinishReasonSet(': heartbeat'), false, '心跳注释行不结束');
    assert.equal(isFinishReasonSet('not json'), false);
    assert.equal(isFinishReasonSet(''), false);
    assert.equal(isFinishReasonSet('{"choices":[{"finish_reason":"stop"}]}'), true);
    assert.equal(isFinishReasonSet('{"choices":[{"finish_reason":"length"}]}'), true);
}

// ---- 1.6) 必须**完整消费**整条流（不能读到第一个 chunk 就 cancel） ----
{
    let read = 0;
    let cancelled = false;
    const fullStream = async (url) => ({
        status: 200,
        headers: { get: () => 'text/event-stream' },
        body: {
            getReader() {
                return {
                    async read() {
                        const lines = DEFAULT_SSE;
                        if (read >= lines.length)
                            return { done: true, value: undefined };
                        read += 1;
                        return { done: false, value: new TextEncoder().encode(lines[read - 1]) };
                    },
                    async cancel() { cancelled = true; },
                };
            },
        },
    });
    const chat = await sendWorkBuddyIntlKeepAliveChat(CRED, INTL, fullStream);
    assert.equal(chat.ok, true, chat.note);
    // 第 4 帧是 `finish_reason:"stop"` ⇒ 到那就该收（`[DONE]` 只是备用退出条件，
    // 不是「必须多读一帧」的要求 —— 要求读完 5 帧等于要求读到 `[DONE]` 才算完）。
    assert.equal(read, 4, `必须读到 finish_reason 那一帧（读到 ${read}/4 就停了，网页端会留一个永远「进行中」的半截会话）`);
    assert.equal(cancelled, false, '读完就不该 cancel：中途 cancel 正是用户实拍到的「一直进行中」');
    assert.match(chat.note, /读完/);

    // 反证：只给「空 delta」那帧（不走到 finish_reason）⇒ 实现必须仍然去把流读完，
    // 而不是在第一帧就宣布成功。这里用一条永远不给 finish_reason 的流，
    // 断言读到了流末尾（done）才收，note 里如实说明「没见到结束标记」。
    let read2 = 0;
    const noFinish = async () => ({
        status: 200,
        headers: { get: () => 'text/event-stream' },
        body: {
            getReader() {
                return {
                    async read() {
                        const lines = [
                            'data: {"choices":[{"delta":{"content":"","finish_reason":""}}]}\n\n',
                            'data: {"choices":[{"delta":{"content":"x","finish_reason":""}}]}\n\n',
                        ];
                        if (read2 >= lines.length)
                            return { done: true, value: undefined };
                        read2 += 1;
                        return { done: false, value: new TextEncoder().encode(lines[read2 - 1]) };
                    },
                    async cancel() {},
                };
            },
        },
    });
    const chat2 = await sendWorkBuddyIntlKeepAliveChat(CRED, INTL, noFinish);
    assert.equal(read2, 2, '没有结束标记时也必须读到流结束');
    assert.equal(chat2.ok, true, '对话已经发出就不该判失败（把签到判红是事故）');
    assert.match(chat2.note, /没见到结束标记/);
}

// ---- 1.7) 模型链顺序：hy3 已下架，不得排在第 2 位 ----
{
    const { WORKBUDDY_INTL_MODELS } = await import('../../lib/workbuddy-intl-activity.js');
    // 保活对话固定用第 1 个 ⇒ 第 1 个必须是**唯一绕开 14018 的免费档**
    // （2026-12-11 实测：旧号额度用尽时只有 hy4flash-free 回 200，其余全 429/14018）。
    assert.equal(WORKBUDDY_INTL_MODELS[0], 'hy4flash-free',
        '保活对话固定用第 1 个；它必须是免费档 hy4flash-free（其余在额度耗尽时全 14018）');
    assert.equal(WORKBUDDY_INTL_MODELS.includes('deepseek-v4.1-flash'), true);
    assert.equal(WORKBUDDY_INTL_MODELS.indexOf('hy3'), WORKBUDDY_INTL_MODELS.length - 1,
        'hy3 已下架（用户 2026-12-11 反馈），必须排在末位；排在第 2 位会让网页会话先撞一个死模型');
    assert.ok(WORKBUDDY_INTL_MODELS.includes('hy4-preview'), '混元 4 预览版应在链里');
}

// ---- 2) 成功路径：URL / 头 ----
{
    let seen;
    const chat = await sendWorkBuddyIntlKeepAliveChat(CRED, INTL, sseFetcher((url, init) => { seen = { url, init }; }));
    assert.equal(chat.ok, true, chat.note);
    assert.equal(chat.credited, true, '拿到 chunk ⇒ 对话已开始 ⇒ 可计入');
    assert.match(seen.url, /\/v2\/chat\/completions$/);
    const h = seen.init.headers;
    assert.equal(h.Authorization, 'Bearer tok');
    assert.match(String(h['User-Agent']), /^WorkBuddy\//, 'UA 必须是 WorkBuddy/<版本> 形态');
    assert.equal(h['X-IDE-Name'], 'WorkBuddy');
    assert.equal(h['X-Agent-Purpose'], 'conversation');
    assert.equal(h['X-Agent-Intent'], 'craft');
    assert.equal(h['X-Requested-With'], 'XMLHttpRequest');
    // 三枚 Conv 头缺一不可：实测只带 ID 时 400 + 11128 渠道校验。
    for (const name of ['X-Conversation-ID', 'X-Conversation-Request-ID', 'X-Conversation-Message-ID']) {
        assert.equal(typeof h[name], 'string', `${name} 必须存在（三头缺一 ⇒ 渠道校验 11128）`);
        assert.ok(h[name].length > 0, `${name} 不能是空串`);
        assert.equal(h[name], h['X-Conversation-ID'], `${name} 必须与 X-Conversation-ID 同值`);
        assert.equal(/^[0-9a-f]{32}$/.test(h[name]), true, `${name} 必须是无横线 32 位 uuid`);
    }
    assert.equal(h['X-User-Id'], 'uid-1');
    const body = JSON.parse(seen.init.body);
    assert.equal(h['X-Conversation-ID'], JSON.parse(body.extra_vars.growthEvent).conversation_id,
        '请求头与事件里的会话 id 必须同一份，否则上游关联不上');
    assert.equal(/^[0-9a-f]{32}$/.test(JSON.parse(body.extra_vars.growthEvent).conversation_id), true,
        '事件里的 conversation_id 也必须是无横线 32 位（与请求头同形）');
}

// ---- 3) 额度耗尽（14018）：不判失败，但要如实说「未计入」 ----
{
    const notExhausted = jsonFetcher(429, {
        error: { data: { code: 14018, msg: 'Credits exhausted. Please visit the link below to purchase add-on packs and get more credits' } },
    });
    const chat = await sendWorkBuddyIntlKeepAliveChat(CRED, INTL, notExhausted);
    assert.equal(chat.credited, false, '额度耗尽时对话没跑起来，不可能计入');
    assert.match(chat.note, /14018/);
    assert.match(chat.note, /额度已耗尽/);
    // 关键：这是账号级状态，不是调用错误 —— 绝不能抛，也不能把签到判成失败。
    assert.equal(typeof chat.note, 'string');
}

// ---- 4) 错误码解析 ----
{
    assert.equal(errorCodeOf('{"error":{"data":{"code":14018}}}'), 14018);
    assert.equal(errorCodeOf('{"code":10001,"msg":"x"}'), 10001);
    assert.equal(errorCodeOf('not json'), undefined, '非 JSON 回 undefined，不能回 0（0 是成功）');
    assert.equal(errorCodeOf(''), undefined);
    assert.equal(errorCodeOf('{}'), undefined);
    // 嵌套优先于顶层：两种形状同时出现时取 chat 接口那一层。
    assert.equal(errorCodeOf('{"error":{"data":{"code":14018}},"code":0}'), 14018);
}

// ---- 5) 网络异常不抛 ----
{
    const boom = async () => { throw new Error('ECONNRESET'); };
    const chat = await sendWorkBuddyIntlKeepAliveChat(CRED, INTL, boom);
    assert.equal(chat.ok, false);
    assert.match(chat.note, /ECONNRESET/);
}

// ---- 6) 缺凭据不打请求（本仓能力表原则） ----
{
    let calls = 0;
    const spy = async () => { calls += 1; throw new Error('不该被调用'); };
    const noUid = await sendWorkBuddyIntlKeepAliveChat({ access_token: 't' }, INTL, spy);
    assert.equal(noUid.ok, false);
    assert.equal(calls, 0, '缺 uid 时不能发请求');
    const noToken = await sendWorkBuddyIntlKeepAliveChat({ user_id: 'u' }, INTL, spy);
    assert.equal(noToken.ok, false);
    assert.equal(calls, 0, '缺 token 时不能发请求');
}

// ---- 7) 整合：`inactive` 也发保活对话；不再有任何「网页会话」回落 ----
//
// ⚠️ 2026-12-14 改：原来这里验的是「保活计入就不再建网页会话、未计入就回落到网页会话」。
//    实测证明两个结论都不成立 —— 上游根本不把这两条算活跃
//    （权威接口 `checkin-activity-status` 恒回 `active:false`、`daily_credit:0`），
//    而网页会话只会在账号里留一堆卡在 `CREATING` 的 `Hi`。
//    ⇒ 网页会话整条链路已删除。本段改成验「只有保活对话这一发，且它不会假装算上了」。
{
    const calls = [];
    const mk = (chatCredited) => async (url, init) => {
        calls.push(url);
        if (url.endsWith('/v2/report'))
            return { status: 200, headers: { get: () => 'application/json' }, async text() { return '{"code":0}'; } };
        if (url.endsWith('/activity/growth/streak'))
            return { status: 200, headers: { get: () => 'application/json' }, async text() { return '{"code":0,"data":{"streak":{"days":1}}}'; } };
        if (url.endsWith('/v2/chat/completions')) {
            if (chatCredited)
                return sseFetcher()(url, init);
            return jsonFetcher(429, { error: { data: { code: 14018 } } })(url, init);
        }
        throw new Error('不该再打这个 URL（网页会话已删除）：' + url);
    };
    const prevEnv = process.env.DSH_WORKBUDDY_INTL_KEEPALIVE;
    try {
        process.env.DSH_WORKBUDDY_INTL_KEEPALIVE = '1';
        calls.length = 0;
        const noteA = await keepWorkBuddyIntlActivity(CRED, INTL, { kind: 'inactive' }, mk(true));
        assert.ok(calls.some((u) => u.endsWith('/v2/chat/completions')), 'inactive 结局也必须发保活对话');
        /* 核心：没有任何一发打到「建会话」那个端点 —— 删了就是删了。 */
        assert.equal(calls.some((u) => u.includes('/console/as/conversations')), false,
            '网页会话已删除，任何结局都不许再建 Hi 会话');
        /* 报告口径：成功也别声称「计入活跃」。 */
        assert.match(String(noteA), /保活对话已发出/);
        assert.match(String(noteA), /上游不计活跃/, '报告必须如实说上游不把它算活跃');

        calls.length = 0;
        const noteB = await keepWorkBuddyIntlActivity(CRED, INTL, { kind: 'inactive' }, mk(false));
        assert.equal(calls.some((u) => u.includes('/console/as/conversations')), false,
            '保活对话未跑起来时也不许回落到网页会话（它不算活跃，只会留垃圾）');
        assert.match(String(noteB), /14018/);

        // 总开关关掉 ⇒ 一发对话都不发。
        process.env.DSH_WORKBUDDY_INTL_KEEPALIVE = '0';
        calls.length = 0;
        await keepWorkBuddyIntlActivity(CRED, INTL, { kind: 'inactive' }, mk(true));
        assert.equal(calls.some((u) => u.endsWith('/v2/chat/completions')), false,
            'DSH_WORKBUDDY_INTL_KEEPALIVE=0 必须真的关掉保活对话');

        // failed 结局：什么活跃都不发（凭据/网络没成，发活跃无意义且污染诊断）。
        process.env.DSH_WORKBUDDY_INTL_KEEPALIVE = '1';
        calls.length = 0;
        const none = await keepWorkBuddyIntlActivity(CRED, INTL, { kind: 'failed' }, mk(true));
        assert.equal(calls.length, 0, 'failed 结局不该发任何活跃请求');
        assert.equal(none, undefined);
    }
    finally {
        if (prevEnv === undefined)
            delete process.env.DSH_WORKBUDDY_INTL_KEEPALIVE;
        else
            process.env.DSH_WORKBUDDY_INTL_KEEPALIVE = prevEnv;
    }
}

console.log('PASS WorkBuddy 保活对话：system 首条 / 三枚 Conv 头 / 读完流到 finish_reason / 14018 不判失败 / 不再有网页会话回落 / 报告不谎称计入活跃');