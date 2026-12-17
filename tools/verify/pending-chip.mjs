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

/**
 * ⚠️⚠️ **2026-12-13 第二轮：基类不许再写 height**（用户报「怎么改大小都不变」）。
 *
 * 第一版把 height 做成可调（14/18/22），两个后果都被用户实测抓到：
 *   · 22 比原来的 18 更大 →「变成肥肥一个大球」；
 *   · 真正顶框的是**宽度**（它在输入框左边一列，一宽就把输入框挤到下一行），
 *     改高度在那台机器上看不出任何变化。
 *
 * ⇒ 现在高度由内容撑开（缩字号自然变矮变窄），尺寸档位落在 `fontSize` 上。
 *   判据相应改成两条：基类不写 height + 有字号档的夹取函数（7–10）。
 */
assert.equal(/[^-]height:/.test(body), false,
  '基类不许写死 height：钉死之后缩字号它也不会变矮（「怎么改都没变化」就是这个）');

const clampHelper = /function pendingScaleOf\(capsule\)[\s\S]{0,300}?Math\.min\(10, Math\.max\(7, n\)\)/.exec(src);
assert.ok(clampHelper !== null,
  '必须有一个把档位夹到 7–10 的辅助函数（后端也夹，前端不能先渲染出界值）');

const inlineScale = /style: styleOf\(fontPx\)/.exec(src);
assert.ok(inlineScale !== null, '档位必须以内联 style 落到那颗球上（后端 capsule.dockH 生效的唯一途径）');

const fontSize = /font-size:\s*(\d+(?:\.\d+)?)px/.exec(body);
assert.ok(fontSize !== null, '必须显式给 font-size，否则继承正文（会明显偏大）');
const fontSizePx = Number(fontSize[1]);
assert.ok(fontSizePx <= 11, `字号必须 ≤11px，实测 ${fontSizePx}px`);

const lineHeight = /line-height:\s*([\d.]+)/.exec(body);
assert.ok(lineHeight !== null, '必须显式给 line-height（不然会按字号 ×1.5 撑高）');
assert.ok(Number(lineHeight[1]) <= 1.2, `line-height 必须压紧（≤1.2），实测 ${lineHeight[1]}`);

assert.match(body, /white-space:\s*nowrap/, '不得换行');

/**
 * 真胶囊（.dim-jh-cap）**也不许写死 height**（2026-12-17，用户报障「这个显示
 * 积分的胶囊也挺大，在另个手机也把输入框顶上去了」）。
 *
 * ⚠️ 旧断言要求它保留显式 22px 作为「对照基准」—— 那条随真胶囊也改成可调而作废：
 *    钉死高度后缩字号它不会变矮，用户就会再看到一次「怎么调都没变化」。
 *    现在的对照基准换成两条：① 真胶囊与占位小球都不写死 height；
 *    ② 真胶囊的字号档（pillFz 9–11）与占位档（dockH 7–10）互不共用。
 */
const capRule = /\n\.dim-jh-cap \{([^}]*)\}/.exec(src);
assert.ok(capRule !== null, '必须存在 .dim-jh-cap 的基类规则');
assert.equal(/[^-]height:/.test(capRule[1]), false,
  '真胶囊基类不许写死 height —— 钉死后缩字号也不会变矮');
/* 子元素不许写死 px 字号：尺寸档落在 .dim-jh-cap 的 font-size 上，子元素写死 px
   的话缩档只有外框变、字不变，宽度照样顶框。 */
const capValRule = /\n\.dim-jh-capVal \{([^}]*)\}/.exec(src);
assert.ok(capValRule !== null, '要有 .dim-jh-capVal 规则');
assert.equal(/font-size:\s*[\d.]+px/.test(capValRule[1]), false, 'capVal 字号必须用 em 跟父级字号走');
const capUnitRule = /\n\.dim-jh-capUnit \{([^}]*)\}/.exec(src);
assert.ok(capUnitRule !== null, '要有 .dim-jh-capUnit 规则');
assert.equal(/font-size:\s*[\d.]+px/.test(capUnitRule[1]), false, 'capUnit 字号必须用 em 跟父级字号走');

// ── ② 文案 ──
const renderAt = src.indexOf('className: "dim-jh-badgePending"');
assert.ok(renderAt > 0, '应能找到占位胶囊的渲染处');
const text = /createElement\("span", \{ key: "text" \}, "([^"]+)"\)/.exec(src.slice(renderAt, renderAt + 900));
assert.ok(text !== null, '应能在渲染处找到占位文案');
const label = text[1];
assert.ok([...label].length <= 8, `占位文案必须 ≤8 字符，实测「${label}」(${[...label].length} 字符)`);
assert.ok(!label.includes('待首次请求'), '不得再用「聚合 · 待首次请求」这种长文案');

// ── ③ 完整解释仍在 title 里（文案缩短不能丢信息） ──
/* ⚠️ 2026-12-13 起 title 是一个**变量**（里面还要动态拼当前高度），
   所以判据改成「那个变量确实由一句含『聚合』与『渠道』的说明拼出来」。 */
const titleVar = /const title = \s*`?\[?[\s\S]{0,200}?聚合[\s\S]{0,200}?渠道/.exec(src);
assert.ok(titleVar !== null, '缩短文案后，完整说明必须留在 title 里');
const pendingBlock = src.slice(src.indexOf('className: "dim-jh-badgePending"'), src.indexOf('className: "dim-jh-badgePending"') + 700);
assert.match(pendingBlock, /title,/, '渲染时必须真的把那个 title 挂上去');

console.log('pending-chip ✓ 不写死高度（字号档撑开）/ 文案 ≤8 字符 / 说明留在 title');