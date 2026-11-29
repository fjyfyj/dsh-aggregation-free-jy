// WorkBuddy 国际版「签到活动未开启」的判定用例。
// 运行：node tools/verify/workbuddy-inactive.mjs
//
// 守的是 2026-11-29 的报障：「每天模拟对话，次日得 30 积分，怎么几天一直没加」。
// 实测上游：
//   POST /v2/billing/meter/daily-checkin → HTTP 400
//   {"code":10001,"msg":"签到活动未开启或已过期"}
//   POST /v2/billing/meter/checkin-activity-status → active:false, today_checked_in:false
// 而 `10001` 在国内版是「今日已签到」。只按码判 ⇒ 「活动没开」被翻成「今天领过了」
// ⇒ 当天记为已处理、不再重试 ⇒ 整天静默漏领，界面还显示已领取。
import assert from 'node:assert/strict';
import { claimDailyCheckin, inactiveActivityHint, fetchCheckinStatus } from '../../lib/credits.js';

/** 造一个假 fetch：按给定状态码与 JSON body 回应。 */
function stubFetcher(status, body) {
    return async () => ({
        status,
        headers: { get: () => 'application/json' },
        async json() { return body; },
        async text() { return JSON.stringify(body); },
    });
}

const INTL = { id: 'workbuddy', endpoint: 'https://www.workbuddy.ai', apiDomain: 'www.workbuddy.ai', productCode: 'workbuddy', userAgent: 'ua' };
const CN = { id: 'codebuddy', endpoint: 'https://copilot.tencent.com', apiDomain: 'copilot.tencent.com', productCode: 'codebuddy', userAgent: 'ua' };
const cred = { access_token: 't', user_id: 'u', domain: 'www.workbuddy.ai' };

// ---- 1) 国际版：10001 + 「活动未开启或已过期」必须判 inactive（实测原文） ----
{
    const outcome = await claimDailyCheckin(cred, INTL, stubFetcher(400, { code: 10001, msg: '签到活动未开启或已过期' }));
    assert.equal(outcome.kind, 'inactive', `应为 inactive，实际 ${outcome.kind}（会被当成今天已领过）`);
    assert.match(outcome.message, /活动未开启/);
    assert.match(outcome.message, /7 天 0 积分/, '说明里应带上连登阶梯的真实数值');
}

// ---- 2) 国际版：真·今日已签到仍必须是 already-claimed（不能一律判 inactive） ----
{
    const outcome = await claimDailyCheckin(cred, INTL, stubFetcher(400, { code: 10001, msg: '今天已签到' }));
    assert.equal(outcome.kind, 'already-claimed', `应为 already-claimed，实际 ${outcome.kind}`);
}

// ---- 3) 国内版不受影响：10001 仍是「今日已签到」 ----
{
    const outcome = await claimDailyCheckin(cred, CN, stubFetcher(400, { code: 10001, msg: '今日已签到' }));
    assert.equal(outcome.kind, 'already-claimed', `国内版 10001 应仍为 already-claimed，实际 ${outcome.kind}`);
    // 国内版即使文案里出现「活动结束」这类措辞，也不该被国际版那条判据截走
    const ended = await claimDailyCheckin(cred, CN, stubFetcher(400, { code: 1003, msg: '活动已结束' }));
    assert.equal(ended.kind, 'inactive');
}

// ---- 4) 国际版其它活动关闭措辞也要覆盖 ----
{
    for (const msg of ['活动未开始', '活动已过期', '活动已结束']) {
        const outcome = await claimDailyCheckin(cred, INTL, stubFetcher(400, { code: 41000, msg }));
        assert.equal(outcome.kind, 'inactive', `「${msg}」应判 inactive，实际 ${outcome.kind}`);
    }
}

// ---- 5) 成功后照常是 claimed（别把正常路径改坏） ----
{
    const outcome = await claimDailyCheckin(cred, INTL, stubFetcher(200, { code: 0, data: { credit: 100 } }));
    assert.equal(outcome.kind, 'claimed', `应判 claimed，实际 ${outcome.kind}`);
}

// ---- 6) 状态查询把 active:false 读出来（预检闸门据此跳过） ----
{
    const status = await fetchCheckinStatus(cred, INTL, stubFetcher(200, {
        code: 0,
        data: { active: false, today_checked_in: false, daily_credit: 100, today_credit: 100, streak_days: 0 },
    }));
    assert.equal(status.active, false);
    assert.equal(status.todayCheckedIn, false);
    assert.equal(status.dailyCredit, 100);
}

// ---- 7) 说明文案按产品区分 ----
{
    assert.match(inactiveActivityHint(INTL), /活动关闭期间不会到账/, '国际版应说明「不是漏领」');
    assert.match(inactiveActivityHint(INTL), /14 天 50/, '国际版应带上阶梯数值');
    assert.equal(inactiveActivityHint(CN), '签到活动未开启', '国内版保持原样');
    assert.equal(inactiveActivityHint(undefined), '签到活动未开启');
}

console.log('PASS WorkBuddy 活动未开启：10001 文案锚定 / 真已签到不误判 / 国内版不受影响');