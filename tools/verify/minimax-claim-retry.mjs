// MiniMax 签到端点的 500 抖动重试（2026-12-11 真机）。
// 运行：node tools/verify/minimax-claim-retry.mjs
//
// 实测（国际站 MiniMax254026，同一 token、同一 URL）：
//   23:23 → HTTP 500 {"base_resp":{"status_code":1406011050,"status_msg":"Something went wrong.…"}}
//   23:24~23:26 连打 3 次 → 全 500
//   23:27 → 200, claim_result:1, points:400
// 同一时刻余额端点照常回 800 ⇒ 不是凭据坏了，也不是「已领过」，是上游抖动。
//
// 原实现一次就判 failed ⇒ 用户看到「领取失败」，当天其实一分没少。
import assert from 'node:assert/strict';
import { claimMinimaxDailyCheckin, MINIMAX_CLAIM_RESULT } from '../../lib/minimax-credits.js';
import { MINIMAX_INTL } from '../../lib/minimax-product.js';

const CRED = { access_token: 'tok' };

/** 造一个按脚本回话的假 fetch：每次调用取一个响应。 */
function scriptedFetcher(responses) {
    const calls = [];
    const fetcher = async (url, init) => {
        calls.push({ url: String(url), init });
        const r = responses[Math.min(calls.length - 1, responses.length - 1)];
        const body = typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
        return {
            status: r.status,
            /* ⚠️ 必须有 `ok`：`requestEnvelope` 判 `!response.ok`，真 fetch 的
               Response 自带它；假桩漏了会让 **200 也走失败分支**，
               断言看到的错误码却是 200（极难看出来）。 */
            ok: r.status >= 200 && r.status < 300,
            headers: new Map(),
            async text() { return body; },
        };
    };
    fetcher.calls = calls;
    return fetcher;
}

const ERR500 = { status: 500, body: { base_resp: { status_code: 1406011050, status_msg: 'Something went wrong. Please try again later.' } } };
const OK_CLAIM = { status: 200, body: { base_resp: { status_code: 0 }, data: { claim_result: MINIMAX_CLAIM_RESULT.Claimed, points: 400, panel: { scene: 2, days: [] } } } };
const ALREADY = { status: 200, body: { base_resp: { status_code: 0 }, data: { claim_result: MINIMAX_CLAIM_RESULT.AlreadyClaimed } } };
const ERR402 = { status: 402, body: { base_resp: { status_code: 1, status_msg: 'insufficient_balance_error' } } };

// ---- 1) 500 之后成功 ⇒ 必须判 claimed（这正是用户那天真实发生的） ----
{
    const f = scriptedFetcher([ERR500, ERR500, OK_CLAIM]);
    const r = await claimMinimaxDailyCheckin(CRED, f, MINIMAX_INTL);
    assert.equal(r.kind, 'claimed', `应重试后判 claimed，实际 ${r.kind}（用户会看到「领取失败」）`);
    assert.equal(r.credit, 400);
    assert.ok(f.calls.length >= 2, '必须真的重试过');
}

// ---- 2) 一路 500 ⇒ failed，且文案要说是上游抖动 / 可再点一次 ----
{
    const f = scriptedFetcher([ERR500, ERR500, ERR500, ERR500]);
    const r = await claimMinimaxDailyCheckin(CRED, f, MINIMAX_INTL);
    assert.equal(r.kind, 'failed');
    assert.match(String(r.message), /抖动|再点一次/, `文案要指路，实际：${r.message}`);
    assert.equal(f.calls.length, 3, `应是首发 + 2 次重试，实际 ${f.calls.length}`);
}

// ---- 3) 业务码（4xx）不许重试 ----
{
    const f = scriptedFetcher([ERR402, OK_CLAIM]);
    const r = await claimMinimaxDailyCheckin(CRED, f, MINIMAX_INTL);
    assert.equal(r.kind, 'failed', '402 应直接失败');
    assert.equal(f.calls.length, 1, '4xx 不该重试（重试只会把同一件事再做一遍）');
    assert.doesNotMatch(String(r.message), /抖动/, '4xx 不该套用「上游抖动」那句');
}

// ---- 4) 已领过仍是 already-claimed，且不重试 ----
{
    const f = scriptedFetcher([ALREADY]);
    const r = await claimMinimaxDailyCheckin(CRED, f, MINIMAX_INTL);
    assert.equal(r.kind, 'already-claimed');
    assert.equal(f.calls.length, 1);
}

console.log('PASS MiniMax 签到 500 重试：抖动可恢复 / 一路 500 指路 / 4xx 不重试 / 已领过不重试');
