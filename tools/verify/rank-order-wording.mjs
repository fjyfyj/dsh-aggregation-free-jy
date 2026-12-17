// 链路排序切换的**界面提示文案**必须说「免费优先 → 按积分到期排序」。
//
// ## 为什么
//
// 2.5.5 把排序改成「免费优先 → 临期升序」并删掉了倍率判据，但界面上的提示还停留在
// 旧口径（「自动挑快过期的先用」「同档再挑便宜的」）—— 用户 2026-12-17 报障：
//
// > 「你上面做的那个搞那个免费模型优先的，在你切换到那个到期积分优先的时候，
// >   它产出那个提示你加一个免费优先，然后到按积分到期排序。」
//
// 提示写错比不写更糟：用户照着提示理解行为，会以为「点开了就是按到期排」，
// 看不到免费优先这一层（本仓库红线：面板显示的语义与真实轮换顺序不得分叉）。
//
// ## 判据
//
// 1. 切换排序的 toast 文案必须含「免费优先」与「按积分到期排序」；
// 2. 内置「幸运儿」卡片说明（已开启态）必须含「免费优先」与「按积分到期排序」；
// 3. 幸运儿开关的 toast 必须含「免费优先」；
// 4. 旧的「同档再挑便宜的」不得再出现在用户可见文案里（倍率已不参与排序）。
//
// ⚠️ 只查**用户可见文案**：注释里的历史说明不算（先剥注释再匹配，本仓红线）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

/** 剥掉 JS 块注释与行注释（只剥注释，不剥字符串 —— 文案就在字符串里）。 */
function stripComments(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
}
const visible = stripComments(html);

// ── 判据 1：切换排序的 toast ────────────────────────────────────────────────
const toastMatch = /「'\+r\.name\+'」改为：([^']+)'/.exec(visible);
assert.ok(toastMatch !== null, '找不到「切换排序」的 toast 文案（`「+r.name+」改为：…`）');
const toastText = toastMatch[1];
assert.ok(toastText.includes('免费优先'),
    `切换排序的 toast 必须写「免费优先」，实际：${toastText}`);
assert.ok(toastText.includes('按积分到期排序'),
    `切换排序的 toast 必须写「按积分到期排序」，实际：${toastText}`);

// ── 判据 2：幸运儿卡片（已开启态）的说明 ────────────────────────────────────
const luckyCard = /已开启：候选按[^']*'/.exec(visible);
assert.ok(luckyCard !== null, '找不到幸运儿卡片「已开启」的说明文案');
assert.ok(luckyCard[0].includes('免费优先'),
    `幸运儿卡片说明必须写「免费优先」，实际：${luckyCard[0]}`);
assert.ok(luckyCard[0].includes('按积分到期排序'),
    `幸运儿卡片说明必须写「按积分到期排序」，实际：${luckyCard[0]}`);

// ── 判据 3：幸运儿开关的 toast ─────────────────────────────────────────────
const luckyToast = /幸运儿已开启：[^']*'/.exec(visible);
assert.ok(luckyToast !== null, '找不到幸运儿开关的 toast 文案');
assert.ok(luckyToast[0].includes('免费优先'),
    `幸运儿开关 toast 必须写「免费优先」，实际：${luckyToast[0]}`);

// ── 判据 4：用户可见文案里不得再有「同档再挑便宜的」 ────────────────────────
assert.ok(!/同档再挑便宜|同档挑便宜/.test(visible),
    '用户可见文案里不得再出现「同档再挑便宜的」（倍率已不参与排序）');

// ── 判据 5：按钮标签也不能只说「快过期优先」而丢掉免费优先 ──────────────────
const labelMatch = /r\.order==='expiry'\?'([^']+)':'按顺序'/.exec(visible);
assert.ok(labelMatch !== null, '找不到排序按钮的标签');
assert.ok(labelMatch[1].includes('免费'),
    `排序按钮标签必须体现免费优先，实际：${labelMatch[1]}`);

console.log(`  toast: ${toastText}`);
console.log(`  按钮: ${labelMatch[1]}`);
console.log('rank-order-wording: ok');
