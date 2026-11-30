// 浣熊（raccoon）临期折算用例。
// 运行：node tools/verify/raccoon-expiry.mjs（需能解析 @deepseek-ai/dsh-llm，故在隔离根下跑）
//
// 守的是 2026-11-30 用户要求：「每日积分每天 300，最多存 7 天，最多 2100，
// 要把它放进临期池」。
//
// `/balance` 只回数字（无日期），但 `/bills?type=income` 的 `daily_grant`
// 记录带 `expire_at`（实测领取日 + 7 天）⇒ 走账单拿真实临期。
import assert from 'node:assert/strict';
import { raccoonExpiry, WIRED_EXPIRY_PROVIDERS } from '../../lib/aggregate-expiry.js';
import { NEVER, UNUSABLE } from '../../lib/aggregate-core.js';

const NOW = Date.now();
const DAY = 86_400_000;

/** 装一个按 URL 分派的 fetch 替身。 */
function stubFetch({ balance, bills, failBalance = false, failBills = false }) {
    globalThis.fetch = async (url) => {
        const u = String(url);
        if (u.includes('/balance')) {
            if (failBalance) throw new Error('balance down');
            return { status: 200, ok: true, async json() { return { code: 0, data: balance }; } };
        }
        if (u.includes('/bills')) {
            if (failBills) throw new Error('bills down');
            return { status: 200, ok: true, async json() { return { code: 0, data: { items: bills } }; } };
        }
        throw new Error('unexpected url: ' + u);
    };
}

const cred = { access_token: 'test-token' };

// ---- 1) 有每日积分 + 账单有 expire_at ⇒ 取最早未过期的 ----
{
    stubFetch({
        balance: { available_points: 1000, daily_points: 600, reward_points: 400, topup_points: 0 },
        bills: [
            { biz_type: 'daily_grant', points: 300, expire_at: new Date(NOW + 6 * DAY).toISOString(), created_at: '' },
            { biz_type: 'daily_grant', points: 300, expire_at: new Date(NOW + 2 * DAY).toISOString(), created_at: '' },
            { biz_type: 'daily_grant', points: 300, expire_at: new Date(NOW - DAY).toISOString(), created_at: '' }, // 已过期
            { biz_type: 'reward_grant', points: 400, expire_at: '', created_at: '' },
        ],
    });
    const result = await raccoonExpiry(cred);
    const expected = Date.parse(new Date(NOW + 2 * DAY).toISOString());
    assert.equal(result, expected, `应取最早未过期的 expire_at（+2 天），实际 ${result}`);
    assert.notEqual(result, NEVER, '有每日积分时不得返回 NEVER（那会排到最后、反而不烧）');
}

// ---- 2) 有每日积分但账单查询失败 ⇒ nextUtc8DayStartMs（当日 24:00），不是 NEVER ----
{
    stubFetch({
        balance: { available_points: 500, daily_points: 500, reward_points: 0, topup_points: 0 },
        bills: [],
        failBills: true,
    });
    const result = await raccoonExpiry(cred);
    assert.notEqual(result, NEVER, '账单查不到时不得返回 NEVER（会排到最后、与「优先烧临期」相反）');
    assert.notEqual(result, UNUSABLE, '有每日积分就不是不可用');
    assert.ok(Number.isFinite(result), '应给一个有限时刻（当日 24:00 的保守上界）');
    // 应落在「今天结束」附近（UTC+8）
    const diff = Math.abs(result - NOW);
    assert.ok(diff <= 2 * DAY, `降级值应接近当日结束，实际差 ${(diff / DAY).toFixed(2)} 天`);
}

// ---- 3) 无每日积分、但有奖励积分 ⇒ NEVER（永久，排最后） ----
{
    stubFetch({
        balance: { available_points: 400, daily_points: 0, reward_points: 400, topup_points: 0 },
        bills: [],
    });
    assert.equal(await raccoonExpiry(cred), NEVER, '只剩永久积分时应返回 NEVER');
}

// ---- 4) 所有桶为 0 ⇒ UNUSABLE（剔除） ----
{
    stubFetch({
        balance: { available_points: 0, daily_points: 0, reward_points: 0, topup_points: 0 },
        bills: [],
    });
    assert.equal(await raccoonExpiry(cred), UNUSABLE, '全空时应 UNUSABLE');
}

// ---- 5) 余额查询失败 ⇒ UNUSABLE ----
{
    stubFetch({ balance: null, bills: [], failBalance: true });
    assert.equal(await raccoonExpiry(cred), UNUSABLE, '余额查不到时应 UNUSABLE（不猜）');
}

// ---- 6) 必须已登记进 WIRED_EXPIRY_PROVIDERS（否则候选层被静默剔除）----
{
    assert.ok(WIRED_EXPIRY_PROVIDERS.includes('raccoon'),
        'raccoon 必须在 WIRED_EXPIRY_PROVIDERS 里，否则折算恒 UNUSABLE（本仓库该陷阱复发 7 次）');
}

console.log('PASS 浣熊临期：取最早未过期 expire_at / 账单失败降级当日 / 永久为 NEVER / 全空 UNUSABLE / 已登记');