// 限流（原「限额」）文案与清除入口用例。运行：node tools/verify/rate-limit-ui.mjs
//
// 守的是 2026-11-29 的报障：Loomy 明明能用，插件却显示「限额」；刷新也不消失，只能重启。
// 查明两件事：
//   1. 那一格的语义是「该账号在某模型上撞了限流/额度冷却、被自动跳过」，不是「余额用尽」——
//      文案写「限额」会让人误解成额度没了。
//   2. 「重置」按钮的 onclick 只是一句 toast（写着「原型仅提示」）⇒ 用户**没有任何入口**
//      清掉卡住的冷却，只能重启 App。后端 `accountReset` 早就能清，只是没接上。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
// ⚠️ 文案类断言只看**实际代码**，不看注释：注释里会引用旧文案（说明「为什么要改」），
//    把注释算进来会一直误报。
const html = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/[^\n]*$/gm, '');

// ---- 1) 文案：warn 一律叫「限流」，不能再出现「限额」 ----
{
    const stMeta = /var ST_META=\{[^}]*\}/.exec(html);
    assert.ok(stMeta !== null, 'ST_META 应存在');
    assert.match(stMeta[0], /warn:\[['"]warn['"],\s*['"]限流['"]\]/, 'ST_META 的 warn 文案应为「限流」');
    assert.doesNotMatch(stMeta[0], /限额/, 'ST_META 不得再用「限额」');
    assert.ok(!html.includes("'限额跳过'"), '渠道详情里不得再写「限额跳过」');
    assert.ok(!html.includes("'限额中'"), '重测提示里不得再写「限额中」');
    assert.ok(!html.includes('限额原因'), '详情面板不得再写「限额原因」');
}

// ---- 2) 不得再写死那句猜测式的原因 ----
{
    assert.ok(!html.includes('近 1 小时调用超阈值'), '不应再写死「近 1 小时调用超阈值」这句猜测');
    assert.ok(html.includes('limitDetailHtml(a)'), '详情应改走 limitDetailHtml 渲染真实数据');
    assert.ok(html.includes('modelRateLimits'), '详情必须读真实的 modelRateLimits');
}

// ---- 3) 解禁时刻格式化：把毫秒说成「还剩多久（几点）」 ----
{
    const fmt = /window\.fmtResetAt = function\(ms\)\{[\s\S]*?\n\};/.exec(html);
    assert.ok(fmt !== null, '应存在 fmtResetAt');
    // 用最小 window 桩跑一遍这段函数体
    const win = {};
    // eslint-disable-next-line no-new-func
    new Function('window', `${fmt[0]}`)(win);
    const now = Date.now();
    assert.match(win.fmtResetAt(now + 5 * 60_000), /^\d+ 分钟后（\d\d:\d\d）$/, '分钟级应说「N 分钟后（hh:mm）」');
    assert.match(win.fmtResetAt(now + 3 * 3600_000), /^\d+ 小时后（\d\d:\d\d）$/, '小时级应说「N 小时后」');
    assert.match(win.fmtResetAt(now + 3 * 86400_000), /^\d+ 天后（\d+\/\d+ \d\d:\d\d）$/, '天级应带日期');
    assert.equal(win.fmtResetAt(now - 1000), '已过期');
    assert.equal(win.fmtResetAt(undefined), '时刻未知');
    assert.equal(win.fmtResetAt('abc'), '时刻未知');
}

// ---- 4) 重置按钮必须真的发请求，不能再是 toast 占位 ----
{
    assert.ok(!/onclick="toast\('重置：/.test(html), '「重置」按钮不得还是 toast 占位');
    assert.ok(/onclick="window\.resetChannelLimits\(this\)"/.test(html), '「重置」按钮应调用 resetChannelLimits');
    const fn = /window\.resetChannelLimits = function\(btn\)\{[\s\S]*?\n\};/.exec(html);
    assert.ok(fn !== null, '应存在 resetChannelLimits');
    assert.ok(fn[0].includes("/accounts/") && fn[0].includes('/reset'), '必须真的调 /accounts/{id}/reset');
    assert.ok(fn[0].includes('refreshAll'), '清完应刷新列表');
    // 必须是串行：每次 reset 都是「读整表→改→写回」，并发会互相覆盖。
    assert.ok(!fn[0].includes('Promise.all'), 'reset 不得并发（会互相覆盖写入）');
    assert.ok(fn[0].includes('step(i+1)'), '应逐个串行处理');
}

// ---- 5) 没有冷却时不该乱发请求 ----
{
    const fn = /window\.resetChannelLimits = function\(btn\)\{[\s\S]*?\n\};/.exec(html)[0];
    assert.ok(fn.includes('没有需要清除的限流标记'), '无冷却时应直接提示，不发请求');
    assert.ok(fn.includes('Date.now()'), '判据必须看是否**未过期**，而不是「有键就算」');
}

console.log('PASS 限流文案：warn=限流 / 真实解禁时刻 / 重置按钮真清除且串行');