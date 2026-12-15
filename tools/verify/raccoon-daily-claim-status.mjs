// 商汤（raccoon）每日积分：上游 2026-12-09 改协议后，插件必须**如实说真话**。
//
// ## 真实事故（用户 2026-12-13 报障）
//
// 「我刚刚去手机上才发现我积分没领，然后我点领了一下，然后它就领了我那个 5150 的账号。
//   然后你看一下另一个账号，它能领吗？我在插件里面领不了，点那个一键领取，没领上。」
//
// 查下来：两个账号 12-09 ~ 12-12 **一天都没领到**（上游账单零记录），
// 而插件每天回的都是「每日积分结算已触发，但余额与账单都读不到，无法确认是否到账
// （稍后自动重试）」—— 用户以为还在等他，其实要他去点。
//
// ## 上游到底改了什么（实测抓包，别再凭旧结论改）
//
// ```
// GET  /api/web/office/v3/setting_info
//      → daily_point_claim: { enabled:true, status:'claimable'|'claimed', points, business_date_timestamp }
//      → point_grant_popups: []        ← 不再自动发积分了
// POST /api/web/points/v2/daily-claim/prepare  → { claim_token, points, business_date }
// POST /api/web/points/v2/daily-claim  { claim_token, captcha_param }
//      → 不带 captcha_param ⇒ 100000 request_body_error
//      → 乱填            ⇒ 1000201 captcha_invalid
// ```
//
// `captcha_param` 来自阿里云滑块，**插件不做也不该做**任何绕过。
//
// ⇒ 本用例守的是「判据与文案」：`claimable` 必须明确告诉用户去点，
//   不能再报那句含糊的「无法确认」。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { claimRaccoonDailyCheckin } from '../../lib/raccoon-credits.js';

const SRC = readFileSync(new URL('../../lib/raccoon-credits.js', import.meta.url), 'utf8');
const stripComments = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');
const CODE = stripComments(SRC);

const PRODUCT = {
    apiBase: 'https://example.test',
    clientPlatform: 'desktop-windows',
    clientVersion: 'v1.0.35',
};
const CRED = { access_token: 'fake', office_identity: '' };

/** 按 URL 分派的 fetch 替身（只回本用例关心的三类端点）。 */
function stubFetch({ claim, balance = { available_points: 1000 }, bills = [] }) {
    return async (url) => {
        const u = String(url);
        const ok = (data) => ({ status: 200, ok: true, async json() { return { code: 0, data }; } });
        if (u.includes('/office/v3/setting_info')) {
            return ok({
                available_points: balance.available_points,
                point_grant_popups: [],
                ...(claim === undefined ? {} : { daily_point_claim: claim }),
            });
        }
        if (u.includes('/points/v1/balance')) return ok(balance);
        if (u.includes('/points/v2/bills')) return ok({ items: bills });
        throw new Error('unexpected url: ' + u);
    };
}

// ── ① claimable：必须明说要人机验证、要用户去点，且**不**声明今天已处理 ──
{
    const out = await claimRaccoonDailyCheckin(
        PRODUCT,
        CRED,
        stubFetch({ claim: { enabled: true, status: 'claimable', points: 300, business_date_timestamp: 1 } }),
    );
    assert.equal(out.kind, 'inactive', 'claimable 不是失败也不是已领 —— 是「要用户动手」');
    assert.equal(out.actionRequired, true,
        '必须带 actionRequired：UI 靠这个字段把提示渲染成醒目的一条（与 Qoder「未开通」同一机制）');
    assert.equal(out.coversToday, false,
        '今天还没领到 ⇒ 不能让 auto-checkin 记成「已处理」而不再重试（用户随时可能去点）');
    assert.match(out.message, /人机验证/, '文案必须点明是人机验证，否则用户只会以为插件坏了');
    assert.match(out.message, /领取/, '要告诉用户去点「领取」');
    assert.equal(/无法确认/.test(out.message), false,
        '不能再说「无法确认是否到账」—— 上游明确说 claimable，那是确定的「还没领」');
    assert.match(out.message, /300/, '要把待领的金额说出来');
}

// ── ② claimed：上游确认已领 ⇒ already-claimed，且**不**说「无法确认」 ──
{
    const out = await claimRaccoonDailyCheckin(
        PRODUCT,
        CRED,
        stubFetch({ claim: { enabled: true, status: 'claimed', points: 300, business_date_timestamp: 1 } }),
    );
    assert.equal(out.kind, 'already-claimed');
    assert.equal(out.coversToday, true, '上游确认已领 ⇒ 今天确实处理过了');
    assert.match(out.message, /已领取/);
    assert.equal(/无法确认/.test(out.message), false);
}

// ── ③ 余额差分支不能被新分支抢走：上游没给 daily_point_claim 时照旧 ──
{
    let calls = 0;
    const fetchStub = async (url) => {
        const u = String(url);
        const ok = (data) => ({ status: 200, ok: true, async json() { return { code: 0, data }; } });
        if (u.includes('/office/v3/setting_info')) return ok({ available_points: 1000, point_grant_popups: [] });
        if (u.includes('/points/v1/balance')) {
            calls += 1;
            // 第一次 1000，第二次 1300 ⇒ 差额分支应当判 claimed
            return ok({ available_points: calls === 1 ? 1000 : 1300 });
        }
        if (u.includes('/points/v2/bills')) return ok({ items: [] });
        throw new Error('unexpected url: ' + u);
    };
    const out = await claimRaccoonDailyCheckin(PRODUCT, CRED, fetchStub);
    assert.equal(out.kind, 'claimed', '没有 daily_point_claim 时仍走余额差（老版本 / 活动未开）');
    assert.ok(out.credit >= 300, '金额要透出');
}

// ── ④ 形状不认识时**不得**误判成 claimable（否则天天喊「去领」） ──────────
for (const bad of [
    { status: 'weird' },
    { status: 123 },
    'claimable',
    null,
    [],
]) {
    const out = await claimRaccoonDailyCheckin(
        PRODUCT,
        CRED,
        stubFetch({ claim: bad, balance: { available_points: 1000 } }),
    );
    assert.notEqual(out.kind, 'inactive',
        `形状 ${JSON.stringify(bad)} 不认识 ⇒ 必须退回旧判据，不能当成 claimable 天天津叫`);
}

// ── ⑤ 代码里不许出现任何「绕验证码」的痕迹（红线，写死在这里） ──────────
{
    const forbidden = [
        /captcha_param\s*:\s*['"][^'"]+['"]/, // 硬编码一个假 captcha
        /geetest/i,
        /aliyun.*solve/i,
        /bypass/i,
    ];
    for (const re of forbidden) {
        assert.equal(re.test(CODE), false,
            `raccoon-credits.js 里出现了 ${re} —— 不得尝试绕过人机验证（违反上游条款、会导致封号）`);
    }
    // 反过来：必须留下「为什么不做」的说明，防止后人以为忘了做。
    assert.match(SRC, /人机验证/, '源码要写清为什么不做（否则后人会以为是漏了）');
}

console.log('✓ 商汤签到现在如实报「需人机验证、请去点」，不再糊「无法确认」');
