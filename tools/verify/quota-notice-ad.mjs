// 「额度用尽被包装成 200 + 广告正文」识别用例。
// 运行：node tools/verify/quota-notice-ad.mjs
//
// 守的是 2026-12-02 用户报障：肖恩某号额度耗尽时回 HTTP 200 + 一段开卡广告，
// 适配器当成正常回答透给用户，于是**不换号、不换渠道**，任务直接结束。
//
// 用户给的原文（必须命中，且要在嗅探窗口 120 字内命中）：
//   「🔔 「deepseek-v4.1-flash」标价 200 额度/次，你的可用额度已于当前到期
//    （你现在只剩 48 额度，不够扣一次）；每日签到领额度，攒够就能用。
//    想不限次数用可开周卡或月卡（限时周卡减 15 元仅 34.9 元、月卡减 30 元，
//    DeepSeek 无限月卡 68 元，不限次数/额度/Token），
//    免登录直充原密钥购买请到 https://go.toter.me/q/b5tpg-aozr-fda4f4bc17」
//
// ⚠️ 反向同样重要：**误杀正常回答**比漏判更糟（用户的问题被一句「额度不足」顶掉，
// 且没有任何报错）。所以下面一半用例是「不该命中」。
import assert from 'node:assert/strict';
import { looksLikeQuotaNotice, QUOTA_NOTICE_SNIFF_LIMIT } from '../../lib/quota-notice.js';

const AD = '🔔 「deepseek-v4.1-flash」标价 200 额度/次，你的可用额度已于当前到期'
    + '（你现在只剩 48 额度，不够扣一次）；每日签到领额度，攒够就能用。'
    + '想不限次数用可开周卡或月卡（限时周卡减 15 元仅 34.9 元、月卡减 30 元，'
    + 'DeepSeek 无限月卡 68 元，不限次数/额度/Token），'
    + '免登录直充原密钥购买请到 https://go.toter.me/q/b5tpg-aozr-fda4f4bc17';

// ── 1) 用户原文必须命中 ──────────────────────────────────────────────────
assert.equal(looksLikeQuotaNotice(AD), true, '用户报障的原文必须被识别为额度广告');

// ── 2) 必须在**嗅探窗口内**就命中（否则缓冲放行，广告照样透出去） ───────
{
    let hitAt = -1;
    for (let i = 1; i <= AD.length; i++) {
        if (looksLikeQuotaNotice(AD.slice(0, i))) { hitAt = i; break; }
    }
    assert.ok(hitAt > 0, '必须在某个前缀上命中（逐字到达的流式场景）');
    assert.ok(hitAt <= QUOTA_NOTICE_SNIFF_LIMIT,
        `命中点 ${hitAt} 必须落在嗅探窗口 ${QUOTA_NOTICE_SNIFF_LIMIT} 之内`);
}

// ── 3) 广告变体：同一套话术改几个字，仍要命中 ──────────────────────────
{
    const variants = [
        '标价 300 额度/次，可用额度已于今日到期',
        '🔔 本模型标价 500 额度/次',
        '你现在只剩 12 额度，不够扣一次',
        '限时周卡减 20 元，仅需 29.9 元',
    ];
    for (const v of variants) {
        assert.equal(looksLikeQuotaNotice(v), true, `变体应命中：${v}`);
    }
}

// ── 4) 正常回答**不得**误杀（反向守卫，最重要） ─────────────────────────
{
    const normal = [
        // 用户在正常询问计费 —— 回答里必然出现「额度」「标价」这类词
        '肖恩AI 的额度是按模型计费的，不同模型消耗不同。',
        '这个模型标价多少要看平台说明，我这边看不到具体价格。',
        '你可以每天签到领额度，坚持下来能攒不少。',
        // 讨论站点本身但不含广告骨架
        'go.toter.me 是一个模型聚合站，额度用完后需要签到补充。',
        // 代码/技术回答里出现「额度」纯属巧合
        'const quota = await getQuota(); // 这里返回剩余额度',
        // 空白与超长
        '',
        '这是一段很长的正常回答。'.repeat(400),
    ];
    for (const text of normal) {
        assert.equal(looksLikeQuotaNotice(text), false, `不得误杀：${JSON.stringify(text.slice(0, 40))}`);
    }
}

// ── 5) 结构化骨架必须**独立于域名**也能命中 ─────────────────────────────
//    广告的计费提示在开头、购买链接在末尾；嗅探期只攒 120 字，那时还没有域名。
{
    const noHost = '标价 200 额度/次，你的可用额度已于当前到期';
    assert.equal(looksLikeQuotaNotice(noHost),
        true, '没有域名时也必须靠骨架命中（否则 120 字窗口内永远判不出）');
}

console.log('quota-notice-ad ✓ 原文命中 / 窗口内命中 / 变体命中 / 正常回答不误杀');