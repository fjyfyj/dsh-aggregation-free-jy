// 展开面板里的按钮必须跟面板同一套配色（用户 2026-12-18 报障）：
//   > 「展开后那个签到，还有那个全部渠道签到，它那个按钮为什么是白色的呀？
//   >   不应该是和这个展开后的小面板相同配色的吗？怎么是纯白的按钮？」
//
// 根因：面板是**固定深色卡片**（.dim-jh-capPanel，--capv-* 变量），而签到按钮用的是
// 宿主 token（--dsw-alias-bg-layer-2 等）—— 浅色主题下就是近白底，
// 压在深色卡片上就是一块纯白按钮。原来 .dim-jh-capPanel .dim-jh-badgeAction
// 只改了圆角和 :hover，没改底色/描边/字色。
//
// 本闸门守：
//   ① 面板内 .dim-jh-badgeAction 的底色/描边/字色都被覆盖成卡片配色（不得再出现 dsw token）；
//   ② 与「刷新」按钮（.dim-jh-capBtn）同一套 rgba 底色（视觉一致，不跳出去）；
//   ③ 主操作（全部渠道签到）用品牌色半透明底、不是实心白。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const client = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');

/** 取某条 CSS 规则（选择器 → 声明块）。 */
function rule(selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`\\n${escaped}\\s*\\{([^}]*)\\}`, 'u').exec(client);
    assert.ok(m !== null, `找不到规则 ${selector}`);
    return m[1];
}

// ① 面板内签到按钮：底色/描边/字色都要覆盖
{
    const body = rule('.dim-jh-capPanel .dim-jh-badgeAction');
    assert.match(body, /background:\s*rgba\(255,255,255,\.\d+\)/u,
        '底色必须是卡片自己的半透明白，不能再继承宿主的 --dsw-alias-bg-layer-2（浅色主题下就是纯白）');
    assert.match(body, /border:\s*1px solid rgba\(255,255,255,\.\d+\)/u, '描边要用卡片配色');
    assert.match(body, /color:\s*var\(--capv-/u, '字色必须用卡片变量');
    assert.equal(/--dsw-alias/u.test(body), false,
        '面板内的签到按钮不许再引用宿主 token（那就是白底来源）');
}

// ② 与「刷新」按钮同色系
{
    const refresh = rule('.dim-jh-capBtn');
    const claim = rule('.dim-jh-capPanel .dim-jh-badgeAction');
    const bgOf = (src) => /background:\s*([^;]+);/u.exec(src)?.[1]?.trim();
    assert.equal(bgOf(claim), bgOf(refresh),
        `签到按钮的底色要与「刷新」按钮一致（现在 ${bgOf(claim)} vs ${bgOf(refresh)}）—— 同一张卡片里的按钮必须一个样`);
}

// ③ 主操作（全部渠道签到）= 品牌色半透明底，不是实心白
{
    const main = rule('.dim-jh-capPanel .dim-jh-badgeClaimRow .dim-jh-badgeAction:last-child');
    assert.match(main, /background:\s*rgba\(76,141,255,\.\d+\)/u, '主操作要用品牌蓝半透明底');
    assert.equal(/#fff\b|white/u.test(main), false, '主操作不许出现纯白底');
}

// ④ 渲染侧对照：签到按钮确实带 .dim-jh-badgeAction（否则上面的覆盖命中不到）
{
    const at = client.indexOf('function renderClaim()');
    assert.ok(at > 0, '要有 renderClaim');
    const fn = client.slice(at, at + 4000);
    assert.ok((fn.match(/className: "dim-jh-badgeAction"/gu) || []).length >= 2,
        '本渠道签到与全部渠道签到都要用 .dim-jh-badgeAction');
}

// ⑤ 面板内**整块白底**也要压平（用户 2026-12-18 第二次报障：
//    「变白的不仅是那两个按钮，它们下面那个签到详情，整个背景是白的」）
{
    const flat = /\n\.dim-jh-capPanel \.dim-jh-badgeClaim,[\s\S]{0,400}?\{([^}]*)\}/u.exec(client);
    assert.ok(flat !== null, '面板内要有「宿主浅色块压平」那条规则（签到分区/自动签到状态/订阅行）');
    assert.match(flat[1], /background:\s*rgba\(255,255,255,\.\d+\)/u, '这些块要用卡片半透明白底');
    assert.equal(/--dsw-alias-bg/u.test(flat[1]), false, '压平规则里不许再引用宿主底色');
    // 四个已知会铺白底的块都要被点名
    const block = client.slice(client.indexOf('.dim-jh-capPanel .dim-jh-badgeClaim,'),
        client.indexOf('.dim-jh-capPanel .dim-jh-capBtn') === -1 ? undefined : undefined);
    const head = client.slice(client.indexOf('.dim-jh-capPanel .dim-jh-badgeClaim,'),
        client.indexOf('.dim-jh-capPanel .dim-jh-badgeClaim {'));
    for (const cls of ['dim-jh-badgeClaim', 'dim-jh-badgeAutoStatus', 'dim-jh-badgeRow'])
        assert.ok(head.includes(cls), `压平规则必须覆盖 ${cls}（它就是那块白底）`);
}

// ⑥ 自动签到状态块里的小「×」关闭按钮（用户 2026-12-19 报障：它还是白的）
{
    const close = rule('.dim-jh-capPanel .dim-jh-badgeAutoClose');
    assert.match(close, /background:\s*rgba\(255,255,255,\.\d+\)/u,
        '关闭按钮的底色必须是卡片半透明白，不能继承宿主的 bg-layer-1（浅色主题下就是纯白方块）');
    assert.match(close, /border:\s*1px solid rgba\(255,255,255,\.\d+\)/u, '关闭按钮描边要跟卡片走');
    assert.match(close, /color:\s*var\(--capv-/u, '关闭按钮字色要用卡片变量');
    assert.equal(/--dsw-alias/u.test(close), false, '关闭按钮不许再引用宿主 token');
    /* 偏好分段控件与下拉框同样是宿主底 → 也要压平 */
    assert.match(rule('.dim-jh-capPanel .dim-jh-badgePref'), /background:\s*rgba\(255,255,255,\.\d+\)/u,
        '偏好分段控件容器也要用卡片底色');
    assert.match(rule('.dim-jh-capPanel .dim-jh-badgeSelect'), /background:\s*rgba\(255,255,255,\.\d+\)/u,
        '下拉框也要用卡片底色');
}

console.log('capsule-button-theme ✓ 签到按钮/关闭按钮/白底块都用卡片配色 / 与刷新同底 / 主操作为品牌蓝半透明');
