import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 面板必须是**一整块**滚动，内部分区不许各自限高（用户 2026-12-20 报障）。
//
// ## 用户原话
//
// > 「我只要调那个尺寸之后，它的那个显示字体就会有一些地方遮挡起来，因为它的面板
// >   是按区块分的，所以说只要一放大缩小之后，它就会把那个显示区块减少，但是字体大小
// >   还是不变，然后导致它显示挡住了一整个字体，只留字体最后底下那一点，
// >   你可以把它弄成一整块面板吗？」
//
// ## 病根（别改回去）
//
// `--capv-body-h` / `--capv-sec-h` 是**按缩放折算过的固定高度**，字号却是固定 px。
// 缩放调小 ⇒ 可视区变矮、字宽不变 ⇒ 一行字被切得只剩底部一截。
//
// ## 契约
//
// ① `.dim-jh-capList` 与 `.dim-jh-capPanel .dim-jh-badgeSection` **不得**再有 max-height；
// ② 这两个类要 `overflow: visible`（分区自己滚 = 又会切字）；
// ③ `.dim-jh-capPanel` 自身保留 max-height + overflow-y:auto（唯一滚动容器）；
// ④ 客户端不再下发 `--capv-sec-h`（那个变量已经没有消费方，留着会让人以为还能切）。

const client = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

/** 剥注释再匹配（本仓库踩过多次「注释里写了也算通过」）。 */
const strip = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');
const css = strip(client);

/** 取某个选择器的规则体（第一个匹配）。 */
const ruleOf = (src, selector) => {
    const at = src.indexOf(selector);
    if (at < 0) return null;
    const open = src.indexOf('{', at);
    const close = src.indexOf('}', open);
    if (open < 0 || close < 0) return null;
    return src.slice(open + 1, close);
};

// ── ① 分区不再限高 ──
{
    const list = ruleOf(css, '.dim-jh-capList {');
    assert.ok(list !== null, '要能找到 .dim-jh-capList 规则');
    assert.doesNotMatch(list, /max-height/, '其他渠道列表不得再自限高（会把一行字切成半行）');
    assert.match(list, /overflow:\s*visible/, '列表要 overflow: visible，交给面板整块滚');

    const sec = ruleOf(css, '.dim-jh-capPanel .dim-jh-badgeSection {');
    assert.ok(sec !== null, '要能找到 .dim-jh-capPanel .dim-jh-badgeSection 规则');
    assert.doesNotMatch(sec, /max-height/, '账号明细 / 签到结果不得再自限高');
    assert.match(sec, /overflow:\s*visible/, '这两个小格子也要 overflow: visible');
}

// ── ③ 面板是唯一滚动容器 ──
{
    const panel = ruleOf(css, '.dim-jh-capPanel {');
    assert.ok(panel !== null, '要能找到 .dim-jh-capPanel 规则');
    assert.match(panel, /max-height:\s*min\(/, '面板自身要有高度上限');
    assert.match(panel, /overflow-y:\s*auto/, '超出时面板整块滚');
}

// ── ④ 不再下发 --capv-sec-h ──
{
    assert.doesNotMatch(client, /"--capv-sec-h"/, '客户端不得再下发 --capv-sec-h（已无消费方）');
    assert.doesNotMatch(css, /var\(--capv-sec-h/, 'CSS 里不应再有 var(--capv-sec-h) 消费点');
    // 面板整体上限要跟着配置算，不是写死一个数
    assert.match(client, /CAP_CHROME_EST/, '面板高度上限要按「固定部分 + bodyH」估算');
    assert.match(client, /maxHeight:\s*`min\(\$\{Math\.max\(240, panelMax\)\}px, 62vh, 560px\)`/,
        '上限要夹在合理区间（不低于 240px、不高于 62vh / 560px）');
}

// ── 附：网页端不能再说「这个值切分区」 ──
{
    /* ⚠️ 2026-12-20 抽屉重排后，这句解释改成「面板一整块滚动」写在
       「面板高度参考」那一项的提示里（不再单独一行 cap-note）。 */
    assert.match(strip(html), /面板是<b>一整块滚动<\/b>的/,
        '网页端要给用户解释：这个值不再切分区');
}

console.log('capsule-panel-single-scroll ✓ 分区不限高 + 面板整块滚 + 字号不被切');
