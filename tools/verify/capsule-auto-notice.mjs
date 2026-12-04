import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 自动签到开关的回执（用户 2026-12-04：「点下它弹出个提示，不然刚用的人点了也不知道干啥」）。
//
// 这条开关在**胶囊展开面板**里，是一个 20×20 的小圆点按钮 —— 点下去只改变圆点颜色，
// 新用户看不出发生了什么。这里钉住四条契约，任何一条被改回去就直接红：
//   ① 开关下方要有一行回执（CSS 类 + 渲染节点都得在）；
//   ② 点下去【先】给一条「正在…」，等真实结果回来再换成结果；
//   ③ 状态没读到时**不能**用原生 disabled（禁用按钮不派发 click ⇒ 点了零反应）；
//   ④ 回执要会自动消失，不能一直挂在面板上。

const src = readFileSync(new URL('../../lib/client/jet-hub.js', import.meta.url), 'utf8');

// ① 样式与渲染节点
assert.match(src, /\.dim-jh-capAutoNote\s*\{/, '必须有 .dim-jh-capAutoNote 样式');
assert.match(src, /className: "dim-jh-capAutoNote"/, '面板必须渲染回执节点');
assert.match(src, /"data-tone": autoNotice\.tone/, '回执要带 data-tone 区分「正在」与「完成」');

// ② 先回执、再等结果
assert.match(src, /setAutoNotice\(\{ tone: "warn", text: next \? "正在开启自动签到…" : "正在关闭自动签到…" \}\)/,
  '点下去必须先给「正在…」回执（否则 await 期间毫无反应）');
assert.match(src, /setAutoNotice\(autoNoticeFor\(next\)\)/, '保存成功后要换成结果回执');
assert.match(src, /setAutoNotice\(null\);\s*\n\s*setAutoError\(describeBadgeError\(error, "自动签到开关保存失败"\)\)/,
  '失败时应撤掉「正在」回执并转为红字报错');

// ③ 不能用原生 disabled
const buttonBlock = src.slice(
  src.indexOf('key: "auto",'),
  src.indexOf('key: "auto",') + 700,
);
assert.ok(buttonBlock.length > 100, '应能定位到自动签到按钮的 createElement 块');
assert.match(buttonBlock, /"aria-disabled": auto === void 0/, '状态未读到时用 aria-disabled');
assert.doesNotMatch(buttonBlock, /^\s*disabled:/m, '不得再用原生 disabled（它不派发 click，用户点了没反应）');

// ④ 自动消失
assert.match(src, /var AUTO_NOTICE_MS = \d+e3;/, '回执停留时长应是常量，别散落魔数');
assert.match(src, /setTimeout\(\(\) => setAutoNotice\(null\), AUTO_NOTICE_MS\)/, '回执必须定时清掉');

// 附加：未读到状态时的回执也不能是空操作
assert.match(src, /setAutoNotice\(\{ tone: "warn", text: "状态还在读取，等一秒再点" \}\)/, '未读到状态也要给回执');

console.log('capsule-auto-notice ✓ 点开关有回执 / 先「正在」后结果 / 可点不再 disabled / 自动消失');