// WorkBuddy 国际版：签到与活跃的「什么时候能领」不是一回事。
// 运行：node tools/verify/workbuddy-settle-time.mjs
//
// 用户 2026-12-12 原话：
//   「一个签到是加 25，一个活跃是加 30…活跃它好像是要到几点才会增加的，不像签到
//     它晚上签到它就可以签到成功了。而且活跃的它是次日才可以领。」
//
// records-ledger 实拍（UTC+8）：
//   12-11 10:02  签到 → 「签到活动未开启」
//   12-12 00:00  签到 → 25 分，附注「活跃已上报（连登 2 天）」
// ⇒ 签到当天就能成（活动开着时）；活跃是**次日**才结算成积分包
//   （用户在 12-12 00:00 看到的是 12-11 那次的活跃 30）。
//
// 这条用例锁的是「别把两者当成同一件事」：一是签到**绝不**依赖活跃，
// 二是活跃那一发有总预算、不会把签到拖死。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../../lib/workbuddy-intl-activity.js', import.meta.url), 'utf8');
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const CODE = strip(SRC);

// ---- 1) 保活对话（活跃那一条腿）必须在总预算内、失败不判死 ----
{
    assert.match(CODE, /KEEP_TOTAL_BUDGET_MS/, '必须有总预算（否则会拖住签到）');
    assert.match(CODE, /remaining\(\)/, '每一发都要按剩余预算夹取');
    // 活跃失败绝不能让签到变红：keepWorkBuddyIntlActivity 只回字符串/undefined，不抛
    assert.doesNotMatch(CODE, /throw new Error\('活跃/, '活跃链路不许抛错把签到带成失败');
    assert.match(CODE, /credited/, '要把「是否计入」单独报出来，而不是笼统成功/失败');
}

// ---- 2) 签到那条腿（credits.js）**不** import 活跃链路 ----
{
    const credits = strip(readFileSync(new URL('../../lib/credits.js', import.meta.url), 'utf8'));
    assert.doesNotMatch(credits, /workbuddy-intl-activity/,
        '`claimDailyCheckin` 不许依赖活跃链路 —— 用户明确说「签到晚上就能成功」，两者必须解耦');
}

// ---- 3) 次日到账这件事必须在用户可见处说清 ----
{
    const idx = strip(readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8'));
    // 面板上「活跃(次日)」的桶名由页面负责，这条只锁后端不谎报「即时到账」
    assert.doesNotMatch(CODE, /活跃已到账/, '活跃那一发不许自称「已到账」（它次日才结算）');
}

console.log('PASS WB 结算口径：签到与活跃解耦 / 活跃有预算且不判死 / 不谎报即时到账');
