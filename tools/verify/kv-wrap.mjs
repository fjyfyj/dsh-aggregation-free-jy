// 账号详情里「长文案必须换行、不得省略号截断」用例。
// 运行：node tools/verify/kv-wrap.mjs
//
// 守的是 2026-11-29 的报障：账号底下「今日已领额度」那行显示成
// `1420 积分 · 本插件今日已到账（再次点击会显` —— 被截断。
// 根因：`.kv b` 是 `overflow:hidden; text-overflow:ellipsis; white-space:nowrap`，
// 而领取提示是一整句话。同类长文案还有「不可用原因」「限流原因」。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
// 只看代码，不看注释（注释里会引用旧文案说明「为什么改」）。
const html = raw.replace(/\/\*[\s\S]*?\*\//g, '');

// ---- 1) `.kv b` 的默认仍截断（短值需要它），但必须有 `wrap` 例外 ----
{
    const base = /\.kv b\{([^}]*)\}/.exec(html);
    assert.ok(base !== null, '应存在 .kv b 样式');
    assert.match(base[1], /text-overflow:ellipsis/, '短值仍用省略号是可接受的默认');

    const wrap = /\.kv b\.wrap\{([^}]*)\}/.exec(html);
    assert.ok(wrap !== null, '应存在 .kv b.wrap 例外样式');
    const body = wrap[1];
    assert.match(body, /white-space:normal/, 'wrap 必须换行');
    assert.doesNotMatch(body, /text-overflow:ellipsis/, 'wrap 不得用省略号');
    assert.match(body, /min-width:0/, 'flex 项没有 min-width:0 时不会收缩到内容宽度以下，仍会溢出');
    assert.match(body, /overflow-wrap:anywhere|word-break:break-word/, '长串（无空格）也要能断');
}

// ---- 2) 三个已知的长文案都必须挂 wrap ----
{
    const rows = [
        ['今日已领额度', 'kv-clm'],
        ['不可用原因', null],
        ['限流详情', null],
    ];
    for (const [label] of rows) {
        const re = new RegExp(`<span>${label}</span><b class="([^"]*)"`);
        const hit = re.exec(html);
        assert.ok(hit !== null, `没找到「${label}」这一行的 b 元素`);
        assert.match(hit[1], /wrap/, `「${label}」的值必须挂 wrap（否则会被省略号截断）`);
    }
}

// ---- 3) 领取提示的完整文案不得被代码截断 ----
{
    // 代码里不得对领取文案做 slice/substring
    /**
     * ⚠️ 2026-12-12 更新：这段赋值从「一行」变成了**三元表达式**
     * （WB 的活跃那条腿要单独说一句，见 `wb-claim-badge.mjs`）。
     * 旧判据锚的是 `textContent=fmtPts(a.clm)` 紧跟换行，改结构后必然红的不是回归。
     * ⇒ 改成「找到这段赋值所在的整块（到分号为止）」，再检查块里没有截断。
     */
    const at = html.indexOf("el.querySelector('.kv-clm').textContent");
    assert.ok(at !== -1, '没找到领取文案的赋值');
    // 取到该语句结束（三元里可能有多行，最长给 1200 字符）
    const block = html.slice(at, at + 1200);
    assert.ok(!/\.(slice|substring|substr)\(/.test(block.split(';')[0]), '领取文案不得被 slice 截断');
    assert.ok(html.includes('本插件今日已到账'), '完整文案应保留');
}

// ---- 4) 不能靠把字号压到看不清来「解决」 ----
{
    const wrap = /\.kv b\.wrap\{([^}]*)\}/.exec(html)[1];
    const size = /font-size:\s*([\d.]+)px/.exec(wrap);
    if (size !== null) assert.ok(Number(size[1]) >= 10, `wrap 的字号 ${size[1]}px 太小，应保留可读性`);
}

console.log('PASS 详情长文案：领取提示/不可用原因/限流原因都能换行不截断');