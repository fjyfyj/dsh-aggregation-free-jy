import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// 胶囊面板尺寸抽屉的重排（用户 2026-12-20）。
//
// ## 用户原话
//
// > 「你再把那个在插件里面改那个面板长度宽度那个地方，把它全部重排一遍，合理一点，
// >   排的够清楚一点，然后使它调的时候也能更清楚合理。因为感觉我现在进去调，感觉一眼
// >   望过去都是蒙蒙的，都不知道是调啥，哪个该怎么调？而且它显示的也与它实际的不符。」
//
// ## 契约
//
// ① 抽屉分成带编号的分组（预设 / 面板尺寸 / 两颗胶囊 / 保存），不再是一条平铺长龙；
// ② 每个可调项是独立小卡片，标出「名字 + 当前实际值 + 上下限」；
// ③ 所有派生值（实际宽度 / 面板最高 / 约几行）走**唯一**的 `capSummary()`，
//    与客户端 `wrapPopover` 的算法对齐（否则又是「显示与实际不符」）；
// ④ 顶部小字与保存回执也要读同一个口径，不能各算一遍。

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const client = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');

/** 剥注释再匹配（本仓库踩过多次「注释里写了也算通过」）。 */
const strip = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');
const js = strip(html);

// ── ① 分组结构 ──
{
    assert.match(js, /cap-sec\{/, '要有 .cap-sec 分组样式');
    assert.match(js, /cap-sec-h\{/, '每组要有标题样式');
    assert.match(js, /cap-field\{/, '每个可调项要独立成卡片');
    assert.match(js, /cap-fh\{/, '卡片头部要有「名字 + 当前值」');
    assert.match(js, /cap-fd\{/, '卡片要标出下限与上限');
    assert.match(js, /cap-tip\{/, '要有解释文字样式');

    const render = js.slice(js.indexOf('function capRender()'));
    assert.match(render, /cap-sec"/, '渲染里要分组装节');
    // 四组标题：预设 / 面板 / 两颗胶囊 / 保存
    for (const [what, label] of [
        ['预设', '先挑一个起点'],
        ['面板', '展开后的面板多大'],
        ['胶囊', '输入框旁边那两颗'],
        ['保存', '保存'],
    ]) {
        assert.match(render, new RegExp('<b>' + label + '</b>'), `要有「${what}」这一组`);
    }
}

// ── ② 每项卡片：值与上下限都要在 ──
{
    const render = js.slice(js.indexOf('function capRender()'));
    // 四个滑杆项 + 两个档位组
    // 每个滑杆项以 `field('id','名字',...)` 的形式出现
    for (const [id, name] of [
        ['width', '面板宽度'],
        ['maxvw', '最多占屏宽'],
        ['scale', '整体缩放'],
        ['bodyH', '面板高度参考'],
    ]) {
        assert.match(render, new RegExp(`field\\('${id}','${name}'`), `要有「${name}」这一项（field(${id})）`);
    }
    // 两个档位项以 `segs('名字',...)` 出现
    assert.match(render, /segs\('积分胶囊（显示余额那颗）'/, '要有积分胶囊那一项');
    assert.match(render, /segs\('占位小球（「聚合 · 待发」）'/, '要有占位小球那一项');
    // 上下限：滑杆的 min/max 现在是在 field() 里拼的，范围作为实参传入
    assert.match(render, /field\('width','面板宽度','px',236,380,4,/, '面板宽度范围 236–380 要传给 field');
    assert.match(render, /field\('maxvw','最多占屏宽','%',60,96,2,/, '占屏宽范围 60–96 要传给 field');
    assert.match(render, /field\('scale','整体缩放','×',0\.8,1\.25,0\.05,/, '缩放范围 0.8–1.25 要传给 field');
    assert.match(render, /field\('bodyH','面板高度参考','px',56,200,4,/, '高度范围 56–200 要传给 field');
    /* 这四组范围必须与后端 `CAPSULE_RANGE` 一致（两处一起改）。
       ⚠️ 刻意**不 import** `ui-settings.js`：它经 `jet-hub-store.js` 拉
       `@deepseek-ai/schemastery`，而 regress 是在 `cd /tmp` 下跑的、解析不到
       那个包（整条闸门会以 ERR_MODULE_NOT_FOUND 假红）。⇒ 直接读源码里的字面量。 */
    const settings = readFileSync(new URL('../../lib/ui-settings.js', import.meta.url), 'utf8');
    const range = /const CAPSULE_RANGE = Object\.freeze\(\{([\s\S]*?)\}\)/.exec(settings);
    assert.ok(range !== null, '要能找到 CAPSULE_RANGE');
    const num = (key) => {
        const m = new RegExp(key + ':\\s*\\[(\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?)\\]').exec(range[1]);
        assert.ok(m !== null, `CAPSULE_RANGE 里要有 ${key}`);
        return [Number(m[1]), Number(m[2])];
    };
    assert.deepEqual(num('width'), [236, 380], '后端宽度范围 236–380（与抽屉一致）');
    assert.deepEqual(num('maxvw'), [60, 96], '后端占屏宽范围 60–96');
    assert.deepEqual(num('scale'), [0.8, 1.25], '后端缩放范围 0.8–1.25');
    assert.deepEqual(num('bodyH'), [56, 200], '后端高度范围 56–200');
}

// ── ③ 派生值唯一口径 ──
{
    assert.match(js, /window\.capSummary = function/, '要有 capSummary 统一口径');
    // 宽度：min(width*scale, maxvw%)，与客户端一致
    assert.match(js, /Math\.min\(width, SCREEN \* maxvw \/ 100\)/, '实际宽度要与客户端同式');
    // 面板上限：178 + bodyH，再夹 240 / 62vh / 560
    assert.match(js, /Math\.min\(Math\.max\(240, 178 \+ bodyH\), SCREEN \* 0\.62, 560\)/,
        '面板高度上限要与客户端同式（240 下限 + 62vh + 560 上限）');
    // ⚠️ bodyH 不得再乘 scale（客户端对面板用的是原始 bodyH）
    const fn = js.slice(js.indexOf('window.capSummary = function'));
    assert.doesNotMatch(fn.slice(0, 600), /bodyH.*\* scale/, 'bodyH 不得再乘 scale（会与客户端对不上）');

    // 渲染必须读它，而不是各算一遍
    const render = js.slice(js.indexOf('function capRender()'));
    assert.match(render, /window\.capSummary\(\)/, '渲染要读 capSummary');
    assert.doesNotMatch(render, /capTotalH\(u\)/, '渲染里不再用旧的 capTotalH 估算');

    // 客户端那套上限口径没变（防止一边改一边没改）
    // ⚠️ 客户端那句在模板字符串里（`min(${...}px, 62vh, 560px)`），
    //    正则要按**源码原文**匹配，不能用求值后的样子。
    assert.match(client, /min\(\$\{Math\.max\(240, panelMax\)\}px, 62vh, 560px\)/,
        '客户端面板上限仍是 240 下限 / 62vh / 560');
}

// ── ④ 顶部小字与保存回执同口径 ──
{
    assert.match(js, /window\.refreshCapLabel = function[\s\S]{0,400}capSummary/,
        '设置页那行数值要走 capSummary');
    assert.doesNotMatch(js, /refreshCapLabel = function[\s\S]{0,600}capTotalH\(u\)/,
        '顶部小字不得再用旧估算');

    const save = js.slice(js.indexOf('window.capSave = function'));
    assert.match(save, /capSummary/, '保存回执要走 capSummary');
}

// ── 附：**真跑** capSummary，与客户端的算法逐项对账 ──
{
    /**
     * 光看正则不够（字符串断言恒真）。这里把抽屉里的 `capSummary` 函数体挖出来
     * 真正求值，再按客户端 `wrapPopover` 的写法算一遍，要求三档完全一致。
     */
    const fn = html.slice(html.indexOf('window.capSummary = function'));
    const end = fn.indexOf('\n};') + 3;
    const code = fn.slice(0, end);
    const ctx = { Math, Number, console };
    ctx.window = { CAPUI: {} };
    vm.createContext(ctx);
    vm.runInContext(code, ctx);

    /** 客户端口径（照抄 wrapPopover 的三行）。 */
    const client = (c) => {
        const scale = Math.min(1.25, Math.max(0.8, Number(c.scale) || 1));
        const width = Math.round((Number(c.width) || 292) * scale);
        const maxvw = Math.min(96, Math.max(60, Number(c.maxvw) || 86));
        const bodyH = Math.round(Math.min(200, Math.max(56, Number(c.bodyH) || 96)));
        const panelMax = Math.round((178 + Math.max(56, Math.round(bodyH * scale))) * 1.0);
        return {
            widthPx: Math.round(Math.min(width, 390 * maxvw / 100)),
            panelH: Math.round(Math.min(Math.max(240, panelMax), 390 * 0.62, 560)),
        };
    };

    for (const cfg of [
        {},
        { width: 380, maxvw: 96, scale: 1.25, bodyH: 200 },
        { width: 236, maxvw: 60, scale: 0.8, bodyH: 56 },
        { width: 338, maxvw: 88, scale: 1.08, bodyH: 132 },
    ]) {
        ctx.window.CAPUI = cfg;
        const got = ctx.window.capSummary();
        const want = client(cfg);
        assert.equal(got.widthPx, want.widthPx,
            `capSummary 的「实际宽」与客户端不一致（${JSON.stringify(cfg)}：${got.widthPx} vs ${want.widthPx}）`);
        assert.equal(got.panelH, want.panelH,
            `capSummary 的「面板最高」与客户端不一致（${JSON.stringify(cfg)}：${got.panelH} vs ${want.panelH}）`);
    }
}

// ── 附：默认档没被重排改掉（同样读源码字面量，不 import） ──
{
    const settings = readFileSync(new URL('../../lib/ui-settings.js', import.meta.url), 'utf8');
    assert.match(settings, /capsule:\s*Object\.freeze\(\{[^}]*pillFz:\s*7/, '积分胶囊默认仍是 7 号');
    assert.match(settings, /capsule:\s*Object\.freeze\(\{[^}]*dockH:\s*7/, '占位小球默认仍是 7 号');
}

console.log('capsule-sheet-layout ✓ 分组卡片重排 + 派生值同口径 + 顶部与回执一致');
