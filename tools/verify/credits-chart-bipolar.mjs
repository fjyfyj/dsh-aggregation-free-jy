import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

// 1. 提取 niceCeil 与 chartScaleOf 在隔离上下文里跑纯函数断言
const niceStart = html.indexOf('function niceCeil(');
const niceEnd = html.indexOf('return 10*p;}', niceStart) + 'return 10*p;}'.length;
assert.ok(niceStart > 0, 'niceCeil exists');

const scaleStart = html.indexOf('function chartScaleOf(arr){');
const scaleEnd = html.indexOf('window.__chartScaleOf=chartScaleOf;', scaleStart);
assert.ok(scaleStart > 0 && scaleEnd > scaleStart, 'chartScaleOf exists');

const factory = new Function(
  `${html.slice(niceStart, niceEnd)}\n${html.slice(scaleStart, scaleEnd)}\nreturn chartScaleOf;`
);
const chartScaleOf = factory();

// 正负混合：0 必须在正中间 (50%)，刻度对称 3 档 [+top, 0, -top]
const mixed = chartScaleOf([-3500, 2800, -120, 0, 900, -500, 200]);
assert.equal(mixed.hasNeg, true);
assert.equal(mixed.zeroPct, 50);
assert.equal(mixed.labels.length, 5);
assert.equal(mixed.labels[2], 0);
assert.equal(mixed.labels[0], -mixed.labels[4]);

// 负柱与正柱按 |v|/top * 50（占整个 plot 高度的百分比）计算
const negH = Math.abs(-3500) / mixed.top * 50;
const posH = Math.abs(2800) / mixed.top * 50;
assert.ok(negH <= 50 && posH <= 50, `柱高不得超过半区高度 (neg=${negH}, pos=${posH})`);
// 刻度线纵坐标检查：+top → 0%，+half → 25%，0 → 50%，-half → 75%，-top → 100%
const yOf = (lv) => 50 - (lv / mixed.top) * 50;
assert.equal(yOf(mixed.labels[0]), 0);
assert.equal(yOf(mixed.labels[1]), 25);
assert.equal(yOf(mixed.labels[2]), 50);
assert.equal(yOf(mixed.labels[3]), 75);
assert.equal(yOf(mixed.labels[4]), 100);
// 柱顶位置 = 零线位置 ± 柱高，必须与刻度对称
assert.ok(negH > posH, `负柱高度 (${negH}%) 必须随 |-3500| 大于正柱 (${posH}%)`);

// 全负值：0 同样在 50%，向下空间足够
const allNeg = chartScaleOf([-100, -200, -50]);
assert.equal(allNeg.zeroPct, 50);
assert.equal(allNeg.labels[4], -allNeg.labels[0]);
assert.ok(allNeg.labels[4] <= -200);

// 全零：不报错，0 在底部，步长 ≥ 1
const allZero = chartScaleOf([0, 0, 0]);
assert.equal(allZero.hasNeg, false);
assert.equal(allZero.zeroPct, 0);
assert.ok(allZero.step >= 1);

// 全非负：保持原有 4 格向上，0 在底部
const allPos = chartScaleOf([100, 200, 300]);
assert.equal(allPos.hasNeg, false);
assert.equal(allPos.zeroPct, 0);
assert.equal(allPos.labels[0], allPos.top);

// 2. 结构断言：CSS 区分 up/down、0 线加亮、负数柱从 0 线往下延伸
assert.match(html, /\.bar-col b\.down\{top:calc\(100% - var\(--z,50%\)/, 'down bar anchored to zero line');
assert.ok(html.includes('.gl.zero{'), 'highlighted zero gridline exists');
assert.ok(html.includes("el.style.setProperty('--z',sc.zeroPct+'%')"), 'zero position passed to bars');
assert.ok(html.includes('(val>0?\'+\':\'\')'), 'tooltip shows sign');

console.log('credits-chart-bipolar: all assertions passed');
