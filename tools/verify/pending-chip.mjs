import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 聚合渠道「还没发过请求」时那颗占位胶囊的尺寸契约（用户 2026-12-04 第二次报障）。
//
// 现象：切到聚合渠道时，输入区下方那行会冒出「聚合 · 待首次请求」，
// 它的高度顶到接近真胶囊（22px），窄屏上把输入框那一行抬高了一点点，
// 用户看到的是「输入框被顶上来了」。
//
// 契约（两条，缺一条就复发）：
//   ① 尺寸必须**比真胶囊小**（≤20px 高、字号 ≤11px）—— 那一行的高度由最高子元素
//      决定，占位做到 22px 就会参与决定行高；比胶囊矮则永远顶不动。
//   ② 文案必须**短**（≤8 个字符）—— 窄屏上长文案会挤到换行/截断，同样顶高那一行。
//      完整解释放 `title`，不占版面。

const src = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');

// ── ① 尺寸 ──
const rule = /\n\.dim-jh-badgePending \{([^}]*)\}/.exec(src);
assert.ok(rule !== null, '必须存在 .dim-jh-badgePending 的基类规则（1.7.71 曾被误删，见 CHANGELOG）');
const body = rule[1];

const height = /height:\s*(\d+)px/.exec(body);
assert.ok(height !== null, '占位胶囊必须显式给 height，不能靠内容撑开');
const heightPx = Number(height[1]);
assert.ok(heightPx <= 20, `占位胶囊高度必须 ≤20px（真胶囊 22px），实测 ${heightPx}px`);

const fontSize = /font-size:\s*(\d+(?:\.\d+)?)px/.exec(body);
assert.ok(fontSize !== null, '必须显式给 font-size，否则继承正文（会明显偏大）');
const fontSizePx = Number(fontSize[1]);
assert.ok(fontSizePx <= 11, `字号必须 ≤11px，实测 ${fontSizePx}px`);

const lineHeight = /line-height:\s*([\d.]+)/.exec(body);
assert.ok(lineHeight !== null, '必须显式给 line-height（不然会按字号 ×1.5 撑高）');
assert.ok(Number(lineHeight[1]) <= 1.2, `line-height 必须压紧（≤1.2），实测 ${lineHeight[1]}`);

assert.match(body, /white-space:\s*nowrap/, '不得换行');

// 真胶囊的高度作为对照基准：占位必须严格小于它
const capRule = /\n\.dim-jh-cap \{([^}]*)\}/.exec(src);
assert.ok(capRule !== null, '必须存在 .dim-jh-cap 的基类规则');
const capHeight = Number(/height:\s*(\d+)px/.exec(capRule[1])?.[1] ?? 0);
assert.ok(capHeight > 0, '真胶囊应有显式高度');
assert.ok(heightPx < capHeight, `占位（${heightPx}px）必须严格矮于真胶囊（${capHeight}px）`);

// ── ② 文案 ──
const renderAt = src.indexOf('className: "dim-jh-badgePending"');
assert.ok(renderAt > 0, '应能找到占位胶囊的渲染处');
const text = /createElement\("span", \{ key: "text" \}, "([^"]+)"\)/.exec(src.slice(renderAt, renderAt + 900));
assert.ok(text !== null, '应能在渲染处找到占位文案');
const label = text[1];
assert.ok([...label].length <= 8, `占位文案必须 ≤8 字符，实测「${label}」(${[...label].length} 字符)`);
assert.ok(!label.includes('待首次请求'), '不得再用「聚合 · 待首次请求」这种长文案');

// ── ③ 完整解释仍在 title 里（文案缩短不能丢信息） ──
const block = src.slice(src.indexOf('className: "dim-jh-badgePending"'), src.indexOf('className: "dim-jh-badgePending"') + 700);
assert.match(block, /title:\s*"[^"]*聚合[^"]*渠道/, '缩短文案后，完整说明必须留在 title 里');

console.log('pending-chip ✓ 比真胶囊矮 / 字号压到 10px / 文案 ≤8 字符 / 说明留在 title');