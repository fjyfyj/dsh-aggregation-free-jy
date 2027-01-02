window.__ModuleLoader__.load({
  id: "dsh-aggregation-free-jy",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// plugin-src/client/index.js
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(client_exports);

// plugin-src/management-rpc.mjs
var ENDPOINT = "jet-hub";
function callManagementRpc(connection, channel, method, payload, signal) {
  return connection.rpc.call("/api", ENDPOINT, { method, payload }, signal);
}
function unwrapRpcResult(result) {
  if (result?.ok === true) return result.value;
  if (result?.ok === false) {
    const error = new Error(result.error?.message || "JY First! API 请求失败");
    error.code = result.error?.code;
    throw error;
  }
  return result;
}

// plugin-src/client/jet-hub-styles.js
var STYLES = `

/* 按钮：align dsh-im .dim-deliveryButton */
.dim-jh-btn { font-size: 12px; line-height: 18px; padding: 4px 12px; border: 1px solid var(--dsw-alias-border-l2, #dfe1e5); border-radius: 8px; background: var(--dsw-alias-bg-layer-3, #fff); cursor: pointer; color: var(--dsw-alias-label-primary, #1f2329); white-space: nowrap; transition: border-color .15s ease, background .15s ease, color .15s ease; }
.dim-jh-btn:hover:not(:disabled):not([aria-disabled='true']) { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 40%, var(--dsw-alias-border-l2, #dfe1e5)); color: var(--dsw-alias-brand-primary, #1677ff); background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 6%, var(--dsw-alias-bg-layer-3, #fff)); }
.dim-jh-btn[data-kind="primary"] { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #1677ff)); color: var(--dsw-alias-label-primary-foreground, #fff); border-color: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #1677ff)); }
.dim-jh-btn[data-kind="primary"]:hover:not(:disabled):not([aria-disabled='true']) { background: var(--dsw-alias-button-primary-hover, #0f5fce); border-color: var(--dsw-alias-button-primary-hover, #0f5fce); color: var(--dsw-alias-label-primary-foreground, #fff); }
.dim-jh-btn[data-kind="danger"] { color: var(--dsw-alias-state-error-primary, #d93025); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 35%, var(--dsw-alias-border-l2, #dfe1e5)); }
.dim-jh-btn[data-kind="danger"]:hover:not(:disabled) { color: var(--dsw-alias-label-danger, #b3261e); border-color: var(--dsw-alias-state-error-primary, #d93025); background: rgb(217 48 37 / 6%); }
.dim-jh-btn:disabled { opacity: 0.5; cursor: default; }

/* 上一次「重测 / 重置」的结果提示 */
.dim-jh-probeNotice { margin-bottom: 12px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2, #eef0f3); background: var(--dsw-alias-bg-layer-2, #f7f8fa); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); }
.dim-jh-probeNotice[data-tone="ok"] { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 35%, var(--dsw-alias-border-l2, #eef0f3)); background: rgb(34 197 94 / 8%); color: #15803d; }
.dim-jh-probeNotice[data-tone="warn"] { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #e37400) 35%, var(--dsw-alias-border-l2, #eef0f3)); background: rgb(227 116 0 / 8%); color: #b45309; }
.dim-jh-probeNotice[data-tone="error"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 35%, var(--dsw-alias-border-l2, #eef0f3)); background: rgb(217 48 37 / 8%); color: var(--dsw-alias-label-danger, #b3261e); }
/* 进度条:宽度用的就是**夹取后**的百分比(与文案同一个值)。
   ⚠️ 正常档是**绿色**(参考实现 usageColor):全染品牌蓝会让「用掉九成」
   与「用掉一成」看起来一样,额度条就失去警示作用。 */
.dim-jh-quotaBar { height: 6px; overflow: hidden; border-radius: 999px; background: var(--dsw-alias-border-l2, #d0d3d9); }
.dim-jh-quotaBarFill { height: 100%; border-radius: 999px; background: var(--dsw-alias-state-success-primary, #2ea043); transition: width .3s; }
.dim-jh-quotaBarFill[data-tone="warn"] { background: var(--dsw-alias-state-warn-primary, #d9822b); }
.dim-jh-quotaBarFill[data-tone="error"] { background: var(--dsw-alias-state-error-primary, #d93025); }
/* 聚合「还没发过请求」时的占位胶囊（用户报障 2026-10-08：「也没胶囊了？」）。
   ⚠️ 刻意不共用 .dim-jh-badgeBtn 的类名：那个类名带 cursor:pointer 与 :hover 反馈，
   而这里没有任何可点的东西。

   ⚠️⚠️ **比真胶囊更小是刻意的**（用户 2026-12-04 第二次报障：「也会把输入框顶上来一点」）。
   真胶囊是 22px 高，这颗占位把尺寸压到 18px / 字号 10px：
   它在发送第一条消息前就消失，不需要抢视觉重量；而输入区那一行的高度由**最高的**
   子元素决定 —— 占位一旦做到 22px，在窄屏上就会把那行顶高一截，切换瞬间看得到跳动。
   反过来「比胶囊矮」永远安全：它顶不动那一行。
   ⚠️ 曾经这里是「与真胶囊完全一致」，理由是「两者交替出现时不要跳」。那个理由在
   桌面宽屏成立，但手机上代价更大 —— 宁可切换时有 4px 的尺寸差，也不要顶着输入框。

   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里不能出现反引号（会提前终止）。 */
/* ⚠️⚠️ **不写 height**（2026-12-13 第二次报障后改）：
   高度必须由内容撑开 —— 档位缩的是字号，若这里钉死一个 height，
   缩字号后球还是那么高，用户就会再看到一次「改了半天没变化」。
   ⚠️ 宽度也不设下限：这颗球在输入框左边，窄才是它不顶框的关键，
   给它 max-width 只是为了别把行撑长，不能再加 min-width。 */
.dim-jh-badgePending { display: inline-flex; align-items: center; gap: 4px; max-width: 96px; min-width: 0; box-sizing: border-box; padding: 0 7px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); font-size: 10px; line-height: 1.1; white-space: nowrap; }
.dim-jh-badgePending > span:last-child { overflow: hidden; text-overflow: ellipsis; }
/* 可点：高度由后端 capsule.dockH 以内联 style 覆盖（用户 2026-12-13 要求）。
   ⚠️ 只加 cursor 与极轻的按下反馈，不加 :hover 变大 —— 那会改变行高，
      与「别把输入框顶起来」的初衷相反。 */
.dim-jh-badgePending[role="button"] { cursor: pointer; -webkit-user-select: none; user-select: none; }
.dim-jh-badgePending[role="button"]:active { background: color-mix(in srgb, var(--dsw-alias-label-primary) 12%, var(--dsw-alias-bg-layer-2)); }
.dim-jh-badgePending[role="button"]:focus-visible { outline: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 30%, transparent); }
.dim-jh-badgePending[data-busy="1"] { opacity: .6; }
/* 调完的一句话回执。⚠️ 必须 max-width + 省略号：它会和那颗球同行，
   不设上限时（手机窄屏）会把整行撑宽、反而顶到输入区。 */
/* 调尺寸的回执改成浮动提示框（用户 2026-12-18：同行回执在胶囊旁边被截断，字看不全）。
   它挂在 document.body 上，fixed 定位、不占输入区那一行的宽度，所以不会顶输入框；
   文字允许换行、不设省略号。 */
.dim-jh-capToast { position: fixed; left: 50%; transform: translateX(-50%); z-index: 1300; max-width: min(86vw, 320px); padding: 7px 12px; border-radius: 10px; border: .5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.45; white-space: normal; word-break: break-word; text-align: center; box-shadow: 0 4px 16px rgba(0, 0, 0, .18); pointer-events: none; }
.dim-jh-badgeDot { width: 5px; height: 5px; flex: none; border-radius: 999px; background: var(--dsw-alias-state-success-primary); }
.dim-jh-badgeDot[data-tone="warn"] { background: var(--dsw-alias-state-warn-primary); }
.dim-jh-badgeDot[data-tone="error"] { background: var(--dsw-alias-state-error-primary); }
.dim-jh-badgeDot[data-tone="muted"] { background: var(--dsw-alias-label-tertiary); }
.dim-jh-badgePop { position: absolute; bottom: calc(100% + 8px); right: 0; z-index: 40; width: 280px; max-width: min(280px, 86vw); max-height: 58vh; overflow-y: auto; display: flex; flex-direction: column; padding: 9px 10px 10px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 1px 2px rgba(0, 0, 0, .06), 0 8px 24px rgba(0, 0, 0, .14); text-align: left; white-space: normal; }
/* 窄屏时徽标只留状态点，弹窗也随之收窄（否则它会盖住模型选择器）。
 * 宽度写 min() 而非媒体查询覆盖：弹窗是 absolute，媒体查询命中时按钮虽已
 * 收窄，但弹窗仍按 280px 渲染会显得与触发点不匹配。 */
@media (max-width: 720px) { .dim-jh-badgePop { width: 220px; max-width: min(220px, 76vw); } }
/* ⚠️ 这里曾有一枚「自动签到 已关闭 / 今天已完成」的小胶囊（右对齐在签到按钮上方）。
   用户 2026-10-02 反馈「新加的这个感觉有点不是太好看」，改为在「全部渠道签到」
   按钮文案后加「（自动）」后缀（只在开关打开时加）⇒ 相关样式整段删除。
   状态本身的说明仍由右上角状态灯的 title 承载。 */
/* **常驻**的自动签到状态文字（用户 2026-10-02：自动签到下也要显示各渠道状态，
   但**不要自动消失**，改为手动关闭 ⇒ 小按钮在文字**上方**）。
   ⚠️ 与 .dim-jh-badgeNotice（手动签到结果，8s/20s 自动消失）是两种语义，
   样式刻意区分：这里用中性底 + 细描边（「状态」），那里用带色调的提示块（「回执」）。 */
.dim-jh-badgeAutoStatus { margin-top: 5px; padding: 5px 6px 6px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 7px; background: var(--dsw-alias-bg-layer-2); }
.dim-jh-badgeAutoCloseRow { display: flex; justify-content: flex-end; margin-bottom: 2px; }
.dim-jh-badgeAutoClose { width: 14px; height: 14px; display: grid; place-items: center; border: .5px solid var(--dsw-alias-border-l2); border-radius: 4px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 10px; line-height: 1; cursor: pointer; transition: color .15s ease, background .15s ease, border-color .15s ease; }
.dim-jh-badgeAutoClose:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 45%, var(--dsw-alias-border-l2)); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-brand-primary); }
.dim-jh-badgeAutoStatusHead { font-size: 10.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.dim-jh-badgeAutoChannels { display: flex; flex-wrap: wrap; gap: 2px 5px; margin-top: 3px; font-size: 10px; line-height: 1.6; color: var(--dsw-alias-label-tertiary); }
/* 分隔符跟在条目**后面**（不是用 ::before 加在下一个前面）：十余个渠道在 280px 里必然
   换行，::before 的写法会让换行处那一行**以孤立的点开头**（预览里实测到了）；
   ::after 则表现为行尾的「·」，与行内文本的分隔习惯一致。
   ⚠️ 刻意不写死渠道数：原文写「9 个」，加 minimaxintl 后已是 10 个（2026-10-16 审计）。 */
.dim-jh-badgeAutoChannel:not(:last-child)::after { content: " ·"; opacity: .6; }
/* 偏好：分段控件（未选中透明、选中浮起），比三个独立胶囊更紧凑整齐 */
.dim-jh-badgePref { display: flex; gap: 2px; padding: 2px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 7px; background: var(--dsw-alias-bg-layer-2); }
.dim-jh-badgePrefBtn { flex: 1; min-width: 0; padding: 2px; border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 10px; line-height: 1.5; white-space: nowrap; cursor: pointer; transition: background .15s ease, color .15s ease; }
.dim-jh-badgePrefBtn:hover { color: var(--dsw-alias-label-primary); }
/* 选中项自带描边：浅色下只靠白色底与底色区分太弱 */
.dim-jh-badgePrefBtn[aria-pressed="true"] { border: .5px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l2)); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-brand-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .06); }
/* 「轮换起点」行：**要显眼**（用户 2026-11-10 要求「做得显眼一点」，后改为黄色字体）。
   ⚠️ 它改的是「请求用哪个号发」，比上面的显示偏好更重要 ⇒ 用独立卡片 +
   黄色调 + 左侧色条，而不是像显示偏好那样只做一条细分隔线。
   ⚠️ 颜色刻意用黄色而不是品牌色：品牌色与上面的分段控件同色，
   反而看不出这是**另一类**设置。 */
.dim-jh-badgeRotation { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 7px; padding: 6px 8px; border: .5px solid color-mix(in srgb, #d9a40b 45%, var(--dsw-alias-border-l2)); border-left: 2.5px solid #d9a40b; border-radius: 6px; background: color-mix(in srgb, #d9a40b 8%, transparent); }
.dim-jh-badgeRotationLabel { flex: none; color: #b8860b; font-size: 10px; font-weight: 700; line-height: 1.6; white-space: nowrap; letter-spacing: .02em; }
/* 「轮换起点」的说明图标（用户 2026-11-11 要求加 tooltip）。
   ⚠️ 它是**独立可悬停目标**：select 的 title 在展开下拉时浏览器不显示，
      而标签文字很短、不易精准悬停 ⇒ 图标补上这两个缺口。
   ⚠️ 刻意不加 hover 变色 / 指针手型 —— 它**不可点**（本仓记过「点了没反应」的教训），
      视觉上不该暗示可交互。
   ⚠️ 注释里不写反引号与尖括号：本文件整体是模板字符串，
      反引号会提前闭合字符串，尖括号会被当成 JSX（真实构建失败，2026-11-11 踩到）。 */
.dim-jh-badgeRotationInfo { flex: none; color: color-mix(in srgb, #b8860b 70%, var(--dsw-alias-label-secondary)); font-size: 10px; line-height: 1.6; cursor: help; user-select: none; }
/* 说明 / 诊断文字：同色但更淡，不抢标签的视觉重量。 */
.dim-jh-badgeRotationHint { color: color-mix(in srgb, #b8860b 80%, var(--dsw-alias-label-secondary)); font-size: 10px; line-height: 1.6; }
/* ⚠️ flex:1 + min-width:0：昵称可能很长，缺 min-width 会让本行撑破弹窗宽度。 */
.dim-jh-badgeSelect { flex: 1; min-width: 0; padding: 3px 5px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 5px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; line-height: 1.6; cursor: pointer; }
.dim-jh-badgeSelect:disabled { opacity: .6; cursor: default; }
/* 分区：细分隔线分组，间距 5px（比 4px 多 1px 呼吸：账号备注是 10px 灰字，
   紧贴下一个账号名会读成同一块；再大就不「小巧」了）
   ⚠️ 分隔线用**全不透明**的 border-l2：此前用 color-mix 降到 75%，浅色下几乎看不见。 */
.dim-jh-badgeSection { display: flex; flex-direction: column; gap: 5px; margin-top: 7px; padding-top: 7px; border-top: .5px solid var(--dsw-alias-border-l2); }
.dim-jh-badgeSectionTitle { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 10px; font-weight: 600; letter-spacing: .02em; color: var(--dsw-alias-label-tertiary); }
.dim-jh-badgeSectionSum { font-weight: 600; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.dim-jh-badgeRow { display: flex; flex-direction: column; gap: 1px; }
/* 一行放下「名字 …… 数值」（名字可省略号，数值不换行） */
.dim-jh-badgeRowHead { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--dsw-alias-label-primary); }
.dim-jh-badgeRowName { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-badgeRowNote { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); }
/* 分桶说明的**逐段带色**（用户 2026-10-12：永久绿 / 长期黄 / 临期红 + 倒计时）。
   ⚠️ 颜色语义与 credit-expiry.js 的 expirySplitParts 一一对应，改一处要改两处：
     permanent（服务端没给到期时间，真·永久）→ ok 绿
     longTerm（有到期时间但还早）              → warn 黄
     expiring（窗口内，再不用就作废）          → error 红
   ⚠️ 用 tone 变量而不是硬编码色值：深浅色主题各自有定义（与 .dim-jh-badgeDot 同源）。 */
.dim-jh-badgeNotePart { font-variant-numeric: tabular-nums; }
.dim-jh-badgeNotePart[data-tone="ok"] { color: var(--dsw-alias-state-success-primary, #15803d); }
.dim-jh-badgeNotePart[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary, #b45309); }
.dim-jh-badgeNotePart[data-tone="error"] { color: var(--dsw-alias-state-error-primary, #d93025); }
.dim-jh-badgeNotePart[data-tone="muted"] { color: var(--dsw-alias-label-tertiary); }
.dim-jh-badgeNoteSep { color: var(--dsw-alias-label-tertiary); }
/* 窗口：**一行**放下 名称 / 进度条 / 百分比 / 重置倒计时。
   ⚠️ 用户 2026-10-02 明确口径（附截图）：「像两边对齐，但进度条要一样长，文字部分
   左右分别对齐」⇒ 用**共享列宽的 grid**（不是整块居中、也不是每行各自 flex）：
   - 列 1 max-content：标签统一按最宽那个对齐，**靠左**，于是三行进度条起点也一致；
   - 列 2 minmax(60px, 1fr)：进度条吃掉剩余宽度 ⇒ 三行**等长**且自适应；
   - 列 3 max-content：百分比紧跟在条后；
   - 列 4 固定 100px + text-align: right：倒计时**贴右边缘**，各行对齐。
   （早先试过「整块居中 + 固定 64px 条」——被否掉：那样两侧不对齐。） */
.dim-jh-badgeWins { display: grid; grid-template-columns: max-content minmax(60px, 1fr) max-content 100px; align-items: center; gap: 4px 6px; }
.dim-jh-badgeWin { display: contents; }
.dim-jh-badgeWinLabel { font-size: 10.5px; color: var(--dsw-alias-label-secondary); text-align: left; white-space: nowrap; }
.dim-jh-badgeWin .dim-jh-quotaBar { height: 3px; }
.dim-jh-badgeWinReset { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; color: var(--dsw-alias-label-tertiary); text-align: right; }
.dim-jh-badgeValue { flex: none; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; }
.dim-jh-badgeValue[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary); font-weight: 500; }
.dim-jh-badgeNote { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); }
/* 签到：两个按钮并排、等分（本渠道按钮在不支持签到时不渲染，另一个占满整行）
   ⚠️ 保留 .5px 主题描边：浅色下 layer-2 底与弹窗底色几乎同色，无描边就看不出是按钮。 */
.dim-jh-badgeClaim { gap: 5px; }
.dim-jh-badgeClaimRow { display: flex; gap: 5px; }
.dim-jh-badgeAction { flex: 1; min-width: 0; padding: 3px 7px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 7px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 10.5px; line-height: 1.5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; transition: background .15s ease, color .15s ease, border-color .15s ease; }
.dim-jh-badgeAction:hover:not(:disabled) { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 45%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 10%, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-brand-primary); }
.dim-jh-badgeAction:disabled { opacity: .55; cursor: default; }
.dim-jh-badgeNotice { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-secondary); }
.dim-jh-badgeNotice[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary); }
.dim-jh-badgeFail { font-size: 10px; line-height: 14px; color: var(--dsw-alias-state-error-primary); }
.dim-jh-badgeFoot { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); }
/* 「展开其余 N 个账号」/「收起」：纯文字按钮，左对齐、不占满宽。
   ⚠️ 刻意**不复用** .dim-jh-badgeAction：那条规则是 flex:1 的实心按钮（用于签到），
   放在明细列表下面会抢走视觉焦点 —— 用户要的是「明细可以收起来」，不是一个主操作。
   align-self: flex-start 是因为父容器 .dim-jh-badgePop 是 flex 列（默认 stretch）。 */
.dim-jh-badgeMore { align-self: flex-start; margin-top: 3px; padding: 1px 0; border: 0; background: none; font: inherit; font-size: 10px; line-height: 1.6; color: var(--dsw-alias-link); cursor: pointer; }
.dim-jh-badgeMore:hover { color: var(--dsw-alias-brand-primary); text-decoration: underline; }

/* ── 插件详情页（plugins.bundle.config）的自有设置卡片 ──

   最外层必须自成 column 且 gap 为 0：宿主 detailSection 给直接子元素
   12px 间隔（PluginManagerPage.module.css 的 .detailSection），官方插件卡
   （终端 / 网页搜索）都包了一层内层 column，容器只看到一个子元素。
   间距改由每块自己的 padding 提供。

   下列几何与字号全部照抄官方设置行与官方插件卡实测值，不要凭感觉改。 */
.dim-jh-cardStack { display: flex; flex-direction: column; gap: 0; }
.dim-jh-cardRow { display: flex; align-items: center; gap: 8px; padding: 16px 0; }
.dim-jh-cardRowText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; padding-right: 48px; }
.dim-jh-cardTitle { font-size: 13px; font-weight: 500; line-height: 19.5px; color: var(--dsw-alias-label-primary); }
.dim-jh-cardDesc { font-size: 12px; font-weight: 400; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
/* 下拉触发按钮：几何与官方设置页选择器一致（高 36 / 圆角 md / 13px 500）。 */
.dim-jh-cardSelector { display: inline-flex; align-items: center; gap: 12px; height: 36px; padding: 0 14px; border: none; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); font: inherit; font-size: 13px; font-weight: 500; line-height: 19.5px; color: var(--dsw-alias-label-primary); cursor: pointer; }
.dim-jh-cardSelector:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
/* 提交中压暗整个控件，而不是只改文字色：官方对带背景控件就是这么做的
   （Switch 用 opacity 0.5，SegmentedControl 用 0.4）。 */
.dim-jh-cardSelector:disabled { cursor: default; opacity: 0.5; }
.dim-jh-cardSelector:focus-visible { outline: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 30%, transparent); }
.dim-jh-cardChevron { flex: none; }
/* 更新提示行（插件详情页卡片）：与面板入口同一张卡片里的一行。 */
.dim-jh-updateRow { display: flex; align-items: center; gap: 8px; padding: 12px 0 16px; border-top: 1px solid var(--dsw-alias-border-l2, #eef0f3); }
.dim-jh-updateText { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dim-jh-updateTitle { font-size: 13px; font-weight: 500; line-height: 19.5px; color: var(--dsw-alias-label-primary); }
.dim-jh-updateDesc { font-size: 12px; font-weight: 400; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dim-jh-updateDesc[data-tone="ok"] { color: var(--dsw-alias-state-success-primary, #22c55e); }
.dim-jh-updateDesc[data-tone="err"] { color: var(--dsw-alias-state-error-primary, #d93025); }

.dim-jh-badge { position: relative; display: flex; align-items: center; flex: 0 1 auto; min-width: 0; }
/* ── 模型选择器每行的名字与徽标（conversation.input.model.label，方案 A）──

   ⚠️ 对齐模型必须与宿主自己的回落分支逐字同源：宿主把名字与徽标包在
   .badgedName 里（display:inline-flex; align-items:center; gap:4px），而徽标
   本身 flex:none。若这里写成「裸 span 加一个空格」，chip 会按**文本基线**
   对齐 —— 而 chip 自己是 inline-flex，它的基线来自内部文字 ⇒ 同一份菜单里
   我们的行比宿主的行**明显偏高**（参考实现踩过同一格，见其注释）。

   ⚠️ 名字那格必须 min-width:0 + 省略号：本槽位接管了**所有** provider 的行,
   宿主 CSS 里徽标是 flex:none（不收缩），名字没有这层保护就会被徽标挤没,
   而不是自己截断。

   ⚠️ 本文件是 JS 模板字符串，注释里不能出现反引号。 */
.dim-jh-modelLabel { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; vertical-align: baseline; white-space: nowrap; }
.dim-jh-modelLabelName { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-modelPromoChip { flex: none; display: inline-flex; align-items: center; padding: 0 6px; border: 1px solid transparent; border-radius: 999px; font-size: 11px; line-height: 16px; white-space: nowrap; }
/* 宿主四档语义色：与宿主 Tag 的 tone 同名同数，取宿主自己的 alias token,
   从而在每个主题下都可读。外来渠道的徽标走这一组（数据来自宿主目录,
   我们只照画，不替上游发明含义）。 */
.dim-jh-modelPromoChip[data-tone='neutral'] { color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-label-secondary) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-label-secondary) 24%, transparent); }
.dim-jh-modelPromoChip[data-tone='info'] { color: var(--dsw-alias-status-info); background: color-mix(in srgb, var(--dsw-alias-status-info) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-status-info) 24%, transparent); }
.dim-jh-modelPromoChip[data-tone='success'] { color: var(--dsw-alias-status-success); background: color-mix(in srgb, var(--dsw-alias-status-success) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-status-success) 24%, transparent); }
.dim-jh-modelPromoChip[data-tone='warning'] { color: var(--dsw-alias-status-warning); background: color-mix(in srgb, var(--dsw-alias-status-warning) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-status-warning) 24%, transparent); }
/* 自家渠道：颜色是**上游 hex 原话**（内联 style 覆盖上面这组），缺色时
   落 neutral。上游发什么色就画什么色，插件不做二次创作。 */
.dim-jh-modelPromoChip[data-tone='upstream'] { color: var(--dsw-alias-status-success); background: color-mix(in srgb, var(--dsw-alias-status-success) 12%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-status-success) 24%, transparent); }

/* ── 账号中枢（新 UI，zs- 前缀，独立于 dim-jh-）── */
.zs-root { --zs-bg:#0a0f1c; --zs-card:#131c31; --zs-card2:#182342; --zs-line:rgba(255,255,255,.07); --zs-txt:#eaf0ff; --zs-txt2:#9aa7c7; --zs-txt3:#5f6b8c; --zs-acc:#4c8dff; --zs-acc2:#22d3ee; --zs-ok:#34d399; --zs-warn:#fbbf24; --zs-bad:#fb7185; --zs-gold:#f5c451; display:flex; flex-direction:column; gap:12px; padding:14px 16px 90px; background:radial-gradient(120% 60% at 50% -10%, rgba(76,141,255,.18), transparent 60%), var(--zs-bg); min-height:100%; color:var(--zs-txt); overflow-y:auto; box-sizing:border-box; }
.zs-topbar { display:flex; align-items:center; gap:10px; }
.zs-logo { width:32px; height:32px; border-radius:10px; flex:none; background:linear-gradient(135deg,var(--zs-acc),var(--zs-acc2)); display:grid; place-items:center; font-weight:800; font-size:14px; color:#fff; }
.zs-title { font-size:15px; font-weight:700; }
.zs-sub { font-size:10px; color:var(--zs-txt3); }
.zs-pill { margin-left:auto; display:flex; align-items:center; gap:5px; padding:4px 9px; border-radius:999px; font-size:10px; background:rgba(52,211,153,.12); color:var(--zs-ok); border:1px solid rgba(52,211,153,.28); }
.zs-pill[data-off="1"] { background:rgba(251,113,133,.12); color:var(--zs-bad); border-color:rgba(251,113,133,.3); }
.zs-seg { display:flex; gap:4px; background:rgba(255,255,255,.04); border-radius:999px; padding:3px; }
.zs-seg button { flex:1; border:none; background:transparent; color:var(--zs-txt2); font:inherit; font-size:12px; padding:6px 0; border-radius:999px; cursor:pointer; transition:all .15s; }
.zs-seg button[data-on="1"] { background:linear-gradient(135deg,var(--zs-acc),var(--zs-acc2)); color:#fff; font-weight:600; }
.zs-hero { position:relative; border-radius:18px; padding:14px 16px 12px; background:linear-gradient(160deg, var(--zs-card2), var(--zs-card)); border:1px solid var(--zs-line); overflow:hidden; }
.zs-hero-label { font-size:10.5px; color:var(--zs-txt3); }
.zs-hero-num { font-size:30px; font-weight:800; line-height:1.15; margin-top:2px; font-variant-numeric:tabular-nums; }
.zs-hero-unit { font-size:12px; font-weight:600; color:var(--zs-txt2); margin-left:3px; }
.zs-hero-badge { position:absolute; top:12px; right:12px; font-size:9.5px; padding:3px 7px; border-radius:999px; background:rgba(245,196,81,.12); color:var(--zs-gold); border:1px solid rgba(245,196,81,.25); }
.zs-hero-stats { display:flex; gap:8px; margin-top:10px; }
.zs-hstat { flex:1; min-width:0; background:rgba(255,255,255,.035); border-radius:10px; padding:6px 8px; }
.zs-hstat b { display:block; font-size:13px; font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.zs-hstat span { font-size:9.5px; color:var(--zs-txt3); }
.zs-range { display:flex; gap:5px; overflow-x:auto; padding-bottom:2px; scrollbar-width:none; }
.zs-range::-webkit-scrollbar { display:none; }
.zs-rchip { flex:none; font-size:10.5px; padding:5px 10px; border-radius:999px; background:rgba(255,255,255,.04); color:var(--zs-txt2); border:1px solid var(--zs-line); cursor:pointer; white-space:nowrap; }
.zs-rchip[data-on="1"] { background:rgba(76,141,255,.18); color:#9dbdff; border-color:rgba(76,141,255,.4); }
.zs-chart { display:flex; align-items:flex-end; gap:4px; height:86px; padding:4px 2px 0; }
.zs-bar { flex:1; min-width:3px; border-radius:3px 3px 1px 1px; background:linear-gradient(180deg,var(--zs-acc2),var(--zs-acc)); opacity:.75; transition:height .25s; cursor:pointer; }
.zs-bar[data-sel="1"] { opacity:1; box-shadow:0 0 0 1.5px rgba(34,211,238,.6); }
.zs-xaxis { display:flex; gap:4px; margin-top:3px; }
.zs-xaxis span { flex:1; text-align:center; font-size:8px; color:var(--zs-txt3); overflow:hidden; }
.zs-tabs { display:flex; gap:7px; overflow-x:auto; padding-bottom:2px; scrollbar-width:none; }
.zs-tabs::-webkit-scrollbar { display:none; }
.zs-tab { flex:none; min-width:86px; border-radius:12px; padding:8px 9px; background:var(--zs-card); border:1px solid var(--zs-line); cursor:pointer; transition:all .15s; }
.zs-tab[data-sel="1"] { background:linear-gradient(160deg, rgba(76,141,255,.22), var(--zs-card2)); border-color:rgba(76,141,255,.45); }
.zs-tab[data-off="1"] { opacity:.45; }
.zs-tab-top { display:flex; align-items:center; gap:6px; }
.zs-ava { width:20px; height:20px; border-radius:6px; display:grid; place-items:center; font-size:10px; font-weight:700; color:#fff; background:linear-gradient(135deg,var(--zs-acc),var(--zs-acc2)); flex:none; }
.zs-tab-name { font-size:10.5px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.zs-tab-meta { font-size:9px; color:var(--zs-txt3); margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.zs-card { border-radius:14px; background:var(--zs-card); border:1px solid var(--zs-line); padding:11px 12px; }
.zs-card-head { display:flex; align-items:center; gap:8px; }
.zs-card-name { font-size:13px; font-weight:700; }
.zs-card-meta { font-size:9.5px; color:var(--zs-txt3); }
.zs-grid3 { display:flex; gap:7px; margin-top:9px; }
.zs-cell { flex:1; background:rgba(255,255,255,.035); border-radius:9px; padding:6px 8px; min-width:0; }
.zs-cell b { display:block; font-size:12.5px; font-weight:700; font-variant-numeric:tabular-nums; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.zs-cell span { font-size:9px; color:var(--zs-txt3); }
.zs-acc { display:flex; align-items:center; gap:9px; padding:9px 12px; border-bottom:1px solid var(--zs-line); }
.zs-acc:last-child { border-bottom:none; }
.zs-dot { width:7px; height:7px; border-radius:50%; flex:none; background:var(--zs-ok); }
.zs-dot[data-st="warn"] { background:var(--zs-warn); }
.zs-dot[data-st="err"] { background:var(--zs-bad); }
.zs-dot[data-st="off"] { background:var(--zs-txt3); }
.zs-acc-main { flex:1; min-width:0; }
.zs-acc-name { font-size:11.5px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.zs-acc-sub { font-size:9px; color:var(--zs-txt3); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.zs-acc-num { text-align:right; flex:none; }
.zs-acc-num b { font-size:14px; font-weight:700; font-variant-numeric:tabular-nums; }
.zs-acc-num span { display:block; font-size:8.5px; color:var(--zs-txt3); }
.zs-claim { font-size:9px; padding:1px 5px; border-radius:999px; background:rgba(52,211,153,.14); color:var(--zs-ok); }
.zs-claim[data-st="none"] { background:rgba(251,191,36,.13); color:var(--zs-warn); }
.zs-empty { text-align:center; padding:18px; font-size:11px; color:var(--zs-txt3); }
.zs-note { font-size:10px; color:var(--zs-txt3); line-height:1.5; }

/* ── 输入框胶囊 v4（2026-11-22，按《输入框胶囊-接口与说明 v4》实现）──

   折叠态只有「状态色点 + 该渠道余额」（高 22px / 999px 圆角 / 10px 字号 /
   4px 色点），点开才浮出面板：全池 → 当前渠道 → 账号明细 → 其他渠道。

   ⚠️ 几何照 v4 文档，**颜色一律走宿主 alias token**：这颗胶囊长在输入区里，
   必须跟着主题走。v4 原文是深色稿（#34d399 等），若在这里硬编码深色，
   浅色主题下会多出一块读不出来的黑斑。

   ⚠️⚠️ **不写 height**（2026-12-17，用户报障「这个显示积分的胶囊也挺大，
   在另个手机也把输入框顶上去了」）：高度改由内容撑开，尺寸档 capsule.pillFz
   以内联 font-size 覆盖（见 UsageBadgeActive 的 capFzOf）。
   钉死 22px 时缩字号也不会变矮 —— 那正是「调了没变化」的老坑。 */
.dim-jh-cap { box-sizing: border-box; position: relative; display: inline-flex; align-items: center; gap: .4em; flex: none; padding: 1px 7px 1px 6px; border-radius: 999px; border: .5px solid var(--dsw-alias-border-l2); background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 10px; line-height: 1.5; white-space: nowrap; cursor: pointer; font-variant-numeric: tabular-nums; transition: background .16s ease, transform .12s ease, border-color .16s ease; -webkit-user-select: none; user-select: none; }
.dim-jh-cap:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 9%, transparent); }
.dim-jh-cap:active { transform: scale(.955); background: color-mix(in srgb, var(--dsw-alias-label-primary) 11%, transparent); border-color: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
/* 色点跟字号一起缩（.4em = 原字号 10px 时的 4px）：写死 4px 时 9 号档会剩一颗偏大的点。 */
.dim-jh-capDot { width: .4em; height: .4em; border-radius: 50%; flex: none; background: var(--dsw-alias-state-success-primary); }
.dim-jh-cap[data-tone="mid"] { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 26%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); }
.dim-jh-cap[data-tone="mid"] .dim-jh-capDot { background: var(--dsw-alias-state-warn-primary); }
.dim-jh-cap[data-tone="mid"] .dim-jh-capVal { color: var(--dsw-alias-state-warn-primary); }
.dim-jh-cap[data-tone="high"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); }
.dim-jh-cap[data-tone="high"] .dim-jh-capDot { background: var(--dsw-alias-state-error-primary); }
.dim-jh-cap[data-tone="high"] .dim-jh-capVal { color: var(--dsw-alias-state-error-primary); }
.dim-jh-cap[data-tone="off"] { opacity: .6; }
.dim-jh-cap[data-tone="off"] .dim-jh-capDot { background: var(--dsw-alias-label-tertiary); }
.dim-jh-cap[data-tone="off"] .dim-jh-capVal { color: var(--dsw-alias-label-tertiary); }
/* ⚠️ 子元素一律用 em / 1em，**不写死 px**（2026-12-17）：尺寸档 capsule.pillFz
   落在 .dim-jh-cap 的 font-size 上，写死 px 的话缩档只有外框变、字不变，
   宽度照样顶框 —— 那正是「怎么调都不变」的老坑。 */
.dim-jh-capVal { font-size: 1em; font-weight: 600; color: var(--dsw-alias-state-success-primary); letter-spacing: -.1px; }
.dim-jh-capVal[data-unit="tok"] { font-size: .95em; }
.dim-jh-capUnit { color: var(--dsw-alias-label-tertiary); font-size: .85em; margin-left: -1px; }


/* ── 展开面板：严格照《输入框胶囊_v4.html》的深色卡片视觉（2026-11-22）──

   折叠态（.dim-jh-cap）保持现状**一字不动**；这里只管点开后的浮层。
   与折叠态不同，浮层是一张独立的深色卡片，故这里**用 HTML 里的固定配色**
   （#18243c→#111a2c + #eaf0ff 文字），不跟宿主主题 —— 这正是用户要的样子。
   ⚠️ 容器同时挂着旧的 .dim-jh-badgePop（浅色 --dsw-alias-bg-layer-1），
   下面的 background/border/box-shadow 必须写全，靠「后定义同特异性胜出」盖掉它。 */
.dim-jh-capPanel {
  --capv-txt:#eaf0ff; --capv-txt2:#9aa7c7; --capv-txt3:#5f6b8c;
  --capv-ok:#34d399; --capv-warn:#fbbf24; --capv-bad:#fb7185; --capv-gold:#f5c451;
  --capv-acc:#4c8dff; --capv-acc2:#22d3ee; --capv-line:rgba(255,255,255,.07);
  box-sizing: border-box;
  /* 尺寸以内联 style 为准（后端 capsule 配置）；这里是缺省兜底 */
  width: min(292px, 86vw); max-width: min(292px, 86vw);
  /* ⚠️ **面板是唯一滚动容器**（用户 2026-12-20：「你可以把它弄成一整块面板吗」）。
     分区自己都不滚（.dim-jh-capList / .dim-jh-badgeSection 都是 overflow:visible），
     长多高就多高，超屏时整块一起滚 —— 这样缩放调大调小都不会出现
     「可视区变矮、字号不变 ⇒ 切掉半行字」。
     ⚠️ 注释里不许出现反引号：STYLES 是模板字符串，会提前终止（踩过多次）。 */
  max-height: min(56vh, 460px); overflow-y: auto; overscroll-behavior: contain;
  padding: 10px 10px 8px;
  background: linear-gradient(180deg,#18243c,#111a2c 62%);
  border: 1px solid rgba(255,255,255,.11); border-radius: 16px;
  box-shadow: 0 22px 50px rgba(0,0,0,.58), inset 0 1px 0 rgba(255,255,255,.05);
  color: var(--capv-txt); text-align: left; white-space: normal;
  display: flex; flex-direction: column; gap: 8px;
  transform-origin: 100% 100%;
  animation: capPopIn .18s cubic-bezier(.2,.8,.2,1);
}
@keyframes capPopIn { from { opacity:0; transform:translateY(8px) scale(.97); } to { opacity:1; transform:scale(1); } }
.dim-jh-capHead { display: flex; align-items: flex-start; gap: 7px; }
.dim-jh-capHead .dim-jh-capDot { width: 5px; height: 5px; margin-top: 4px; background: var(--capv-ok); }
.dim-jh-capHeadMain { flex: 1; min-width: 0; }
/* 渠道名：允许换行到两行，不再省略号截断（截断后认不出是哪个渠道）。 */
.dim-jh-capTitle { display: block; font-size: 11.5px; font-weight: 700; color: var(--capv-txt); overflow-wrap: anywhere; }
/* 模型名：独占一行、可断开，绝不省略。比渠道名小一号以示层级。 */
.dim-jh-capModel { display: block; font-size: 10px; color: var(--capv-txt2); margin-top: 1px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.dim-jh-capSub { display: block; font-size: 9px; color: var(--capv-txt3); margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.dim-jh-capTag { flex: none; font-size: 8.5px; padding: 1px 5px; border-radius: 5px; color: var(--capv-acc2); background: rgba(34,211,238,.12); border: 1px solid rgba(34,211,238,.26); }
/* 自动签到开关（深色卡片配色）：与「快用完」tag 同在头部右侧，圆点表开/关。 */
.dim-jh-capAuto { flex: none; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 6px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.045); color: var(--capv-txt3); font: inherit; font-size: 12px; line-height: 1; cursor: pointer; transition: color .15s ease, background .15s ease, border-color .15s ease; }
.dim-jh-capAuto:hover:not(:disabled):not([aria-disabled="true"]) { border-color: rgba(76,141,255,.45); background: rgba(255,255,255,.09); }
/* ⚠️ 状态没读到时用的是 aria-disabled（原生 disabled 不派发 click，用户点了零反应）。
   视觉仍要「半灰」提示它还不能真的切，但**必须可点** —— 点了会给一条回执。 */
.dim-jh-capAuto:disabled, .dim-jh-capAuto[aria-disabled="true"] { opacity: .5; cursor: default; }
.dim-jh-capAutoDot { width: 7px; height: 7px; box-sizing: border-box; border-radius: 999px; background: transparent; border: 1.5px solid currentColor; }
.dim-jh-capAuto[data-state="on"] { color: var(--capv-ok); border-color: rgba(52,211,153,.35); }
.dim-jh-capAuto[data-state="done"] { color: var(--capv-ok); background: rgba(52,211,153,.12); }
.dim-jh-capAutoErr { font-size: 9.5px; line-height: 14px; color: var(--capv-bad); }
/* 自动签到开关的回执：点在开关上、字落在开关下方，语气色跟着 data-tone。
   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里不能出现反引号（会提前终止）。 */
.dim-jh-capAutoNote { font-size: 9.5px; line-height: 14px; color: var(--capv-ok); }
.dim-jh-capAutoNote[data-tone="warn"] { color: var(--capv-txt3); }
.dim-jh-capTotal { display: flex; align-items: baseline; gap: 5px; margin: -1px 1px 0; white-space: nowrap; overflow: hidden; }
.dim-jh-capTotal > span { font-size: 9.5px; color: var(--capv-txt3); flex: none; }
.dim-jh-capTotal > b { font-size: 12px; font-weight: 800; color: var(--capv-gold); font-variant-numeric: tabular-nums; letter-spacing: -.2px; flex: none; }
.dim-jh-capTotal > b[data-u="money"] { color: var(--capv-ok); }
.dim-jh-capTotal > b[data-u="tok"] { color: var(--capv-acc2); }
.dim-jh-capTotal > em { font-style: normal; font-size: 8.5px; color: var(--capv-txt3); margin-left: -3px; flex: none; }
.dim-jh-capTotal > i { font-style: normal; font-size: 8.5px; color: var(--capv-txt3); margin-left: auto; flex: none; }
.dim-jh-capCur { background: rgba(255,255,255,.04); border: 1px solid var(--capv-line); border-radius: 10px; padding: 8px 9px; }
.dim-jh-capCurRow { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.dim-jh-capCurRow > b { font-size: 16px; font-weight: 800; color: var(--capv-txt); font-variant-numeric: tabular-nums; letter-spacing: -.4px; }
.dim-jh-capCurRow > span { font-size: 9px; color: var(--capv-txt3); }
.dim-jh-capBar { height: 2px; border-radius: 99px; background: rgba(255,255,255,.07); margin: 6px 0 5px; overflow: hidden; }
.dim-jh-capBar > i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg,#34d399,#22d3ee); }
.dim-jh-capMeta { display: flex; justify-content: space-between; gap: 8px; font-size: 9px; color: var(--capv-txt3); }
.dim-jh-capMeta > em { font-style: normal; color: var(--capv-txt2); font-variant-numeric: tabular-nums; }
.dim-jh-capSec { display: flex; align-items: center; justify-content: space-between; margin: 1px 1px -4px; }
.dim-jh-capSec > b { font-size: 9.5px; font-weight: 600; color: var(--capv-txt3); letter-spacing: .3px; }
.dim-jh-capSec > span { font-size: 8.5px; color: var(--capv-txt3); opacity: .75; }
/* 其他渠道列表：**不再自己限高**（用户 2026-12-20 报障）。
   ⚠️ 旧版这里是 max-height: var(--capv-body-h)，而 --capv-body-h 随缩放一起变。
   缩放调小 ⇒ 列表可视区变矮，但字号是**固定 px**（9–10px）不跟着缩 ⇒
   一行字被切成只剩底部一截，看着就是「字体被遮挡」。
   ⇒ 现在整块面板只保一个滚动容器（.dim-jh-capPanel 自身），列表长多高就多高。 */
.dim-jh-capList { overflow: visible; }
.dim-jh-capRow { display: flex; align-items: center; gap: 6px; padding: 5px 2px; border-bottom: 1px solid var(--capv-line); }
.dim-jh-capRow:last-child { border-bottom: none; }
.dim-jh-capRow > .dim-jh-capDot { width: 4px; height: 4px; border-radius: 50%; flex: none; background: var(--capv-txt3); }
.dim-jh-capRow[data-now="1"] { background: linear-gradient(90deg,rgba(76,141,255,.10),transparent); border-radius: 8px; padding-left: 4px; }
.dim-jh-capRow[data-now="1"] > .dim-jh-capDot { background: var(--capv-acc); }
.dim-jh-capRow[data-off="1"] { opacity: .5; }
.dim-jh-capOD { flex: 1; min-width: 0; }
.dim-jh-capOD > b { display: block; font-size: 10px; font-weight: 600; color: var(--capv-txt); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-capOD > small { display: block; font-size: 8.5px; color: var(--capv-txt3); margin-top: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-capOV { flex: none; text-align: right; }
.dim-jh-capOV > b { display: block; font-size: 10px; font-weight: 700; color: var(--capv-txt2); font-variant-numeric: tabular-nums; }
.dim-jh-capOV > small { display: block; font-size: 8px; color: var(--capv-txt3); }
.dim-jh-capActs { display: flex; gap: 6px; padding-top: 2px; }
.dim-jh-capBtn { flex: 1; min-width: 0; font: inherit; font-size: 10.5px; padding: 5px 10px; border-radius: 999px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.045); color: var(--capv-txt2); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: background .15s ease, color .15s ease, border-color .15s ease; }
.dim-jh-capBtn:hover:not(:disabled) { background: rgba(255,255,255,.1); color: var(--capv-txt); }
.dim-jh-capBtn:disabled { opacity: .5; cursor: default; }
.dim-jh-capFoot { display: flex; align-items: center; gap: 4px; margin-top: 7px; padding-top: 7px; border-top: 1px solid var(--capv-line); font-size: 8.5px; color: var(--capv-txt3); }

/* ── 面板内的「账号明细 / 签到结果」：固定小格子 + 内部上下滑 ──
   用户 2026-11-22：「每次打开领取详情就又把面板撑大一格，弄个小格子能上下滑就行」。
   ⚠️ 只给这两块加滚动，头部/全池/当前渠道卡**不滚** —— 关键数字要一眼看见。 */
/* ⚠️ 这两块原先也各有 max-height（--capv-sec-h）—— 与 capList 同一个病根：
   缩放后可视区变矮、字号不变 ⇒ 切掉半行字。用户 2026-12-20 明确要求
   「把面板弄成一整块」⇒ 全部取消，统一由面板外层滚动。
   ⚠️ 保留 overscroll-behavior：整块滚到底时不要把页面一起带着滚。 */
.dim-jh-capPanel .dim-jh-badgeSection {
  overflow: visible;
  overscroll-behavior: contain;
}
/* 滚动条压细，别在深色卡片里显得脏 */
.dim-jh-capPanel .dim-jh-badgeSection::-webkit-scrollbar,
.dim-jh-capList::-webkit-scrollbar { width: 4px; }
.dim-jh-capPanel .dim-jh-badgeSection::-webkit-scrollbar-thumb,
.dim-jh-capList::-webkit-scrollbar-thumb { background: rgba(255,255,255,.16); border-radius: 99px; }

/* ── 深色卡片内的所有「宿主浅色块」全部压平（用户 2026-11-22）──
   旧面板的账号明细、签到结果、自动签到状态块用的是宿主 token
   （--dsw-alias-bg-layer-2 等），在浅色主题下就是**白底**，压在深色卡片上
   非常突兀。这里把这些块统一改成半透明白 + 深色卡片字色。 */
.dim-jh-capPanel .dim-jh-badgeSection { border-color: var(--capv-line); }
.dim-jh-capPanel .dim-jh-badgeSectionTitle,
.dim-jh-capPanel .dim-jh-badgeSectionSum,
.dim-jh-capPanel .dim-jh-badgeRowName,
.dim-jh-capPanel .dim-jh-badgeValue,
.dim-jh-capPanel .dim-jh-badgeFoot,
.dim-jh-capPanel .dim-jh-badgeNote,
.dim-jh-capPanel .dim-jh-badgeNotice,
.dim-jh-capPanel .dim-jh-badgeRowNote,
.dim-jh-capPanel .dim-jh-badgeAutoStatusHead { color: var(--capv-txt2); }
.dim-jh-capPanel .dim-jh-badgeValue { font-weight: 600; }
.dim-jh-capPanel .dim-jh-badgeValue[data-tone="warn"] { color: var(--capv-warn); }
/* ⚠️⚠️ 签到按钮必须**整套**换到深色卡片的配色（用户 2026-12-18 报障：
   「展开后那个签到、全部渠道签到，按钮为什么是白色的？不应该是和面板相同配色吗」）。
   原来只改了圆角和 :hover，**底色/描边/字色仍是宿主 token** —— 浅色主题下
   --dsw-alias-bg-layer-2 就是近白，压在深色卡片上就是一块纯白按钮。
   ⇒ 底色/描边/字色全部改为卡片自己的 rgba + capv 变量，与「刷新」等按钮同一套；
   主操作（全部渠道签到）给一点点品牌色底，但仍与卡片同色系，不跳出去。 */
.dim-jh-capPanel .dim-jh-badgeAction {
  border-radius: 999px;
  border: 1px solid rgba(255,255,255,.12);
  background: rgba(255,255,255,.045);
  color: var(--capv-txt2);
  font-size: 10.5px;
  padding: 5px 10px;
}
.dim-jh-capPanel .dim-jh-badgeAction:hover:not(:disabled) {
  background: rgba(255,255,255,.1);
  border-color: rgba(76,141,255,.45);
  color: var(--capv-txt);
}
.dim-jh-capPanel .dim-jh-badgeAction:active:not(:disabled) { background: rgba(255,255,255,.14); }
.dim-jh-capPanel .dim-jh-badgeAction:disabled { opacity: .5; }
/* 主操作：稍微亮一点，用品牌蓝的半透明底（与卡片同色系），不是实心白。 */
.dim-jh-capPanel .dim-jh-badgeClaimRow .dim-jh-badgeAction:last-child {
  background: rgba(76,141,255,.16);
  border-color: rgba(120,170,255,.42);
  color: #bcd4ff;
}
.dim-jh-capPanel .dim-jh-badgeClaimRow .dim-jh-badgeAction:last-child:hover:not(:disabled) {
  background: rgba(76,141,255,.26);
  color: #dbe7ff;
}
/* ⚠️⚠️ **面板里所有宿主浅色块都要压平**（用户 2026-12-18 第二次报障：
   「变白的不仅是那两个按钮，它们下面那个签到详情，整个背景是白的」）。
   只改按钮不够 —— 面板里这些块本身也带 dsw-alias-bg-layer-2 等宿主底色，
   浅色主题下就是一块白底，压在深色卡片上非常突兀。逐类逐个改成卡片配色：
     ① 签到分区（按钮 + 签到详情回执）  ② 自动签到状态块
     ③ 订阅额度 / 订阅套餐（.dim-jh-badgeRow）  ④ 账号明细行（.dim-jh-capList 里的 section）
   目标只有一个：面板内不再出现任何 dsw-alias-bg-* 铺底。 */
.dim-jh-capPanel .dim-jh-badgeClaim,
.dim-jh-capPanel .dim-jh-badgeAutoStatus,
.dim-jh-capPanel .dim-jh-badgeRow,
/* ⚠️ 用双类选择器提高特异性（单类那条只管边框、不铺底）。
   刻意**不再加** 排除小格子那条 :not(...)：那个类名全仓没有引用，写成选择器会
   被 dead-css-rules 判成「零引用类名 ⇒ 整条规则永远命中不了」而删掉。 */
.dim-jh-capPanel .dim-jh-badgeSection.dim-jh-badgeSection {
  background: rgba(255,255,255,.045);
  border-color: rgba(255,255,255,.1);
  color: var(--capv-txt2);
}
.dim-jh-capPanel .dim-jh-badgeClaim { border-radius: 10px; padding: 8px 8px 7px; }
.dim-jh-capPanel .dim-jh-badgeRow { border-radius: 9px; padding: 6px 8px; }
.dim-jh-capPanel .dim-jh-badgeAutoStatus { border-radius: 8px; }
/* ⚠️ 自动签到状态块里的小「×」关闭按钮**也是白底**（用户 2026-12-19 报障：
   「那个关闭显示签到详情的小按钮，它还是白色的」）。它原来是
   底色是 var(--dsw-alias-bg-layer-1)，浅色主题下就是一块白方块，
   压在深色卡片上比按钮还显眼。这里整套改成卡片配色。
   ⚠️ 只覆盖 color 不够 —— 底色/描边也来自宿主 token，必须一起换。 */
.dim-jh-capPanel .dim-jh-badgeAutoClose {
  width: 18px; height: 18px;
  border: 1px solid rgba(255,255,255,.14);
  border-radius: 6px;
  background: rgba(255,255,255,.06);
  color: var(--capv-txt2);
}
.dim-jh-capPanel .dim-jh-badgeAutoClose:hover {
  border-color: rgba(120,170,255,.45);
  background: rgba(255,255,255,.12);
  color: var(--capv-txt);
}
/* 同理：偏好分段控件（未选中透明没问题，但容器与选中态是宿主底）与下拉框也压平。 */
.dim-jh-capPanel .dim-jh-badgePref {
  border-color: rgba(255,255,255,.12);
  background: rgba(255,255,255,.05);
}
.dim-jh-capPanel .dim-jh-badgePrefBtn { color: var(--capv-txt2); }
.dim-jh-capPanel .dim-jh-badgePrefBtn:hover { color: var(--capv-txt); }
.dim-jh-capPanel .dim-jh-badgePrefBtn[aria-pressed="true"] {
  border: 1px solid rgba(120,170,255,.45);
  background: rgba(76,141,255,.18);
  color: #bcd4ff;
  box-shadow: none;
}
.dim-jh-capPanel .dim-jh-badgeSelect {
  border-color: rgba(255,255,255,.12);
  background: rgba(255,255,255,.05);
  color: var(--capv-txt);
}
/* 下拉展开后的选项在系统原生层，单独给深底深字（否则白底白字看不清）。 */
.dim-jh-capPanel .dim-jh-badgeSelect option {
  background: #111a2c;
  color: var(--capv-txt);
}
.dim-jh-capPanel .dim-jh-badgeAutoChannel { color: var(--capv-txt2); }
.dim-jh-capPanel .dim-jh-badgeNotice[data-tone="ok"] { color: var(--capv-ok); }
.dim-jh-capPanel .dim-jh-badgeNotice[data-tone="warn"] { color: var(--capv-warn); }
.dim-jh-capPanel .dim-jh-badgeNotePart[data-tone="ok"] { color: var(--capv-ok); }
.dim-jh-capPanel .dim-jh-badgeNotePart[data-tone="warn"] { color: var(--capv-warn); }
.dim-jh-capPanel .dim-jh-badgeNotePart[data-tone="error"] { color: var(--capv-bad); }
.dim-jh-capPanel .dim-jh-badgeNotePart[data-tone="muted"],
.dim-jh-capPanel .dim-jh-badgeNoteSep { color: var(--capv-txt3); }
.dim-jh-capPanel .dim-jh-badgeFail { color: var(--capv-bad); }
.dim-jh-capPanel .dim-jh-badgeRowHead { border-bottom-color: var(--capv-line); }

`;
var PLUGIN_ID = "dsh-aggregation-free-jy";
var STYLE_TAG_ID = PLUGIN_ID + "/jet-hub.css";
var STYLE_SELECTOR = "style[data-plugin-css=" + JSON.stringify(STYLE_TAG_ID) + "]";
var REFS_KEY = "jetHubRefs";
function styleElement() {
  return document.head.querySelector(STYLE_SELECTOR);
}
function mountStyles() {
  const existing = styleElement();
  if (existing !== null) return existing;
  const style = document.createElement("style");
  style.dataset.plugin = PLUGIN_ID;
  style.dataset.pluginCss = STYLE_TAG_ID;
  style.textContent = STYLES;
  document.head.appendChild(style);
  return style;
}
function refsOf(style) {
  const n = Number(style.dataset[REFS_KEY]);
  return Number.isFinite(n) ? n : 0;
}
function installJetHubStyles() {
  const style = mountStyles();
  style.dataset[REFS_KEY] = String(refsOf(style) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (style.parentNode === null) return;
    const left = refsOf(style) - 1;
    if (left > 0) {
      style.dataset[REFS_KEY] = String(left);
      return;
    }
    style.remove();
  };
}
function ensureJetHubStyles() {
  if (styleElement() !== null) return false;
  mountStyles();
  console.warn("[jet-hub] 样式表缺失（被卸载或热更新摘除），已重新注入");
  return true;
}

// plugin-src/client/jet-hub.js
var React9 = __toESM(require("react"), 1);

// src/provider-registry.ts
var PROVIDER_REGISTRY = Object.freeze([
  {
    id: "codearts",
    label: "CodeArts (华为云)",
    displayName: "CodeArts (华为云)",
    logoClass: "codearts",
    credits: { balance: true, dailyCheckin: true },
    /**
     * 三档分档覆盖**两个来源**（2026-10-20）：
     *
     * - **基础积分包**（`usageBasicPackageCredit`）随套餐周期到期，响应顶层
     *   给了 `end_date`（纯日期，如 `2026-10-27`）⇒ 有确切时刻，已写进
     *   `packages[].deductionEndTime`，可正常分档。
     * - **赠送积分包**（签到/活动，逐笔「发放日 +30 天」）与**按需包**没有
     *   逐包到期字段，但上游在该分类 metric 上给了
     *   `package_credit_expiring_amount`（「其中 N 分即将到期」的标量）
     *   ⇒ 已解析到 `packages[].expiringRemaining`，**拆开**进两个桶：
     *   临期 += `expiringRemaining`，永久 += 余下部分。
     *
     * 于是三档合计恒等于 `credits.total`，不再出现「永久 25000」旁边
     * 又写「另有 2000 即将到期」这种对不上的数字（用户 2026-10-20 报障）。
     *
     * ⚠️ 拆出来的那部分**没有倒计时** —— 上游不给逐笔日期，绝不编造。
     * ⚠️ 赠送包整体仍是**会到期**的性质，只是其中一段时间窗口内的部分被
     *   标成「即将到期」；余下部分归入永久桶是**保守方向**（宁可少用）。
     */
    usesExpiryWindow: true,
    /**
     * ⚠️ 不开 `permanentLock`：CodeArts 的积分**没有「永久」这一档**。
     *
     * 依据（官方计费文档 + 实测）：
     * - 基础积分包随套餐周期作废（体验版虽自动免费续期，但基础包额度按周期重置）；
     * - 赠送积分包逐笔「发放日 +30 天」；
     * - 按需包按消费实时结算。
     *
     * 三类的共同点是**都会到期**，没有「永不作废」的池。开永久锁会让用户
     * 误以为「锁住就不会作废」，而实际只是把这批号从选号里摘出去 ——
     * 语义错位，故不登记。
     */
    /**
     * ⚠️ **必须与 `usesExpiryWindow` 同时登记**（2026-10-20 合并审计发现，
     * 与 minimax 两站同因）：`provider-registry.spec.ts` 有一条从**能力事实
     * 派生**的守卫「`usesExpiryWindow` 的家必须有 `creditPackages`（同一份数据）」
     * —— 两者读的是同一批 `packages[]`。只开前者会让账号卡片**不展示逐包列表**，
     * 用户看得到「永久 / 长期 / 临期」三档合计，却看不到是**哪几笔**构成的。
     *
     * ⚠️ 本家补上是有实据的：`codearts-credits.ts` 已把上游的
     * `package_credit_expiring_amount` 聚合标量**拆到逐包**
     * （`packages[].expiringRemaining`），基础包还带 `deductionEndTime`
     * （取自套餐周期 `end_date`）—— 「N/M 个资源包有效」这句因此有真实内容。
     */
    creditPackages: true,
    settingsNamespace: "llm-codearts",
    channel: true
  },
  {
    id: "buddy",
    label: "CodeBuddy (腾讯)",
    displayName: "CodeBuddy (腾讯)",
    logoClass: "buddy",
    credits: { balance: true, dailyCheckin: true },
    creditPackages: true,
    permanentLock: true,
    usesExpiryWindow: true,
    settingsNamespace: "llm-buddy",
    channel: true
  },
  {
    id: "workbuddy",
    label: "WorkBuddy (国际版)",
    displayName: "WorkBuddy (国际版)",
    logoClass: "workbuddy",
    /**
     * ⚠️ 2026-11-15 更正为 `dailyCheckin: true`。
     *
     * 原先写 `false` 的依据是「内核里没有 `checkin-*` 字面量」—— 但签到端点是
     * **前端**直接调的，内核里从来不会有。国际版与国内版端点逐字同形，只是
     * baseURL 不同（实证见 `docs/agent-notes/providers-workbuddy-intl-checkin.md`）。
     * ⚠️ 这一格是**客户端「一键签到」按钮的开关**（客户端能力表从本表派生）：
     * 置 `true` 才会渲染按钮，置 `false` 时后端能力再全也点不到。
     */
    credits: { balance: true, dailyCheckin: true },
    creditPackages: true,
    permanentLock: true,
    usesExpiryWindow: true,
    settingsNamespace: "llm-workbuddy",
    channel: true
  },
  {
    id: "lobsterai",
    label: "LobsterAI (有道)",
    displayName: "LobsterAI (有道)",
    logoClass: "lobsterai",
    credits: { balance: true, dailyCheckin: true },
    creditPackages: true,
    permanentLock: true,
    usesExpiryWindow: true,
    settingsNamespace: "llm-lobsterai",
    channel: true
  },
  {
    id: "qoder",
    label: "Qoder",
    displayName: "Qoder",
    logoClass: "qoder",
    credits: { balance: true, dailyCheckin: true },
    creditPackages: true,
    /**
     * ⚠️ **2026-10-20 补登记：三档分档（永久 / 长期 / 临期）与永久锁此前完全没生效。**
     *
     * 这两项此前缺失导致**两个静默故障**（与 minimax / astudio 那两次逐字同因）：
     * - 缺 `usesExpiryWindow` ⇒ `jet-hub-rpc.ts` 的判据
     *   `descriptorOf(req.provider)?.usesExpiryWindow === true` 为 false ⇒
     *   响应里没有 `windowDays` ⇒ 客户端 `splitCreditsByExpiry` 收 `undefined`
     *   ⇒ 面板上「永久 X · 长期 Y · 临期 Z」那整行**不渲染**；
     * - 缺 `permanentLock` ⇒ 客户端 `supportsPermanentLock()` 为 false ⇒
     *   「锁定永久积分」开关**整个不渲染**（不是灰掉，是不存在）。
     *
     * ⚠️⚠️ **但这两项对本家是「能力开关」，不是数据保证 —— 逐包到期拿不到。**
     *
     * 实测（2026-10-20，两个真实 qodercn 账号）
     * `GET /sash/api/v2/me/usage` 只下发三个额度块：
     * - `userQuota`（套餐额度，实测 `{total:0,used:0,remaining:0}`）；
     * - `addOnQuota`（用户截图里的「个人资源包 1,900」）—— **只给聚合标量**
     *   （`total` / `used` / `remaining`）加一个 `detailUrl` 网页链接，
     *   **没有任何日期字段**；
     * - `dedicatedResourcePackages` —— **唯一**带真实逐包到期（`expiresAt`
     *   字符串）的那一项，而本机账号实测为 `undefined`。
     *
     * ⇒ 当前账号形态下 `packages[]` 里**没有任何真实的逐包到期时刻**，
     *   `qoder-credits.ts` 的 `toPackage()` 因此**不写** `deductionEndTime`
     *   ⇒ `splitBuddyCreditsByExpiry` 只得到一个「永久（未知到期）」桶 ⇒
     *   **临期桶恒为 0**。这**不是缺陷**，是「上游不下发 ⇒ 我们不编造」的如实结果
     *   （本仓库红线）。只有上游真的给了 `dedicatedResourcePackages` 的账号
     *   才会出现临期档。
     *
     * ⚠️ 顺带澄清一个**反例**：顶层 `qoderUsage.expiresAt` 实测
     *   `253402214400000`（= `9999-12-31T00:00:00.000Z`）**不是**到期时刻 ——
     *   它是 Qoder 对 `userQuota`（套餐额度）下发的**永久哨兵**：官方客户端
     *   asar 的用量面板里只有 `userQuota.expiresAt` 走 `renewson`
     *   （文案「将于 {{date}} 刷新」，语义是**订阅刷新日**），而
     *   `addOnQuota` 那一格**只渲染 used/total/remaining、不给任何日期**。
     *   把它当真实到期写进 `deductionEndTime` 会把整个套餐额度伪造成
     *   「9999 年到期」的临期档，故 `qoder-credits.ts` 用
     *   `QODER_PERMANENT_EXPIRY_MS` 显式识别并**不写**。
     *   （活动的 `validity = {mode:'RELATIVE_DAYS', days:30}` 只描述
     *   「领取后 30 天有效」的**语义**，同样不是任何一笔已知时刻。）
     *
     * ⚠️ **`permanentLock` 因此锁的正是「未知到期」那一桶**：
     *   `credential-resolver.ts` 的 `allowPermanent` 拦掉永久桶的可消耗性。
     *   对「上游只给聚合标量」的账号，锁定后确实把该桶保了下来 ——
     *   语义如实，**不是假开关**（Qoder 的 `dedicatedResourcePackages` 一旦下发，
     *   其真实临期包与永久桶的分档同样成立）。
     *
     * ⚠️ 三处必须同改（本文件 + `provider-expiry.ts` 的 `createProviderExpiry()`
     * + `aggregate-expiry.ts` 的 `WIRED_EXPIRY_PROVIDERS`），由
     * `expiry-runtime-parity.spec.ts` 真跑 `apply()` 锁一致 ——
     * 这是该陷阱的**第 7 次复发**（cline → accio → officeace → autoclaw
     * → astudio → minimax → qoder），漏任何一处的症状都是**静默**的。
     */
    permanentLock: true,
    usesExpiryWindow: true,
    settingsNamespace: "llm-qoder",
    channel: true
  },
  {
    id: "qodercn",
    label: "Qoder (中国版)",
    displayName: "Qoder (中国版)",
    logoClass: "qodercn",
    credits: { balance: true, dailyCheckin: true },
    creditPackages: true,
    // ⚠️ 与上面的国际版**同因同日**补登记（2026-10-20）：两站共用全部
    //    `src/qoder*.ts` 实现（适配器 / 认证 / 积分），余额响应形状逐字段同形，
    //    差异只在 `src/qoder-product.ts` 的 `QODER_CN` 常量（域名 / client_id /
    //    模型表）。⇒ 分档与永久锁的理由、以及「逐包到期拿不到」那条限制，
    //    与国际版**逐字相同**（见上一条的长注释，不重复）。
    //    ⚠️ 唯一需要单独记一笔的差异：**本次真机取证用的正是中国版账号**
    //    （`openapi.qoder.com.cn`），而国际版 `openapi.qoder.sh` 在本机
    //    **网络不可达**（`fetch failed` ~10.7s）⇒ 国际版的实际响应形状
    //    **未在本次实测覆盖**。实现必须对「取不到」保守：
    //    `fetchQoderCreditBalance` 网络失败/非 2xx/形状非法一律返回 `null`
    //    ⇒ 聚合折算得 `UNUSABLE`（剔除该候选），**绝不**退化成「有余额」。
    //    ⚠️ 两家必须各占一项：`WIRED_EXPIRY_PROVIDERS` 是按 **provider id**
    //    的清单，漏掉 `qodercn` 会让中国版在聚合候选层被静默剔掉
    //    （与 minimax / minimaxintl 同因）。
    permanentLock: true,
    usesExpiryWindow: true,
    settingsNamespace: "llm-qodercn",
    channel: true
  },
  {
    id: "trae",
    label: "TRAE (字节)",
    displayName: "TRAE (字节)",
    logoClass: "trae",
    credits: { balance: true, dailyCheckin: true },
    creditPackages: true,
    permanentLock: true,
    usesExpiryWindow: true,
    settingsNamespace: "llm-trae",
    channel: true
  },
  {
    id: "cline",
    label: "Cline",
    displayName: "Cline",
    logoClass: "cline",
    // ⚠️ 无签到：对整个 sidecar 二进制做字符串扫描，`checkin` / `campaign` 等
    //    均无 Cline 业务端点命中。
    // `subscriptionQuota` 是**本表唯一**具备该项的渠道（5 小时 / 周 / 月窗口）。
    credits: { balance: true, dailyCheckin: false, subscriptionQuota: true },
    settingsNamespace: "llm-cline",
    channel: true
  },
  {
    id: "loomy",
    label: "Loomy (讯飞)",
    displayName: "Loomy (讯飞)",
    logoClass: "loomy",
    credits: { balance: true, dailyCheckin: true, onboardingTasks: true },
    // ⚠️ Loomy **不返回限流错误**：今日赠送额度用完后，服务端继续扣永久积分且
    //    照常返回（静默降级）⇒「重测 / 重置」对它毫无意义（重测还会白烧积分）。
    rateLimit: false,
    permanentLock: true,
    // ⚠️ 不在 usesExpiryWindow：它**没有窗口概念**，服务端直接给两个命名池。
    settingsNamespace: "llm-loomy",
    channel: true
  },
  {
    id: "raccoon",
    label: "Raccoon (商汤)",
    displayName: "Raccoon (商汤)",
    logoClass: "raccoon",
    // ⚠️ `dailyCheckin: true`（2026-11-15 真实账号复验后登记）。
    //    旧注释「每日 300 由服务端自动发放、没有可调用的签到端点」是**误判** ——
    //    那次只翻了 `/points/v1|v2`（`sign_in` / `check_in` / `daily` 确实全 404），
    //    漏了**办公端**的 `GET /api/web/office/v3/setting_info`：带桌面端身份头
    //    访问一次即按天幂等结算当日每日积分（3 个真实账号实测各 +300）。
    //    实现在 `raccoon-credits.ts` 的 `claimRaccoonDailyCheckin`。
    //    `onboardingTasks` 是 3000 分的**幂等一次性**桌面端登录奖励。
    credits: { balance: true, dailyCheckin: true, onboardingTasks: true },
    settingsNamespace: "llm-raccoon",
    channel: true
  },
  {
    id: "minimax",
    // ⚠️ 2026-10-15 加国际版（`minimaxintl`）后必须带括注，否则左栏会出现
    //    「MiniMax Code」+「MiniMax Code (国际版)」两条，用户看不出前者是国内站
    //    （与 `Qoder (中国版)` / `WorkBuddy (国际版)` 的既有命名风格一致）。
    label: "MiniMax Code (中国版)",
    displayName: "MiniMax Code (中国版)",
    logoClass: "minimax",
    credits: { balance: true, dailyCheckin: true },
    /**
     * ⚠️ **2026-10-20 补登记**（用户报障：「MiniMax Code 积分也有到期时间，
     * 也应当有相同功能」，并附 AStudio 面板截图作参照）。
     *
     * 这两项此前**空缺导致两个静默故障**：
     * - 缺 `usesExpiryWindow` ⇒ `jet-hub-rpc.ts` 的 `usesWindow` 为 false ⇒
     *   响应里没有 `windowDays` ⇒ 客户端 `splitCreditsByExpiry` 收 `null` ⇒
     *   面板上「永久 X · 长期 Y · 临期 Z」那整行**不渲染**。
     * - 缺 `permanentLock` ⇒ 客户端 `supportsPermanentLock()` 为 false ⇒
     *   「锁定永久积分」按钮**整个不渲染**（不是灰掉，是不存在）。
     *
     * ⚠️ 补登记的前提是**上游确实下发到期时间**：`/minimax-cloud/api/v1/credit/details`
     * 的每条 `details[]` 都带 `expire_at_ms`（毫秒时间戳，无需换算）。
     * 此前 `fetchMinimaxCreditBalance` 把 `packages` 硬编码成 `[]`，聚合侧据此
     * 把本家归为「查不到到期时间」—— **那是「我们没解析」，不是「上游不下发」**。
     * 该函数已于同日补齐解析。
     *
     * ⚠️ 三处必须同改（本文件 + `provider-expiry.ts` + `aggregate-expiry.ts` 的
     * `WIRED_EXPIRY_PROVIDERS`），由 `expiry-runtime-parity.spec.ts` 真跑
     * `apply()` 锁一致。
     */
    usesExpiryWindow: true,
    permanentLock: true,
    /**
     * ⚠️ **必须与 `usesExpiryWindow` 同时登记**（2026-10-20 合并审计发现）。
     *
     * `provider-registry.spec.ts` 有一条从**能力事实派生**的守卫：
     * 「`usesExpiryWindow` 的家必须有 `creditPackages`（同一份数据）」——
     * 两者读的是同一批 `packages[]`，只开前者会让账号卡片**不展示逐包列表**，
     * 用户看得到「永久 / 长期 / 临期」三档合计，却看不到是**哪几笔**构成的。
     *
     * ⚠️ 本次补上是有实据的：`minimax-credits.ts` 已把 `packages[]` 从硬编码
     * `[]` 改为**逐条 `details[]` 各成一包**（带 `deductionEndTime`），
     * 卡片上「2/2 个资源包有效」这句因此有了真实内容。
     */
    creditPackages: true,
    settingsNamespace: "llm-minimax",
    channel: true
  },
  {
    /**
     * MiniMax Code **国际版**（`minimaxintl`）。
     *
     * ⚠️ 与上面的国内站**共用全部** `src/minimax*.ts` 实现（适配器 / 认证服务 /
     *    OAuth / 积分 / 消息序列化），差异只在 `src/minimax-product.ts` 的
     *    `MINIMAX_INTL` 常量里（主机 / region / ref 前缀）。
     *
     * ⚠️ **`rateLimit` 刻意不写 false**：两站共用同一个 `MinimaxAdapter`，而它
     *    自 issue IKJW32 起会写 `modelRateLimits`（额度 24h / 限流 1h）⇒ 缺省
     *    `true` 是**正确**的，且必须同时进 `probeById` 与
     *    `WRITES_RATE_LIMIT_PROVIDERS`（否则标记写进去却永远清不掉）。
     *
     * ⚠️ **验证状态如实标注**（2026-10-16 合并审计修正 —— 原文写「三项未真机验证」
     *    并指向一个**并不存在**的「未实测清单」，与 `src/minimax-product.ts`
     *    文件头的「✅ 已真机验证」互相否定）：推理路径与签到/积分端点形状
     *    **已真机验证通过**（2026-10-15，真实国际站账号；见该文件头的实测表与
     *    `tests/e2e/minimaxintl-probe.e2e.spec.ts`）。**只有兜底模型表**未按国际站
     *    远端采集（与国内站共用同一份，仅远端失败时兜底）。
     */
    id: "minimaxintl",
    label: "MiniMax Code (国际版)",
    displayName: "MiniMax Code (国际版)",
    logoClass: "minimaxintl",
    credits: { balance: true, dailyCheckin: true },
    // ⚠️ 与中国版**同因同日**补登记（2026-10-20）：两站共用同一个
    //    `fetchMinimaxCreditBalanceDetailed`，后端解析补齐后两边都该亮分档与锁定。
    //    ⚠️ 国际站另有**地理分流**风险：`agent.minimax.io` 会 307 到中国站，
    //    而中国站不认国际站 token ⇒ 余额查询恒失败。故折算原语 `minimaxExpiry`
    //    必须透传 `xff`（见 `aggregate-expiry.ts` 该函数的注释与
    //    `src/index.ts` 的 `minimaxXff: () => pool.minimaxXff()`）——
    //    漏传的后果正是「面板能刷新、聚合候选却恒折算失败」。
    usesExpiryWindow: true,
    permanentLock: true,
    // ⚠️ 同国内站：`usesExpiryWindow` 必须与 `creditPackages` 同时登记
    //    （`provider-registry.spec.ts` 有从能力事实派生的守卫，只开前者会让
    //    账号卡片不展示逐包列表）。两站共用同一个 `MinimaxAdapter` 与同一份
    //    `fetchMinimaxCreditBalance`，`packages[]` 已由逐条 `details[]` 产出。
    creditPackages: true,
    settingsNamespace: "llm-minimaxintl",
    channel: true
  },
  {
    id: "zcode",
    label: "ZCode (智谱)",
    displayName: "ZCode (智谱)",
    logoClass: "zcode",
    // ⚠️ 量纲是 **token 而非积分** —— 能力矩阵回答的是「有没有这项能力」，
    //    不是「量纲是否一致」；量纲差异在面板与 RPC 层如实标注。
    credits: { balance: true, dailyCheckin: true },
    autoCheckinExcluded: true,
    settingsNamespace: "llm-zcode",
    channel: true
  },
  {
    id: "opencode",
    label: "OpenCode",
    displayName: "OpenCode",
    logoClass: "opencode",
    // ⚠️ `balance: true` 但语义**不是余额**而是「**通道可用性**」：Zen 没有公开的
    //    余额 API（15 个候选路径全 404），故徽标展示我们真正测得到的东西
    //    （每个通道当前是否可用、是否处于限额冷却），数据全来自本地、零网络请求。
    //    早期登记为 false 曾把**整个徽标挡死**（组件第一件事就是判这个布尔）。
    credits: { balance: true, dailyCheckin: false },
    // ⚠️ 无 settingsNamespace：它不在老契约的 namespace 清单里。
    channel: true
  },
  {
    id: "gemini",
    label: "Gemini Code Assist",
    displayName: "Gemini Code Assist",
    logoClass: "gemini",
    // ⚠️ 不登记 dailyCheckin：Cloud Code 免费线是**纯配额制**，
    //    没有可调用的签到/领取端点（签到是服务端按日自动发放的）。
    credits: { balance: true, dailyCheckin: false },
    // ⚠️ 与 loomy 同值但**理由不同**：它确实会回 429、适配器也确实写
    //    `modelRateLimits`，但限流是**服务端配额窗口制** —— 本地标记清掉、
    //    重测通过，配额本身一点没恢复，下一次请求立刻又是 429。
    //    于是这组按钮只剩「白烧配额」与「把受限账号放回池里再撞一次」两种副作用。
    rateLimit: false,
    accountTest: true,
    settingsNamespace: "llm-gemini",
    channel: true
  },
  {
    id: "officeace",
    label: "OfficeAce",
    displayName: "OfficeAce",
    logoClass: "officeace",
    // ⚠️ **有**积分余额：数据来自云侧 `GET /v1/subscription`（V11 签名直读，
    //    与果办界面右上角同源同口径，2026-10-12 扣减实锤），**不依赖 OfficeAce 客户端**。
    //
    // ⚠️ `dailyCheckin: false` 但**该渠道确实有签到** —— 这里是**故意**不登记 true：
    //    签到走的是云侧 `POST /v1/subscription/bonus/claim`，且果办客户端的实现是
    //    「订阅页一挂载就自动领、**UI 上没有按钮**」（源码 `SubscriptionStateProvider`
    //    用「年+月+日+时」去重，每小时最多一次）。
    //    故本渠道的签到在**拉余额时自动完成**（见 `officeace-auth.ts` 的
    //    `maybeClaimBonus`）—— 登记成 true 会让面板渲染一个手动签到按钮，
    //    而它背后的 `credits.claim` RPC 对本渠道没有意义（真正的领取是自动的）。
    //    ⚠️ 语义：该字段表达「是否存在**手动**签到入口」，不是「有没有签到收益」。
    credits: { balance: true, dailyCheckin: false },
    // ⚠️ 余额响应里每个积分包都带到期时间（订阅套餐包无固定到期 = 永久桶，
    //    签到 / 活动包有明确到期）⇒ 可按 `deductionEndTime` 分「永久 / 长期 / 临期」三档。
    creditPackages: true,
    // ⚠️⚠️ **2026-10-15 之前这是一个哑锁**（Gitee issue IKLTHB 第 ① 条）：
    //    登记成 true 让面板渲染出开关、并逐字承诺「这类积分用尽后将没有可用账号」，
    //    而全仓**只有** `credential-resolver.ts` 的 buddy / loomy 两个分支读过
    //    `permanentLocked()` ⇒ 开关写进 `permanent-locks.json` 后行为与关闭**完全一致**
    //    （用户照旧烧永久套餐包）。现已由 `officeace-lock.ts` 补齐执行路径
    //    （锁定 + 只剩不会近期作废的桶 ⇒ 抛错，**绝不回落池**），
    //    并由 `permanent-lock-execution.spec.ts` 守住「凡 permanentLock: true 的渠道
    //    都必须有一条真的会读锁定表的执行路径」。
    permanentLock: true,
    // ⚠️ 判据是「逐包到期时间是否距今天数 < 窗口」，与 buddy 系**同口径**
    //    （`splitOfficeAceCreditsByExpiry` 与 `splitBuddyCreditsByExpiry` 逐格同构）；
    //    窗口复用 `DSH_BUDDY_EXPIRING_WINDOW_DAYS`（默认 15 天），
    //    与 `credits.permanentLock` RPC 回传给面板的 `windowDays` **同源**
    //    （面板文案与实际筛号必须是同一个数）。
    usesExpiryWindow: true,
    // ⚠️ `rateLimit: false` 的**真实理由**（2026-10-13 合并审计实测订正）：
    //    本适配器**根本不写** `modelRateLimits`（`officeace-adapter.ts` 里
    //    `modelRateLimits` / `updateModelRateLimit` / `markLimited` **零命中**，
    //    `provider-runtime-wiring.spec.ts` 也把它登记为空数组）⇒
    //    账号永远没有标记可清 ⇒ 两个按钮点下去**零请求、零清除**（恒惰性）。
    //    ⚠️ 此前这里写的是「它确实会回 429、适配器也写 `modelRateLimits`，
    //    但限流由华为云 MaaS 侧按账号配额管理」——**那句失实**（前半个分句是错的），
    //    真实判据与 accio 同因（「根本没有这组按钮的作用对象」），
    //    与 loomy / gemini 的「会写但清不掉」**不是同一回事**。
    rateLimit: false,
    settingsNamespace: "llm-officeace",
    channel: true
  },
  {
    id: "accio",
    label: "Accio (阿里)",
    displayName: "Accio (阿里)",
    logoClass: "accio",
    // ⚠️ 如实登记：Accio **没有签到端点** —— 每日 200 积分由**登录**触发服务端
    //    发放（`DAILY_REWARD`，24h 有效、不累积），没有可调用的签到 API。
    //    故 `dailyCheckin` 显式写 false（省略与 false 行为一致，但显式写让
    //    「想过这件事」在代码里可见）。
    //    ⚠️ **面板里也没有「刷新每日额度」入口**（2026-10-13 修订）：早先这里写过
    //    「面板另有一个 accio 专属入口，本质是重新登录」，那条承诺**未兑现**。
    //    重新登录**既有**账号需要宿主侧新增 RPC —— 现有的 `account.create` 每次都用
    //    `${provider}-${shortId()}` 现造账号 id 与凭据 ref（`src/jet-hub-rpc.ts`），
    //    拿它当重登录用会多出一条幽灵账号、而原账号额度一点没刷新；账号的 `region`
    //    也没下发给客户端；`login.poll` 对已登录账号第一秒就返回 `done: true`。
    //    ⇒ **该入口尚未实现**，客户端只做诚实展示（三类积分桶 + 重置倒计时 +
    //    「删除该账号后重新登录」这条手动路径），不渲染任何点不动的控件。
    credits: { balance: true, dailyCheckin: false },
    // ⚠️⚠️ **`rateLimit` 已于 2026-10-18 由 `false` 改回 `true`**（issue IKM3ZV 修复）。
    //    判据是 registry 自己的落地问法：「这个按钮点下去，能不能让用户**少**受限
    //    一次？」—— 而**当时**答否，两条都不满足：
    //    ① 适配器不写 `modelRateLimits` ⇒ 账号永远没有标记可清；
    //    ② `src/index.ts` 的 `probeById` 没有它的条目 ⇒ 「重测」零请求、零清除。
    //    接上请求级换号 + 冷却（`accio-adapter.ts` 的 `markCurrentAccount`，
    //    额度至 UTC+8 当日 24:00 / 限流 1h）后 ① 已不成立，② 同步登记 ⇒ 本行翻转。
    //
    // ⚠️⚠️ **这三处必须同改**（本陷阱在本仓库已复发过多次）：
    //    本行 + `src/index.ts` 的 `probeById` + `tests/helpers/provider-sets.ts`
    //    的 `WRITES_RATE_LIMIT_PROVIDERS`。漏任一处 ⇒ 标记写进去却永远清不掉
    //    （用户点「重测」报「没有探测适配器」）。三者由 `provider-runtime-wiring.spec.ts`
    //    的 probe 域守卫**双向**比对锁死（漏一家 / 多一家都点名变红）。
    //
    // ⚠️ 与 loomy / gemini / officeace 各自的 `rateLimit: false` **理由不同**：
    //    那三家是「真会限流、但按钮管辖不到 / 根本没有作用对象」；accio 现在是
    //    「真的会写标记，且探测适配器已登记」⇒ 是**实打实可用**的入口。
    rateLimit: true,
    settingsNamespace: "llm-accio",
    channel: true
  },
  {
    id: "astudio",
    label: "AStudio (讯飞)",
    displayName: "AStudio",
    logoClass: "astudio",
    // AStudio 每日奖励签到对接 client-popups/pending（DAILY_REWARD_DIALOG）与
    // client-popups/complete 领取流程 ⇒ dailyCheckin 启用为 true。
    credits: { balance: true, dailyCheckin: true },
    // ⚠️ rateLimit: false —— 判据同 accio（registry 落地问法「点下去能不能让用户少受限一次？」）：
    //    astudio-adapter 不写 modelRateLimits，且刻意不进 src/index.ts 的 probeById
    //    （probeById 被守卫锁成「恰好是会写标记的家」）⇒ 两个按钮恒为惰性。
    //    将来接上请求级换号+冷却时必须同时改回 true 并进 probeById + WRITES_RATE_LIMIT_PROVIDERS。
    rateLimit: false,
    // ⚠️ **`creditPackages: true`**（2026-10-20 用户报障补）：本字段决定**账号名 hover
    //    是否列出资源包**（`plugin-src/client/credits-capabilities.js` 的
    //    `supportsCreditPackageList` 直接读它）。缺它 ⇒ 积分行只显示
    //    「1/4 个资源包有效」而 **hover 看不到每个包与到期时间**，与其它 provider 不一致
    //    （用户报障原文：「hover 应该能看到没过期的资源包」）。
    //    依据：`buildAstudioBalance`（`astudio-credits.ts`）**已经**把四个池逐包解析出了
    //    到期时间（`member` / `buy` / `activity` / `spark` 各自的 `*NextExpireTime`）
    //    ⇒ 数据本来就齐，此前只是没声明。
    creditPackages: true,
    // ⚠️ **2026-10-20 补登记：三档分档（永久/长期/临期）此前完全没生效**。
    //
    // `/points/balance` 实测**确实下发**到期时间：`activityNextExpireTime`
    // = `"2026-11-20T01:50:14"`（会员/购买两池同形，字段名 `*NextExpireTime`）。
    // 但漏登记本字段会让 `jet-hub-rpc.ts` 不回传 `windowDays`
    // （判据 `descriptorOf(req.provider)?.usesExpiryWindow === true`），
    // 客户端 `splitCreditsByExpiry` 拿到 `windowDays === undefined` ⇒
    // `normalizeWindowDays2` 返回 `null` ⇒ **整个分档返回 `null`**
    // ⇒ 胶囊只剩「合计」，永久绿/长期黄/临期红三行一个都不渲染。
    // ⚠️ 漏登记的症状是**静默的**（无报错、无日志），与 officeace / autoclaw
    //    当初同一根因；新增带到期时间的渠道时必须一并登记本字段。
    // ⚠️ PR !134 独立补登了同一字段（2026-10-21 用户报障「星火 25000 不显示」，
    //    注释称「四个池都带 `*NextExpireTime`」—— member / buy / activity / spark）。
    //    合并时保留 master 这份（依据 `/points/balance` 实测原文），并保留
    //    PR !134 带来的**客户端侧**修法（`packageExpiryMs` 归一 + 独立池摘出）——
    //    那两处才是「25000 不显示」的另一半根因，registry 登记只是另一半。
    usesExpiryWindow: true,
    // ⚠️ **2026-10-20 补登记：永久积分锁定**。
    //
    // 判据同 buddy 系（`permanentLock` ⇒ JY First! 账号卡片出现「锁定永久积分」开关，
    // 锁后 `credential-resolver.ts` 的 `allowPermanent` 变 false ⇒ 只有「窗口内到期」
    // 的积分包可消耗，长期/永久积分被保住）。astudio 的三个池**各自带到期时间**
    // ⇒ 与 buddy 系同形，该语义可如实成立（不是假开关）。
    // ⚠️ 与 `usesExpiryWindow` / `WIRED_EXPIRY_PROVIDERS` / `createProviderExpiry()`
    //    的 `astudioExpiry` 是**四件不同的事**，不能互相替代：
    //    · `usesExpiryWindow` ⇒ 面板三行分档
    //    · `permanentLock`     ⇒ 锁定开关 + 选号时的 `allowPermanent`
    //    · `WIRED_EXPIRY_PROVIDERS` ⇒ 聚合候选可见性
    //    · `astudioExpiry`     ⇒ 聚合时如何折算到期时刻
    permanentLock: true,
    settingsNamespace: "llm-astudio",
    channel: true
  },
  {
    id: "autoclaw",
    label: "AutoClaw (智谱)",
    displayName: "AutoClaw (智谱)",
    logoClass: "autoclaw",
    credits: { balance: true, dailyCheckin: true },
    // ⚠️⚠️ **2026-10-17 审计修正：本渠道「按批次分档」是尽力而为，不是保证**。
    //
    // 事实链（三条缺一，结论就反了）：
    // ① `autoclaw-credits.ts` 用**流水批次包**替换钱包包，逐包带 `deductionEndTime`
    //    （毫秒，与 officeace / buddy 同单位）—— 钱包接口本身没有任何到期字段；
    // ② ⚠️ **流水的 `amount` 是「历史发放额」，不是「该批次当前剩余额」** ——
    //    上游**没有**「该批次已消耗多少」这一腿（对照 `trae-credits.ts` 的
    //    `remaining = creditsLimit - used`：两腿都在才算得出剩余；本渠道只有发放那一腿）。
    //    ⇒ 用户**消耗过积分后**，未过期批次之和 ≠ `total_balance`；
    // ③ 因此下游以「批次和 == `total_balance`」为**守恒安全网**，不守恒即回退钱包包
    //    （总额与长期数仍正确，只是**没有**临期档）⇒ 临期档只在恰好守恒的那次轮询出现。
    //
    // ⇒ 本行是「把 `windowDays` 回传给客户端，使分档行在有批次包时能渲染」的
    //    **能力开关**，不是数据保证。
    // ⚠️ 与 `src/aggregate-expiry.ts` 的 `autoclawExpiry` 注释口径一致：
    //    聚合折算恒为 `NEVER`（钱包包无 `deductionEndTime`），两处不冲突。
    creditPackages: true,
    // ⚠️ 与 buddy / officeace 同口径（按到期时间分桶，窗口复用
    //    `DSH_BUDDY_EXPIRING_WINDOW_DAYS`）。**必须登记**：查表分派只认这个
    //    标记回传 `windowDays`，漏登记的症状是「胶囊只有合计、没有三档带色行」
    //    —— 与 officeace 当初（`officeace 必须回传 windowDays`）同一根因。
    // ⚠️ 「每日红 + 刷新倒计时」**不适用于本渠道**：那套语义
    //    （`DAILY_POOL_NAMES = ['每日赠送','每日积分']`，**精确相等**匹配，见
    //    `plugin-src/client/credit-expiry.js`）是 Loomy / Raccoon 那种
    //    **当日重置池**（未用完随重置作废）；AutoClaw 的每日签到积分是发放进余额、
    //    按批次各自到期 —— 隐藏池（服务端 `display:false`）已在解析器滤掉，
    //    流水批次的包名取服务端描述（实测「每日签到」**不等于**「每日积分」）
    //    ⇒ 两条路径都不再命中那份名单，「每日 0」红字消失。
    usesExpiryWindow: true,
    /**
     * ⚠️ **2026-10-21 补齐**（用户明确要求「补锁定开关」）。
     *
     * ## 为什么本家需要它
     *
     * `autoclaw-credits.ts` 的批次映射里有一条**代码分支**：`wallet_expires_at`
     * 缺失 / `<= 0` 的发放 ⇒ 进 `permanentByLabel` ⇒ **不带 `deductionEndTime`**
     * （= 永久桶）。⇒ 只要上游下发那种条目，就有永不作废的积分需要保护。
     * 补登记前：`supportsPermanentLock()` 为 false ⇒ 按钮**不渲染**、
     * `credits.permanentLock` RPC 直接 `bad-request` ⇒ 用户无从保护。
     *
     * ⚠️⚠️ **前提强度如实标注（2026-10-21 二轮审计）**：该分支**结构上可达、
     * 但零实测**。仓库内唯一一次流水字段完整性实测（`5fbe7ab`）结论是
     * 「**28/28 全带 `wallet_expires_at`**」，方向上**否定**该形态存在。
     * ⇒ 若上游恒带到期字段，本家的永久桶**恒为空**，这个开关**永不产生实际效果**
     *（但也不会出错 —— 它只是把已存在的分档能力接上，与仓库 11 家同构）。
     * **不得**据此声称「本家确实有永久桶」。
     *
     * ## ⚠️⚠️ 与 buddy 系的取舍**不同源**，别照抄那两行
     *
     * | | buddy 系 | AutoClaw |
     * |---|---|---|
     * | `rateLimit` | 省缺（true） | **false**（不写 `modelRateLimits`、不在 `probeById`） |
     * | 请求级换号 | 有 | **刻意没有** |
     * | 账户「每日红」语义 | 有 | **不适用**（每日签到积分是发放进余额、按批次到期） |
     *
     * ⇒ 本家的锁定只作用于「**按余额分档选号**」这一层，不涉及换号冷却
     *   （它本来就没有）。这正是 `balance: { kind: 'buddy' }` 能直接套用的原因：
     *   分档判据（`splitBuddyCreditsByExpiry`）只读通用的
     *   `packages[].{active, remaining, deductionEndTime}`，**与 provider 无关**。
     *
     * ## 四处同改（缺一即静默失效或假开关）
     *
     * 1. **本行**（`permanentLock`）——决定按钮是否渲染、RPC 是否放行；
     * 2. `src/index.ts` 的 `balance: { kind: 'buddy', selector, lockedError }` 接线
     *    ——**缺它按钮在、点了不拦**（假开关，比没有按钮更糟：`credential-resolver`
     *    的 `allowPermanent` 读不到，锁定对选号完全无影响）；
     * 3. `autoclawLockedError` 文案（本家池名与 buddy 的「服务端资源包」不同）；
     * 4. `tests/unit/autoclaw-lock-wiring.spec.ts` 的三层守卫。
     *
     * ⚠️ `autoclawintl` **同因同状态**（两站共用全部实现，只差 product 常量），
     *    两处必须同时登记 —— 漏国际站的症状是「只登国际站的用户没有锁定按钮」。
     */
    permanentLock: true,
    rateLimit: false,
    settingsNamespace: "llm-autoclaw",
    channel: true
  },
  {
    /**
     * **AutoClaw 国际版**（`autoglm-api.autoglm.ai`）。
     *
     * ⚠️⚠️ **为什么是独立 provider 而不是 autoclaw 的站点参数**
     *    （判据与 `minimaxintl` 完全同款，见 `src/minimax-product.ts` 文件头）：
     *
     * | 判据 | 国内 | 国际 |
     * |---|---|---|
     * | 账号体系 | 手机号 / `7c54a9ac…`（UUID） | 邮箱 / `2c99dc99…` |
     * | API 主机 | `autoglm-acceleration-api.zhipuai.cn` | `autoglm-api.autoglm.ai` |
     * | 登录方式 | 短信验证码 | **Z.ai OAuth** |
     *
     *    实测佐证（2026-10-20）：拿国内 token 打国际基址，
     *    `wallets` / `user-profile` 一律 `410000 用户未登录`、
     *    推理 `401 Invalid token` ⇒ 用户体系**物理隔离**。
     *
     * ⚠️ **实现零复制**：`AutoclawAuth` / `registerAutoclawLlm` / 积分与批次逻辑
     *    全部复用国内版那一套，只有 `AUTOCLAW_INTL` 配置不同
     *    （与 `minimaxintl` 同纪律：复制会让同类缺陷修两遍）。
     *
     * ⚠️ **登录**：Z.ai OAuth，**已于 2026-11-02 接入**（此前写的是「尚未接入、只能手工注入 token」）。
     *    `state.nh` 仍未解，实现改为不生成 state、只透传（见 `AUTOCLAW_INTL` 的注释）。
     */
    id: "autoclawintl",
    label: "AutoClaw (国际版)",
    displayName: "AutoClaw (国际版)",
    logoClass: "autoclaw",
    credits: { balance: true, dailyCheckin: true },
    /**
     * ⚠️ **必须与国内版同格**（2026-10-20 审计 P1 补）。
     *
     * 漏它的后果是**用户可见**的：国际版账号卡片 hover 看不到资源包明细
     * （与 astudio 2026-10-20 那次用户报障同型）。两家共用同一份
     * `autoclaw-credits.ts`，批次包同样带 `deductionEndTime` ⇒ 能力应当一致。
     *
     * ⚠️⚠️ 这个字段曾经**漏了却全绿**：`provider-registry.spec.ts` 把它写成
     *    **手写名单快照**，于是「漏项」被固化成了期望值 —— 补上它反而变红
     *    （审计实测：`expected [...(10)] to deeply equal [ Array(9) ]`）。
     *    ⇒ 同一次整改把那条断言改成**从能力事实派生**（见该 spec 的注释）。
     */
    creditPackages: true,
    // 分档 / 临期逻辑与国内同源（同一份 `autoclaw-credits.ts`）。
    usesExpiryWindow: true,
    // ⚠️ **与国内站同因同日补齐**（2026-10-21，用户要求「补锁定开关」）。
    //    两站共用全部实现，只差 product 常量 ⇒ 有没有永久桶、要不要锁**逐字相同**
    //    （见国内站那一段的长注释，不重复）。
    //    ⚠️ **两站必须各占一项**：`PERMANENT_LOCK_PROVIDERS` 按 provider id，
    //    漏 `autoclawintl` 会让**只登国际站**的用户没有锁定按钮（与 minimaxintl 同因）。
    permanentLock: true,
    rateLimit: false,
    settingsNamespace: "llm-autoclawintl",
    channel: true
  },
  {
    id: "modelscope",
    label: "ModelScope (魔搭)",
    displayName: "ModelScope (魔搭)",
    logoClass: "modelscope",
    // ⚠️⚠️ **2026-10-17 更正：本条已从 `false` 改为 `true`**（带真实 Key 实测）。
    //
    // 上面那段「12 条候选路径全 404 ⇒ 没有额度查询 API」的结论**是错的**，
    // 错在**前缀**：那批探测只试过 `/api/v1/*` 与 `/v1/*`，而真端点在
    // **`/openapi/v1/`** ——
    //
    //     GET https://www.modelscope.cn/openapi/v1/magicubes/balance
    //     Authorization: Bearer <ms-…>
    //     → {"success":true,"data":{"total_balance":281,"available_balance":281,
    //        "frozen_amount":0}}
    //
    // ⚠️ 用错前缀时它落在 SPA catch-all 上（SPA 对**任何**路径都回 200 HTML ——
    //    本仓库在 accio 记过同款「假 200」），两种表现都会让人误判成「不存在」。
    //
    // ⚠️⚠️ **「它是真余额」的判据是实测会随消耗下降**，不是字段名像余额：
    //    实测 281 → 发 2 次推理（旗舰档每次扣 2 魔粒）→ 277，**恰好 -4**。
    //    对照组 `/api/v1/quota/status`（API Key 也能读）实测发 3 次推理后
    //    **逐字节不变** ⇒ 那是**任务奖励**（点赞/分享/绑定云账号），不是余额。
    //
    // ⇒ 不需要网页登录态、不需要采集 cookie、不需要起浏览器（三种认证实测：
    //    API Key 200 / 网页 cookie 200 / 无凭据 401 `InvalidAuthentication`，
    //    即它**确实在校验凭据**，符合仓库「目录能读 ≠ 凭据有效」的纪律）。
    //
    // ⚠️ **与 opencode 的关键差异**（别把两者当同一格）：opencode 的「余额」是
    // 本地派生的**通道可用性**（零网络）；魔搭是**云侧真读数**，走 `credits` 域的
    // `fetchBalanceDetailed`（三种失败的用户动作不同，故不用笼统的 `fetchBalance`）。
    // 魔粒由网页登录触发发放，渠道可单独退出全局自动签到。
    credits: { balance: true, dailyCheckin: true },
    //
    // ⚠️⚠️ **登记 `rateLimit: false`（用户要求，2026-10-17）** —— 这**不是**能力缺失，
    //    是**产品取舍**，两者的区别必须留在注释里：
    //
    //    - 能力上：魔搭确实会回 429，本适配器**确实会写** `modelRateLimits`
    //      （`modelscope-adapter.ts` 的 `modelscopeRetryAfterMs`），接线层也注入了
    //      `markLimited`（`index.ts`）；
    //    - 取舍上：用户不要「重测 / 重置」两个按钮，故关掉入口。
    //
    //    ⚠️⚠️ **代价（必须如实记录）**：冷却标记**仍会写进池**，只是用户**没法用按钮
    //    清除它** ⇒ 遇到 429 后只能等它自然过期，或删掉该账号重加。
    //    ⚠️ 与 loomy / gemini / officeace / accio 的 `rateLimit: false` **不同源**：
    //    那几家是「拿不到探测材料」（点了必然报「没有探测适配器」），魔搭是
    //    「探测材料齐全但入口刻意关闭」。**别把它当成漏登记**。
    //    ⚠️ 前两行那条「不登记 rateLimit：魔搭确实会回 429…」的旧注释已被本条取代。
    rateLimit: false,
    // ⚠️ 不登记 accountTest / creditPackages / permanentLock / usesExpiryWindow
    //    —— 全部省略 = false，与能力实情一致。
    // ⚠️ 不登记 settingsNamespace：它不在老契约（≤0.1.6）的 namespace 清单里。
    channel: true
  },
  {
    id: "qiniu",
    label: "Qiniu (七牛云)",
    displayName: "Qiniu (七牛云)",
    logoClass: "qiniu",
    // ⚠️⚠️ **balance: false 是实测结论，不是「还没接线」**（2026-10-29）。
    //
    // 七牛云 AI（Token Plan MaaS）的用量与计费**只在控制台可见**：官方文档与
    // 全站 REST 端点实测均**无余额/额度查询接口**，也没有签到端点（订阅额度按周
    // 刷新、周期内清零不结转；免费活动额度才是按日）。
    // ⇒ src/qiniu-credits.ts **刻意不存在**，provider-credits.ts 的 creditsTable
    //   也不登记它。「查不到」与「没接线」的区别必须留在注释里，否则后人会把
    //   本条当成漏登记，去补一个编造的余额读数。
    //
    // ⚠️ 连带影响（三处都已按此判据处理，别只改这里）：
    //   - 不进 aggregate-expiry.ts 的 WIRED_EXPIRY_PROVIDERS（无余额 ⇒ 无临期档
    //     可折算），并在 expiry-runtime-parity.spec.ts 的 NOT_EXPIRY_WIRED 登记；
    //   - 不进 credits-balance-self-heal.spec.ts 的正向派生判据（那条按
    //     credits.balance === true 过滤），但仍须在 SELF_HEAL_EXEMPT 显式豁免。
    credits: { balance: false, dailyCheckin: false },
    // ⚠️ **rateLimit 省略（= true）**：本适配器**确实会写** modelRateLimits
    //   （src/qiniu-adapter.ts 的 qiniuRetryAfterMs：429 走指数退避、额度类对齐
    //   UTC+8 次日零点），接线层也注入了 markLimited ⇒ 「重测 / 重置」两个按钮
    //   都该保留。与 modelscope 的 rateLimit: false（用户取舍关闭入口）**不同源**，
    //   不要照抄成 false。
    // ⚠️ 不登记 accountTest / creditPackages / permanentLock / usesExpiryWindow
    //    —— 全部省略 = false，与能力实情一致。
    // ⚠️ 不登记 settingsNamespace：它不在老契约（≤0.1.6）的 namespace 清单里。
    channel: true
  },
  {
    id: "codely",
    label: "Codely (Unity)",
    displayName: "Codely (Unity)",
    logoClass: "codely",
    // ⚠️⚠️ **登录已接线、推理链路未接的过渡态（2026-10-19）**：「新建账号」走
    //    设备码轮询（`src/codely-auth.ts`，与 Qoder / Cline 同款两步式，凭据落
    //    `CODELY_ACCOUNT_*`），**聊天 / 模型目录 / 续期尚未接线**。协议已从官方
    //    VS Code 插件 4.3.0 逆向 + 无凭据实探：
    //    - 设备码登录三步（已实测 200）：
    //      `POST /auth/device/initiate` `{provider:'unity', client_name:'codely-vscode',
    //      auth_from:'vscode-codely'}` → `{auth_request_token, user_code,
    //      verification_uri(_complete), interval:2, expires_in:900}`；
    //      `GET /auth/device/poll?auth_request_token=…` → pending 形状
    //      `{status:'pending', error:'authorization_pending', interval:2}`，
    //      状态机 `pending|slow_down|authorized(+authorization_code)|completed|denied|expired`
    //      （官方插件源码逐分支）；`POST /auth/device/exchange` `{authorization_code}`
    //      → `{access_token, refresh_token}`（插件源码）。
    //    - 刷新：`POST /auth/refresh` `{refresh_token}`（插件源码；**刻意未实现**，
    //      理由见 codely-auth.ts 模块头「为什么暂不实现 refresh」）。
    //    - 鉴权头：`Authorization: Bearer` + `X-User-Agent: codely-vscode/<ver>`（插件源码）。
    //    - 聊天：`POST /v1/chat/completions`（存在性已由 401/405 实测确认，报文未验证）。
    //    - 余额/积分：`/api/user/usage/summary`、`/api/points/check-in`（端点存在，未验证）。
    //
    //    ## 剩余接线清单（缺一处即静默失效，AGENTS.md 有先例）
    //    ① 本条 `channel` 改 `true`；② 删掉 `rateLimit: false`（恢复默认 true）并按实测
    //    决定 `credits.balance`；③ `src/index.ts`：import + `new CodelyAuth` +
    //    `registerCodelyLlm` + auth 注册表数组 + `JetHubAuths`（jet-hub-rpc.ts）加 `codely`
    //    键 + `refreshAccountCredential`（用 `/auth/refresh`）+ 适配器（chat/catalog）；
    //    ④ `AGGREGATE_CHANNELS`（aggregate-adapter.ts）；⑤ `SELF_HEAL_REFRESHABLE_PROVIDERS`
    //    （jet-hub-rpc.ts）；⑥ 测试侧：jet-hub-rpc-auth-wiring.spec.ts 的 `AUTH_SERVICE`
    //    表与计数、zcode-wiring.spec.ts 的豁免数组、tests/helpers/rpc-refresh.ts 的
    //    `REFRESH_PROVIDERS`、provider-registry.spec.ts 的 channel 计数与 rateLimit 清单、
    //    credits-capabilities.spec.ts 的限流清单。
    //    ⚠️ `REF_PREFIX_TO_PROVIDER`（jet-hub-store.ts）的 `CODELY` 前缀**本条已提前登记**
    //    （恢复表守卫按全量 registry 派生，channel:false 也逃不掉）。
    //
    //    ## 接线进度（2026-10-20）
    //    ⓪ 推理 ✅：**驱动官方 CLI 子进程**（签名密钥未取得，让官方客户端自己
    //       签名 —— 详见 `codely-adapter.ts` / `codely-cli.ts` 模块头）；端到端
    //       实测 4.0s 拿到非空 chunk（`codely-basic` 回复 "hello there"）。
    //    ① `channel: true` ⏸ **暂缓**（本行，2026-10-20）；✅ `rateLimit` 已于同日
    //       恢复缺省 true（换号 + 探测接线完成，见 `channel: false` 下方的说明）。
    //    ② `/auth/refresh` **端点已实测**（200、`refresh_token` 不轮换），实现待补。
    //    ③④⑤⑥ 见上方清单。
    //
    /**
     * ✅ `channel: true`（2026-10-22 A6 翻正）。
     *
     * ## 为什么原来是 `false`，现在为什么能翻
     *
     * 原注释写的是「推理已通但 `channel: true` 会点燃 9 个 spec / 11 条派生登记，先补齐再翻」。
     * ⚠️⚠️ 但那是**流程理由，不是产品理由** —— 2026-10-22 对抗审计指出：
     * `channel` 在**生产代码里零个读取点**（全仓普查，唯一消费者是 tests/）——
     * ⚠️ **2026-11-15 起不再成立**：`src/jet-hub-rpc.ts` 的 `noModelLeg`
     * （`provider.setEnabled` 关闭方向）读 `descriptorOf(provider)?.channel === false`，
     * 这是**第一个生产读取点**。新增「自报非模型渠道」的 provider 时，那一腿会决定
     * 它能否在目录为空时被关闭 ⇒ 别再按「没人读 channel」来推断影响面。
     * 而 `false` 造成两个**用户可见**缺口：
     * - 它的模型**永不进聚合目录与轮换候选**（`AGGREGATE_CHANNELS` 缺它）；
     * - `credits-balance-self-heal.spec.ts` 用 `d.channel && d.credits.balance` 派生期望集合
     *   ⇒ codely 被**自动豁免**，那条专为「漏登记」而建的守卫对它**永不会红**。
     *
     * ⇒ 本次同步补齐全部派生登记（接线已完成：推理 / 目录 / 余额 / 签到 / 续期）：
     * `SELF_HEAL_REFRESHABLE_PROVIDERS`、`JetHubAuths.codely`、`AGGREGATE_CHANNELS`、
     * `WIRED_EXPIRY_PROVIDERS` + `createProviderExpiry()`、`modelAdapters`、以及四张 spec 的计数。
     *
     * ⚠️ **聚合轮换还差一块真实的东西**：Codely 的余额端点**不下发任何到期时间**
     * （`/api/user/usage/summary` 只有 `remaining_points` / `is_exhausted`；抽象成
     * `CreditPackage` 时 `expiredTime` 是**空串**—— 见 `codely-credits.ts`）。
     * 而聚合候选表的第一判据就是「临期档」。⇒ 本次**不把它加进**
     * `WIRED_EXPIRY_PROVIDERS`，理由是**上游没有这个数据**（不是「没接」），
     * 并在 `expiry-runtime-parity.spec.ts` 的豁免表逐字登记。
     * ⚠️ 上游一旦开始下发到期时间，只需补一个折算原语 + 两处登记。
     */
    channel: true,
    // ✅ `rateLimit` 缺省 true：请求级换号 + 冷却已接（`codely-adapter.ts` 的
    //    `updateModelRateLimit` 写点：402/预算耗尽 → UTC+8 次日 0 点、429 → 1h），
    //    `probeById.codely` 探测适配器同步挂上 ⇒「重测 / 重置」有真实作用对象。
    // ✅ `credits.balance: true`（2026-10-19 真凭据实测）：余额端点
    //    `GET /api/user/usage/summary` → `{remaining_points:"2400", is_exhausted:false, details:[…]}`
    //    —— ⚠️ 数字是**字符串**。原语在 `src/codely-credits.ts`。
    // ✅ `dailyCheckin: true`（2026-10-20 真凭据实测接通）：两步端点
    //    `POST /api/points/check-in/init`（查状态）→ `POST /api/points/check-in`（执行）；
    //    幂等判据是 `init` 的 `can_check_in`。原语 `claimCodelyDailyCheckIn`。
    credits: { balance: true, dailyCheckin: true }
  },
  {
    /**
     * **MonkeyCode 国内站**（`monkeycode`，`monkeycode-ai.com`，2026-11-02）。
     *
     * ⚠️⚠️ **这里只有一条通道**：`proxy.monkeycode-ai.com` + `oma_…`（36 位）
     *    + `signing_secret`（48 位）+ `X-OhMyAgent-Signature`（HMAC-SHA256）。
     *    本 provider **不认识** `sk-` 开头的白泽 Key —— 白泽已独立成
     *    `baizhi` provider（见本文件末尾那条）。2026-11-02 拆站前这里曾是
     *    「双通道 + `channel` 字段」，那套设计连同 `channel` 一起删除了。
     *
     * ⚠️ 只提供 Anthropic Messages（`POST /v1/messages`）：网关的
     *    `/v1/chat/completions` 与 `/v1/responses` 实测 404、`GET /v1/models`
     *    返回 405（SPEC §2）。故协议层直接复用 `src/minimax-messages.ts` 的
     *    SSE 解析与消息序列化（本仓唯一一份 Anthropic Messages 实现）。
     *
     * ⚠️ `credits.balance: true` 的依据：平台有 `GET /api/v1/users/wallet`
     *    （余额、当日额度、额度上限）与 `GET /api/v1/users/subscription`
     *    （`basic` / `pro` / `ultra` 档位）。
     * ⚠️ **但这两个接口只认 web 会话 cookie，不认 API Key**（带 Key 请求
     *    恒 401）⇒ 凭据里的 `session_cookie` **可缺省**：缺省时推理照常、
     *    余额读取如实返回「未配置会话」。**别把「没 cookie」写成「没有余额
     *    接口」** —— 那是两件事，前者用户能自己补。
     *
     * ⚠️ `credits.dailyCheckin: true` 的依据：`POST /api/v1/users/wallet/checkin`
     *    带 `captcha_token`（PoW 验证凭证）。PoW 是**纯本地计算**
     *    （`challenge` → 解 50 个子谜题 → `redeem`），实测约 0.12s，
     *    不拉起浏览器、也不吃第三方 captcha 配额 ⇒ **不登记**
     *    `autoCheckinExcluded`（与 zcode 的阿里云 captcha 不同源）。
     */
    id: "monkeycode",
    label: "MonkeyCode",
    displayName: "MonkeyCode",
    logoClass: "monkeycode",
    credits: { balance: true, dailyCheckin: true },
    /**
     * ⚠️ **rateLimit 省略（= true）**：适配器**确实会写** `modelRateLimits`
     *    （`src/monkeycode-adapter.ts` 的 `markLimited`：429 冷却 1 小时、
     *    额度耗尽对齐**次 UTC+8 零点**，`nextUtc8DayStartMs`）⇒ 账号卡片上的
     *    「重测 / 重置」两个按钮都该保留。与 modelscope 的 `rateLimit: false`
     *    （用户取舍关闭入口）**不同源**，不要照抄成 false。
     *
     * ⚠️ 2026-11-02 三审 F🟡-3 更正：此处原写「接线层注入了 `markLimited`」，
     *    **不准确** —— `MonkeycodeAdapterOptions` 根本没有这个字段，适配器只认
     *    `accountPool` 并直接调 `pool.updateModelRateLimit`（`src/index.ts:4458`）。
     *    baizhi 那个 `markLimited?` 只是**单测注入通道**，生产同样走 `accountPool`
     *    回退。⇒ 不要照 baizhi 的样子给 monkeycode 加一个 `markLimited` 再注入，
     *    那会变成「同一语义两套判据」。
     *
     * ⚠️ 不登记 `accountTest`：探活要真发一次补全请求（会消耗额度）。
     * ⚠️ 不登记 `creditPackages` / `permanentLock` / `usesExpiryWindow`：
     *    平台只下发一个总余额读数，**没有**资源包/到期分桶信息 —— 登记了
     *    会让卡片 hover 显示我们编造的明细。
     * ⚠️ 不登记 `subscriptionQuota`：它的语义是 Cline 那种「5 小时 / 周 / 月」
     *    多窗口配额；MonkeyCode 的档位（basic/pro/ultra）是**每日总额度**，
     *    形状不同，硬套会渲染成错误的窗口数。档位改由余额读数的副标题体现。
     * ⚠️ 不登记 `settingsNamespace`：它不在老契约（≤0.1.6）的 namespace 清单里。
     */
    channel: true
  },
  {
    /**
     * MonkeyCode 国际站（`monkeycode-ai.net`，2026-11-02）。
     *
     * ⚠️ 与国内站是**独立部署**（2026-11-02 实测）：国内 cookie 打国际站回 401、
     *    两站的账号池与网关凭据互不通用 ⇒ **必须两个 provider id**。实现完全
     *    共用（`MonkeycodeAuth` / `MonkeycodeAdapter` / `monkeycode-credits`），
     *    只在 `product` 上分叉 —— `MONKEYCODE_PRODUCTS` 是唯一真相源。
     *
     * ⚠️ 除 id / label / displayName 外，**所有能力标记与国内站逐项一致**：
     *    积分端点（wallet / checkin）、签到（PoW 50 题）、推理（Anthropic
     *    Messages + `X-OhMyAgent-Signature`）是同一套代码。
     * ⚠️ 两站必须**各自一行**：`provider-runtime-wiring.spec.ts` 与续期 /
     *    积分 / 探测三条链路都按 provider id 取实例（与 minimaxintl 同型）。
     */
    id: "monkeycodeintl",
    label: "MonkeyCode 国际站",
    displayName: "MonkeyCode 国际站",
    logoClass: "monkeycode",
    credits: { balance: true, dailyCheckin: true },
    channel: true
  },
  {
    /**
     * 百智云（`ai-models.app.baizhi.cloud`，2026-11-02）。
     *
     * ⚠️ 与 MonkeyCode 两站是**不同产品线**，只是共用 Anthropic Messages 协议：
     *    · 认证是 `x-api-key: sk-…`（**不**用 web cookie、**不**签 HMAC）；
     *    · 模型网关按量付费（`/v1/messages` 的 usage 直接结算），网关本身没有积分接口；
     *    · **但主站控制台** `baizhi.cloud` 有完整积分体系（钱包 / 每日临时积分），见下。
     *
     * ⚠️ **刻意不登记**下面这些格（登记了都是「点了必然失败」的假入口）：
     *    · `creditPackages` / `permanentLock` / `usesExpiryWindow` —— 无分桶余额；
     *    · `subscriptionQuota` —— 无配额窗口概念。
     *
     * 📌 2026-11-02 三审 F🟡-2 更正（原文自相矛盾）：本段原写
     *    「`credits` 刻意不登记 —— 三家格全无接口」，与下面 `credits:` 字段
     *    （`balance: true`）以及「二版更正」整段**正面冲突**。真相是
     *    **balance 已接**（主站控制台 × 钱包接口）；`dailyCheckin` 于
     *    2026-11-03 补全 Cap 验证码后也已接（见下）；`onboardingTasks` 确实不登记。
     *    原文还说「聚合**不进** `AGGREGATE_CHANNELS`」—— 也已过期：
     *    `AGGREGATE_CHANNELS`（`aggregate-adapter.ts`）与本表
     *    `WIRED_EXPIRY_PROVIDERS` 均已含 `'baizhi'`。
     *
     * ⚠️ **rateLimit 省略（= true）**：`src/baizhi-adapter.ts` **确实会写**
     *    `modelRateLimits`（429 冷却 / 402 额度耗尽对齐 UTC+8 次日零点），
     *    ⇒ 账号卡片的「重测 / 重置」两个按钮都该保留。
     *    ⚠️ 四审自查：本处原写「接线层注入了 `markLimited`」—— **生产不注入**，
     *    适配器自己回退到 `accountPool.updateModelRateLimit`（注入只是单测通道）。
     *    不要照抄 modelscope / magicrew 的 `rateLimit: false`。
     *
     * ⚠️ 不登记 `accountTest`：探活要真发一次补全请求（会消耗真实额度）。
     */
    id: "baizhi",
    label: "百智云",
    displayName: "百智云",
    logoClass: "baizhi",
    // ⚠️ `credits` 是 `ProviderDescriptor` 的必填字段（省略会直接类型错）。
    //    2026-11-02 **二版更正**：百智云确实有积分，但不在模型网关 ——
    //    `ai-models.app.baizhi.cloud` 除了 `/v1/models` / `/v1/messages` 全 404
    //    （那条实测没错），积分在**主站控制台** `baizhi.cloud`：
    //    `GET /api/v1/user/wallet/balance` →
    //    `{available_credit_cents:23505, temporary_credit_cents:9821,
    //      permanent_credit_cents:13684, frozen_credit_cents:0}`（单位 1/100 积分，
    //    与用户控制台截图 235.05 / 98.21 / 136.84 逐位吻合）。
    //    ⚠️ 控制台接口只认**网页登录态 cookie**；`x-api-key` 打过去 401
    //    ⇒ 只填了 `sk-` 的账号能发消息但查不到积分（降级成可行动提示，不报错）。
    //    ⚠️ `dailyCheckin: true`（2026-11-03 真机取证）：签到入口就是控制台
    //    顶栏「每日领积分 +100」按钮；领取要过 Cap 验证码，但那是**纯本地
    //    PoW**（`challenge → 解 50 题 → redeem`，与 MonkeyCode 同一套协议），
    //    实测完整跑通、到账 100 积分 ⇒ 不再是「做不成一键签到」。
    credits: { balance: true, dailyCheckin: true },
    // ⚠️ `channel: true`（**不是** false）：它真的持有账号与凭据、是一个普通渠道
    //    —— `false` 只留给 `aggregate`（聚合层不持有账号）。`AGGREGATE_CHANNELS`
    //    是按 id 显式列出的另一张表，两者不是一回事。
    channel: true
  },
  {
    // 小力孩AI（www.ygxnhzy.cn，2026-11-19）：手机号密码登录 + 粘贴 apiKey。
    id: "xlh",
    label: "小力孩AI",
    displayName: "小力孩AI",
    logoClass: "xlh",
    credits: { balance: true, dailyCheckin: false },
    channel: true
  },
  {
    // 肖恩AI（go.toter.me，2026-11-19）：账号密码登录，有每日签到与额度。
    id: "toter",
    label: "肖恩AI",
    displayName: "肖恩AI",
    logoClass: "toter",
    credits: { balance: true, dailyCheckin: true },
    channel: true
  },
  {
    // 豆包（Doubao，字节跳动，2026-10-29 接入签到结构）。
    // ⚠️ 位置要求：排在 magicrew **之前** —— magicrew 有「倒数第二」的显式守卫
    //   （用户明确指定它紧邻 aggregate），新渠道插在它前面才不破那条断言。
    id: "doubao",
    label: "豆包 (字节)",
    displayName: "豆包 (字节)",
    logoClass: "doubao",
    // ⚠️ `dailyCheckin: true`（2026-11-03 **真机实测接通**）：`POST /alice/ug/campaign/landing/checkin`
    //    返回 `checked_in:true, reward_amount:200, continuous_days:2, idempotent:true`。
    //    签到带 `a_bogus` 签名（页面 `bdms.frontierSign` 生成）⇒ 走 CDP 页面会话，
    //    实现在 `src/doubao-signin.ts` 的 `claimDoubaoDailyViaPage`。
    // ⚠️⚠️ **`balance: true` 的语义是「本渠道进 credits 表」，不是「上游有余额」**
    //   （2026-11-13 审计返工，PR #29 初版把两件事混成一件）：
    //   这张表同时服务 `credits.claimAll`（签到）与 `credits.balances`（余额），
    //   而 `credits-runtime-parity.spec.ts` 有两条硬不变式把「表里有哪些渠道」
    //   绑在 `credits.balance === true` 上（`Object.keys(table) === 余额能力集`）。
    //   豆包的**签到**必须走这张表（`claimDoubaoDailyCheckin`），故这里必须是 `true`。
    //   ⚠️ 但上游**没有**积分余额概念（签到给的是「每日额度权益」，不是积分包；
    //   `src/doubao-credits.ts:15-16` 逐字写明「无独立余额端点」）⇒ 余额那一腿
    //   由 `credits.balances` 端点**短路成空列表**（见 `src/jet-hub-rpc.ts` 的
    //   doubao 分支），绝不让一个注定为 `null` 的读数冒出去。
    //   ⚠️ 为什么不能改 `false`：那会让 `createProviderCredits()` 少一条
    //   ⇒ `credits.claimAll` 对豆包回 `unsupported provider: doubao` ⇒ 签到静默失效。
    credits: { balance: true, dailyCheckin: true },
    // ⚠️ **签到有代价 ⇒ 不进每日自动链**（2026-11-03，与 zcode captcha 同型）：
    //    签到要带 `a_bogus` 签名，它由豆包页面上下文的 `bdms.frontierSign` 生成 ⇒
    //    每次领取都要现场起一棵浏览器进程树（挂豆包 User Data）。默认开启的自动签到
    //    等于「用户什么都没点、开 DSH 就起浏览器」—— 白耗资源。用户仍可**手动**签到
    //   （面板点「一键领取积分」，那是有意行为）。
    autoCheckinExcluded: true,
    // ⚠️ `rateLimit: false` 必须显式写：本渠道当前没有适配器、不写
    //    `modelRateLimits`、也不在 `probeById` 里 ⇒ 「重测 / 重置」点下去恒惰性
    //   （与 magicrew / accio 旧格同因）。将来接推理链路时再翻正。
    rateLimit: false,
    // ⚠️ 不登记 accountTest / creditPackages / permanentLock / usesExpiryWindow
    //    —— 全部省略 = false，与「上游未实测、不编造数据」的口径一致。
    //
    // ⚠️⚠️ **`channel: false`（与 codely 当年「UI 先行阶段」同型）**：签到已接通，
    //    但本渠道**没有模型目录 / 适配器 / auth 服务**（纯签到渠道，无推理链路）。
    //    `channel: true` 会点燃 `refresh-targets-derived.spec.ts` 的「channel ⇒ 必须有
    //    modelAdapters 目录」守卫（报错「关闭 provider 后模型仍可选」），而 doubao 根本
    //    没有目录可关。`credits` 的两个判据都独立于 `channel`：`dailyCheckin: true`
    //    让签到入口照常出现（`checkinProviders()` 按 `supportsDailyCheckin` 过滤），
    //    `balance: true` 让豆包进 credits 表（签到的 `claim` 走同一张表；余额那一腿
    //    由端点短路成空列表，见上方 `credits` 那条）。
    //    将来接推理链路（目录/适配器/auth）时把本行翻 `true` 并补齐派生登记。
    channel: false
  },
  {
    // 腾讯 Marvis（2026-11-09 接入）。
    //
    // ## 为什么只有一条模型
    // 上游**没有模型目录端点**（累计试过 10 条候选路径，全 404 / 400），模型列表
    // 只能静态兜底。2026-11-14 用户裁定：只显示一条，**上行槽位切到
    // `deepseek-v4-pro-external`**（此前是 `main-auto`，展示名仍是 `DeepSeek V4.1 Flash`）。
    // 两者真实下行**同一个**模型 `deepseek-v4-1-flash-261017`（响应体 `model` 可证，
    // 2026-11-14 探针 2/2 稳定）；`hy3-*` / `claude-*` / `gpt-5.4` / `hunyuan-*`
    // 本账号无授权（400 无效模型 id）或不在用户选择范围内 ⇒ **目录只列一条**。
    // ⚠️ 真实模型 id（`deepseek-v4-1-flash-261017`）**不能直传**：上游回
    //    `400 {"code":4130001,"msg":"客户端AI业务错误: 无效模型id"}`，
    //    只有槽位名可作 `model` 上行 —— 归一逻辑见 `normalizeMarvisModelId`。
    //
    // ## 能力登记的依据
    // · `balance: true`：`POST /v3/marvis_get_wallet` 实测 200，
    //   `{total_tokens:"10000000", used_tokens:"0", frozen_tokens:"0", …}`
    //   （**字符串数字**，且**没有任何日期字段** ⇒ 包里只能标 `expiryUnknown`）。
    // · 省略 `dailyCheckin`：**没有**签到端点。省略的语义就是「后端无可调用
    //   端点」，与「忘了写」不同 —— 一键签到会把它记成 inactive 而不是 failed。
    // · 省略 `creditPackages`：余额是单一口袋 + 可选「冻结中」子量，没有任何
    //   到期批次 ⇒ 名单型展示只会凭空造日期。
    // · 省略 `rateLimit`（= true）：请求级换号**真的**会写 `modelRateLimits`
    //   （429 / 额度耗尽 / 风控三条都调 `markLimited`）⇒ 限流按钮必须有。
    // · 省略 `accountTest`：探活要真发一次推理（消耗真实 token 配额）。
    // · 省略 `permanentLock` / `usesExpiryWindow`：上游不给任何到期时间，
    //   两者都以「包带到期时间」为前提。
    id: "marvis",
    label: "腾讯 Marvis",
    displayName: "腾讯 Marvis",
    logoClass: "marvis",
    credits: { balance: true },
    // ⚠️ 必须 `llm-<id>`（老契约 DSH ≤0.1.6 的 namespace）。
    settingsNamespace: "llm-marvis",
    // ⚠️ `channel: true`：它持有账号与凭据，是普通渠道；`false` 只留给 `aggregate`。
    channel: true
  },
  {
    // Magicrew（超级麦吉国内站，2026-10-29 接入）。
    // ⚠️ 位置要求（用户明确）：**排在 aggregate 之前 = 倒数第二**。
    //    守因为未自定义 `providerOrder` 时，左栏完全按本表的**声明序**渲染
    //    （`sortOpenProvidersByOrder` 对空序是恒等函数），排在 aggregate 之后
    //    会让它在左栏落到聚合下面。守卫见 `provider-registry.spec.ts` 的
    //    「★ magicrew 的声明序在 aggregate 之前（= 倒数第二）」那条（还锁了 `ia - im === 1`）。
    id: "magicrew",
    label: "超级麦吉",
    displayName: "超级麦吉",
    logoClass: "magicrew",
    // 余额来自 `quota/points/total`。
    // ⚠️ 2026-11-01 用户要求：补上**签到**（`POST /api/v1/login-gift`）与
    //    **新人奖励**（`onboarding/tasks`）。原先这里写「刻意不接，会消耗真实积分」
    //    是**误判** —— `login-gift` 是发放登录积分，不消耗东西。
    credits: { balance: true, dailyCheckin: true, onboardingTasks: true },
    /**
     * ⚠️ `creditPackages: true`（2026-10-29，I3）：本家余额**确实**由多个包构成、
     * 且批次带 `deductionEndTime` ⇒ 账号卡片 hover 该列包。
     * `fetchMagicrewBalance` 会**合成一个「永久积分」包**让 `sum(remaining) === total`
     *（上游的 `expiring_quota_details` 只覆盖**带到期时间的批次**：国内实测
     *  total 2661 / 批次和 1661 / 残差 1000，国际 347 / 247 / 100 ——
     *  残差就是上游不给到期时间的永久积分，取证见 `magicrew-credits.ts`）。
     * 否则 hover 会显示「只列 1661、合计 2661」让用户以为丢了积分。
     *
     * ⚠️⚠️ **字段本身原先漏了**（2026-11-01 三审实测发现）：上面这段注释从
     * 2026-10-29 起就写着「已登记 `creditPackages: true`」，但**字段根本不存在**
     * ⇒ `supportsCreditPackageList('magicrew')` 恒 false ⇒ 国内站账号卡片 hover
     * **看不到**资源包明细（国际站因为登记了所以看得到 —— 两站此前不同构）。
     * 「注释说已登记、实现里没有」比单纯漏登记更难查：读注释的人以为已经有了。
     */
    creditPackages: true,
    /**
     * ✅ `usesExpiryWindow: true` + `permanentLock: true`（2026-11-01 用户要求）。
     *
     * ## 为什么现在**能**登记（原先两条拒绝理由都已被取证推翻）
     *
     * · 旧理由「本家不走 `splitBuddyCreditsByExpiry`，登记了会让锁定路径读到
     *   错误的 `windowDays`」—— 现在是**真的走**：两站都接 `BuddyBalanceSelector`
     *  （泛型化，非 buddy product **必填** `fetchBalance`），而
     *   `fetchMagicrewBalance` 返回的正是它要的 `CreditBalance`，判据
     *  （`packages[].deductionEndTime` 距今天数）与 buddy 系**逐格一致**
     *   ⇒ 窗口天数对它同样成立。原先「用自己的 `packages`」只是**没接线**，不是不适用。
     * · 旧理由「本家没有锁定永久积分这个能力」—— 已实测**证伪**：上游确实存在
     *   「没有到期时间」的积分（见 `creditPackages` 那段的两站残差 1000 / 100），
     *   而锁定要保护的正是它。
     *
     * ## 三档在两站怎么落地
     *
     * | 桶 | 判据 | 前端 |
     * |---|---|---|
     * | 永久 | **没有** `deductionEndTime`（合成的「永久积分」包） | 绿（`permanent`） |
     * | 长期 | 有到期时间，且距扣费截止 **≥ 窗口**（默认 15 天） | 黄（`longTerm`） |
     * | 临期 | 有到期时间，且距扣费截止 **< 窗口** | 红 + 倒计时（`expiring`） |
     *
     * ⚠️ 后端只分**两桶**（`splitBuddyCreditsByExpiry` 的 expiring / permanent，
     *    longTerm 被并进 permanent），三档是**前端**用同一份 `packages` 再拆的
     *    —— 与 buddy 系完全同构。故 `windowDays` 必须由 `credits.balances` 与
     *    `credits.permanentLock` **两个 RPC 都回传**（缺一个 ⇒ 该行静默不渲染）。
     * ⚠️ 两个 id **各自登记**：白名单 `PERMANENT_LOCK_PROVIDERS` 由本表派生，
     *    漏一个的症状是「那一站的按钮不渲染、`credits.permanentLock` 直接 bad-request」。
     */
    usesExpiryWindow: true,
    permanentLock: true,
    // ⚠️⚠️ **`rateLimit: false` 必须显式写**（2026-10-29 最终审查 I1）：本家
    //    **零 `updateModelRateLimit` 写点**、也不在 `probeById` 里 ⇒「重测 / 重置」
    //    两个按钮点下去是**零请求、零清除**（`account.retest` 走 `adapterForProbe`
    //    会抛「magicrew 没有探测适配器」）。与 `accio` 那一格逐字同因。
    //    ⚠️ 原先省略它的理由是「默认关闭会让老用户失去按钮」—— 那条**对全新
    //    provider 不成立**（无存量用户、无功能回退可言，见 providers-accio 笔记）。
    rateLimit: false,
    // ⚠️ 2026-11-01 用户要求补上签到与新人奖励 ⇒ 现在**两个能力都登记**
    //   （原先这两格都缺，注释写的是「刻意不接 / 本轮不做」）：
    //   · `dailyCheckin` —— `POST /api/v1/login-gift`（**请求体存在且为空串**、幂等、
    //     国内 +200/天）。原先记的理由「会消耗真实积分」是**误判**：该端点是**发放**
    //     登录积分，不消耗任何东西（见 `provider-credits.ts` 的 magicrew 段注释）。
    //   · `onboardingTasks` —— 8 项新手引导任务，每号一辈子一次；
    //     第 8 项 `first_ai_work` 不支持手动完成（服务端 9303），原语归 `manualRequired`
    //     （**不是** `skipped` —— 那个语义是「此前已完成」）。
    //     ⚠️⚠️ **刻意不写总分**：参考实现 `magpie-magicrew-auth/README.md:179` 的标题
    //     写「8 项，合计 500 积分」，而**同一页的逐项表相加只有 450**（100 + 7×50）
    //     —— 两个数字自相矛盾，无法判定哪个对。
    //     ⇒ 本仓一律以**上游 `tasks[].points` 现场累加**为准（见
    //     `magicrew-checkin.ts` 的 `fetchMagicrewOnboardingStatus`），
    //     任何注释与用户文案都不得写死金额。
    //   上面 `credits` 字段的 `balance: true` 保持不变。
    channel: true
  },
  {
    /**
     * **MagiCrew 国际站**（`magicrewintl`，2026-11-01 用户要求）。
     *
     * ⚠️⚠️ **为什么是独立 provider 而不是 magicrew 的站点参数**
     *    （判据与 `minimaxintl` / `autoclawintl` 完全同款）：
     *
     * | 判据 | 国内（超级麦吉） | 国际（MagiCrew） |
     * |---|---|---|
     * | 网页 | `www.letsmagic.cn` | `www.magicrew.ai` |
     * | API host | `i-magic-service.letsmagic.cn` | `magic-service.magicrew.ai` |
     * | 登录体系 | 手机号 / 短信验证码 | 邮箱 / OAuth |
     * | 每日签到 | +200 / 天 | **+50 / 天** |
     * | 强制 org | 否 | **是**（业务 API 缺了回 `code 2182`） |
     *
     *    两站是同一个 Go 服务的两个**数据面**，账号体系物理隔离（凭据前缀
     *    `MAGICREW_*` / `MAGICREWINTL_*` 也不同）⇒ 合并成一个 provider 会让
     *    选号器与余额按错误的 host 取数。
     *
     * ⚠️ **实现零复制**：`MagicrewAuth` / `MagicrewService` / 目录 / 积分 / 签到 /
     *    新人奖励全部复用国内版那一套，只有 `MAGICREW_INTL` 常量不同
     *    （与 `autoclawintl` 同纪律：复制会让同类缺陷修两遍）。
     *
     * ⚠️⚠️ **国际站新人奖励预期拿不到**：该站 `GET /onboarding/tasks` 恒返回
     *    `{participant_type: null, tasks: []}` —— 是「账号没被登记进引导计划」，
     *    **不是**「已领完」⇒ UI 会显示「无新人任务」（如实，不是失败）。
     *    代码照样登记，因为「万一登记了就能领」。
     */
    id: "magicrewintl",
    label: "MagiCrew (国际版)",
    displayName: "MagiCrew (国际版)",
    // ⚠️ 与国内版共用同一份图标资产（同一个 Go 服务、同一个品牌的两个站点）。
    logoClass: "magicrew",
    credits: { balance: true, dailyCheckin: true, onboardingTasks: true },
    /**
     * ⚠️ `creditPackages: true` 必须与国内版同格：两站共用同一份
     *    `magicrew-credits.ts`，`fetchMagicrewBalance` 同样会合成「永久积分」包
     *    （国际站实测 total 347 / 批次和 247 / 残差 100）。
     *    漏了它 ⇒ 国际站账号卡片 hover 看不到资源包明细（与 `autoclawintl`
     *    2026-10-20 那次用户报障同型）。
     * ⚠️ `usesExpiryWindow` / `permanentLock` **与国内版同格登记**（2026-11-01
     *    用户要求）：两站共用同一个余额原语与同一个选号器类，判据逐格一致；
     *    「为什么原先两条拒绝理由已被推翻」见国内版那一段的长注释，不重复。
     *    ⚠️ 两站**必须各写一行**（不能靠国内版继承）：`PERMANENT_LOCK_PROVIDERS`
     *    是 `PROVIDER_REGISTRY.filter(permanentLock === true)` 派生的 ⇒
     *    漏一站的症状是「那一站按钮不渲染 + `credits.permanentLock` bad-request」。
     */
    creditPackages: true,
    usesExpiryWindow: true,
    permanentLock: true,
    // ⚠️ 同国内版：本家零 `updateModelRateLimit` 写点、不在 `probeById` 里。
    rateLimit: false,
    channel: true
  },
  {
    id: "aggregate",
    label: "账号中枢",
    displayName: "聚合 (跨渠道)",
    logoClass: "aggregate",
    // ⚠️ 如实登记为 false：它**没有自己的账号与余额** —— 复用各渠道的账号，
    //    积分与限流由各渠道自己管理。
    // ⚠️ 这不影响用量徽标：徽标对聚合的处理是「重定向到实际选中的渠道」，
    //    重定向发生在 `supportsCreditBalance` 门控**之前**。
    credits: { balance: false, dailyCheckin: false },
    channel: false
  }
]);
function creditCapabilitiesOf() {
  const out = {};
  for (const d of PROVIDER_REGISTRY) {
    out[d.id] = Object.freeze({
      balance: d.credits.balance,
      // ⚠️ `dailyCheckin` 也是**可省略**字段（见 `CreditsCapability` 的注释：
      //    cline / workbuddy 刻意不登记它），故按本函数「缺失即缺失」的规则一并
      //    条件拷贝 —— 这样「该渠道没有签到端点」这件事在派生表里也是**可见的缺失**，
      //    而不是一个与 `false` 无法区分的 `undefined`。
      //    判据侧一律 `=== true`（`supportsDailyCheckin`），故行为不变。
      ...d.credits.dailyCheckin === void 0 ? {} : { dailyCheckin: d.credits.dailyCheckin },
      ...d.credits.onboardingTasks === void 0 ? {} : { onboardingTasks: d.credits.onboardingTasks },
      ...d.credits.subscriptionQuota === void 0 ? {} : { subscriptionQuota: d.credits.subscriptionQuota }
    });
  }
  return out;
}

// plugin-src/client/credits-capabilities.js
var CREDITS_CAPABILITIES = Object.freeze(creditCapabilitiesOf());
function supportsCreditBalance(provider) {
  return CREDITS_CAPABILITIES[provider]?.balance === true;
}
function supportsDailyCheckin(provider) {
  return CREDITS_CAPABILITIES[provider]?.dailyCheckin === true;
}
function checkinProviders() {
  return Object.keys(CREDITS_CAPABILITIES).filter(supportsDailyCheckin);
}

// plugin-src/client/credit-expiry.js
var DAY_MS = 24 * 60 * 60 * 1e3;
function normalizeWindowDays2(windowDays) {
  if (windowDays === void 0 || windowDays === null || windowDays === "") return null;
  const parsed = Number(windowDays);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
function splitCreditsByExpiry(packages, windowDays, now) {
  const days = normalizeWindowDays2(windowDays);
  if (days === null || !Array.isArray(packages)) return null;
  const windowMs = days * DAY_MS;
  const at = typeof now === "number" && Number.isFinite(now) ? now : Date.now();
  let expiring = 0;
  let expired = 0;
  let longTerm = 0;
  let permanent = 0;
  let unknownExpiry = 0;
  let earliestExpiringAt = null;
  let earliestExpiringAmount = 0;
  let exclusivePoolRemaining = 0;
  for (const pkg of packages) {
    if (!pkg || pkg.active !== true) continue;
    const remaining = Number(pkg.remaining);
    if (!Number.isFinite(remaining) || remaining <= 0) continue;
    if (isExclusivePool(pkg)) {
      exclusivePoolRemaining += remaining;
      continue;
    }
    const end = packageExpiryMs(pkg);
    const known = end !== null;
    if (!known) {
      const expiringPart = Number(pkg.expiringRemaining);
      const hasExpiring = Number.isFinite(expiringPart) && expiringPart > 0;
      let toPermanent = remaining;
      if (hasExpiring) {
        const capped = Math.min(expiringPart, remaining);
        expiring += capped;
        toPermanent = remaining - capped;
      }
      permanent += toPermanent;
      if (pkg.expiryUnknown === true) unknownExpiry += toPermanent;
      continue;
    }
    if (end <= at) {
      expired += remaining;
      continue;
    }
    if (end - at < windowMs) {
      expiring += remaining;
      if (end > at && (earliestExpiringAt === null || end < earliestExpiringAt)) {
        earliestExpiringAt = end;
        earliestExpiringAmount = remaining;
      } else if (end > at && end === earliestExpiringAt) {
        earliestExpiringAmount += remaining;
      }
    } else {
      longTerm += remaining;
    }
  }
  return { expiring, ...expired > 0 ? { expired } : {}, longTerm, permanent, ...unknownExpiry > 0 ? { unknownExpiry } : {}, earliestExpiringAt, earliestExpiringAmount, exclusivePoolRemaining };
}
function expiryDateHints(packages, windowDays, now) {
  const days = normalizeWindowDays2(windowDays);
  if (days === null || !Array.isArray(packages)) return null;
  const windowMs = days * DAY_MS;
  const at = typeof now === "number" && Number.isFinite(now) ? now : Date.now();
  let earliestLongTermAt = null;
  let earliestExpiringAt = null;
  let earliestExpiringNames = /* @__PURE__ */ new Set();
  for (const pkg of packages) {
    if (!pkg || pkg.active !== true || isExclusivePool(pkg)) continue;
    const remaining = Number(pkg.remaining);
    if (!Number.isFinite(remaining) || remaining <= 0) continue;
    const end = packageExpiryMs(pkg);
    if (end === null || end <= at) continue;
    if (end - at < windowMs) {
      if (earliestExpiringAt === null || end < earliestExpiringAt) {
        earliestExpiringAt = end;
        earliestExpiringNames = /* @__PURE__ */ new Set([pkg.name]);
      } else if (end === earliestExpiringAt) {
        earliestExpiringNames.add(pkg.name);
      }
    } else if (earliestLongTermAt === null || end < earliestLongTermAt) {
      earliestLongTermAt = end;
    }
  }
  return {
    earliestLongTermAt,
    expiringIsPlanRefresh: earliestExpiringNames.size === 1 && earliestExpiringNames.has(PLAN_PACKAGE_NAME)
  };
}
var PLAN_PACKAGE_NAME = "套餐额度";
function formatMonthDay(ms, now) {
  const d = new Date(ms);
  const ref = new Date(typeof now === "number" && Number.isFinite(now) ? now : Date.now());
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  return d.getFullYear() === ref.getFullYear() ? md : `${d.getFullYear()}年${md}`;
}
function expirySplitParts(split, format, now, hints) {
  if (!split) return [];
  const parts = [];
  const unknownAmount = Number.isFinite(split.unknownExpiry) && split.unknownExpiry > 0 ? split.unknownExpiry : 0;
  const permanentTotal = Number.isFinite(split.permanent) && split.permanent > 0 ? split.permanent : 0;
  const knownPermanent = Math.max(0, permanentTotal - unknownAmount);
  const permanent = knownPermanent > 0 ? format(knownPermanent) : null;
  const unknownExpiryText = unknownAmount > 0 ? format(unknownAmount) : null;
  const longTerm = split.longTerm > 0 ? format(split.longTerm) : null;
  const expiredAmount = Number.isFinite(split.expired) && split.expired > 0 ? split.expired : 0;
  const expiringAmount = split.expiring > 0 ? split.expiring : 0;
  const expiring = expiringAmount > 0 ? format(expiringAmount) : null;
  const expiredText = expiredAmount > 0 ? format(expiredAmount) : null;
  if (permanent !== null) parts.push({ key: "permanent", text: `永久 ${permanent}`, tone: "ok" });
  if (unknownExpiryText !== null) parts.push({ key: "unknownExpiry", text: `到期未知 ${unknownExpiryText}`, tone: "warn" });
  if (longTerm !== null) {
    const earliestLong = hints && typeof hints.earliestLongTermAt === "number" ? hints.earliestLongTermAt : null;
    parts.push({
      key: "longTerm",
      text: `长期 ${longTerm}`,
      tone: "warn",
      ...earliestLong !== null ? { countdown: `最早 ${formatMonthDay(earliestLong, now)}到期` } : {}
    });
  }
  if (expiring !== null) {
    const at = split.earliestExpiringAt;
    const countdown = typeof at === "number" && Number.isFinite(at) && at > 0 ? expiryCountdown(at, now) : "";
    const earliestAmount = Number.isFinite(split.earliestExpiringAmount) && split.earliestExpiringAmount > 0 ? split.earliestExpiringAmount : 0;
    const partial = earliestAmount > 0 && earliestAmount < expiringAmount;
    let countdownText = countdown.length === 0 ? "" : partial ? `其中 ${format(earliestAmount)} 于 ${countdown}后到期` : countdown;
    if (hints && hints.expiringIsPlanRefresh === true && typeof at === "number" && at > 0 && countdown.length > 0) {
      const refresh = `套餐 ${formatMonthDay(at, now)}刷新`;
      countdownText = partial ? `其中套餐 ${format(earliestAmount)} 于 ${formatMonthDay(at, now)}刷新，${countdown}后` : `${refresh}，${countdown}后`;
    }
    parts.push({
      key: "expiring",
      text: `临期 ${expiring}`,
      tone: "error",
      ...countdownText.length > 0 ? { countdown: countdownText } : {}
    });
  }
  if (expiredText !== null) {
    parts.push({ key: "expired", text: `已过期 ${expiredText}`, tone: "warn" });
  }
  return parts;
}
function expiryCountdown(expiresAtMs, now) {
  const at = Number(expiresAtMs);
  if (!Number.isFinite(at) || at <= 0) return "";
  const ref = typeof now === "number" && Number.isFinite(now) ? now : Date.now();
  if (at <= ref) return "";
  const minutes = Math.ceil((at - ref) / 6e4);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes % 1440 / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${mins} 分钟`;
  return `${mins} 分钟`;
}
var DAILY_POOL_NAMES = ["每日赠送", "每日积分"];
function findDailyPool(packages) {
  if (!Array.isArray(packages)) return null;
  return packages.find((pkg) => pkg && DAILY_POOL_NAMES.includes(pkg.name)) ?? null;
}
function formatPoolSplitLine(packages, format, longTermLabel = "长期") {
  const daily = findDailyPool(packages);
  if (daily === null) return null;
  const restSum = packages.reduce((sum, pkg) => {
    if (!pkg || pkg === daily) return sum;
    if (pkg.active !== true) return sum;
    const remaining = Number(pkg.remaining);
    return Number.isFinite(remaining) && remaining > 0 ? sum + remaining : sum;
  }, 0);
  const dailyValue = format(Number(daily.remaining) || 0);
  const restValue = format(restSum);
  if (dailyValue === null || restValue === null) return null;
  return `${longTermLabel} ${restValue} · 每日 ${dailyValue}`;
}
function isExclusivePool(pkg) {
  const name2 = pkg && typeof pkg.name === "string" ? pkg.name : "";
  return name2.includes("独立池");
}
function exclusivePoolRemainingOf(packages) {
  if (!Array.isArray(packages)) return 0;
  let sum = 0;
  for (const pkg of packages) {
    if (!pkg || pkg.active !== true) continue;
    if (!isExclusivePool(pkg)) continue;
    const remaining = Number(pkg.remaining);
    if (!Number.isFinite(remaining) || remaining <= 0) continue;
    sum += remaining;
  }
  return sum;
}
function packageExpiryMs(pkg) {
  const raw = pkg && pkg.deductionEndTime;
  const dedEnd = typeof raw === "number" || typeof raw === "string" ? Number(raw) : Number.NaN;
  if (Number.isFinite(dedEnd) && dedEnd > 0) return dedEnd;
  const exp = pkg && pkg.expiredTime ? String(pkg.expiredTime) : "";
  if (exp.length > 0) {
    const ms = Date.parse(exp.replace(" ", "T"));
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return null;
}

// plugin-src/client/token-ledger-panel.js
var HISTORY_RANGES = [
  { key: "today", label: "今日", days: 1 },
  { key: "7d", label: "近 7 天", days: 7 },
  { key: "30d", label: "近 30 天", days: 30 },
  { key: "all", label: "全部", days: 0 }
];

// plugin-src/client/credits-format.js
function formatCredits(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}
function formatTokens(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(2)}K`;
  return String(Math.round(value));
}
var QUOTA_UNIT = "%";
function formatQuota(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return `${Math.round(value)}%`;
}
function normalizeUnit(unit) {
  return unit === "token" ? "token" : "credit";
}
function formatUnits(value, unit) {
  if (unit === "token") return formatTokens(value);
  if (unit === QUOTA_UNIT) return formatQuota(value);
  return formatCredits(value);
}
function unitLabel(unit) {
  if (unit === "token") return "Token";
  if (unit === QUOTA_UNIT) return "额度";
  return "积分";
}
function formatClaimGains(totals) {
  if (totals === null || typeof totals !== "object") return null;
  const parts = [];
  for (const unit of ["token", "credit"]) {
    const value = Number(totals[unit]);
    if (!Number.isFinite(value) || value <= 0) continue;
    parts.push(`+${formatUnits(value, unit)}${unitLabel(unit)}`);
  }
  return parts.length === 0 ? null : parts.join(", ");
}
function formatQuotaLine(packages, unit) {
  if (unit !== QUOTA_UNIT || !Array.isArray(packages)) return null;
  const parts = [];
  for (const pkg of packages) {
    if (!pkg) continue;
    const value = formatQuota(pkg.remaining);
    if (value === null) continue;
    parts.push(`${pkg.name || "未命名"} ${value}`);
  }
  return parts.length === 0 ? null : parts.join(" · ");
}

// plugin-src/client/quota-format.js
var QUOTA_WINDOWS = Object.freeze([
  ["five_hour", "5 小时"],
  ["weekly", "本周"],
  ["monthly", "本月"]
]);
function quotaWindowsOf(windows) {
  const known = new Map(windows.map((win) => [String(win.type), win]));
  const ordered = QUOTA_WINDOWS.filter(([type]) => known.has(type)).map(([type, label]) => [type, label, known.get(type)]);
  const extra = windows.filter((win) => !QUOTA_WINDOWS.some(([type]) => type === String(win.type))).map((win) => [String(win.type), String(win.type), win]);
  return [...ordered, ...extra];
}
function quotaCountdown(resetsAt) {
  const at = Date.parse(String(resetsAt ?? ""));
  if (!Number.isFinite(at)) return "";
  const minutes = Math.round((at - Date.now()) / 6e4);
  if (minutes <= 0) return "";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes % 1440 / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${mins} 分钟`;
  return `${Math.max(1, mins)} 分钟`;
}
function quotaResetsIn(resetsAt) {
  const left = quotaCountdown(resetsAt);
  return left === "" ? "" : `${left}后重置`;
}
function quotaTone(percent) {
  if (!Number.isFinite(percent)) return "ok";
  if (percent >= 90) return "error";
  if (percent >= 70) return "warn";
  return "ok";
}
function quotaPercentValue(percent) {
  const n = Number(percent ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}
function formatQuotaPercent(percent) {
  return `${Math.round(quotaPercentValue(percent))}%`;
}


// plugin-src/client/jet-hub.js
var JET_HUB_RPC_CHANNEL = "/jet-hub";
var PROVIDERS = Object.freeze(
  PROVIDER_REGISTRY.map((d) => Object.freeze({
    id: d.id,
    label: d.label,
    logoClass: d.logoClass
  }))
);
function providerLabel(id) {
  return PROVIDERS.find((p) => p.id === id)?.label ?? id;
}
var LEDGER_ENTRY_COLUMNS = Object.freeze([
  Object.freeze({ key: "time", label: "时间", title: "请求发起时刻（本地时间）；悬停看完整日期", width: "62px" }),
  Object.freeze({ key: "channel", label: "渠道", title: "直连 = DSH 宿主对话；网关 = OpenAI 兼容网关", width: "46px" }),
  Object.freeze({
    key: "account",
    label: "账号",
    title: "服务本笔请求的账号：优先显示备注名（nickname），其次上游用户名（accountName）；两者都取不到时显示内部 id（悬停可看完整 id）。账本不存名字，名字由各账号的凭据现读。",
    /**
     * ⚠️⚠️ **账号列 = 纯百分比 12.68%**（用户 2026-11-16 两次报障后的定案）。
     *
     * ## 为什么不能用 clamp / calc（实测推翻了我的前两版）
     *
     * ⚠️⚠️ **`<col>` 的 width 只接受「单一长度或百分比」，clamp() 与 calc() 都失效。**
     * 真机实测（Chromium，同一张表、同一宽度 690px）：
     *
     *   `clamp(88px, 12.68%, 172px)` → 账号列 **162px**
     *   `clamp(88px, 22%,    172px)` → 账号列 **162px**   ← 两个不同值结果完全相同
     *   `calc(88px + (100% - 694px) * 0.35)` → **162px**  ← 同上
     *   `12.68%`（纯百分比）        → 账号列 **87px**    ✅ 生效
     *   `22%`（纯百分比）           → 账号列 **152px**   ✅ 生效
     *
     * 两个不同的 clamp 值给出**逐字节相同**的结果 ⇒ 浏览器把整个声明当无效值丢弃，
     * 该列退回 `auto`，而 `table-layout: fixed` 下 `auto` 列**平分剩余宽度**
     * （162 = 剩余宽度的一半）—— 这正好解释了用户看到的
     * 「账号列 265px、模型列被挤到省略」。
     *
     * ⚠️ 这个坑极难发现：clamp 语法完全合法、esbuild 不报错、tsc 不报错、
     * 单测里的字符串断言照样绿（源码里确实有那串字符）—— **只有真机量宽度才露馅**。
     * 这与本仓库反复记录的「判据看着在做实事」同型。
     *
     * ## 12.68% 怎么来的
     *
     * 用户实际面板宽约 **690px**，要求账号列在此时 ≈ **88px**（账号名可读下限）：
     *   690 × 12.68% ≈ 87.5px ✓
     * 此时模型列 = 690 − 474（其余 7 列实况：62+46+104+58+86+58+60）− 87.5 = **128.5px**
     *
     * ⚠️⚠️ **这里原来写的是「690 − 366 − 88 = 236px（充足）」，算错了 108px**
     * （366 既不是 7 列也不是 8 列的实况和；真值 474）⇒ 在 690px 面板下模型列
     * 只有 **128.5px < 实测所需 199.3px**，长模型名**仍然会被截断** ——
     * 也就是说本 PR 的核心卖点（「模型名不再无谓截断」）在 690px 这个
     * 最常出现的面板宽度上**不成立**。已知未修：要么继续缩右侧数字列
     * （属产品取舍，会牵动弹窗 9 列排布），要么接受该宽度下截断（有 title 悬停）。
     *
     * ## 上下限怎么保证（百分比本身没有 clamp）
     *
     * 用 `@container` 分段覆盖，见 `jet-hub-styles.js` 的
     * `.dim-jh-ledgerPaneBody` 区块：
     *   - 容器 < 560px：账号列锁 88px（百分比在窄容器会掉到 50px，不可读）
     *   - 容器 > 780px：账号列锁 172px（宽屏下与改前的固定值一致）
     *
     * ⚠️ **只给账号列设上下限；模型列刻意不设**（用户 2026-11-16 明确要求：
     * 「要给帐号增加最大宽度限制呀，模型列就不需要了」）—— 模型列必须能吃掉
     * 全部剩余宽度，否则长模型名会被无谓截断。
     */
    width: "12.68%"
  }),
  Object.freeze({
    key: "model",
    label: "模型",
    title: "provider/模型（与上游其它处的写法一致）。完整 id 一行显示；窄屏可横向滚动。",
    /**
     * ⚠️⚠️ **弹性宽度 `clamp(132px, auto, 1fr)` 的等价写法：`auto`**（用户 2026-11-16 报障）。
     *
     * 模型列**吃掉剩余宽度**。配合上面账号列改成弹性后，窄面板下两列**一起收缩**：
     * 账号列从 172px 收到 88px（让出 84px），剩下的才由模型列承担
     * —— 这正是原缺陷缺的那一半（原先只有模型列在让步）。
     *
     * 实测（960px 弹窗、11.5px 字体）：最长组合
     *   workbuddy/deepseek-v4.1-flash-free = 187.3px（+12 内边距 = 199.3px）
     * 而其余 8 列实际只需 62+46+172+104+58+86+58+60 = 646px。912 − 646 = 266px。
     * ⇒ 给 `auto` 时模型列拿到 266px，余量 67px；给死 200px 则会**截断**（差 7.5px）。
     * ⚠️ 别改成固定百分比 —— 那正是改前「时间 10%/渠道 8% 各浪费 50px、
     *    模型只拿到 182px 而放不下」的病根（用户 2026-11-11 报障）。
     */
    width: "auto"
  }),
  Object.freeze({
    key: "tokens",
    label: "TOKEN",
    title: "总处理量 = 未命中缓存输入 + 缓存命中输入 + 输出；缓存写入单列展示，不重复计入总量",
    width: "104px"
  }),
  Object.freeze({ key: "ttft", label: "首字", title: "首个内容块的耗时；没有内容帧时显示 —", width: "58px" }),
  Object.freeze({ key: "tps", label: "速率", title: "输出 token / 解码时长；解码不足 100ms 时不测", width: "86px" }),
  Object.freeze({ key: "duration", label: "耗时", title: "整笔请求的总耗时", width: "58px" }),
  Object.freeze({ key: "status", label: "状态", title: "成功 / 失败（悬停看失败原因）", width: "60px" })
]);
var LEDGER_ENTRY_CSV_COLUMNS = Object.freeze([
  "时间",
  "渠道",
  "账号",
  "模型",
  "状态",
  "总处理量",
  "输入",
  "输出",
  "缓存命中",
  "缓存写入",
  "推理",
  "首字毫秒",
  "输出tok每秒",
  "耗时毫秒",
  "错误"
]);
function ZhishuFrame({ rpcCall, onLegacy, active = true, openPluginDetail }) {
  const [src, setSrc] = React9.useState("");
  const [err, setErr] = React9.useState("");
  /** iframe 节点句柄（可见性通知用，见下面那个 effect）。 */
  const iframeRef = React9.useRef(null);
  React9.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // light: iframe 只需要 address/apiKey 拼 src，不需要模型目录采集（冷启 6.9s 会卡住加载态）。
        const st = await rpcCall("gateway.getEnabled", { light: true });
        if (!alive) return;
        const addr = st && st.address ? st.address : null;
        const key = st && st.apiKey && st.apiKey.value ? st.apiKey.value : "";
        if (!addr || !key) {
          setErr("网关未启动：请先到「网关」面板打开本机网关，账号中枢从网关加载页面。");
          return;
        }
        const host = addr.host === "0.0.0.0" ? location.hostname : addr.host;
        const base = "http://" + host + ":" + addr.port;
        setSrc(base + "/ui/zhishu.html?api=" + encodeURIComponent(base + "/dsh") + "&key=" + encodeURIComponent(key));
      } catch (caught) {
        if (alive) setErr("读取网关状态失败：" + (caught && caught.message ? caught.message : String(caught)));
      }
    })();
    return () => { alive = false; };
  }, [rpcCall]);
  /**
   * ⚠️ **让 iframe 里的「打开授权页」真的能拉起系统浏览器**（用户 2026-11-21：
   * 「其他渠道还是拉不起来手机浏览器，之前的插件都可以」）。
   *
   * 原因：账号中枢是**跨域 iframe**（父 = DSH 客户端，子 = 127.0.0.1:8326）。
   * 客户端只拦截**顶层的** `window.open` 并交给系统浏览器；iframe 自己调
   * `window.open` 在 WebView 里静默失败 ⇒ 点了没反应。
   * ⇒ 子页面用 `postMessage` 把地址递上来，由这里（顶层）调 `window.open`，
   *   与旧面板走的是**同一条路**。
   */
  React9.useEffect(() => {
    const onMessage = (event) => {
      const data = event && event.data;
      if (!data) return;
      /* 子页面（账号中枢）要跳「插件详情页」：它自己是跨域 iframe，拿不到宿主
         提供的 pluginNavigation 服务 ⇒ 递上来由这里（client 插件，跑在宿主页）调
         openBundle(packageName)。与 dsh-context 那个「更新」按钮同一入口。 */
      if (data.type === "fjy-open-plugin-detail") {
        const pkg = typeof data.package === "string" && data.package !== ""
          ? data.package
          : "dsh-aggregation-free-jy";
        try { if (typeof openPluginDetail === "function") openPluginDetail(pkg); } catch { /* 宿主没这个服务就算 */ }
        return;
      }
      if (data.type !== "fjy-open-url" || typeof data.url !== "string" || data.url === "") return;
      try { window.open(data.url, "_blank", "noopener"); } catch { /* 宿主不允许就交给用户复制 */ }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [openPluginDetail]);
  /**
   * ★ **告诉账号中枢「你现在被盖住了 / 又看见了」**（性能修复，2026-12-09）。
   *
   * ## 为什么必须由父窗口来说
   *
   * 用户报障：「点开插件，然后回来点 DSH 网页版的对话，会卡好几秒，每次都是；
   * 另一台手机直接卡死，必须重进网页版。」
   *
   * 账号中枢是 `position:fixed; inset:0` 的整页覆盖层。用户在 DSH 里切到「对话」时，
   * **iframe 既没有 unload，`document.hidden` 也仍是 `false`** —— 子页面从自己的
   * 视角根本看不出「我被盖住了」，于是 30 秒轮询照跑、数字变了照重绘、
   * 常驻合成层照占，与对话页抢主线程与 GPU。
   *
   * ⇒ 父窗口在 `hidden` / `pageshow` / `resize` 等时机主动 `postMessage`
   *   `{ type:'fjy-visible', visible }`，子页面据此暂停（子页侧见 `__shouldWork`）。
   *   ⚠️ 子页面**不依赖**这条消息也能工作（它自己还有 IntersectionObserver 兜底）：
   *      消息丢了只是晚一拍，不会卡死。
   *   ⚠️ `targetOrigin: '*'` 是**必要**的：子页面是跨域 iframe（127.0.0.1:8326），
   *      写死 origin 在局域网换 IP 后会静默失效。这条消息**不含任何数据**，只有真假。
   */
  React9.useEffect(() => {
    /**
     * ⚠️ **只在状态真的翻转时才发**（2026-12-09 第二轮修正）。
     *
     * 第一版挂了 `blur` / `focus`，那是**语义错误**：用户在 iframe 里点一下，
     * 父窗口立刻收到 `blur` ⇒ 我们告诉子页面「你被盖住了」⇒ 它把所有轮询停掉，
     * 而用户明明正在用它。切来切去时这两个事件还会成串触发，每次一条 postMessage。
     *
     * ⇒ 只认 `visibilitychange` / `pagehide` / `pageshow`（真正的可见性事件），
     *   并且**值不变就不发**（去重：一次切标签只可能有一条消息）。
     */
    let last = null;
    const send = (visible) => {
      if (visible === last) return;
      last = visible;
      const frame = iframeRef.current;
      const win = frame && frame.contentWindow;
      if (!win) return;
      try { win.postMessage({ type: "fjy-visible", visible }, "*"); } catch { /* 交不到就算了 */ }
    };
    /* ⚠️ 面板是否活动（由 layout 订阅下来）是**主判据**：切到会话时本面板被替换，
       但 iframe 不 unload、`document.hidden` 也不变 ⇒ 只有这个能说明真相。 */
    send(active === true && document.visibilityState !== "hidden");
    const onVisibility = () => send(document.visibilityState !== "hidden");
    const onHide = () => send(false);
    const onShow = () => send(true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    };
  }, [active]);
  if (err !== "") {
    return React9.createElement(
      "div",
      { className: "zs-root" },
      React9.createElement("div", { className: "zs-empty" }, err)
    );
  }
  if (src === "") {
    return React9.createElement(
      "div",
      { className: "zs-root" },
      React9.createElement("div", { className: "zs-empty" }, "正在加载账号中枢…")
    );
  }
  return React9.createElement(
    "div",
    { style: { position: "relative", width: "100%", height: "100%" } },
    React9.createElement("iframe", {
      src,
      title: "账号中枢",
      /**
       * ⚠️ 把 iframe 的句柄留给下面的「可见性通知」用。
       *
       * ref 里存的是 DOM 节点：React 19 直接给节点，旧版给 `{current}`，
       * 两种都兼容（否则这段在某个版本上会静默不生效）。
       */
      ref: (node) => { iframeRef.current = node && node.current !== undefined ? node.current : node; },
      style: { width: "100%", height: "100%", border: "none", background: "#0a0f1c", display: "block" },
      allow: "clipboard-write",
    }),
    onLegacy ? React9.createElement("button", {
      type: "button",
      title: "切换到旧版界面",
      onClick: onLegacy,
      style: {
        position: "absolute", top: "6px", right: "6px", zIndex: 10,
        padding: "2px 7px", fontSize: "10px", lineHeight: "16px",
        borderRadius: "999px", border: "1px solid rgba(255,255,255,.16)",
        background: "rgba(10,15,28,.7)", color: "#9aa7c7", cursor: "pointer",
        backdropFilter: "blur(6px)",
      },
    }, "旧版") : null
  );
}

// plugin-src/client/zcode-carrier.js
var CARRIER_PENDING = "__pending__";
var CARRIER_FAILURE = Object.freeze({
  /** 载体页回的不是 200/401/403（被反代改写、端口上跑的是别的东西……）。 */
  unauthenticated: "unauthenticated",
  /** 注入读回的 `location.origin` 与**载体页那条地址**的 origin 不一致。 */
  originMismatch: "origin-mismatch",
  /** 页面挂载了但 `stage` 一直 pending 到预算用尽。 */
  mintTimeout: "mint-timeout",
  /** 页面自己上报了终态失败（`stage` 非 pending/success，带 `error`）。 */
  mintFailed: "mint-failed",
  /** 同源、也加载完了，但文档里没有那个挂载位（被反代改写/返回了别的 HTML）。 */
  notCarrierPage: "not-carrier-page",
  /** 导航层失败（`did-fail-load`）。 */
  loadFailed: "load-failed",
  /** 我们发的状态探针自己都失败了（离线/被拦截）⇒ 与「服务器回了 401」是两回事。 */
  probeFailed: "probe-failed",
  /** 产出来了但供给槽没收（`accepted !== true`：垃圾产物 / 空串 / 异常短）。 */
  slotRejected: "slot-rejected",
  /** 读 guest 表达式这条路整个抛了（guest 失联、被主进程回收、RPC 通道断了）。 */
  roundCrashed: "round-crashed",
  /**
   * ★ server 说「现在没有载体页地址」（`captcha.carrierUrl` 回 `null`）。
   *
   * 两种成因：`DSH_ZCODE_INTERNAL_CARRIER=0`，或候选端口全被占。
   * ⇒ **安静**的一类：这不是故障，不建 guest、不导航、不重试同一轮。
   * 取代了原先那条 `noGuiOrigin`（同源拼地址的那条路已经不存在了）。
   */
  noCarrierUrl: "no-carrier-url",
  /** 租约能拿到但发不出去（主进程不认、配额满）。 */
  acquireFailed: "acquire-failed"
});
var CARRIER_FAILURE_LABELS = Object.freeze({
  [CARRIER_FAILURE.unauthenticated]: "载体页回了 401/403（guest 自己探到的状态码） ⇒ 那条独立端口上的小服务被别的东西占了、或被加了认证；本窗口照旧走外挂 chromium",
  [CARRIER_FAILURE.originMismatch]: "导航后读回的 origin 与载体页地址的 origin 不一致（被重定向出去了） ⇒ 先确认那条回环端口上的服务还是我们起的那一个（有人抢占 / 端口被复用）",
  [CARRIER_FAILURE.mintTimeout]: "载体页一直在 pending ⇒ SDK 那段没跑完（网络拉不到 JS、被 CSP 拦、或页面被降级成人工验证）",
  [CARRIER_FAILURE.mintFailed]: "载体页自己报了终态失败（下面带 stage 与 error）",
  [CARRIER_FAILURE.notCarrierPage]: "同源也加载完了，但文档里没有载体页的挂载位 ⇒ 返回的不是那一页 HTML",
  [CARRIER_FAILURE.loadFailed]: "导航本身失败（did-fail-load，下面带 errorCode/description）",
  [CARRIER_FAILURE.probeFailed]: "状态码探针自己发不出去（服务已关 / 被拦）⇒ 与「服务器明确回了状态码」不是一回事",
  [CARRIER_FAILURE.slotRejected]: "param 已产出但供给槽没收（server 判不合格：垃圾产物 / 空串 / 异常短）",
  [CARRIER_FAILURE.roundCrashed]: "这一轮整条路抛了（guest 失联 / RPC 通道断）⇒ 已回收 guest，下轮重建",
  [CARRIER_FAILURE.noCarrierUrl]: "server 说现在没有载体页地址（DSH_ZCODE_INTERNAL_CARRIER=0 或候选端口全被占） ⇒ 这是「安静」的一类，不是故障；本窗口照旧走外挂 chromium",
  [CARRIER_FAILURE.acquireFailed]: "主进程没给出租约（acquire 抛错或形状不对）⇒ 内部载体在此桌面壳不可用"
});
var DEFAULT_CARRIER_TIMING = Object.freeze({
  /** 需求位心跳。必须明显小于 server 侧 `DEFAULT_CARRIER_WAIT_MS`（1.5s），否则那趟有界等待总是先超时。 */
  demandPollMs: 700,
  /** 读 `stage` 的间隔。 */
  mintPollMs: 400,
  /**
   * 一轮产出的预算：12s，**故意压在 20s 时效之下**（再算上下面读数超时的最坏余量共 16s）。
   * 载体页自己那两层超时（SDK 注入 ≤25s、无感验证 ≤60s）都比这里大 —— 等它们跑完只会得到
   * 一发登记时就已超龄的 param，所以到 12s 就判 mint-timeout、换 guest 重来。
   * ⚠ 连带后果（别当成可调参数）：param 的**可用窗口 ≈ 20s − 本轮耗时**。
   *   将来实测出真实时效，该动的是 `PARAM_MAX_AGE_MS`（server 那一份），不是放大这里的预算
   *   —— 放大只会让更多「到手即超龄」的轮次白跑一遍。
   */
  mintTimeoutMs: 12e3,
  /** 导航与起 guest 的超时也算在 `mintTimeoutMs` 之内（锚点在导航之前）⇒ 必须更小才有意义。 */
  navigateTimeoutMs: 8e3,
  domReadyTimeoutMs: 8e3,
  /**
   * 单次 `executeJavaScript` 的兜底（guest 卡住时不能把整轮钉死 —— 这条链历史上挂死过一次）。
   * ⚠ 取 4s：它构成超时判定的**最坏余量**（真正不能越过 `PARAM_MAX_AGE_MS` 的是
   *   `mintTimeoutMs + evaluateTimeoutMs`），由 G 组那条不变式锁着。
   */
  evaluateTimeoutMs: 4e3,
  successCooldownMs: 25e3,
  failureCooldownMs: 3e3
});
var CARRIER_WORKSPACE_KEY = "zcode-captcha-carrier";
var LOG_PREFIX = "[jet-hub] zcode 内部载体";
var LOG_EVERY_REPEAT = 10;
var CARRIER_STATE_EXPRESSION = [
  "(() => {",
  "  const carrier = globalThis.__zcodeCaptcha;",
  '  const mounted = carrier !== null && typeof carrier === "object";',
  "  return JSON.stringify({",
  "    origin: location.origin,",
  "    href: String(location.href).slice(0, 240),",
  "    title: String(document.title).slice(0, 80),",
  "    mounted,",
  '    stage: mounted ? String(carrier.stage === undefined ? "" : carrier.stage) : "",',
  '    param: mounted && typeof carrier.param === "string" ? carrier.param : "",',
  '    error: mounted && typeof carrier.error === "string" ? carrier.error.slice(0, 400) : "",',
  "    interactive: mounted && carrier.interactive === true,",
  "  });",
  "})()"
].join("\n");
function buildProbeExpression(target) {
  return [
    "(async () => {",
    "  try {",
    `    const response = await fetch(${JSON.stringify(target)}, { credentials: "omit", cache: "no-store" });`,
    "    return String(response.status);",
    "  } catch (error) {",
    '    return "-1";',
    "  }",
    "})()"
  ].join("\n");
}
function readDesktopBridge(carrier) {
  const browser = carrier?.protocolVersion === 1 ? carrier?.browser : void 0;
  if (browser === null || typeof browser !== "object") return void 0;
  if (typeof browser.acquire !== "function") return void 0;
  return browser;
}
function classifyCarrierOutcome(observed = {}) {
  const {
    expectedOrigin,
    origin,
    mounted,
    stage,
    loadFailed,
    probeStatus,
    timedOut
  } = observed;
  if (loadFailed === true) return CARRIER_FAILURE.loadFailed;
  if (typeof origin !== "string" || origin.length === 0) {
    return timedOut === true ? CARRIER_FAILURE.mintTimeout : CARRIER_PENDING;
  }
  if (origin !== expectedOrigin) return CARRIER_FAILURE.originMismatch;
  if (stage === "success") return null;
  if (mounted !== true) {
    if (probeStatus === 401 || probeStatus === 403) return CARRIER_FAILURE.unauthenticated;
    if (typeof probeStatus !== "number" || probeStatus === 0) {
      return timedOut === true ? CARRIER_FAILURE.probeFailed : CARRIER_PENDING;
    }
    if (probeStatus < 0) return CARRIER_FAILURE.probeFailed;
    return CARRIER_FAILURE.notCarrierPage;
  }
  if (typeof stage === "string" && stage.length > 0 && stage !== "pending") {
    return CARRIER_FAILURE.mintFailed;
  }
  return timedOut === true ? CARRIER_FAILURE.mintTimeout : CARRIER_PENDING;
}
function buildContributePayload({ param, mintStartedAt, now, interactive }) {
  const elapsed = Math.round(Number(now()) - Number(mintStartedAt));
  const elapsedMs = Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0;
  return { param, elapsedMs, interactive: interactive === true };
}
function textOf(error) {
  if (error === null || error === void 0) return "未知错误";
  if (typeof error === "string") return error;
  return String(error.message ?? error);
}
function defaultLog(level, message) {
  const sink = typeof console !== "undefined" ? console[level] ?? console.log : void 0;
  if (typeof sink === "function") sink.call(console, message);
}
function startCarrierContribution(options = {}) {
  const log = typeof options.log === "function" ? options.log : defaultLog;
  const desktop = options.desktop === void 0 ? globalThis.dshDesktop : options.desktop;
  const bridge = readDesktopBridge(desktop);
  if (bridge === void 0) return () => {
  };
  const rpcCall = options.rpcCall;
  if (typeof rpcCall !== "function") {
    log("warn", `${LOG_PREFIX} 未启动：没有 rpcCall（demand 问不到，产了也没人收）`);
    return () => {
    };
  }
  const doc = options.doc === void 0 ? globalThis.document : options.doc;
  if (doc === null || typeof doc !== "object") {
    log("warn", `${LOG_PREFIX} 未启动：没有 document（webview 元素挂不上去）`);
    return () => {
    };
  }
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const timing = { ...DEFAULT_CARRIER_TIMING, ...options.timing ?? {} };
  let stopped = false;
  let timer = null;
  let running = false;
  let guest = null;
  let lease = null;
  let lastReason = null;
  let repeat = 0;
  const sleep = (ms) => new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  function schedule(delayMs) {
    if (stopped) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void tick();
    }, delayMs);
  }
  function reportFailure(reason, detail) {
    if (lastReason === reason) repeat += 1;
    else {
      lastReason = reason;
      repeat = 1;
    }
    if (repeat > 1 && repeat % LOG_EVERY_REPEAT !== 0) return;
    const label = CARRIER_FAILURE_LABELS[reason] ?? "未登记的失败分类（这本身就是个缺陷）";
    const tail = repeat > 1 ? `（同类第 ${String(repeat)} 次）` : "";
    log("warn", `${LOG_PREFIX} 本轮未产出：${label} [reason=${reason}]${detail === void 0 || detail === "" ? "" : ` ${detail}`}${tail}`);
  }
  function resetFailureStreak() {
    lastReason = null;
    repeat = 0;
  }
  async function resolveCarrierTarget() {
    const answer = await rpcCall("captcha.carrierUrl", {});
    const raw = answer?.url;
    if (typeof raw !== "string" || raw.length === 0) return null;
    let url;
    try {
      url = new URL(raw);
    } catch (error) {
      return null;
    }
    if (url.protocol !== "http:") return null;
    return { origin: url.origin, target: url.toString() };
  }
  function destroyGuest(note) {
    const element = guest;
    const id = lease;
    guest = null;
    lease = null;
    if (element !== null) {
      try {
        element.remove();
      } catch (error) {
      }
      if (typeof note === "string" && note.length > 0) {
        log("info", `${LOG_PREFIX} ${note}`);
      }
    }
    if (id !== null && id !== void 0 && typeof bridge.release === "function") {
      try {
        Promise.resolve(bridge.release(id)).catch(() => {
        });
      } catch (error) {
      }
    }
  }
  function onGuestReclaimed() {
    destroyGuest("guest 被主进程回收（render-process-gone / destroyed）⇒ 下一轮重建");
  }
  async function ensureGuest() {
    if (stopped) throw new Error("循环已停止");
    if (guest !== null && doc.body?.contains?.(guest) === true) return guest;
    if (guest !== null) destroyGuest();
    let reservation;
    try {
      reservation = await bridge.acquire(CARRIER_WORKSPACE_KEY);
    } catch (error) {
      reportFailure(CARRIER_FAILURE.acquireFailed, textOf(error));
      return null;
    }
    const id = reservation?.lease;
    const partition = reservation?.partition;
    if (typeof id !== "string" || id.length === 0 || typeof partition !== "string" || partition.length === 0) {
      reportFailure(CARRIER_FAILURE.acquireFailed, `租约形状异常：lease=${String(id)} partition=${String(partition)}`);
      if (typeof id === "string" && id.length > 0) {
        Promise.resolve(bridge.release?.(id)).catch(() => {
        });
      }
      return null;
    }
    if (stopped) {
      Promise.resolve(bridge.release?.(id)).catch(() => {
      });
      return null;
    }
    if (doc.body === null || doc.body === void 0) {
      reportFailure(CARRIER_FAILURE.roundCrashed, "GUI 文档还没有 body ⇒ webview 挂不上去");
      Promise.resolve(bridge.release?.(id)).catch(() => {
      });
      return null;
    }
    lease = id;
    const element = doc.createElement("webview");
    element.setAttribute("name", id);
    element.setAttribute("partition", partition);
    element.setAttribute("src", `about:blank#${id}`);
    if (element.style !== void 0 && element.style !== null) {
      Object.assign(element.style, {
        position: "fixed",
        left: "-99999px",
        top: "0",
        width: "420px",
        height: "320px",
        opacity: "0.01",
        pointerEvents: "none",
        zIndex: "-1"
      });
    }
    element.addEventListener("render-process-gone", onGuestReclaimed);
    element.addEventListener("destroyed", onGuestReclaimed);
    guest = element;
    const readySignal = waitForEvent(element, "dom-ready", timing.domReadyTimeoutMs);
    doc.body.append(element);
    const ready = await readySignal;
    if (ready !== true) {
      reportFailure(CARRIER_FAILURE.roundCrashed, `等 dom-ready 超时（${String(timing.domReadyTimeoutMs)}ms 内 guest 没起来）`);
      destroyGuest();
      return null;
    }
    return element;
  }
  function waitForEvent(element, name2, timeoutMs) {
    return new Promise((resolve) => {
      let done = false;
      const cleanup = () => {
        clearTimeout(timerHandle);
        element.removeEventListener(name2, onEvent);
      };
      const onEvent = () => {
        if (done) return;
        done = true;
        cleanup();
        resolve(true);
      };
      const timerHandle = setTimeout(() => {
        if (done) return;
        done = true;
        cleanup();
        resolve(null);
      }, timeoutMs);
      element.addEventListener(name2, onEvent);
    });
  }
  async function navigateGuest(element, url) {
    const outcome = new Promise((resolve) => {
      let done = false;
      const cleanup = () => {
        clearTimeout(timerHandle);
        element.removeEventListener("did-finish-load", onFinish);
        element.removeEventListener("did-fail-load", onFail);
      };
      const finish = (value) => {
        if (done) return;
        done = true;
        cleanup();
        resolve(value);
      };
      const onFinish = () => {
        finish({ ok: true });
      };
      const onFail = (event) => {
        if (event?.isMainFrame === false) return;
        if (event?.errorCode === -3) return;
        finish({
          ok: false,
          errorCode: event?.errorCode,
          errorDescription: String(event?.errorDescription ?? "")
        });
      };
      const timerHandle = setTimeout(() => {
        finish({ ok: false, errorDescription: `导航超时 ${String(timing.navigateTimeoutMs)}ms` });
      }, timing.navigateTimeoutMs);
      element.addEventListener("did-finish-load", onFinish);
      element.addEventListener("did-fail-load", onFail);
    });
    try {
      if (typeof element.loadURL === "function") {
        Promise.resolve(element.loadURL(url)).catch(() => {
        });
      } else {
        element.setAttribute("src", url);
      }
    } catch (error) {
      return { ok: false, errorDescription: textOf(error) };
    }
    return outcome;
  }
  async function evaluateRaw(element, expression, what) {
    if (typeof element.executeJavaScript !== "function") {
      throw new Error(`${what}：这个 guest 不支持 executeJavaScript`);
    }
    const running$ = Promise.resolve(element.executeJavaScript(expression)).then((value) => ({ kind: "value", value }), (error) => ({ kind: "error", error }));
    const settled = await Promise.race([running$, sleep(timing.evaluateTimeoutMs).then(() => ({ kind: "timeout" }))]);
    if (settled.kind === "error") throw settled.error instanceof Error ? settled.error : new Error(textOf(settled.error));
    if (settled.kind === "timeout") throw new Error(`${what} 超时（${String(timing.evaluateTimeoutMs)}ms）`);
    return settled.value;
  }
  async function evaluateJson(element, expression, what) {
    const raw = await evaluateRaw(element, expression, what);
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  }
  function detailOf(state, probeStatus, waitedMs, load) {
    const bits = [];
    if (load?.ok === false) bits.push(`load=${String(load.errorCode ?? "")} ${load.errorDescription || "未知导航失败"}`);
    if (typeof probeStatus === "number" && probeStatus !== 0) bits.push(`status=${String(probeStatus)}`);
    bits.push(`origin=${String(state.origin ?? "")}`);
    if (typeof state.href === "string" && state.href.length > 0) bits.push(`href=${state.href}`);
    if (typeof state.title === "string" && state.title.length > 0) bits.push(`title="${state.title}"`);
    bits.push(`mounted=${String(state.mounted === true)}`);
    bits.push(`stage=${String(state.stage ?? "")}`);
    if (typeof state.error === "string" && state.error.length > 0) bits.push(`pageError=${state.error}`);
    bits.push(`waitedMs=${String(waitedMs)}`);
    return bits.join(" ");
  }
  async function produceOnce() {
    const carrier = await resolveCarrierTarget();
    if (carrier === null) {
      reportFailure(CARRIER_FAILURE.noCarrierUrl, "captcha.carrierUrl 回 null（本轮不建 guest、不导航）");
      return false;
    }
    const { origin, target } = carrier;
    const element = await ensureGuest();
    if (element === null || element === void 0) return false;
    const mintStartedAt = now();
    const probeExpression = buildProbeExpression(target);
    const load = await navigateGuest(element, target);
    if (stopped) return false;
    let probeStatus;
    for (; ; ) {
      if (stopped || guest !== element) return false;
      const state = load.ok === true ? await evaluateJson(element, CARRIER_STATE_EXPRESSION, "读载体页状态") : {};
      if (state.mounted !== true && state.origin === origin && probeStatus === void 0) {
        const probed = Number(await evaluateRaw(element, probeExpression, "读载体页状态码"));
        probeStatus = Number.isFinite(probed) ? probed : -1;
      }
      const waitedMs = Math.max(0, now() - mintStartedAt);
      const reason = classifyCarrierOutcome({
        expectedOrigin: origin,
        origin: state.origin,
        mounted: state.mounted,
        stage: state.stage,
        loadFailed: load.ok !== true,
        probeStatus,
        timedOut: waitedMs > timing.mintTimeoutMs
      });
      if (reason === CARRIER_PENDING) {
        await sleep(timing.mintPollMs);
        continue;
      }
      if (reason === null) return await contribute(element, state, mintStartedAt);
      reportFailure(reason, detailOf(state, probeStatus, waitedMs, load));
      if (reason === CARRIER_FAILURE.loadFailed || reason === CARRIER_FAILURE.mintTimeout || reason === CARRIER_FAILURE.mintFailed || reason === CARRIER_FAILURE.notCarrierPage || reason === CARRIER_FAILURE.probeFailed) destroyGuest();
      return false;
    }
  }
  async function contribute(element, state, mintStartedAt) {
    const payload = buildContributePayload({
      param: state.param ?? "",
      mintStartedAt,
      now,
      interactive: state.interactive === true
    });
    if (stopped || guest !== element) return false;
    const result = await rpcCall("captcha.contribute", payload);
    if (result?.accepted === true) {
      resetFailureStreak();
      log("info", `${LOG_PREFIX} 已贡献一个 param：elapsedMs=${String(payload.elapsedMs)}ms（从「本轮开始产」起算，含导航 + SDK + 等待 ⇒ server 拿它反推产出时刻）、paramLen=${String(payload.param.length)} 字符${payload.interactive ? "、已被降级成交互式验证（设备信誉预警，已回传 host）" : ""}`);
      return true;
    }
    reportFailure(
      CARRIER_FAILURE.slotRejected,
      `accepted=${String(result?.accepted)} 耗时=${String(payload.elapsedMs)}ms paramLen=${String(payload.param.length)}${payload.interactive ? " interactive=true" : ""}`
    );
    destroyGuest();
    return false;
  }
  async function tick() {
    if (stopped || running) return;
    running = true;
    let nextDelay = timing.demandPollMs;
    try {
      const demand = await rpcCall("captcha.demand", {});
      if (!stopped && demand?.active === true) {
        nextDelay = await produceOnce() ? timing.successCooldownMs : timing.failureCooldownMs;
      } else if (guest !== null) {
        destroyGuest("需求位已落下 ⇒ 归还 webview 租约（不留常驻离屏 renderer）");
      }
    } catch (error) {
      destroyGuest();
      if (!stopped) reportFailure(CARRIER_FAILURE.roundCrashed, textOf(error));
      nextDelay = timing.failureCooldownMs;
    } finally {
      running = false;
    }
    if (!stopped) schedule(nextDelay);
  }
  schedule(timing.demandPollMs);
  return () => {
    if (stopped) return;
    stopped = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    destroyGuest();
  };
}

// plugin-src/client/usage-badge.js
var React10 = __toESM(require("react"), 1);
var import_react_dom = require("react-dom");

// plugin-src/client/badge-model.js
var BADGE_PREFERENCES = Object.freeze(["auto", "subscription", "credits"]);
var DEFAULT_BADGE_PREFERENCE = "auto";
var AGGREGATE_PROVIDER_ID = "aggregate";
/**
 * 跨挂载记忆「上次实际出力的渠道 / 模型」。
 *
 * 背景（用户 2026-12-26 报障）：每次从聊天切到插件再切回来，胶囊组件重新挂载，
 * `activeProvider` 的 useState 初值是 null ⇒ 聚合模型下胶囊先变成「待发 / 无渠道」占位，
 * 等一次 RPC 回来才重新挂 `UsageBadgeActive` 重新读余额 ⇒ 每次都闪空再刷一遍。
 * ⇒ 用模块级 Map 按模型 id 记住上次结果（同进程有效），挂载首帧立即按上次渠道渲染，
 *    后台再静默校正（若渠道变了再切，不闪空）。
 */
var ACTIVE_TARGET_MEMORY = new Map();
function rememberActiveTarget(modelId, value) {
  if (value === null || value === void 0) return;
  const key = typeof modelId === "string" && modelId !== "" ? modelId : "*";
  ACTIVE_TARGET_MEMORY.set(key, { provider: value.provider ?? null, model: typeof value.model === "string" ? value.model : null });
}
function recallActiveTarget(modelId) {
  const key = typeof modelId === "string" && modelId !== "" ? modelId : "*";
  return ACTIVE_TARGET_MEMORY.get(key) ?? ACTIVE_TARGET_MEMORY.get("*") ?? null;
}
var AUTO_PROVIDER_ID = "jet-hub-auto";
function resolveBadgeProvider(provider, active) {
  if (typeof provider !== "string" || provider.length === 0) return null;
  if (provider !== AGGREGATE_PROVIDER_ID) return provider;
  const resolved = typeof active === "object" && active !== null ? active.provider : null;
  if (typeof resolved !== "string" || resolved.length === 0) return null;
  if (resolved === AGGREGATE_PROVIDER_ID) return null;
  return resolved;
}
var BADGE_SEP = " • ";
var HOST_STALE_HINT = "插件宿主未加载最新版本，请重启 DSH 后重试";
function describeBadgeError(error, fallback = "") {
  const message = typeof error?.message === "string" ? error.message : "";
  if (message.includes("unknown method")) return HOST_STALE_HINT;
  if (message.includes("unsupported provider")) return HOST_STALE_HINT;
  return message.length > 0 ? message : fallback;
}
var BADGE_PREFERENCE_LABELS = Object.freeze({
  auto: "自动",
  subscription: "优先订阅",
  credits: "只看积分"
});
function normalizeBadgePreference(value) {
  return BADGE_PREFERENCES.includes(value) ? value : DEFAULT_BADGE_PREFERENCE;
}
function windowPreview(windows, limit = 2) {
  const list = Array.isArray(windows) ? windows : [];
  return quotaWindowsOf(list).slice(0, limit).map(([type, label, win]) => ({ type, label, percent: quotaPercentValue(win?.percentUsed) }));
}
function creditGroupsOf(accounts) {
  const rows = Array.isArray(accounts) ? accounts : [];
  const byUnit = /* @__PURE__ */ new Map();
  let failedCount = 0;
  let okCount = 0;
  for (const row of rows) {
    const balance = row?.balance;
    if (!balance || typeof balance.total !== "number" || !Number.isFinite(balance.total)) {
      failedCount += 1;
      continue;
    }
    okCount += 1;
    const rawUnit = firstUnitOf(balance.packages) ?? "";
    const unit = rawUnit === QUOTA_UNIT ? QUOTA_UNIT : normalizeUnit(rawUnit);
    const group = byUnit.get(unit) ?? { unit, label: unitLabel(unit), total: 0, accountCount: 0 };
    group.total += balance.total;
    group.accountCount += 1;
    for (const pkg of Array.isArray(balance.packages) ? balance.packages : []) {
      if (!pkg || pkg.active === false) continue;
      const pkgRawUnit = typeof pkg.unit === "string" ? pkg.unit : "";
      if (pkgRawUnit === "") continue;
      const pkgUnit = pkgRawUnit === QUOTA_UNIT ? QUOTA_UNIT : normalizeUnit(pkgRawUnit);
      if (pkgUnit === unit) continue;
      const remaining = Number(pkg.remaining);
      if (!Number.isFinite(remaining)) continue;
      const extraGroup = byUnit.get(pkgUnit) ?? {
        unit: pkgUnit,
        label: unitLabel(pkgUnit),
        total: 0,
        accountCount: 0
      };
      extraGroup.total += remaining;
      extraGroup.accountCount += 1;
      byUnit.set(pkgUnit, extraGroup);
    }
    if (unit === QUOTA_UNIT) {
      const line = formatQuotaLine(balance.packages, unit);
      group.quotaLines = group.quotaLines ?? [];
      group.quotaRemainings = group.quotaRemainings ?? [];
      group.quotaWindows = group.quotaWindows ?? /* @__PURE__ */ new Map();
      if (line !== null) group.quotaLines.push(line);
      for (const pkg of Array.isArray(balance.packages) ? balance.packages : []) {
        if (!pkg) continue;
        const remaining = pkg.remaining;
        if (typeof remaining !== "number" || !Number.isFinite(remaining)) continue;
        group.quotaRemainings.push(remaining);
        const name2 = pkg.name || "未命名";
        const prev = group.quotaWindows.get(name2);
        if (prev === void 0 || remaining < prev) group.quotaWindows.set(name2, remaining);
      }
    }
    byUnit.set(unit, group);
  }
  const groups = [...byUnit.values()].sort((a, b) => a.unit < b.unit ? -1 : a.unit > b.unit ? 1 : 0);
  return { groups, failedCount, okCount };
}
function planGroupsOf(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const byKey = /* @__PURE__ */ new Map();
  for (const row of list) {
    const plan = row?.plan;
    if (!plan) continue;
    const unit = normalizeUnit(typeof plan.unit === "string" ? plan.unit : "");
    const key = `${String(plan.name)}\0${unit}`;
    const group = byKey.get(key) ?? {
      name: String(plan.name),
      unit,
      label: unitLabel(unit),
      remaining: 0,
      total: 0,
      totalKnown: true,
      accountCount: 0,
      deductionEndTime: void 0
    };
    group.remaining += Number(plan.remaining) || 0;
    group.total += Number(plan.total) || 0;
    if (plan.totalKnown === false) group.totalKnown = false;
    group.accountCount += 1;
    const end = typeof plan.deductionEndTime === "number" && Number.isFinite(plan.deductionEndTime) ? plan.deductionEndTime : void 0;
    if (end !== void 0 && (group.deductionEndTime === void 0 || end < group.deductionEndTime)) {
      group.deductionEndTime = end;
    }
    byKey.set(key, group);
  }
  return [...byKey.values()].sort((a, b) => b.remaining - a.remaining);
}
function badgeView(input) {
  const providerLabel2 = String(input?.providerLabel ?? "JY First!");
  const preference = normalizeBadgePreference(input?.preference);
  const accounts = Array.isArray(input?.accounts) ? input.accounts : [];
  const subscription = input?.subscription;
  const loading = input?.loading === true;
  const failed = input?.failed === true;
  const placeholder = (mode2, reading2, tone) => ({
    mode: mode2,
    preference,
    name: providerLabel2,
    detail: "",
    reading: reading2,
    text: composeText(providerLabel2, "", reading2),
    tone,
    groups: [],
    planGroups: [],
    windows: [],
    failedCount: 0,
    okCount: 0,
    failureReason: "",
    incompleteNote: ""
  });
  if (loading) return placeholder("loading", "读取中…", "muted");
  if (failed && accounts.length === 0) return placeholder("empty", "用量不可用", "error");
  const { groups, failedCount, okCount } = creditGroupsOf(accounts);
  const windowRows = subscription?.kind === "windows" && Array.isArray(subscription.accounts) ? subscription.accounts : [];
  const windowAccount = windowRows.find((row) => row?.ok === true) ?? windowRows[0];
  const windows = windowAccount === void 0 ? [] : windowPreview(windowAccount.windows);
  const planGroups = subscription?.kind === "plan" ? planGroupsOf(subscription.accounts) : [];
  const failureReason = firstFailureReason(accounts);
  const candidates = preference === "subscription" ? ["windows", "plan", "credits"] : preference === "credits" ? ["credits"] : ["credits", "windows", "plan"];
  const hasContent = {
    credits: groups.length > 0,
    windows: windows.length > 0,
    plan: planGroups.length > 0
  };
  const mode = candidates.find((candidate) => hasContent[candidate]) ?? "empty";
  const { detail, reading } = readingOf({ mode, windows, planGroups, groups, accounts, failedCount });
  const incompleteNote = mode === "credits" && okCount > 0 && failedCount > 0 ? `另有 ${failedCount} 个账号的余额读取失败，未计入合计` : "";
  return {
    mode,
    preference,
    name: providerLabel2,
    detail,
    reading,
    text: composeText(providerLabel2, detail, reading),
    tone: toneOf({ mode, windows, planGroups, groups, accounts }),
    groups,
    planGroups,
    windows,
    failedCount,
    okCount,
    failureReason,
    incompleteNote
  };
}
function composeText(name2, detail, reading) {
  const middle = detail === "" ? "" : `${detail} `;
  return `${name2}${BADGE_SEP}${middle}${reading}`;
}
function readingOf({ mode, windows, planGroups, groups, accounts, failedCount }) {
  if (mode === "windows") {
    const parts = windows.map((win) => `${win.label} ${win.percent}%`);
    return { detail: "", reading: parts.join(" · ") };
  }
  if (mode === "plan") {
    const best = planGroups[0];
    const range = best.totalKnown === false ? `${formatUnits(best.remaining, best.unit) ?? "?"}` : `${formatUnits(best.remaining, best.unit) ?? "?"} / ${formatUnits(best.total, best.unit) ?? "?"}`;
    return { detail: best.name, reading: `${range}${best.label}` };
  }
  if (mode === "credits") {
    const quotaGroup = groups.find((group) => group.unit === QUOTA_UNIT);
    if (quotaGroup !== void 0) {
      const windows2 = quotaGroup.quotaWindows;
      if (windows2 !== void 0 && windows2.size > 0) {
        const parts2 = [...windows2.entries()].map(([name2, remaining]) => `${name2} ${formatQuota(remaining) ?? "?"}`);
        if (parts2.length > 0) return { detail: "", reading: parts2.join(" · ") };
      }
      const lines = quotaGroup.quotaLines ?? [];
      if (lines.length === 0) return { detail: "", reading: "额度不可用" };
      return { detail: "", reading: lines.join(" · ") };
    }
    const parts = groups.map((group) => `${formatUnits(group.total, group.unit) ?? "?"}${group.label}`);
    return { detail: "", reading: parts.join(" · ") };
  }
  return { detail: "", reading: accounts.length > 0 && failedCount > 0 ? "用量不可用" : "未配置启用账号" };
}
function toneOf({ mode, windows, planGroups, groups, accounts }) {
  if (mode === "windows") {
    return quotaTone(Math.max(...windows.map((win) => win.percent)));
  }
  if (mode === "plan") return planGroups[0].remaining > 0 ? "ok" : "warn";
  if (mode === "credits") {
    const quotaGroup = groups.find((group) => group.unit === QUOTA_UNIT);
    if (quotaGroup !== void 0) {
      const remainings = quotaGroup.quotaRemainings ?? [];
      return remainings.length === 0 ? "warn" : quotaTone(100 - Math.min(...remainings));
    }
    return groups.some((group) => group.total > 0) ? "ok" : "warn";
  }
  return accounts.length > 0 ? "error" : "muted";
}
function firstFailureReason(accounts) {
  for (const row of accounts) {
    if (typeof row?.error === "string" && row.error.length > 0) return row.error;
  }
  return "";
}
function firstUnitOf(packages) {
  if (!Array.isArray(packages)) return void 0;
  const hit = packages.find((pkg) => pkg && typeof pkg.unit === "string" && pkg.unit.length > 0);
  return hit === void 0 ? void 0 : hit.unit;
}
function balanceOrder(row) {
  const total = row?.balance?.total;
  return typeof total === "number" && Number.isFinite(total) ? total : Number.NEGATIVE_INFINITY;
}
function orderCreditRows(rows, options = {}) {
  const limit = Number.isFinite(options.limit) ? options.limit : 0;
  const copy = Array.isArray(rows) ? rows : [];
  const startId = options.rotationStartId;
  const ordered = typeof startId === "string" && startId.length > 0 ? rotateRows(copy, startId) : [...copy].sort((a, b) => balanceOrder(b) - balanceOrder(a));
  const hidden = Math.max(0, ordered.length - limit);
  return { shown: options.expanded === true ? ordered : ordered.slice(0, limit), hidden };
}
function rotateRows(rows, startId) {
  const index = rows.findIndex((row) => row?.accountId === startId);
  if (index <= 0) return [...rows];
  return [...rows.slice(index), ...rows.slice(0, index)];
}
function autoBadgeName(options = {}) {
  const fallback = typeof options.fallback === "string" ? options.fallback : "";
  const target = options.autoActual;
  if (typeof target !== "object" || target === null || typeof target.provider !== "string" || target.provider.length === 0) {
    return fallback;
  }
  const labelOf = typeof options.providerLabel === "function" ? options.providerLabel : (id) => id;
  const shortName = shortProviderName(labelOf(target.provider)) || target.provider;
  let name2 = `自动 → ${shortName}${typeof target.model === "string" && target.model.length > 0 ? ` ${target.model}` : ""}`;
  const price = options.price;
  if (typeof price === "number" && Number.isFinite(price)) {
    name2 += ` ${price === 0 ? "免费" : `x${price}`}`;
  }
  if (target.viaImageFallback === true) name2 += "（图）";
  const expiryAt = options.expiryAt;
  if (typeof expiryAt === "number" && Number.isFinite(expiryAt)) {
    const text = expiryCountdownText(expiryAt, options.now);
    if (text.length > 0) name2 += ` · ${text}`;
  }
  return name2;
}
function expiryCountdownText(at, now = Date.now()) {
  if (typeof at !== "number") return "";
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return "";
  const n = new Date(now);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return `${sameDay ? "今日" : `${d.getMonth() + 1}/${d.getDate()} `}${hm}过期`;
}
function shortProviderName(name2) {
  return String(name2 ?? "").replace(/\s*[（(][^)）]*[)）]\s*/g, "").trim();
}
function creditSectionLabel(groups) {
  const list = Array.isArray(groups) ? groups.filter((g) => g && typeof g.unit === "string") : [];
  const quotaGroup = list.find((g) => g.unit === QUOTA_UNIT);
  if (quotaGroup !== void 0) return unitLabel(quotaGroup.unit);
  if (list.length === 0) return unitLabel(void 0);
  return unitLabel(list[0].unit);
}
function formatUpdatedAt(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "";
  const at = new Date(value);
  const pad = (part) => String(part).padStart(2, "0");
  return `${at.getFullYear()}/${at.getMonth() + 1}/${at.getDate()} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
}

// ── 输入框胶囊 v4 的格式化与口径（纯函数，见《输入框胶囊-接口与说明 v4》§2）──

/**
 * 胶囊里的余额数字。
 *
 * ⚠️ 口径三分（v4 §2.2）：`pts` 积分 / `money` 余额 / `tok` Token。
 * 余额自带货币符（**不再加「分」**），Token 用 M/k，积分用万 + 千分位。
 * 数字缺失时给 `—`，绝不给 0（0 是「真有 0 分」，与「没读到」必须可分辨）。
 */
function fmtCap(value, unit) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (unit === "tok") {
    if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${Math.round(value / 1e3)}k`;
    return String(Math.round(value));
  }
  if (unit === "money") {
    if (abs >= 1e4) return `¥${(value / 1e4).toFixed(2)}万`;
    return `¥${value.toFixed(2)}`;
  }
  if (abs >= 1e6) return `${(value / 1e4).toFixed(1)}万`;
  if (abs >= 1e4) return `${(value / 1e4).toFixed(2)}万`;
  return Math.round(value).toLocaleString("en-US");
}
/** 折叠胶囊数字后面的单位标（余额自带 ¥，不再加字）。 */
function capUnitTag(unit) {
  if (unit === "tok") return "tok";
  if (unit === "money") return "";
  return "分";
}
/** 单位的中文名（面板大字下方「剩余积分 / 剩余 Token / 剩余余额」）。 */
function capUnitName(unit) {
  if (unit === "tok") return "Token";
  if (unit === "money") return "余额";
  return "积分";
}
/** 徽标 tone → 胶囊状态（v4 只认 low/mid/high/off 四档）。 */
function capToneOf(tone) {
  if (tone === "error") return "high";
  if (tone === "warn") return "mid";
  if (tone === "muted") return "off";
  return "ok";
}
/**
 * 当前渠道的余额与口径（折叠胶囊与面板当前渠道卡共用）。
 *
 * 数据取徽标自己的 `groups`（宿主 RPC `usage.badge` 折算好的按单位合计）：
 * 配额窗口（%）没有「一共多少」的语义，故返回 `null` 让调用方显示 `—`。
 */
function capsuleBalanceOf(view) {
  const groups = Array.isArray(view?.groups) ? view.groups : [];
  if (groups.some((group) => group.unit === QUOTA_UNIT)) return { value: null, unit: "pts", quota: true };
  let sum = 0;
  let any = false;
  let unit = "pts";
  for (const group of groups) {
    const total = Number(group?.total);
    if (!Number.isFinite(total)) continue;
    sum += total;
    any = true;
    if (group.unit === "token") unit = "tok";
  }
  return { value: any ? sum : null, unit, quota: false };
}

// plugin-src/client/usage-badge.js
var POPOVER_ANCHOR_STYLE = Object.freeze({
  position: "absolute",
  right: 0,
  bottom: "calc(100% + 8px)",
  maxHeight: "58vh",
  overflowY: "auto",
  zIndex: 40
});
var NARROW_BREAKPOINT_PX = 720;
function isNarrowViewport() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(`(max-width: ${NARROW_BREAKPOINT_PX}px)`).matches;
}
var NARROW_POPOVER_STYLE = Object.freeze({
  position: "fixed",
  left: 8,
  right: 8,
  top: "auto",
  bottom: "calc(env(safe-area-inset-bottom, 0px) + var(--dsh-composer-height, 152px))",
  width: "auto",
  maxWidth: "none",
  maxHeight: "max(120px, calc(100dvh - 160px))",
  overflowY: "auto",
  zIndex: 1200
});
var COMPOSER_HEIGHT_FALLBACK_PX = 152;
function readComposerHeightPx(anchor) {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return COMPOSER_HEIGHT_FALLBACK_PX;
  }
  let node = anchor;
  while (node !== null && node !== void 0) {
    const raw = window.getComputedStyle(node).getPropertyValue("--dsh-composer-height").trim();
    if (raw !== "") {
      const parsed = Number.parseFloat(raw);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    node = node.parentElement;
  }
  return COMPOSER_HEIGHT_FALLBACK_PX;
}
var BADGE_POLL_MS = 6e4;
var ACTIVE_PROVIDER_POLL_MS = 5e3;
var CLAIM_NOTICE_MS = 8e3;
var CLAIM_NOTICE_WARN_MS = 2e4;
// 自动签到开关点了之后的回执停留时长（用户 2026-12-04：不弹提示的话，
// 刚用的人点完不知道发生了什么）。取 6 秒：够读完一句，又不至于一直占着面板。
var AUTO_NOTICE_MS = 6e3;
/**
 * 面板**固定部分**的估算高度（头部 + 全池行 + 当前渠道卡 + 操作按钮 + 底注），
 * 单位 px，按 scale=1 量。只用来算面板整体的 max-height，**不切任何分区**。
 *
 * ⚠️ 与网页端 `lib/ui/zhishu.html` 的 `CAP_CHROME = 178` 同一口径（两处都要改）。
 */
var CAP_CHROME_EST = 178;
var CREDITS_COLLAPSED_LIMIT = 5;
var ROTATION_EXCLUDED = Object.freeze(["zcode", "loomy", "aggregate"]);
function supportsRotation(provider) {
  return typeof provider === "string" && provider.length > 0 && !ROTATION_EXCLUDED.includes(provider);
}
var ROTATION_REASON_TEXT = Object.freeze({
  "policy-blocked": "该账号被上游限制（异常行为）—— 需在面板「重置」后才能恢复",
  "rate-limited": "该账号在当前模型下被限流 —— 等解禁或换账号",
  "no-expiring": "该账号没有「临期窗口内」到期的积分，而「锁定永久积分」已开启 —— 只会消耗永久积分，故跳过"
});
var ROTATION_TIP_LABEL = "只改「从哪个账号开始轮换」，不改任何选号策略。\n\n例：7 个账号，选「账号 4」⇒ 按 4 → 5 → 6 → 7 → 1 → 2 → 3 轮换；不可用的账号会自动跳过。\n\n「默认」= 按渠道原有策略决定起点：余额分档的渠道会优先用在临期积分更多的账号。\n\n⚠️ 起点优先于积分档位 —— 若指定一个「只有永久积分」的账号，会从它开始，也就会先消耗永久积分。\n\n本设置只对当前会话生效，换会话回到「默认」。";
var ROTATION_TIP_SELECT = "选择从哪个账号开始轮换（仅当前会话生效）";
var RESOLVE_RETRY_DELAYS = [300, 700, 1500, 2e3];
function UsageBadge(props) {
  const resolveDirectory = props.resolveDirectory;
  const [directory, setDirectory] = React10.useState(null);
  /**
   * 「聚合 · 待发」小球调高度后的**一句话回执**（用户 2026-12-13 要求）。
   *
   * ⚠️ 放在**这里**而不是那颗小球自己的组件里：`UsageBadge` 是所有分支的共同父级，
   *    hook 位置恒定；小球组件在「有历史渠道」时根本不渲染，自建 state 会在
   *    切换分支时错位。
   * ⚠️ 2.6 秒后自动清掉：它是操作回执，不该长期占着输入区那一行。
   */
  const [capsuleNotice, setCapsuleNotice] = React10.useState("");
  const capsuleNoticeTimer = React10.useRef(null);
  const flashCapsuleNotice = React10.useCallback((text) => {
    setCapsuleNotice(typeof text === "string" ? text : "");
    if (capsuleNoticeTimer.current !== null) clearTimeout(capsuleNoticeTimer.current);
    capsuleNoticeTimer.current = setTimeout(() => {
      capsuleNoticeTimer.current = null;
      setCapsuleNotice("");
    }, 2600);
  }, []);
  React10.useEffect(() => () => {
    if (capsuleNoticeTimer.current !== null) clearTimeout(capsuleNoticeTimer.current);
  }, []);
  const resolvedRef = React10.useRef(false);
  const snapshotErrorRef = React10.useRef(false);
  React10.useEffect(() => {
    if (typeof resolveDirectory !== "function") return void 0;
    if (resolvedRef.current) return void 0;
    let alive = true;
    const timers = [];
    let attempt = 0;
    const tryResolve = () => {
      if (!alive || resolvedRef.current) return;
      let resolved = null;
      try {
        resolved = resolveDirectory();
      } catch {
        resolved = null;
      }
      if (!alive) return;
      if (resolved !== null && resolved !== void 0 && resolved.store !== void 0) {
        resolvedRef.current = true;
        const store = resolved.store;
        setDirectory(store);
        if (typeof resolved.load === "function") {
          Promise.resolve(resolved.load()).catch((error) => {
            console.warn("[jet-hub usage] 目录 load() 失败，徽标将不显示：", error);
          });
        }
        return;
      }
      attempt += 1;
      if (attempt >= RESOLVE_RETRY_DELAYS.length) {
        console.warn("[jet-hub usage] 目录解析最终失败，徽标不显示");
        return;
      }
      timers.push(setTimeout(tryResolve, RESOLVE_RETRY_DELAYS[attempt - 1]));
    };
    tryResolve();
    return () => {
      alive = false;
      for (const timer of timers) clearTimeout(timer);
    };
  }, [resolveDirectory]);
  const safe = (fn) => () => {
    try {
      return directory ? fn(directory) : void 0;
    } catch (error) {
      if (!snapshotErrorRef.current) {
        snapshotErrorRef.current = true;
        console.warn("[jet-hub usage] 读目录快照失败（store 上应有 getSnapshot）:", error);
      }
      return void 0;
    }
  };
  const state = React10.useSyncExternalStore(
    // ⚠️ 订阅要**真的转发 onChange**（用户切模型时徽标跟着更新）；
    // try/catch 只为把「订阅时才发现抛错」这一类也收进徽标内部。
    (onChange) => {
      if (!directory) return () => {
      };
      try {
        return directory.subscribe(onChange);
      } catch {
        return () => {
        };
      }
    },
    safe((d) => d.getSnapshot()),
    safe((d) => d.getSnapshot())
  );
  let provider = state?.current?.provider;
  const modelId = state?.current?.model;
  const readActiveProvider = props.readActiveProvider;
  const remembered = provider === AGGREGATE_PROVIDER_ID ? recallActiveTarget(modelId) : null;
  const [activeProvider, setActiveProvider] = React10.useState(remembered?.provider ?? null);
  /* 该渠道**正在用的真实模型**（2026-12-24 用户报障：胶囊头部只印出 `combo:1`）。
     语义是「上面渠道、下面它现在跑的那个模型」，**不是**链路名。 */
  const [activeModelName, setActiveModelName] = React10.useState(remembered?.model ?? null);
  const isAggregate = provider === AGGREGATE_PROVIDER_ID;
  React10.useEffect(() => {
    if (!isAggregate || typeof readActiveProvider !== "function") return void 0;
    let alive = true;
    let timer = null;
    const refresh = () => {
      Promise.resolve().then(() => readActiveProvider(modelId)).then((value) => {
        if (!alive) return;
        rememberActiveTarget(modelId, value);
        setActiveProvider(value?.provider ?? null);
        setActiveModelName(typeof value?.model === "string" && value.model !== "" ? value.model : null);
      }).catch(() => {
        /* 读取失败（宿主重连中）保留已有渠道，不清成 null 闪空 */
      });
    };
    refresh();
    timer = setInterval(refresh, ACTIVE_PROVIDER_POLL_MS);
    return () => {
      alive = false;
      if (timer !== null) clearInterval(timer);
    };
  }, [isAggregate, readActiveProvider, modelId]);
  if (isAggregate) {
    provider = resolveBadgeProvider(provider, activeProvider === null ? null : { provider: activeProvider });
  }
  if (isAggregate && provider === null) {
    /**
     * 占位胶囊「聚合 · 待发」：**点它就能调高度**（用户 2026-12-13 要求）。
     *
     * 用户原话：「我在这个手机它不会把输入框顶起来，但是在另一个手机它又会把它顶起来…
     * 可不可以把它弄成可调的，点击那个小球的时候就可以调那个小球的大小…
     * 我更倾向于直接在对话框那里点那个小球就可以调整大小了」。
     *
     * ⇒ 点一下在三档之间轮换（14 → 18 → 22 → 14…），存到后端 `capsule.dockH`
     *   （两个源共享，见 ui-settings 的注释），并**当场**生效 —— 用户会立刻看到
     *   输入区那一行是不是被顶起来，这正是他要调的。
     *
     * ⚠️ 只在**真的调到**之后才改：点一次就改，不做「先弹面板再选」——
     *    那样在窄屏上浮层本身就可能顶到输入区（同一个坑）。
     * ⚠️ 存失败（老宿主没有这个端点）时**回滚本地值**并提示：显示一个改了、
     *    实际没存的尺寸比不显示更糟。
     */
    /* ⚠️ Hook 只在**组件**里能用，这里必须把 prop 原样传下去、不能自己读一次
       （在 `UsageBadge` 本体里调 `useState` 会破坏两组件的 hook 顺序：
        有历史渠道时直接走 `UsageBadgeActive`，那颗球根本不渲染）。 */
    return React10.createElement(UsageBadgePendingDock, {
      key: "pending",
      readCapsule: props.readCapsule,
      writeCapsule: props.writeCapsule,
      setNotice: flashCapsuleNotice,
      notice: capsuleNotice
    });
  }
  if (typeof provider !== "string" || provider.length === 0) return null;
  // `modelId` 交给胶囊显示「渠道 · 当前模型」（v4 面板头部）：目录快照里的
  // `current.model` 就是当前选中的模型 id；拿不到时面板只显示渠道名。
  const modelIdOfState = state?.current?.model;
  if (provider === AUTO_PROVIDER_ID) {
    return React10.createElement(UsageBadgeActive, { ...props, provider, modelId: modelIdOfState, resolvedModelName: activeModelName, suppressRawModelId: isAggregate });
  }
  if (!supportsCreditBalance(provider)) return null;
  return React10.createElement(UsageBadgeActive, { ...props, provider, modelId: modelIdOfState, resolvedModelName: activeModelName, suppressRawModelId: isAggregate });
}
/**
 * 「聚合 · 待发」占位胶囊 —— 可点，点一下改一次高度（用户 2026-12-13 要求）。
 *
 * ## 为什么需要它
 *
 * 那颗小球的高度原先写死 18px。而输入区那一行的高度由**最高的子元素**决定，
 * 所以同一份 CSS 在有的机型（屏幕密度 / 系统字号缩放不同）正好不越界、看着正常，
 * 在另一台就把输入框顶上去一截。用户的原话：
 *
 * > 「它在这个手机是正常不会把那个输入框顶起来的，但是在另一个手机它又会把它顶起来…
 * >   可不可以把它弄成可调的，点击那个小球的时候就可以调那个小球的大小」
 *
 * ⇒ 写死一个值注定有一台不对，只能让它可调，并且**就地调**（他明说更想要这种方式）。
 *
 * ## 三档而不是滑块
 *
 * 手机上拖着调尺寸要按住 + 移动，容易误触到输入框；而这里要的只是「矮一点」。
 * 三档（14 / 18 / 22）点一下就换、当场可见，改完还能再点回去。
 *
 * ⚠️ `aria-live` 里报当前档位：没有浮层的交互必须让人知道「点了发生了啥」。
 */
/**
 * 占位小球的**字号档位**（7–10），越界夹回。
 *
 * ⚠️ 字段名仍叫 `dockH`（`capsule.dockH`）：它同时是唯一的持久化槽位，
 *    改名会让已经存过的值失效、用户那句「没变化」再复现一次。
 *    这里的注释与后端 `ui-settings` 的说明必须一起读 —— 那是权威口径。
 * ⚠️ 默认 **7**（最小档）：顶框是明确的故障，读不到配置时就该偏向不顶。
 */
function pendingScaleOf(capsule) {
  const n = Number(capsule !== null && capsule !== void 0 ? capsule.dockH : undefined);
  return Number.isFinite(n) ? Math.round(Math.min(10, Math.max(7, n))) : 7;
}
/** 点一下的下一档：7 → 8 → 9 → 10 → 7（循环，点回最大那档就能恢复原样）。 */
function pendingNextScaleOf(current) {
  const n = pendingScaleOf({ dockH: current });
  return n >= 10 ? 7 : n + 1;
}
function UsageBadgePendingDock(props) {
  const { readCapsule, writeCapsule, notice, setNotice } = props;
  /**
   * 回执文案由**外层 `UsageBadge`** 持有并往下传（它才有 hook 位）。
   * ⚠️ 内层不要再自建 state：`UsageBadge` 本体不是组件入口的稳定 hook 宿主
   *    （有历史渠道时它直接 return 另一个组件），两套 state 会打架、回执丢字。
   */
  const flash = (text) => {
    if (typeof setNotice === "function") setNotice(text);
  };
  /**
   * ## ⚠️⚠️ 只调**字号 + 内边距**，不调 `height`（2026-12-13 第二次报障后重做）
   *
   * 用户实测反馈：
   * > 「点它显示那个尺寸变化大，好像没多大变化呀。大小好像都没变…
   * >   应该把它弄得短一点，它就不会顶到左边的东西，导致输入框往上顶了。」
   *
   * 上一版调的是 `height`（14 / 18 / 22px），两个问题：
   * 1. **22px 更高而不是更小** —— 他说「原来只是小小一个扁小球，现在变成肥肥一个大球」，
   *    就是我给的档位里有比原来更大的；
   * 2. **高度根本不是顶框的成因**。真正把输入区顶上去的是**宽度**：这颗球在
   *    输入框左边那一列，它一宽就把左边挤出去，输入框被挤到下面一行。
   *    改高度在那里看不出任何变化 —— 他的原话「不管我怎么改变尺寸，大小都不变」。
   *
   * ⇒ 现在档位是**整体缩小**（字号 10→9→8→7，内边距 7→5→4→3，圆角与色点同步），
   *   并且**不给 height**：高度由内容撑开，缩字号自然就矮。只小不大，永远不会
   *   出现「比原来还肥」的那一档。
   */
  const STEPS = [10, 9, 8, 7];
  const styleOf = (fontPx) => ({
    fontSize: `${fontPx}px`,
    padding: `0 ${Math.max(3, fontPx - 3)}px`,
    gap: fontPx >= 9 ? "4px" : "3px"
  });
  const dotOf = (fontPx) => Math.max(3, Math.min(5, fontPx - 5));
  const [fontPx, setFontPx] = React10.useState(7);
  const [busy, setBusy] = React10.useState(false);
  React10.useEffect(() => {
    let alive = true;
    if (typeof readCapsule !== "function") return void 0;
    Promise.resolve().then(() => readCapsule()).then((capsule) => {
      if (alive) setFontPx(pendingScaleOf(capsule));
    }).catch(() => {
      /* 读不到就用最小档：**顶框是明确的故障**，默认偏向不顶。 */
    });
    return () => {
      alive = false;
    };
  }, [readCapsule]);
  const onClick = () => {
    if (busy) return;
    if (typeof writeCapsule !== "function") {
      flash("当前宿主不支持调这颗小球的大小");
      return;
    }
    const previous = fontPx;
    const next = pendingNextScaleOf(fontPx);
    // 先就地生效：用户要的是「立刻看出输入框还顶不顶」。
    setFontPx(next);
    setBusy(true);
    Promise.resolve().then(() => writeCapsule({ dockH: next })).then((saved) => {
      const applied = pendingScaleOf(saved);
      // 后端会归一化（夹到 7–10），以它回的值为准 —— 否则显示与落库会分叉。
      setFontPx(applied);
      flash(`缩到 ${applied} 号`);
    }).catch((error) => {
      setFontPx(previous);
      const msg = error !== null && error !== void 0 ? (error.message ?? error.msg ?? error.code) : undefined;
      flash(`没存上：${msg === void 0 || msg === "" ? "接口没响应" : msg}`);
    }).then(() => {
      setBusy(false);
    });
  };
  const title = `聚合（跨渠道）：还没发过请求，暂时不知道会走哪个渠道。发一条消息后，这里会显示实际用的渠道和积分。`
    + `\n\n点一下这颗小球可以把它再缩小一档（当前 ${fontPx} 号字，档位 10 / 9 / 8 / 7）。`
    + `\n它在输入框左边，**太宽**会把输入框挤到下一行 —— 缩到 7 号就不顶了。`;
  const pill = React10.createElement("span", {
    key: "pending",
    className: "dim-jh-badgePending",
    role: "button",
    tabIndex: 0,
    "aria-label": `聚合待发，当前 ${fontPx} 号字，点击缩小一档`,
    "aria-busy": busy,
    "data-busy": busy ? "1" : undefined,
    "data-scale": fontPx,
    style: styleOf(fontPx),
    title,
    onClick,
    onKeyDown: (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onClick();
      }
    }
  }, [
    React10.createElement("span", {
      key: "dot",
      className: "dim-jh-badgeDot",
      "data-tone": "muted",
      style: { width: `${dotOf(fontPx)}px`, height: `${dotOf(fontPx)}px` }
    }),
    /* ⚠️ 文案**必须短**（用户 2026-12-04：「把字弄少一点」）。
       原文「聚合 · 待首次请求」9 个字，窄屏上这行胶囊会挤到换行/顶高输入区；
       完整解释放在 `title` 里（鼠标悬停 / 长按可见），不占版面。 */
    React10.createElement("span", { key: "text" }, "聚合 · 待发"),
  ]);
  return React10.createElement(React10.Fragment, null, [
    pill,
    renderCapToast(notice, null)
  ]);
}
/**
 * 调尺寸的回执：浮动提示框（portal 到 body，fixed 定位）。
 *
 * 用户 2026-12-18 报障：同行回执被截断成「尺寸要在插件里调：…」。
 * 改成气泡提示后文字完整可见，也不占输入区那一行的宽度。
 * ⚠️ anchor 只用于读 `--dsh-composer-height` 把气泡抬到输入框上方；拿不到就用默认 152px。
 */
function renderCapToast(text, anchor) {
  if (typeof text !== "string" || text === "") return null;
  if (typeof document === "undefined" || document.body === null || document.body === void 0) return null;
  const composerHeight = readComposerHeightPx(anchor);
  const node = React10.createElement("div", {
    key: "capToast",
    className: "dim-jh-capToast",
    role: "status",
    style: { bottom: `calc(env(safe-area-inset-bottom, 0px) + ${composerHeight}px + 12px)` }
  }, text);
  return (0, import_react_dom.createPortal)(node, document.body, "jet-hub-cap-toast");
}
/**
 * 真胶囊（显示积分/余额那颗）的**字号档位**（7–11，= font-size px），越界夹回。
 *
 * ⚠️ 后端 `capsule.pillFz` 是唯一真相源；这里夹一遍只是防止渲染出界值。
 * ⚠️ 默认 **7**（最小档）：顶框是明确的故障，读不到配置时偏向不顶。
 *   用户 2026-12-18：「最小的好像跟原来那个一样…应该能往小的弄」⇒ 档位下探到 7。
 */
function capFzOf(capsule) {
  const n = Number(capsule !== null && capsule !== void 0 ? capsule.pillFz : undefined);
  return Number.isFinite(n) ? Math.round(Math.min(11, Math.max(7, n))) : 7;
}
/** 长按的下一档：7 → 8 → 9 → 10 → 11 → 7（循环；10 就是原来的大小）。 */
function capNextFzOf(current) {
  const n = capFzOf({ pillFz: current });
  return n >= 11 ? 7 : n + 1;
}
function UsageBadgeActive(props) {
  const { provider, providerLabel: providerLabel2, readBadge, writePreference, setAutoCheckin, dismissAutoCheckin, claimCredits, writeCapsule } = props;
  const { sessionId, readRotation, writeRotation } = props;
  // 胶囊 v4 新增：当前模型 id（面板头部「渠道 · 模型」）与全池读数（面板展开才拉）。
  const { modelId, readPool, resolvedModelName, suppressRawModelId } = props;
  const label = providerLabel2(provider);
  const [snapshot, setSnapshot] = React10.useState(null);
  const [failed, setFailed] = React10.useState(false);
  const [readError, setReadError] = React10.useState("");
  const [busy, setBusy] = React10.useState(false);
  const [open, setOpen] = React10.useState(false);
  const [preference, setPreference] = React10.useState(null);
  const [prefError, setPrefError] = React10.useState("");
  const [rotationState, setRotationState] = React10.useState(null);
  const [rotationError, setRotationError] = React10.useState("");
  const [rotationBusy, setRotationBusy] = React10.useState(false);
  const [autoError, setAutoError] = React10.useState("");
  // 自动签到开关的**成功回执**（与 `autoError` 分开：一个是红字报错、一个是绿字确认）。
  const [autoNotice, setAutoNotice] = React10.useState(null);
  const [claiming, setClaiming] = React10.useState(null);
  const [claimProgress, setClaimProgress] = React10.useState(null);
  const [claimNotice, setClaimNotice] = React10.useState(null);
  const [creditsExpanded, setCreditsExpanded] = React10.useState(false);
  // ── v4 胶囊：全池读数（展开面板才拉；缓存优先，点「刷新」才真拉）──
  const [pool, setPool] = React10.useState(null);
  const [poolBusy, setPoolBusy] = React10.useState(false);
  const [poolError, setPoolError] = React10.useState("");
  const [poolNotice, setPoolNotice] = React10.useState("");
  /**
   * 真胶囊的**尺寸档**（`capsule.pillFz`）与它的操作回执（2026-12-17）。
   *
   * ⚠️ 初值是 `null` 而不是 `capFzOf(null)`：读配置要等 `value` / `pool` 回来，
   *    先把默认值写进 state 会让「后端存的是 11」在首帧闪一下 9。
   *    渲染时 `capFz` 用 `capFzOf(...)` 现算，state 只承载用户刚点的结果。
   */
  const [capFzState, setCapFz] = React10.useState(null);
  const [capBusy, setCapBusy] = React10.useState(false);
  const [capNotice, setCapNotice] = React10.useState("");
  const capNoticeTimer = React10.useRef(null);
  const flashCapNotice = React10.useCallback((text) => {
    setCapNotice(typeof text === "string" ? text : "");
    if (capNoticeTimer.current !== null) clearTimeout(capNoticeTimer.current);
    capNoticeTimer.current = setTimeout(() => {
      capNoticeTimer.current = null;
      setCapNotice("");
    }, 2600);
  }, []);
  React10.useEffect(() => () => {
    if (capNoticeTimer.current !== null) clearTimeout(capNoticeTimer.current);
  }, []);
  const root = React10.useRef(null);
  const popRef = React10.useRef(null);
  const read = React10.useRef(() => {});
  const lastIsActiveRef = React10.useRef(false);
  const openRef = React10.useRef(open);
  openRef.current = open;
  const claimInFlightRef = React10.useRef(false);
  React10.useEffect(() => {
    ensureJetHubStyles();
    if (!open) return;
    const element = popRef.current;
    if (element === null) return;
    const position = window.getComputedStyle(element).position;
    if (position !== "absolute" && position !== "fixed") {
      console.warn(`[jet-hub] 浮层定位异常（position=${position}）：会撑高输入区（检查 POPOVER_ANCHOR_STYLE / NARROW_POPOVER_STYLE 是否被改坏）`);
    }
  }, [open]);
  React10.useEffect(() => {
    setSnapshot(null);
    setFailed(false);
    setClaimNotice(null);
    setPrefError("");
    setAutoError("");
    setCreditsExpanded(false);
    setRotationState(null);
    setRotationError("");
    void loadRotation();
  }, [provider]);
  React10.useEffect(() => {
    let alive = true;
    let inFlight = false;
    const load = async (options = {}) => {
      if (inFlight) return;
      const force = options.force === true;
      if (options.poll === true && typeof document !== "undefined" && document.visibilityState === "hidden") return;
      inFlight = true;
      if (force) setBusy(true);
      try {
        const value2 = await readBadge(provider, force ? { force: true } : {});
        if (!alive) return;
        if (value2?.provider !== void 0 && value2.provider !== provider) return;
        lastIsActiveRef.current = value2?.isActiveProvider === true;
        setSnapshot({ value: value2, at: Date.now() });
        setFailed(false);
        setReadError("");
      } catch (error) {
        if (alive) {
          setFailed(true);
          setReadError(describeBadgeError(error));
        }
      } finally {
        inFlight = false;
        if (alive && force) setBusy(false);
      }
    };
    read.current = () => {
      void load({ force: true });
    };
    void load();
    /* 当前渠道（胶囊正在显示的渠道）高频自适应轮询（2026-12-26 用户要求再提频）：
       · 面板展开着：每 10 秒一次；
       · 面板收起（只看折叠胶囊数字）：每 12 秒一次（后端活跃 TTL 降到 10s，配套穿透底层 20 分钟共享缓存）。
       非当前/非活跃渠道保持原 60 秒一次不变，不给不用的渠道添上游压力。 */
    let timer = null;
    const scheduleNext = () => {
      if (!alive) return;
      const isActive = lastIsActiveRef.current === true;
      const intervalMs = isActive
        ? (openRef.current === true ? 10_000 : 12_000)
        : BADGE_POLL_MS;
      timer = setTimeout(() => {
        void load({ poll: true }).then(scheduleNext, scheduleNext);
      }, intervalMs);
    };
    scheduleNext();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load({ poll: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      read.current = () => {
      };
      if (timer !== null) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [provider, readBadge]);
  /**
   * 全池读数：**展开面板时才拉**（v4 §5.2）。
   *
   * ⚠️ 默认走宿主缓存（`usage.pool` 不带 force = 纯内存读，零上游请求）；
   * 用户在面板里点「刷新」才带 force（那时才逐渠道真拉）。
   */
  const poolAskedRef = React10.useRef({ provider: "", at: 0 });
  React10.useEffect(() => {
    if (!open) return void 0;
    if (typeof readPool !== "function") {
      setPoolError("宿主未提供全池读数接口（插件版本不匹配）");
      return void 0;
    }
    /**
     * ⚠️ 20 秒内同一渠道不重复拉：`readPool` 这个 prop 的身份由宿主槽位决定，
     * 若宿主每帧重建 inject 对象，依赖数组里的它就会让 effect 反复触发 ——
     * 「effect 置状态 → 重渲染 → 再触发」正是渲染死循环的经典形态。
     * 这道闸门让循环不可能发生，同时不影响「每次展开都读一次」的语义。
     */
    const asked = poolAskedRef.current;
    if (asked.provider === provider && Date.now() - asked.at < 20e3) return void 0;
    poolAskedRef.current = { provider, at: Date.now() };
    let alive = true;
    setPoolBusy(true);
    setPoolError("");
    Promise.resolve().then(() => readPool({})).then((next) => {
      if (!alive) return;
      setPool(Array.isArray(next?.channels) ? next : null);
    }).catch((error) => {
      if (alive) setPoolError(describeBadgeError(error, "全池读数失败"));
    }).finally(() => {
      if (alive) setPoolBusy(false);
    });
    return () => {
      alive = false;
    };
  }, [open, provider, readPool]);
  /**
   * 面板里的「刷新」：全池真拉 + 当前渠道徽标真拉。
   *
   * ⚠️ 两条都走宿主既有实现（`usage.pool` force / `usage.badge` force），
   * 这里绝不自己算余额。全部渠道串行到 3 路并发 + 25s 预算，拉不完的渠道
   * 保留缓存值并把数量说出来 —— 不谎报「全部已刷新」。
   */
  const refreshAll = async () => {
    setPoolNotice("");
    setPoolError("");
    if (typeof readPool === "function") {
      setPoolBusy(true);
      try {
        /* 只让全池接口真拉「当前渠道」（currentOnly），不再对全池 20+ 渠道两轮真拉干等 50 秒；
           列表其它行保留缓存读数一并回来。 */
        const next = await readPool({ force: true, currentOnly: true, provider });
        if (Array.isArray(next?.channels)) setPool(next);
        setPoolNotice("已刷新当前渠道");
      } catch (error) {
        setPoolError(describeBadgeError(error, "刷新失败"));
      } finally {
        setPoolBusy(false);
      }
    }
    // 刷新后必须重读徽标（折叠态数字与面板顶部大字的同源数据），保证折叠态同步变
    read.current();
  };
  React10.useEffect(() => {
    if (!open) return void 0;
    const onDown = (event) => {
      if (!(event.target instanceof Node)) return;
      const insideRoot = root.current !== null && root.current.contains(event.target);
      const insidePop = popRef.current !== null && popRef.current.contains(event.target);
      if (!insideRoot && !insidePop) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  React10.useEffect(() => {
    if (claimNotice === null) return void 0;
    const ms = claimNotice.tone === "warn" ? CLAIM_NOTICE_WARN_MS : CLAIM_NOTICE_MS;
    const timer = setTimeout(() => setClaimNotice(null), ms);
    return () => clearTimeout(timer);
  }, [claimNotice]);
  // 自动签到回执自动消失（与上面的 `claimNotice` 同一套写法）。
  React10.useEffect(() => {
    if (autoNotice === null) return void 0;
    const timer = setTimeout(() => setAutoNotice(null), AUTO_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [autoNotice]);
  const value = snapshot?.value;
  /* 配置回来时把本地档对齐（否则存的是 11、本地还停在点过的 9，两边分叉）。
     ⚠️ 必须放在 `value` 之后：它依赖 `value.capsule`。 */
  React10.useEffect(() => {
    const raw = pool?.capsule ?? value?.capsule;
    if (raw === null || raw === void 0 || typeof raw !== "object") return;
    setCapFz(capFzOf(raw));
  }, [pool?.capsule, value?.capsule]);
  const effectivePreference = preference ?? value?.preference ?? "auto";
  const badgeName = autoBadgeName({
    fallback: label,
    autoActual: value?.autoActual,
    price: value?.autoPrice,
    expiryAt: value?.autoExpiryAt,
    providerLabel: providerLabel2
  });
  const view = badgeView({
    providerLabel: badgeName,
    preference: effectivePreference,
    subscription: value?.subscription,
    accounts: value?.accounts ?? [],
    loading: snapshot === null && !failed,
    failed: failed && snapshot === null
  });
  const auto = value?.autoCheckin;
  /* 自动签到开关的文案（回执 / 悬停标题共用一份）。
     ⚠️ 时刻取自 `auto.times`（后端下发的两个时段），读不到就说「设定时刻」——
        不在这里编一个 09:00 / 21:00，那会在用户改过时段后说错。 */
  const autoTimesText = () => (Array.isArray(auto?.times) && auto.times.length > 0
    ? auto.times.join(" / ")
    : "设定时刻");
  const autoNoticeFor = (enabled) => (enabled
    ? { tone: "ok", text: `已开启自动签到：每天 ${autoTimesText()} 自动为全部渠道签到` }
    : { tone: "ok", text: "已关闭自动签到：以后不再自动签到，手动「一键领取」仍可用" });
  const onToggleAutoCheckin = async () => {
    if (auto === void 0) {
      // 禁用态也要给回执：否则用户点了没反应，以为按钮坏了。
      setAutoNotice({ tone: "warn", text: "状态还在读取，等一秒再点" });
      return;
    }
    const next = auto.enabled !== true;
    setAutoError("");
    /* 点下就先给一条「正在保存」，等真实结果回来再换成结果 ——
       用户 2026-12-04：「点下它弹出个提示，不然刚用的人点了也不知道干啥」。 */
    setAutoNotice({ tone: "warn", text: next ? "正在开启自动签到…" : "正在关闭自动签到…" });
    try {
      await setAutoCheckin(next);
      setAutoNotice(autoNoticeFor(next));
      read.current();
      if (next) setTimeout(() => read.current(), 12e3);
    } catch (error) {
      setAutoNotice(null);
      setAutoError(describeBadgeError(error, "自动签到开关保存失败"));
    }
  };
  const onDismissAuto = async () => {
    setAutoError("");
    try {
      await dismissAutoCheckin();
      setAutoNotice({ tone: "ok", text: "已关闭这行签到状态文字（下一轮自动签到后会再出现）" });
      read.current();
    } catch (error) {
      setAutoError(describeBadgeError(error, "关闭自动签到状态失败"));
    }
  };
  const autoTitle = (() => {
    const what = "自动签到开关";
    const slots = Array.isArray(auto?.times) && auto.times.length === 2 ? auto.times.join(" / ") : "设定时刻";
    if (auto === void 0) return `${what}：状态读取中…`;
    if (auto.enabled !== true) {
      return `${what}（当前：关闭）—— 点击开启后，每天 ${slots} 会自动为全部渠道签到`;
    }
    if (auto.running === true) return `${what}（当前：开启，正在执行）—— 串行遍历有账号的渠道，请稍候`;
    const last = auto.lastResult === "" ? "" : `；上次：${auto.lastResult}`;
    if (auto.ranToday === true) return `${what}（当前：开启，今天已跑过；每天 ${slots}）${last} —— 点击关闭`;
    return `${what}（当前：开启，今天尚未执行）—— 每天 ${slots} 自动签到${last}；点击关闭`;
  })();
  const autoState = auto === void 0 || auto.enabled !== true ? "off" : auto.ranToday === true ? "done" : "on";
  const withAutoSuffix = (label2) => auto?.enabled === true ? `${label2}（自动）` : label2;
  const onPickPreference = async (next) => {
    setPreference(next);
    setPrefError("");
    try {
      await writePreference(next);
    } catch (error) {
      setPreference(null);
      setPrefError(describeBadgeError(error, "偏好保存失败"));
    }
  };
  const onClaim = async () => {
    if (claimInFlightRef.current) {
      setClaimNotice({
        tone: "warn",
        text: "上一次签到仍在进行中，请等它结束。",
        notes: []
      });
      return;
    }
    claimInFlightRef.current = true;
    setClaiming("current");
    setClaimNotice(null);
    try {
      const result = await claimCredits(provider);
      setClaimNotice(summarizeClaim(result));
      read.current();
    } catch (error) {
      setClaimNotice({ tone: "warn", text: error?.message || "签到失败", notes: [] });
    } finally {
      claimInFlightRef.current = false;
      setClaiming(null);
    }
  };
  const onClaimAll = async () => {
    if (claimInFlightRef.current) {
      setClaimNotice({
        tone: "warn",
        text: "上一次签到仍在进行中，请等它结束。",
        notes: []
      });
      return;
    }
    claimInFlightRef.current = true;
    try {
      const providers = checkinProviders();
      setClaiming("all");
      setClaimNotice(null);
      setClaimProgress({ done: 0, total: providers.length });
      const parts = [];
      const notes = [];
      const totalByUnit = { token: 0, credit: 0 };
      let failed2 = 0;
      for (let index = 0; index < providers.length; index += 1) {
        const id = providers[index];
        try {
          const result = await claimCredits(id);
          const summary = result?.summary || {};
          const bits = [];
          if (summary.claimed > 0) {
            const byUnit = summary.totalByUnit || { credit: summary.totalCredit, token: 0 };
            totalByUnit.credit += Number(byUnit.credit) || 0;
            totalByUnit.token += Number(byUnit.token) || 0;
            const amount = formatClaimGains(byUnit);
            if (amount !== null) bits.push(amount);
            else {
              bits.push(`${summary.claimed} 个签到成功`);
            }
          }
          if (summary.alreadyClaimed > 0) bits.push(`${summary.alreadyClaimed} 个今日已领`);
          if (summary.inactive > 0) bits.push(`${summary.inactive} 个暂无活动`);
          if (summary.failed > 0) {
            failed2 += summary.failed;
            const reason = (result?.results || []).map((item) => item?.outcome?.message).find((message) => typeof message === "string" && message.length > 0);
            bits.push(`${summary.failed} 个失败${reason ? `（${reason}）` : ""}`);
          }
          parts.push(`${providerLabel2(id)} ${bits.length > 0 ? bits.join("，") : "无账号"}`);
          for (const item of result?.results || []) {
            const outcome = item?.outcome || {};
            if (outcome.actionRequired !== true) continue;
            const message = outcome.message;
            if (typeof message !== "string" || message.length === 0) continue;
            if (!notes.includes(message)) notes.push(message);
          }
        } catch (error) {
          failed2 += 1;
          parts.push(`${providerLabel2(id)} 失败（${error?.message || "未知原因"}）`);
        }
        setClaimProgress({ done: index + 1, total: providers.length });
      }
      const totalAmount = formatClaimGains(totalByUnit);
      setClaimNotice({
        tone: failed2 > 0 || notes.length > 0 ? "warn" : "ok",
        text: parts.length > 0 ? `全部渠道：${parts.join("；")}${totalAmount === null ? "" : `（共 ${totalAmount}）`}` : "全部渠道：没有可领取的渠道",
        notes
      });
    } finally {
      claimInFlightRef.current = false;
      setClaimProgress(null);
      setClaiming(null);
    }
    read.current();
  };
  /**
   * 展开面板尺寸（后端 `ui-settings.json` 的 `capsule`，由 `usage.badge` 下发）。
   *
   * ⚠️ 这是「在插件里调尺寸、胶囊却不变」的修复点：配置存在**后端**，
   * 网页端（网关 8326）与聊天界面（Web Client）两个源共享同一份；
   * 以前只写 localStorage，跨源取不到，所以看着像没生效。
   */
  const capSize = (() => {
    const def = { scale: 1, width: 292, maxvw: 86, bodyH: 96 };
    // pool 那份是实时读的（usage.pool 每次都读后端），badge 那份可能被 120s 缓存。
    // 刚改完尺寸就打开胶囊时要用 pool 那份，否则显示旧值（用户 2026-11-22 报障）。
    const raw = pool?.capsule ?? value?.capsule;
    const cfg = raw !== null && raw !== void 0 && typeof raw === "object" ? { ...def, ...raw } : def;
    const num = (v, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };
    const scale = Math.min(1.25, Math.max(0.8, num(cfg.scale, 1)));
    const bodyH = Math.round(Math.min(200, Math.max(56, num(cfg.bodyH, 96))));
    return {
      // 宽度与高度一起按 scale 缩放（面板整体感觉上的大小）；字号不跟着缩，
      // 因为那会把 9px 的小字压到读不清。
      width: Math.round(num(cfg.width, 292) * scale),
      maxvw: Math.min(96, Math.max(60, num(cfg.maxvw, 86))),
      bodyH: Math.max(56, Math.round(bodyH * scale)),
    };
  })();
  // ── 折叠态（v4）：状态色点 + 该渠道余额 + 单位标，只占 40–52px ──
  //
  // ⚠️ 高度**不再写死 22px**（2026-12-17，用户报「这颗显示积分的也挺大，
  //    在另个手机也把输入框顶上去了」）：由内容撑开，档位走 `capsule.pillFz`。
  const capFz = capFzOf(pool?.capsule ?? value?.capsule);
  /**
   * 当前生效的字号：用户刚点过的档（`capFzState`）优先，否则用后端配置。
   * ⚠️ 命名区分 `capFz`（配置算出来的）与 state（本地即时反馈），否则读代码的人
   *    会以为重复定义 —— 这里的 state 在 `UsageBadgeActive` 顶部叫 `capFzState`。
   */
  const capFzNow = capFzState === null ? capFz : capFzState;
  const capTone = failed && snapshot === null ? "off" : capToneOf(view.tone);
  const capBalance = capsuleBalanceOf(view);
  const capLoading = snapshot === null && !failed;
  const capText = capLoading ? "…" : fmtCap(capBalance.value, capBalance.unit);
  const capUnit = capLoading || capBalance.value === null ? "" : capUnitTag(capBalance.unit);
  const capTitle = [view.text, view.incompleteNote, view.failureReason].filter((part) => part !== "").join("\n")
    + `\n\n点一下打开面板；长按换尺寸（当前 ${capFzNow} 号字，档位 7–11：越小越不顶输入框，10 号是原来的大小）。`
    + `\n它在输入框旁边，太宽会把输入框挤到下一行 —— 9 号就不顶了。`
    + `\n（展开面板的尺寸在插件设置页调。）`;
  const capAria = `${label} 余额：${capText}${capUnit === "" ? "" : capUnit}${view.incompleteNote === "" ? "" : `（${view.incompleteNote}）`}，当前 ${capFzNow} 号字，点击打开面板，长按换尺寸`;
  /**
   * 点胶囊**展开面板**，**长按**（手机上）/ 右键（桌面）才换尺寸档（用户 2026-12-17 更正）。
   *
   * ⚠️ 上一版反了（点一下换档、长按开面板），用户明确说「应该把它调成长按选择
   *    才是可以调大小的，点击就展开面板，这样更符合我们人类一点」。
   *    点击是主操作（看余额），必须保持原样；调大小是低频操作，放在长按。
   * ⚠️ 长按触发后随后的 click 不能再展开面板（否则一次长按 = 换档 + 又开面板）。
   * ⚠️ 与占位小球一致的三条纪律：先本地生效（`setCapFz`）、再落库
   *    （`writeCapsule({ pillFz })`）、失败**回滚**并给回执。
   */
  const longPress = React10.useRef({ timer: null, fired: false });
  React10.useEffect(() => () => {
    if (longPress.current.timer !== null) clearTimeout(longPress.current.timer);
  }, []);
  const clearLongPress = () => {
    if (longPress.current.timer !== null) {
      clearTimeout(longPress.current.timer);
      longPress.current.timer = null;
    }
  };
  const cycleSize = () => {
    if (capBusy) return;
    if (typeof writeCapsule !== "function") {
      flashCapNotice(`尺寸要在插件里调：当前 ${capFzNow} 号`);
      return;
    }
    const previous = capFzNow;
    const next = capNextFzOf(capFzNow);
    setCapFz(next);
    setCapBusy(true);
    Promise.resolve().then(() => writeCapsule({ pillFz: next })).then((saved) => {
      const applied = capFzOf(saved);
      setCapFz(applied);
      flashCapNotice(`胶囊 ${applied} 号`);
    }).catch((error) => {
      setCapFz(previous);
      const msg = error !== null && error !== void 0 ? (error.message ?? error.msg ?? error.code) : undefined;
      flashCapNotice(`没存上：${msg === void 0 || msg === "" ? "接口没响应" : msg}`);
    }).then(() => {
      setCapBusy(false);
    });
  };
  const fireLongPress = () => {
    clearLongPress();
    longPress.current.fired = true;
    cycleSize();
  };
  /**
   * 长按换尺寸。只用 pointerdown 计时 500ms —— 手机 WebView 上 onContextMenu 时灵时不灵，
   * 且桌面右键也走 pointerdown（右键同样算按下）。
   */
  const onPointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0 && event.button !== 2) return;
    clearLongPress();
    longPress.current.fired = false;
    longPress.current.timer = setTimeout(fireLongPress, 500);
  };
  const onClick = () => {
    if (longPress.current.fired) {
      longPress.current.fired = false;
      return;
    }
    setOpen((was) => !was);
  };
  const pill = React10.createElement("button", {
    key: "btn",
    type: "button",
    className: "dim-jh-cap",
    "data-tone": capTone,
    "data-fz": capFzNow,
    "aria-expanded": open,
    "aria-label": capAria,
    "aria-busy": capBusy,
    "data-busy": capBusy ? "1" : undefined,
    title: capTitle,
    style: { fontSize: `${capFzNow}px` },
    onClick,
    onPointerDown,
    onPointerUp: clearLongPress,
    onPointerLeave: clearLongPress,
    onPointerCancel: clearLongPress,
    onContextMenu: (event) => {
      event.preventDefault();
      if (!longPress.current.fired) fireLongPress();
    },
    onKeyDown: (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onClick();
      }
    }
  }, [
    React10.createElement("span", { key: "dot", className: "dim-jh-capDot" }),
    React10.createElement("span", {
      key: "val",
      className: "dim-jh-capVal",
      "data-unit": capBalance.unit
    }, capText),
    // 空单位标（余额渠道自带 ¥）不渲染：留个空 span 会白吃一个 4px 的 gap
    capUnit === "" ? null : React10.createElement("span", { key: "unit", className: "dim-jh-capUnit" }, capUnit),
    // 「这个数字不完整」的标记：单独成 span 且排在数字之后，被省略号吃掉就等于没标
    view.incompleteNote === "" ? null : React10.createElement("span", {
      key: "warn",
      className: "dim-jh-capUnit",
      title: view.incompleteNote,
      "aria-hidden": "true"
    }, "⚠")
  ]);
  return React10.createElement("div", { className: "dim-jh-badge", ref: root }, [
    pill,
    renderCapToast(capNotice, root.current),
    open ? renderPopover() : null
  ]);
  /**
   * v4 展开面板：头部 → 全池 → 当前渠道 → 账号明细 → 其他渠道 → 刷新 / 签到。
   *
   * ⚠️ 顺序照 v4 §3（先看全池总量，再看当前渠道，最后才是其他渠道），
   * 账号明细是用户 2026-11-22 明确要求保留的（订阅窗口被明确去掉）。
   */
  function renderPopover() {
    /* 优先显示**上游真实读数写入时刻**（value.generatedAt），而不是前端收到响应的时刻：
       吃缓存时显示旧缓存的真实时刻 + 「· 缓存」，真回源时才变成当前时刻（无「缓存」标），
       不再出现「显示刚刚更新、其实是两分钟前旧值」的假象。 */
    const dataAt = typeof value?.generatedAt === "number" && Number.isFinite(value.generatedAt)
      ? value.generatedAt
      : snapshot?.at;
    const stamp = snapshot === null || dataAt === void 0 ? "" : formatUpdatedAt(dataAt);
    const rows = Array.isArray(pool?.channels) ? pool.channels : [];
    const currentRow = rows.find((row) => row.id === provider);
    const children = [
      React10.createElement("div", { key: "head", className: "dim-jh-capHead" }, [
        React10.createElement("span", { key: "dot", className: "dim-jh-capDot" }),
        React10.createElement("div", { key: "main", className: "dim-jh-capHeadMain" }, [
          React10.createElement("b", { key: "t", className: "dim-jh-capTitle" }, label),
          /* ⚠️ 模型名**单独一行**，不再拼在渠道名后面（用户 2026-12-06 报障：
             「渠道名左边会显示模型名……显示不全被截断」）。
             原先它和渠道名挤在同一个 `.dim-jh-capTitle` 里，而那个类带
             `white-space:nowrap` + `text-overflow:ellipsis` ⇒ 名字一长就整个被
             省略号吃掉。模型名是用户判断「现在跑的是哪个模型」的唯一依据，
             被截断等于看不见。这里允许**换行 + 撑高**，宁可面板高一点。 */
          /* ⚠️ **优先显示链路名，其次才是模型 id**（2026-12-23 用户报障：
             「使用链路时胶囊面板不能正常显示正在使用的渠道模型了，只显示 combo:1」）。
             聚合模型的 id 是 `combo:xxx` 这种内部标识，对用户没有意义；
             有链路名就印名字，没有（链路已删 / 老宿主不返回）才退回 id。 */
          typeof (resolvedModelName ?? (suppressRawModelId === true ? null : modelId)) === "string"
            && (resolvedModelName ?? (suppressRawModelId === true ? null : modelId)) !== ""
            ? React10.createElement("span", { key: "m", className: "dim-jh-capModel" },
              resolvedModelName ?? (suppressRawModelId === true ? null : modelId))
            : null,
          React10.createElement("small", { key: "s", className: "dim-jh-capSub" },
            snapshot === null
              ? "读取中…"
              : `${stamp === "" ? "已读取" : stamp}${value?.cached === true ? " · 缓存" : ""}`)
        ]),
        capTone === "high" ? React10.createElement("span", { key: "tag", className: "dim-jh-capTag" }, "快用完") : null,
        // 自动签到开关（用户 2026-11-22 要求放上）：沿用徽标那套状态机，
        // 只换成深色卡片下的配色。
        // ⚠️ 状态没读到时**不再用原生 `disabled`**（用户 2026-12-04：「点了也不知道干啥」）：
        //    禁用态按钮根本不派发 click ⇒ 用户点半天零反应，以为坏了。
        //    改成 `aria-disabled` + 处理器里给回执「状态还在读取」。
        React10.createElement("button", {
          key: "auto",
          type: "button",
          className: "dim-jh-capAuto",
          "data-state": autoState,
          "data-running": auto?.running === true,
          "aria-pressed": auto?.enabled === true,
          "aria-disabled": auto === void 0,
          title: autoTitle,
          "aria-label": autoTitle,
          onClick: () => {
            void onToggleAutoCheckin();
          }
        }, auto?.running === true ? "…" : React10.createElement("span", { className: "dim-jh-capAutoDot" }))
      ]),
      autoError === "" ? null : React10.createElement("div", {
        key: "autoErr",
        className: "dim-jh-capAutoErr",
        role: "alert"
      }, autoError),
      /* 自动签到开关的回执（用户 2026-12-04：点完要能看到发生了什么）。
         放在开关正下方，语气色由 `data-tone` 定：ok = 绿（已开启/已关闭），
         warn = 灰黄（正在保存 / 状态还没读到）。 */
      autoNotice === null ? null : React10.createElement("div", {
        key: "autoNote",
        className: "dim-jh-capAutoNote",
        "data-tone": autoNotice.tone,
        role: "status"
      }, autoNotice.text),
      pool === null ? null : renderCapTotal(),
      renderCapCurrent(currentRow),
      renderCredits(),
      rows.length === 0 ? null : renderCapOthers(rows, currentRow),
      renderCapActions(),
      renderClaim(),
      renderFoot(),
      React10.createElement("div", { key: "hint", className: "dim-jh-capFoot" }, "点胶囊 / 点面板外 收起")
    ];
    if (snapshot === null) {
      children.splice(1, 0, React10.createElement("div", {
        key: "placeholder",
        className: failed ? "dim-jh-badgeFail" : "dim-jh-badgeNote",
        role: failed ? "alert" : void 0
      }, failed
        ? (readError === "" ? "用量不可用，可点「刷新」重试" : `${readError}（可点「刷新」重试）`)
        : "正在读取用量…（首次要逐账号查询，可能要几秒）"));
    }
    return wrapPopover(children);
  }
  /**
   * 全池那一行：**按池子里实际存在的口径出现**（v4 §2.2），顺序固定
   * 积分 → 余额 → Token。Token 与余额**不计入**积分合计。
   */
  function renderCapTotal() {
    const list = Array.isArray(pool.channels) ? pool.channels : [];
    const has = (unit) => list.some((row) => row.off !== true && row.unit === unit);
    const nodes = [React10.createElement("span", { key: "l" }, "全池")];
    if (has("pts")) {
      nodes.push(React10.createElement("b", { key: "pts", "data-u": "pts" }, fmtCap(pool.total, "pts")));
      nodes.push(React10.createElement("em", { key: "ptsl" }, "积分"));
    }
    if (has("money")) {
      nodes.push(React10.createElement("b", { key: "money", "data-u": "money" }, fmtCap(pool.totalMoney, "money")));
      nodes.push(React10.createElement("em", { key: "moneyl" }, "余额"));
    }
    if (has("tok")) {
      nodes.push(React10.createElement("b", { key: "tok", "data-u": "tok" }, fmtCap(pool.totalTokens, "tok")));
      nodes.push(React10.createElement("em", { key: "tokl" }, "Token"));
    }
    nodes.push(React10.createElement("i", { key: "n" },
      poolBusy ? "刷新中…" : `${pool.liveChannels} 个渠道`));
    return React10.createElement("div", { key: "total", className: "dim-jh-capTotal" }, nodes);
  }
  /** 当前渠道卡：余额大字 + 进度条（有额度才画）+ 今日已领 / 今日用量。 */
  function renderCapCurrent(row) {
    const unit = capBalance.unit;
    const quota = row !== null && row !== void 0 && typeof row.quota === "number" && row.quota > 0 ? row.quota : null;
    const pct = quota === null || capBalance.value === null
      ? null
      : Math.max(4, Math.min(100, Math.round(capBalance.value / quota * 100)));
    const claimText = row === void 0
      ? "今日已领 —"
      : `今日已领 ${row.todayClaim > 0 ? `${fmtCap(row.todayClaim, "pts")} 分` : "—"}`;
    const useText = row === void 0
      ? "今日用量 —"
      : `今日用量 ${fmtCap(row.todayTokens, "tok")} Token`;
    return React10.createElement("div", { key: "cur", className: "dim-jh-capCur" }, [
      React10.createElement("div", { key: "row", className: "dim-jh-capCurRow" }, [
        React10.createElement("b", { key: "b" }, capLoading ? "…" : fmtCap(capBalance.value, unit)),
        React10.createElement("span", { key: "s" }, `剩余${capUnitName(unit)}${quota === null ? "" : ` / 额度 ${fmtCap(quota, unit)}`}`)
      ]),
      pct === null ? null : React10.createElement("div", { key: "bar", className: "dim-jh-capBar" },
        React10.createElement("i", { style: { width: `${pct}%` } })),
      React10.createElement("div", { key: "meta", className: "dim-jh-capMeta" }, [
        React10.createElement("span", { key: "c" }, claimText),
        React10.createElement("span", { key: "u" }, useText)
      ])
    ]);
  }
  /** 其他渠道余额：按余额倒序，当前渠道蓝点高亮，停用置灰显示 —。 */
  function renderCapOthers(rows, currentRow) {
    /**
     * 「其他渠道余额」只列**能用的**渠道（用户 2026-11-22）：
     * 过滤掉 ① 没账号（accounts=0）② 没登录（凭据不可用，loggedIn=false）
     * ③ 冻结禁用（off=true）。当前渠道不在这里显示 —— 它有独立的「当前渠道卡」。
     * ⚠️ 这只是**列表过滤**：全池总量（renderCapTotal）口径不变，仍由后端按
     *    「未停用」汇总，不能跟着这里过滤。
     * ⚠️ `loggedIn` 缺省（老宿主没这个字段）时按 true 处理，避免误把全部渠道藏掉。
     */
    const usable = rows.filter((row) => {
      if (row.off === true) return false;
      if (row.accounts === 0) return false;
      if (row.loggedIn === false) return false;
      return true;
    });
    const ordered = usable.slice().sort((a, b) => (Number(b.balance) || 0) - (Number(a.balance) || 0));
    if (ordered.length === 0) return null;
    return React10.createElement("div", { key: "others" }, [
      React10.createElement("div", { key: "sec", className: "dim-jh-capSec" }, [
        React10.createElement("b", { key: "t" }, "其他渠道余额"),
        React10.createElement("span", { key: "n" }, `共 ${ordered.length} 个渠道`)
      ]),
      React10.createElement("div", { key: "list", className: "dim-jh-capList" }, ordered.map((row) => React10.createElement("div", {
        key: row.id,
        className: "dim-jh-capRow",
        "data-now": row.id === provider ? "1" : "0"
      }, [
        React10.createElement("span", { key: "dot", className: "dim-jh-capDot" }),
        React10.createElement("div", { key: "d", className: "dim-jh-capOD" }, [
          React10.createElement("b", { key: "n" }, row.name),
          React10.createElement("small", { key: "s" },
            `${fmtCap(row.todayTokens, "tok")} Token · 今日已领 ${row.todayClaim > 0 ? `${fmtCap(row.todayClaim, "pts")}分` : "—"}`)
        ]),
        React10.createElement("div", { key: "v", className: "dim-jh-capOV" }, [
          React10.createElement("b", { key: "b" }, fmtCap(row.balance, row.unit)),
          React10.createElement("small", { key: "u" },
            (row.unit === "tok" ? "余量 · Token" : (row.unit === "money" ? "余额" : "余额 · 分")))
        ])
      ])))
    ]);
  }
  /** 刷新行：真拉全池 + 当前渠道；拉不完的如实说数量，不谎报「全部已刷新」。 */
  function renderCapActions() {
    return React10.createElement("div", { key: "acts", className: "dim-jh-capActs" }, [
      React10.createElement("button", {
        key: "refresh",
        type: "button",
        className: "dim-jh-capBtn",
        disabled: poolBusy || busy,
        title: "重新读全池与当前渠道（真打上游；25s 预算内没拉完的渠道保留缓存值）",
        onClick: () => {
          void refreshAll();
        }
      }, poolBusy || busy ? "刷新中…" : "刷新"),
      poolNotice === "" ? null : React10.createElement("div", {
        key: "notice",
        className: "dim-jh-badgeNotice",
        "data-tone": "ok"
      }, poolNotice),
      poolError === "" ? null : React10.createElement("div", {
        key: "err",
        className: "dim-jh-badgeFail",
        role: "alert"
      }, poolError)
    ]);
  }
  function wrapPopover(children) {
    const narrow = isNarrowViewport();
    /**
     * 尺寸只下**宽度**；高度不再切小格子（用户 2026-12-20 报障）。
     *
     * ## 为什么去掉 --capv-body-h / --capv-sec-h
     *
     * 旧版给「其他渠道列表」和「账号明细 / 签到结果」各发一个**按缩放折算过的
     * 固定高度**，字号却仍是固定 px。用户在插件里调小缩放 ⇒ 格子变矮、字不变
     * ⇒ 一行字被切得只剩底部一截，看起来像「字体被遮挡」。
     *
     * ## 现在的口径（一整块面板）
     *
     * 面板只有一个滚动容器（`.dim-jh-capPanel` 自己的 max-height + overflow-y），
     * 内部分区一律 `overflow: visible`，长多高就多高。
     * `bodyH` 仍保留在配置里（网页端「其他渠道列表高度」滑杆），但它现在只作为
     * **面板整体高度上限的参考值**下发，不再切分区。
     *
     * ⚠️ 上限必须跟着缩放走：`scale` 调大时面板整体变高，若上限还是固定的
     *    min(56vh,460px)，会把内容挤进滚动 —— 那本身没错，但用户调大就是为了看得更全。
     *    故上限 = 内容估算高度，且不低/不高于屏高区间。
     */
    const panelMax = Math.round((CAP_CHROME_EST + capSize.bodyH) * 1.0);
    const sizeStyle = {
      width: `min(${capSize.width}px, ${capSize.maxvw}vw)`,
      maxWidth: `min(${capSize.width}px, ${capSize.maxvw}vw)`,
      // 上限也走行内：窄屏旧样式里那条「接近整屏」的 max-height 是行内的，
      // 只改 CSS 压不住它（这正是「一展开吞半块屏」的直因）。
      // 下限 240px：再小就连头部都放不下，滚动条会莫名其妙地一直在。
      maxHeight: `min(${Math.max(240, panelMax)}px, 62vh, 560px)`,
      "--capv-body-h": `${capSize.bodyH}px`
    };
    if (!narrow) {
      return React10.createElement("div", {
        className: "dim-jh-badgePop dim-jh-capPanel",
        style: { ...POPOVER_ANCHOR_STYLE, ...sizeStyle },
        ref: popRef
      }, children);
    }
    const composerHeight = readComposerHeightPx(root.current);
    const style = {
      ...NARROW_POPOVER_STYLE,
      // 右锚（贴胶囊一侧）：left 保持 auto 才能让宽度真正由尺寸设置决定
      left: "auto",
      ...sizeStyle,
      // ⚠️ React 的内联样式对自定义属性（`--x`）是原样下发的，故这里可以
      // 直接用 CSS 变量名作 key。
      "--dsh-composer-height": `${composerHeight}px`
    };
    const node = React10.createElement("div", {
      className: "dim-jh-badgePop dim-jh-capPanel",
      style,
      ref: popRef
    }, children);
    if (typeof document === "undefined" || document.body === null || document.body === void 0) return node;
    return (0, import_react_dom.createPortal)(node, document.body, "jet-hub-badge-pop");
  }
  async function loadRotation() {
    if (!supportsRotation(provider)) return;
    if (typeof sessionId !== "string" || sessionId.length === 0) {
      setRotationState(null);
      setRotationError("本会话未拿到会话标识");
      return;
    }
    if (typeof readRotation !== "function") {
      setRotationState(null);
      setRotationError("宿主未提供该接口（插件版本不匹配）");
      return;
    }
    try {
      let currentModel;
      try {
        const directory = typeof props.resolveDirectory === "function" ? props.resolveDirectory() : void 0;
        const current = directory?.store?.getSnapshot?.()?.current;
        currentModel = typeof current?.model === "string" ? current.model : void 0;
      } catch {
        currentModel = void 0;
      }
      const res = await Promise.race([
        readRotation(provider, sessionId, currentModel),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error("RPC 超时（8s 未返回）")), 8e3);
        })
      ]);
      const value2 = res?.value ?? res;
      setRotationState({
        selected: typeof value2?.selected === "string" ? value2.selected : null,
        // ⚠️ 位次才是下拉框的 value（用户 2026-11-10 要求「跟随位次」）
        selectedPosition: typeof value2?.selectedPosition === "number" ? value2.selectedPosition : null,
        stale: value2?.stale === true,
        locked: value2?.locked === true,
        accounts: Array.isArray(value2?.accounts) ? value2.accounts : []
      });
      setRotationError("");
    } catch (error) {
      setRotationState(null);
      setRotationError(describeBadgeError(error, "轮换起点读取失败"));
    }
  }
  async function onPickRotation(positionText) {
    if (typeof writeRotation !== "function") return;
    if (typeof sessionId !== "string" || sessionId.length === 0) return;
    setRotationBusy(true);
    setRotationError("");
    try {
      const position = positionText === "" ? null : Number(positionText);
      await writeRotation(provider, sessionId, position);
      await loadRotation();
    } catch (error) {
      setRotationError(describeBadgeError(error, "轮换起点保存失败"));
      await loadRotation();
    } finally {
      setRotationBusy(false);
    }
  }
  function reasonOf(account) {
    if (account.policyBlocked === true) return "policy-blocked";
    if (account.rateLimited === true) return "rate-limited";
    if (rotationState?.locked === true) {
      const expiring = expiringOf(account.id);
      if (expiring === 0) return "no-expiring";
    }
    return null;
  }
  function expiringOf(accountId) {
    const rows = value?.accounts;
    if (!Array.isArray(rows)) return void 0;
    const row = rows.find((r) => r?.accountId === accountId || r?.id === accountId);
    if (row === void 0) return void 0;
    const packages = row?.balance?.packages;
    if (!Array.isArray(packages)) return void 0;
    const split = splitCreditsByExpiry(packages, value?.windowDays);
    if (split == null) return void 0;
    return split.expiring;
  }
  function reasonSuffix(reason) {
    switch (reason) {
      case "policy-blocked":
        return "（账号受限）";
      case "rate-limited":
        return "（本模型限流）";
      case "no-expiring":
        return "（无临时积分）";
      default:
        return "";
    }
  }
  function accountOptionLabel(account, reason) {
    return `位次 ${account.position} · ${account.nickname}${reason === null ? "" : reasonSuffix(reason)}`;
  }
  /**
   * ⚠️ 以下 `renderRotation` / `renderPreference` / `renderSubscription` 三个函数
   * 在 v4 胶囊面板里**已不再挂载**（用户 2026-11-22：「订阅窗口就不用加了，主要加
   * 刷新和那个账号明细」）。实现留着是为了能一处恢复：面板里加回一行调用即可，
   * 不必重写取数与交互。若确认永久不要，连同 `rotationState` / `preference` 一起删。
   */
  function renderRotation() {
    if (!supportsRotation(provider)) return null;
    if (typeof sessionId !== "string" || sessionId.length === 0) {
      return React10.createElement("div", { key: "rotation", className: "dim-jh-badgeRotation" }, [
        React10.createElement("span", { key: "l", className: "dim-jh-badgeRotationLabel" }, "轮换起点"),
        React10.createElement("span", { key: "e", className: "dim-jh-badgeNote" }, "本会话未拿到会话标识，暂不可用")
      ]);
    }
    if (rotationError !== "") {
      return React10.createElement("div", { key: "rotation", className: "dim-jh-badgeRotation" }, [
        React10.createElement("span", { key: "l", className: "dim-jh-badgeRotationLabel" }, "轮换起点"),
        React10.createElement("span", { key: "e", className: "dim-jh-badgeFail" }, rotationError)
      ]);
    }
    if (rotationState === null) {
      return React10.createElement("div", { key: "rotation", className: "dim-jh-badgeRotation" }, [
        React10.createElement("span", { key: "l", className: "dim-jh-badgeRotationLabel" }, "轮换起点"),
        React10.createElement("span", { key: "e", className: "dim-jh-badgeRotationHint" }, "读取中…")
      ]);
    }
    const accounts = rotationState.accounts;
    if (accounts.length === 0) {
      return React10.createElement("div", { key: "rotation", className: "dim-jh-badgeRotation" }, [
        React10.createElement("span", { key: "l", className: "dim-jh-badgeRotationLabel" }, "轮换起点"),
        React10.createElement("span", { key: "e", className: "dim-jh-badgeNote" }, "该渠道还没有账号")
      ]);
    }
    const selected = rotationState.selectedPosition === null || rotationState.selectedPosition === void 0 ? "" : String(rotationState.selectedPosition);
    const options = [
      React10.createElement("option", { key: "__default__", value: "" }, "默认. 不指定，保持默认"),
      ...accounts.map((account) => {
        const reason = reasonOf(account);
        const positionValue = String(account.position);
        return React10.createElement("option", {
          key: account.id,
          value: positionValue,
          // ⚠️ 禁用项仍要能被 `select` 显示为当前值（若用户之前选过、而它现在不可用）
          //    ⇒ 只有「当前未选中它」时才禁用，否则选中值会显示成空白。
          disabled: reason !== null && positionValue !== selected,
          // ⚠️ 可用时挂 accountId（用户要求 id 只在 tooltip 里），
          //    不可用时挂原因（那个信息更有用）。
          title: reason === null ? account.id : ROTATION_REASON_TEXT[reason]
        }, accountOptionLabel(account, reason));
      })
    ];
    const currentPosition = Number(selected);
    const currentAccount = Number.isInteger(currentPosition) && currentPosition >= 1 ? accounts[currentPosition - 1] : void 0;
    const currentReason = currentAccount === void 0 ? null : reasonOf(currentAccount);
    return React10.createElement("div", { key: "rotation", className: "dim-jh-badgeRotation" }, [
      React10.createElement("span", {
        key: "l",
        className: "dim-jh-badgeRotationLabel",
        // 完整说明挂在**标签**上：`<select>` 的 `title` 在下拉展开时浏览器不显示，
        // 而标签不参与下拉 ⇒ 随时可悬停。
        title: ROTATION_TIP_LABEL
      }, "轮换起点"),
      /**
       * `ⓘ` 图标 —— 用户 2026-11-11 要求「加 tooltip 说明作用」。
       *
       * ⚠️ 为什么除了标签还要它：标签文字很短，鼠标要精准停在四个字上才出提示；
       * 图标是**独立可悬停目标**，且不参与 `<select>` 的下拉展开。
       * ⚠️ 刻意**不加 `onClick`** —— 点了没反应比没有图标更困惑（本仓记过这条）。
       * `role="img"` + `aria-label` 让读屏也能拿到说明。
       */
      React10.createElement("span", {
        key: "info",
        className: "dim-jh-badgeRotationInfo",
        role: "img",
        "aria-label": ROTATION_TIP_LABEL,
        title: ROTATION_TIP_LABEL
      }, "ⓘ"),
      React10.createElement("select", {
        key: "sel",
        className: "dim-jh-badgeSelect",
        value: selected,
        disabled: rotationBusy === true,
        "aria-label": "轮换起点",
        title: ROTATION_TIP_SELECT,
        onChange: (event) => {
          void onPickRotation(event.target.value);
        }
      }, options),
      rotationState.stale ? React10.createElement("span", { key: "stale", className: "dim-jh-badgeFail" }, "已失效，请重选") : null,
      currentReason === null || rotationState.stale ? null : React10.createElement(
        "div",
        { key: "hint", className: "dim-jh-badgeNote" },
        `账号当前不可用${reasonSuffix(currentReason)}，已自动从下一个开始`
      ),
      rotationError === "" ? null : React10.createElement("span", { key: "err", className: "dim-jh-badgeFail" }, rotationError)
    ]);
  }
  function renderPreference() {
    return React10.createElement("div", {
      key: "pref",
      className: "dim-jh-badgePref",
      // ⚠️ 三档的差别必须写清：auto 与 credits 在**有订阅时**表现不同
      //（auto 会回落，credits 不回落到订阅）—— 只说「优先显示哪个」会让人以为两档一样。
      title: "显示偏好：「自动」= 优先显示一共能用的余额（没有余额读数才显示订阅窗口/套餐）；「优先订阅」= 只看窗口与套餐；「只看积分」= 强制只显示余额，也是套餐判定不准时的兜底"
    }, [
      ...BADGE_PREFERENCES.map((item) => React10.createElement("button", {
        key: item,
        type: "button",
        className: "dim-jh-badgePrefBtn",
        "aria-pressed": effectivePreference === item,
        onClick: () => {
          void onPickPreference(item);
        }
      }, BADGE_PREFERENCE_LABELS[item])),
      prefError === "" ? null : React10.createElement("span", { key: "err", className: "dim-jh-badgeFail" }, prefError)
    ]);
  }
  function renderSubscription() {
    const subscription = value?.subscription;
    if (subscription === void 0) return null;
    if (subscription.kind === "windows") {
      const rows = Array.isArray(subscription.accounts) ? subscription.accounts : [];
      const account = rows.find((row) => row?.ok === true) ?? rows[0];
      const windows = account === void 0 ? [] : quotaWindowsOf(account.windows ?? []);
      return React10.createElement("div", { key: "sub", className: "dim-jh-badgeSection" }, [
        React10.createElement("div", { key: "title", className: "dim-jh-badgeSectionTitle" }, "订阅额度"),
        ...windows.length === 0 ? [React10.createElement(
          "div",
          { key: "empty", className: "dim-jh-badgeNote" },
          account?.ok === true ? "该账号没有额度窗口" : account?.error || "订阅额度不可用"
        )] : [React10.createElement(
          "div",
          { key: "wins", className: "dim-jh-badgeWins" },
          windows.map(([type, windowLabel, win]) => {
            const percent = quotaPercentValue(win?.percentUsed);
            const left = quotaResetsIn(win?.resetsAt);
            return React10.createElement("div", { key: type, className: "dim-jh-badgeWin" }, [
              React10.createElement("span", { key: "l", className: "dim-jh-badgeWinLabel" }, windowLabel),
              React10.createElement(
                "div",
                { key: "bar", className: "dim-jh-quotaBar" },
                React10.createElement("div", {
                  key: "fill",
                  className: "dim-jh-quotaBarFill",
                  "data-tone": quotaTone(percent),
                  style: { width: `${percent}%` }
                })
              ),
              React10.createElement("span", { key: "v", className: "dim-jh-badgeValue" }, formatQuotaPercent(percent)),
              left === "" ? null : React10.createElement("span", { key: "r", className: "dim-jh-badgeWinReset", title: left }, left)
            ]);
          })
        )]
      ]);
    }
    const groups = view.planGroups;
    return React10.createElement("div", { key: "sub", className: "dim-jh-badgeSection" }, [
      React10.createElement("div", { key: "title", className: "dim-jh-badgeSectionTitle" }, "订阅套餐"),
      ...groups.length === 0 ? [React10.createElement("div", { key: "empty", className: "dim-jh-badgeNote" }, "没有可用的套餐包")] : groups.map((group) => React10.createElement("div", {
        key: `${group.name}\0${group.unit}`,
        className: "dim-jh-badgeRow"
      }, [
        React10.createElement("div", { key: "head", className: "dim-jh-badgeRowHead" }, [
          React10.createElement("span", { key: "l", className: "dim-jh-badgeRowName", title: group.name }, group.name),
          React10.createElement(
            "span",
            { key: "v", className: "dim-jh-badgeValue" },
            // ⚠️ 数值与单位之间**不留空格**（`100.00M / 200.00MToken`）：
            //   与本弹窗积分区（`usage-badge.js:894` / `badge-model.js:474`）、
            //   设置页账号卡片是同一口径。本行原为 `... ?? '?'} ${group.label}`
            //   （**带空格**）—— 它渲染的正是 `94.54M Token` 形态，与积分区的
            //   `94.54MToken` 在同一弹窗里并列，像两种单位
            //   （2026-10-05 复审补修；这是该批次最后一处空格漏网，见
            //    `tests/unit/claim-unit-callsites.spec.ts` 的穷举断言）。
            `${formatUnits(group.remaining, group.unit) ?? "?"}${group.totalKnown === false ? "" : ` / ${formatUnits(group.total, group.unit) ?? "?"}`}${group.label}`
          )
        ]),
        React10.createElement(
          "div",
          { key: "note", className: "dim-jh-badgeRowNote" },
          [
            group.accountCount > 1 ? `${group.accountCount} 个账号合计` : null,
            group.deductionEndTime === void 0 ? null : `扣费截止 ${formatUpdatedAt(group.deductionEndTime)}`
          ].filter(Boolean).join(" · ")
        )
      ]))
    ]);
  }
  function renderCredits() {
    const accounts = value?.accounts ?? [];
    const windowDays = value?.windowDays;
    const quotaGroup = view.groups.find((group) => group.unit === QUOTA_UNIT);
    const sum = quotaGroup !== void 0 ? (quotaGroup.quotaLines ?? []).join(" · ") : view.groups.map((group) => `${formatUnits(group.total, group.unit) ?? "?"}${group.label}`).join(" · ");
    const accountLabelForCredits = (row) => {
      const meta = rotationState?.accounts?.find((a) => a.id === row.accountId);
      if (meta === void 0) return row.nickname || row.accountId;
      return accountOptionLabel(meta, reasonOf(meta));
    };
    const { shown, hidden } = orderCreditRows(accounts, {
      limit: CREDITS_COLLAPSED_LIMIT,
      expanded: creditsExpanded,
      ...rotationState?.selected == null ? {} : { rotationStartId: rotationState.selected }
    });
    return React10.createElement("div", { key: "credits", className: "dim-jh-badgeSection" }, [
      // 合计放进节标题右侧，省掉一整行
      React10.createElement("div", { key: "title", className: "dim-jh-badgeSectionTitle" }, [
        // ⚠️ 节标题的单位标签走**纯函数**（`creditSectionLabel`），不在这里写三元：
        //   原写法是 `quotaGroup === undefined ? '积分' : unitLabel(...)` —— 那个
        //   兜底分支把 **ZCode 的 token** 冒充成了积分（真实缺陷，2026-10-05 复审
        //   PR !56 时发现），渲染成「积分 … 94.54MToken」自相矛盾的一屏。
        //   判据收进 `badge-model.js` 是为了能被单测锁死（组件里没法测 —— 本仓库
        //   node_modules 没有 react）。
        React10.createElement("span", { key: "l" }, creditSectionLabel(view.groups)),
        accounts.length === 0 || sum === "" ? null : React10.createElement(
          "span",
          { key: "sum", className: "dim-jh-badgeSectionSum" },
          // ⚠️ 「合计」二字只对**可累加的余额**成立。配额窗口是并行百分比，
          //   没有「一共」的语义（上游也没给过那个数），故配额下只给逐窗口读数。
          //   token / 积分都是余额口径，加「合计」无误。
          quotaGroup === void 0 ? `合计 ${sum}` : sum
        )
      ]),
      ...accounts.length === 0 ? [React10.createElement(
        "div",
        { key: "empty", className: "dim-jh-badgeNote" },
        value?.disabledCount > 0 ? "该渠道的账号全部已停用" : "该渠道还没有账号（可在 JY First! 设置页添加）"
      )] : shown.map((row) => React10.createElement("div", { key: row.accountId, className: "dim-jh-badgeRow" }, [
        React10.createElement("div", { key: "head", className: "dim-jh-badgeRowHead" }, [
          React10.createElement("span", {
            key: "l",
            className: "dim-jh-badgeRowName",
            title: row.accountId
          }, accountLabelForCredits(row)),
          React10.createElement("span", {
            key: "v",
            className: "dim-jh-badgeValue",
            "data-tone": row.balance === null ? "warn" : "ok",
            title: row.error || void 0
          }, row.balance === null ? row.error || "查询失败" : balanceLine(row.balance))
        ]),
        // 分桶/资源包说明：小字**逐段带色**（永久绿 / 长期黄 / 临期红 + 倒计时），
        // 存在时才占一行。用户 2026-10-12 明确要求三档分色。
        row.balance === null ? null : renderSplitNote(splitParts(row.balance, windowDays, provider))
      ])),
      hidden === 0 ? null : React10.createElement("button", {
        key: "more",
        type: "button",
        className: "dim-jh-badgeMore",
        "aria-expanded": creditsExpanded,
        onClick: () => setCreditsExpanded((was) => !was)
      }, creditsExpanded ? "收起" : `展开其余 ${hidden} 个账号`)
    ]);
  }
  function renderNote(text) {
    if (typeof text !== "string" || text.length === 0) return null;
    return React10.createElement("div", { key: "note", className: "dim-jh-badgeRowNote" }, text);
  }
  function renderSplitNote(parts) {
    if (!Array.isArray(parts) || parts.length === 0) return null;
    const children = [];
    parts.forEach((part, index) => {
      if (index > 0) children.push(React10.createElement("span", { key: `sep-${part.key}`, className: "dim-jh-badgeNoteSep" }, " · "));
      children.push(React10.createElement("span", {
        key: part.key,
        className: "dim-jh-badgeNotePart",
        "data-tone": part.tone,
        // ⚠️⚠️ **不得无条件追加「后」**（2026-10-21 合并审计发现，!135 引入的回归）。
        //
        // `expirySplitParts` 的 `countdown` 已从「裸时长」改为「**可能是完整短语**」：
        // 倒计时只覆盖其中一批时它是 `其中 500 于 6 天 0 小时后到期`。旧代码在这里
        // 无条件拼 `后` ⇒ 实测得到残句：
        //   `最早作废：其中 500 于 6 天 0 小时后到期后`
        // （!135 只改了生产者、没同步这个消费者；本处此前**零用例**，变异实测全绿。）
        //
        // ⇒ 直接用它，两种形态都自洽：
        //   `最早作废：6 天 0 小时`                    ← 倒计时覆盖全部临期时
        //   `最早作废：其中 500 于 6 天 0 小时后到期`  ← 只覆盖其中一批时
        // ⚠️ **不要**在这里按「短语/时长」分支 —— 那是在消费方复制生产者才知道的
        //   形态知识，必然再次漂移（本仓头号缺陷形态）。
        ...part.countdown === void 0 ? {} : { title: `最早作废：${part.countdown}` }
      }, part.countdown === void 0 ? part.text : `${part.text}（${part.countdown}）`));
    });
    return React10.createElement("div", { key: "note", className: "dim-jh-badgeRowNote" }, children);
  }
  function renderClaim() {
    const canClaimCurrent = supportsDailyCheckin(provider);
    const allBusy = claiming === "all";
    return React10.createElement("div", { key: "claim", className: "dim-jh-badgeSection dim-jh-badgeClaim" }, [
      React10.createElement("div", { key: "row", className: "dim-jh-badgeClaimRow" }, [
        canClaimCurrent ? React10.createElement("button", {
          key: "cur",
          type: "button",
          className: "dim-jh-badgeAction",
          disabled: claiming !== null,
          // ⚠️ 按钮文案**不写渠道名**：`签到（仅 CodeBuddy (腾讯)）` 在 300px 弹窗里
          // 会被 text-overflow 截成 `签到（仅 CodeBuddy (…`（截图核验发现）。渠道名
          // 已经在弹窗头部与 title 里，按钮只要说清「范围＝本渠道」即可。
          // ⚠️ 自动签到开着时加「（自动）」后缀 —— 只在**只有这一个按钮**的形态下
          // 才轮到它承载该标识（见 `withAutoSuffix` 的注释）。
          title: `只签到当前渠道（${label}）的全部账号`,
          onClick: () => {
            void onClaim();
          }
        }, claiming === "current" ? "领取中…" : "签到（本渠道）") : null,
        React10.createElement("button", {
          key: "all",
          type: "button",
          className: "dim-jh-badgeAction",
          disabled: claiming !== null,
          // ⚠️ 渠道数**必须从能力表派生**（`registry.credits.dailyCheckin === true` 的家数）。
          // 2026-10-16 合并审计发现「加 `minimaxintl` 后能力表已 9 → 10，此处仍写 9」
          // 且**零守卫**（全仓没有断言这个数字的用例）。
          // 2026-11-01 二审：该数字**又漂了 6 家**（实测已是 16 家，这里仍写 10）
          // —— 硬编码必然腐坏，改成 `checkinProviders().length` 现算（该函数本文件已 import）。
          // 2026-11-01 三审（本分支）：自动签到的语义已从「每天首次启动」改成「每天两个时段」，
          // 文案必须跟着改，否则与面板「下次执行：21:00」自相矛盾。
          title: `串行签到全部支持签到的渠道（${checkinProviders().length} 个；Cline 后端没有签到接口）${auto?.enabled === true ? "；自动签到已开启，每天按设定时刻自动执行" : ""}`,
          onClick: () => {
            void onClaimAll();
          }
        }, allBusy ? claimProgress === null ? "签到中…" : `签到中 ${claimProgress.done}/${claimProgress.total}…` : withAutoSuffix("全部渠道签到"))
      ]),
      /**
       * 本渠道没有签到接口时**明说原因**。
       *
       * ⚠️ 用户 2026-10-02 报障：「单渠道签到哪里去了」—— 他在 Cline 上打开弹窗只看到
       * 「全部渠道签到」，以为按钮丢了。真相是能力表里 `dailyCheckin: false`
       * （Cline 后端没有签到接口）。少了这一句，用户只能靠猜。
       * ⚠️ WorkBuddy 国际版（PR #87，签到端点与国内版逐字同形）与 Raccoon
       * （PR #88，办公端 `setting_info` 结算）均已加入可签到名单 —— 别按旧注释去猜。
       */
      canClaimCurrent ? null : React10.createElement(
        "div",
        { key: "nocount", className: "dim-jh-badgeNote" },
        "该渠道没有签到接口，签到请用「全部渠道签到」"
      ),
      claimNotice === null ? null : React10.createElement("div", {
        key: "notice",
        className: "dim-jh-badgeNotice",
        "data-tone": claimNotice.tone
      }, claimNotice.text),
      // 「需要用户操作」的提示单独列出（后端显式字段 actionRequired），
      // 混进计数行会被读漏，而它的价值就在于被看到。
      ...(claimNotice?.notes || []).map((message, index) => React10.createElement("div", {
        key: `note-${index}`,
        className: "dim-jh-badgeNotice",
        "data-tone": "warn"
      }, message)),
      renderAutoStatus()
    ]);
  }
  function renderAutoStatus() {
    if (auto?.enabled !== true || auto.dismissed === true) return null;
    const channels = Array.isArray(auto.channels) ? auto.channels : [];
    const running = auto.running === true;
    if (!running && channels.length === 0) return null;
    const stamp = running ? "" : formatUpdatedAt(auto.lastAt);
    return React10.createElement("div", { key: "autostatus", className: "dim-jh-badgeAutoStatus" }, [
      // 小关闭按钮在**文字上方**（用户：「在文字上方放个小按钮，点击直接关闭」）。
      React10.createElement(
        "div",
        { key: "closerow", className: "dim-jh-badgeAutoCloseRow" },
        React10.createElement("button", {
          key: "close",
          type: "button",
          className: "dim-jh-badgeAutoClose",
          title: "关闭这行自动签到状态（下一轮自动签到后会重新出现）",
          "aria-label": "关闭自动签到状态文字",
          onClick: () => {
            void onDismissAuto();
          }
        }, "×")
      ),
      React10.createElement(
        "div",
        { key: "head", className: "dim-jh-badgeAutoStatusHead" },
        running ? "自动签到 · 进行中…" : `自动签到${stamp === "" ? "" : ` · ${stamp}`}：${auto.lastResult}`
      ),
      channels.length === 0 ? null : React10.createElement(
        "div",
        { key: "channels", className: "dim-jh-badgeAutoChannels" },
        channels.map((entry2, index) => React10.createElement("span", {
          key: `${entry2.provider}-${index}`,
          className: "dim-jh-badgeAutoChannel"
        }, `${providerLabel2(entry2.provider)} ${entry2.text}`))
      )
    ]);
  }
  function renderFoot() {
    const parts = [];
    if (value?.disabledCount > 0) parts.push(`另有 ${value.disabledCount} 个账号已停用，未计入`);
    if (view.failedCount > 0) parts.push(view.incompleteNote === "" ? `${view.failedCount} 个账号读取失败` : view.incompleteNote);
    if (failed && snapshot !== null) parts.push("本次刷新失败，显示的是上一次读数");
    if (parts.length === 0) return null;
    return React10.createElement("div", { key: "foot", className: "dim-jh-badgeFoot" }, parts.join(" · "));
  }
}
function balanceLine(balance) {
  const packages = balance.packages || [];
  const unit = packages.find((pkg) => pkg && pkg.unit)?.unit;
  const quota = formatQuotaLine(packages, unit);
  if (quota !== null) return quota;
  const text = formatUnits(balance.total, unit) ?? "0";
  return `${text}${unitLabel(unit)}`;
}
function splitParts(balance, windowDays, provider) {
  const packages = balance.packages || [];
  const unit = packages.find((pkg) => pkg && pkg.unit)?.unit;
  if (unit === QUOTA_UNIT) {
    const parts2 = [];
    for (const pkg of packages) {
      if (!pkg) continue;
      const left = quotaResetsIn(pkg.cycleEndTime);
      if (left.length > 0) parts2.push({ key: pkg.name || "unnamed", text: `${pkg.name || "未命名"} ${left}`, tone: "muted" });
    }
    return parts2;
  }
  const format = (value) => formatUnits(value, unit);
  const poolText = formatPoolSplitLine(packages, format, provider === "loomy" ? "永久" : "长期");
  if (poolText !== null) return [{ key: "pool", text: poolText, tone: "muted" }];
  const now = Date.now();
  const parts = expirySplitParts(
    splitCreditsByExpiry(packages, windowDays, now),
    format,
    now,
    expiryDateHints(packages, windowDays, now)
  );
  const exclusive = exclusivePoolRemainingOf(packages);
  if (exclusive > 0) {
    parts.push({ key: "exclusive", text: `另有 ${format(exclusive)} 专属（不计入）`, tone: "muted" });
  }
  return parts;
}
function summarizeClaim(result) {
  const summary = result?.summary;
  if (summary === void 0) return { tone: "ok", text: "签到完成", notes: [] };
  const parts = [];
  if (summary.claimed > 0) {
    const amount = formatClaimGains(
      summary.totalByUnit || { credit: Number(summary.totalCredit) || 0, token: 0 }
    );
    parts.push(amount === null ? `${summary.claimed} 个账号领取成功` : `${summary.claimed} 个账号领取成功，共 ${amount}`);
  }
  if (summary.alreadyClaimed > 0) parts.push(`${summary.alreadyClaimed} 个今天已领`);
  if (summary.inactive > 0) parts.push(`${summary.inactive} 个活动未开启`);
  if (summary.failed > 0) {
    const reason = (result.results || []).find((row) => row?.outcome?.kind === "failed")?.outcome?.message;
    parts.push(`${summary.failed} 个失败${reason ? `：${reason}` : ""}`);
  }
  const notes = (result?.results || []).map((row) => row?.outcome).filter((outcome) => outcome?.actionRequired === true && typeof outcome.message === "string" && outcome.message.length > 0).map((outcome) => outcome.message).filter((message, index, all) => all.indexOf(message) === index);
  return {
    tone: summary.failed > 0 || notes.length > 0 ? "warn" : "ok",
    text: parts.length === 0 ? "签到完成（无可领取的账号）" : parts.join("；"),
    notes
  };
}

// plugin-src/client/panel-entry.js
var React12 = __toESM(require("react"), 1);

// plugin-src/client/error-boundary.js
var React11 = __toESM(require("react"), 1);
var NO_ERROR = Symbol("jet-hub:no-error");
function describeThrown(error) {
  try {
    if (error !== null && error !== void 0 && typeof error.message === "string" && error.message.length > 0) {
      return error.message;
    }
  } catch {
  }
  try {
    return String(error);
  } catch {
    return "（抛出值无法转为文本，请查看控制台）";
  }
}
function withErrorBoundary(Inner, options) {
  const label = options !== null && typeof options === "object" && typeof options.label === "string" && options.label.length > 0 ? options.label : "这个面板";
  class PanelErrorBoundary extends React11.Component {
    constructor(props) {
      super(props);
      this.state = { error: NO_ERROR };
    }
    static getDerivedStateFromError(error) {
      return { error };
    }
    componentDidCatch(error, info) {
      console.error(`[jet-hub] ${label}渲染失败，已拦住（页面其余部分继续可用）：`, error, info?.componentStack);
    }
    render() {
      const error = this.state.error;
      if (error === NO_ERROR) return React11.createElement(Inner, this.props);
      const message = describeThrown(error);
      return React11.createElement(
        "div",
        {
          className: "dim-jh-probeNotice",
          "data-tone": "error",
          role: "alert",
          style: { margin: "16px" }
        },
        React11.createElement("div", null, `${label}渲染失败，已拦住 —— 其余页面仍可正常使用，不必重启。`),
        React11.createElement("div", { style: { marginTop: "6px", fontFamily: "monospace", fontSize: "12px" } }, message),
        // ⚠️ **必须给出可自我恢复的出路**（2026-10-25 审计 A3-2）。
        //
        // 本 fallback 是**粘性**的：没有 `key`、也没有 `componentDidUpdate`
        // 重置 ⇒ 同一实例一旦进 error 就永远显示 fallback（数据恢复了也不回来）。
        // 审计实测：数据恢复后仍显示 fallback，只有**新建实例**才恢复。
        //
        // 而用户其实**不必重启**：宿主 `SettingsPanel` 在 `open === false` 时整棵
        // 不挂载、`main` 是 keyed 槽 ⇒「关掉设置再打开」/「切走再切回」都能恢复。
        // 但**这条路径不可发现** —— 用户看到一块报错，不知道关掉再打开就能好。
        //
        // ⇒ 两件事：①给一个**就地重试**（`setState` 回 `NO_ERROR`，子树随即重挂载，
        // 比让用户摸索「关掉再打开」快得多）；②把那条路径**写出来**当兜底。
        React11.createElement(
          "div",
          { style: { marginTop: "8px" } },
          React11.createElement("button", {
            type: "button",
            className: "dim-jh-btn",
            onClick: () => {
              this.setState({ error: NO_ERROR });
            }
          }, "重试"),
          React11.createElement(
            "span",
            { style: { marginLeft: "8px", opacity: 0.75 } },
            "也可以关掉这一节再重新打开（或切到别的页面再切回来）来恢复。"
          )
        ),
        React11.createElement(
          "div",
          { style: { marginTop: "6px" } },
          "这是插件的缺陷，不是你操作错了。把上面这行报错连同「当时点了什么」一起反馈即可。"
        )
      );
    }
  }
  PanelErrorBoundary.displayName = `withErrorBoundary(${Inner.displayName || Inner.name || "Component"})`;
  return PanelErrorBoundary;
}

// plugin-src/client/panel-entry-store.js
var VALID_ENTRIES = ["sidebar", "settings"];
var FALLBACK_ENTRY = "sidebar";
var JET_HUB_PANEL_KEY = "jet-hub";
var JET_HUB_SIDEBAR_ORDER = 20;
var PANEL_ENTRY_READ_TIMEOUT_MS = 5e3;
var PANEL_ENTRY_READ_ATTEMPTS = 3;
var PANEL_ENTRY_RETRY_DELAY_MS = 200;
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
var entry = null;
var readFailed = false;
var inflight = null;
var writeSeq = 0;
var listeners = /* @__PURE__ */ new Set();
function normalize(raw) {
  return typeof raw === "string" && VALID_ENTRIES.includes(raw) ? raw : null;
}
function panelEntry() {
  return entry;
}
function panelEntryShowsSidebar() {
  return entry !== "settings";
}
function panelEntryShowsSettings() {
  return entry === "settings";
}
function panelEntryReadFailed() {
  return readFailed;
}
function subscribePanelEntry(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function publish(nextEntry, nextFailed) {
  if (entry === nextEntry && readFailed === nextFailed) return;
  entry = nextEntry;
  readFailed = nextFailed;
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (caught) {
      console.error("[jet-hub] 面板入口监听器抛错", caught);
    }
  }
}
function readSignal() {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(PANEL_ENTRY_READ_TIMEOUT_MS);
  }
  if (typeof AbortController !== "function") return void 0;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PANEL_ENTRY_READ_TIMEOUT_MS);
  if (typeof timer === "object" && timer !== null && typeof timer.unref === "function") {
    timer.unref();
  }
  controller.signal?.addEventListener?.("abort", () => clearTimeout(timer), { once: true });
  return controller.signal;
}
function loadPanelEntry(rpcCall) {
  if (inflight !== null) return inflight;
  const seqAtStart = writeSeq;
  const task = (async () => {
    let lastError;
    for (let attempt = 1; attempt <= PANEL_ENTRY_READ_ATTEMPTS; attempt += 1) {
      try {
        const result = await rpcCall("panelEntry.get", {}, readSignal());
        if (writeSeq !== seqAtStart) return entry ?? FALLBACK_ENTRY;
        const next = normalize(result?.entry);
        if (next !== null) {
          publish(next, false);
        } else {
          publish(entry ?? FALLBACK_ENTRY, true);
        }
        return entry ?? FALLBACK_ENTRY;
      } catch (caught) {
        lastError = caught;
        if (writeSeq !== seqAtStart) return entry ?? FALLBACK_ENTRY;
        if (attempt >= PANEL_ENTRY_READ_ATTEMPTS) break;
        await delay(PANEL_ENTRY_RETRY_DELAY_MS * attempt);
        if (writeSeq !== seqAtStart) return entry ?? FALLBACK_ENTRY;
      }
    }
    console.warn(
      `[jet-hub] 读取面板入口偏好失败，按仅侧栏处理（已重试 ${PANEL_ENTRY_READ_ATTEMPTS - 1} 次）`,
      lastError
    );
    if (writeSeq === seqAtStart) publish(entry ?? FALLBACK_ENTRY, true);
    return entry ?? FALLBACK_ENTRY;
  })();
  inflight = task;
  const clear = () => {
    if (inflight === task) inflight = null;
  };
  void task.then(clear, clear);
  return task;
}
async function setPanelEntry(rpcCall, next) {
  const result = await rpcCall("panelEntry.set", { entry: next });
  const confirmed = normalize(result?.entry);
  if (confirmed === null) {
    throw new Error("面板入口偏好没有返回合法 entry");
  }
  writeSeq += 1;
  publish(confirmed, false);
  return confirmed;
}
var JetHubPageForFrame = withErrorBoundary(ZhishuFrame, { label: "账号中枢" });
function JetHubSidebarIcon({ size }) {
  const px = typeof size === "number" && size > 0 ? size : 16;
  return React12.createElement(
    "svg",
    {
      width: px,
      height: px,
      viewBox: "0 0 16 16",
      fill: "none",
      xmlns: "http://www.w3.org/2000/svg",
      "aria-hidden": "true"
    },
    React12.createElement("rect", {
      x: 2,
      y: 2,
      width: 12,
      height: 12,
      rx: 2.5,
      stroke: "currentColor",
      strokeWidth: 1.35,
      fill: "none"
    }),
    React12.createElement("path", {
      d: "M5.4 5.4h5.2",
      stroke: "currentColor",
      strokeWidth: 1.6,
      strokeLinecap: "round"
    }),
    React12.createElement("path", {
      d: "M5.4 8h4.2",
      stroke: "currentColor",
      strokeWidth: 1.6,
      strokeLinecap: "round"
    })
  );
}
/**
 * 插件主面板根：默认**整页**渲染账号中枢（iframe 加载 /ui/zhishu.html），
 * 不再套旧面板布局。右上角「旧版」可切回原界面（备用入口，防新 UI 不可用）。
 */
function JetHubRoot({ rpcCall, active, openPluginDetail }) {
  /**
   * ⚠️ **必须保持 `position:fixed; inset:0; zIndex:30`**（2026-12-09 回滚）。
   *
   * ## 我 2.0.6 试过把它改成 `height:100%`，结果更糟，已撤销
   *
   * 用户原话：「你给我改回去！这个一点都不好用。它就一个小框在那里，展开不全，看着难受死了。」
   *
   * 原因：这一层挂在宿主 `main` 槽位里，而那个槽位有 `data-global-panel` 时会加
   * `padding-top` 等布局约束；用 `height:100%` 只能撑到它给的那块，**展不满整屏**，
   * 于是变成一个小框。`fixed + inset:0` 才是「整页铺满」这个设计本来要的。
   *
   * ⚠️ 而我当初改它的理由（「盖住宿主侧栏导致点不动」）**已被用户证伪**：
   *    点击是能落到侧栏的。那个卡死另有原因，与这层定位无关。
   *
   * ## 保留 `fixed` 带来的一个已知事实（不是 bug）
   *
   * 宿主侧栏的 `z-index` 也是 30，同层由 DOM 顺序决定 —— 本层盖在侧栏之上。
   * 用户点插件时侧栏本来就不该被点到（插件是整页界面），所以这是**预期行为**。
   *
   * ---
   *
   * 下面这段是当初的错误判断，留作教训（**不要照它改**）：
   *
   * ## 用户报障（关键线索）
   *
   * > 「点对话的一瞬间就卡住，一点反应都没有；只有左上角那两个**原生**按钮点得动。
   * >   返回原生界面再切回网页版就恢复。」
   *
   * ## 根因：我们盖住了宿主自己的侧栏
   *
   * 本插件注册在宿主 `main` 槽位里，宿主**本来就会给它分配空间**
   * （`.mainPanel{flex:1}`）。而这里额外套了一层全屏 `fixed` + `zIndex:30`：
   *
   * - 宿主侧栏的 `z-index` **也是 30**（`dsh-client-ui-sidebar`）；
   * - 同层时**由 DOM 顺序决定谁在上**，而 `main` 在侧栏**之后**渲染
   *   （`AppFrame` 的 children 顺序：sidebarCol → CenterColumn(main) → …）；
   * - ⇒ 插件这一层**盖在侧栏之上** ⇒ 点侧栏的「对话」时，点击落在插件层上，
   *   侧栏收不到 ⇒ 面板切不过去 ⇒ 界面停在插件、整页看着「点不动」。
   *
   * 那「两个原生按钮点得动」正是**决定性证据**：它们在 WebView 外面、不受这层覆盖影响。
   *
   * ## 修法
   *
   * 去掉 `fixed` / `zIndex` / 全屏 inset，只保留 `height:100%` 与背景色：
   * 让这一层**老老实实待在 main 槽位里**，和侧栏互不重叠。
   */
  return React12.createElement(
    "div",
    {
      style: {
        position: "fixed",
        inset: 0,
        zIndex: 30,
        background: "#0a0f1c",
        /**
         * ★★ **告诉渲染引擎「别给这一层单独建合成层」**（2026-12-10）。
         *
         * ## 为什么
         *
         * 用户在 K80 上用内核监控抓到：同一个 WebView 版本（两台完全一致），
         * 可 K80 上 `Android System WebView` 冲到 **150%**、有个核**长期 100%**、
         * 机身 39.9℃，而且**一直爆到切回原生才停**。
         *
         * 同版本不同机 ⇒ 差异在 **GPU 驱动**（K80 是 Mali-G925-Immortalis MC12）。
         * 一个 `position:fixed` 的全屏层天然会成为**独立合成层**；某些驱动对
         * 这种层的处理会**回退到软件合成**（CPU 算每帧）—— 形态正是
         * 「CPU 满载、界面不动、进程状态 S(sleeping)」。
         *
         * ## 这两条做什么
         *
         * - `contain: layout paint` —— 把这一层的布局与绘制**完全隔离**，
         *   引擎不必为了「它可能影响外面」而做额外记账，也不会把它提升成单独合成层；
         * - `isolation: isolate` —— 建立独立层叠上下文，避免与宿主侧栏/浮层互相触发重绘。
         *
         * ⚠️ **两者都不改变几何**：`position/inset/zIndex/background` 原样保留，
         *    所以**不会再出现 2.0.6 那种「变成小框」**（那次我改的是定位，这次不是）。
         * ⚠️ `contain:paint` 会把溢出裁掉 —— 本层本来就该裁（整页界面），
         *    子元素里没有需要溢出到层外的绝对定位元素。
         */
        contain: "layout paint",
        isolation: "isolate",
      },
    },
    React12.createElement(JetHubPageForFrame, { rpcCall, active: active !== false, openPluginDetail })
  );
}
/**
 * 主面板包装：把 layout 的「当前活动面板」订阅进来，好让账号中枢知道
 * **自己是不是正在被看着**（性能修复，2026-12-09）。
 *
 * ⚠️ 为什么不在 `JetHubRoot` 里直接读 `layout`：那个组件拿不到 layout 实例
 *   （它在 `registerJetHubPanelEntries` 的 `ctx.inject(['layout'])` 作用域里）。
 *   在能拿到的地方订阅、经 prop 传下去，是最小改动。
 */
function JetHubMainPanelWithLayout({ rpcCall, layout, openPluginDetail }) {
  if (typeof rpcCall !== "function") return null;
  return React12.createElement(JetHubRootWithVisibility, { rpcCall, layout, openPluginDetail });
}
/** 订阅「本面板是否活动」，作为 prop 交给 iframe 桥接层。 */
function JetHubRootWithVisibility({ rpcCall, layout, openPluginDetail }) {
  /**
   * ⚠️⚠️ **`active` 的初始值不能是「信以为真的 true」**（2026-12-09 二轮加固）。
   *
   * 原实现是 `useState(true)` + 在 `useEffect` 里 `setActive(read())`。
   * 那个 `setActive` 确实覆盖了初始值 —— **「订阅前切走就永远拿不到」这个说法不成立**。
   * 但有一个**真实**的失败形态它没覆盖：
   *
   * `layout` 是经 `slots.register({ inject: () => ({ rpcCall, layout }) })` 注入的。
   * 若宿主在注入那一刻 **`layout` 还没就绪**（`ctx.inject(['layout'])` 的回调尚未跑），
   * 这个 prop 就是 `undefined` ⇒ 下面的 effect 直接 return ⇒ `active` **永远停在 true**
   * ⇒ 子页面被盖住时照跑轮询与重绘，与对话页抢主线程。
   *
   * ⇒ 三条加固：
   *   1. **初始值按「不知道就当没被看见」处理**？不行 —— 那会让正常场景首帧不刷新。
   *      仍取 `true`，但；
   *   2. `layout` 缺席时（或 `panelInfo` 没 subscribe）**起一个低频轮询**去探测
   *      layout 什么时候就绪，就绪后立刻读一次快照并订阅；
   *   3. 订阅期间**每次回调都重读快照**（不是靠事件参数），避免事件语义差异。
   */
  const [active, setActive] = React12.useState(true);
  React12.useEffect(() => {
    let disposed = false;
    let unsubscribe;
    let probe;
    const read = (fallback) => {
      try {
        const snap = layout?.panelInfo?.getSnapshot?.();
        if (snap === undefined || snap === null) return fallback;
        return snap.activePanelId === JET_HUB_PANEL_KEY;
      }
      catch { return fallback; }
    };
    const attach = () => {
      if (disposed) return false;
      if (!layout || typeof layout.panelInfo?.subscribe !== 'function') return false;
      setActive(read(true));
      try {
        unsubscribe = layout.panelInfo.subscribe?.(() => setActive(read(true)));
      }
      catch { /* 订阅失败就靠下面的轮询兜底 */ }
      return true;
    };
    if (!attach()) {
      /* layout 还没就绪：低频探测（500ms），一旦拿到就订阅并停表。
         ⚠️ 只在「拿不到 layout」这条异常路径上跑，正常场景一次都不会触发。 */
      probe = setInterval(() => { if (attach() && probe !== undefined) { clearInterval(probe); probe = undefined; } }, 500);
    }
    return () => {
      disposed = true;
      if (probe !== undefined) clearInterval(probe);
      try { unsubscribe?.(); } catch { /* 退订失败无所谓 */ }
    };
  }, [layout]);
  return React12.createElement(JetHubRoot, { rpcCall, active, openPluginDetail });
}
function registerJetHubPanelEntries(ctx, rpcCall) {
  /**
   * ⚠️ `inject` 里把 `layout` 一起要过来（2026-12-09 性能修复）：
   * 只有从 layout 的 `panelInfo` 才知道「本面板此刻是不是被会话页替换掉了」。
   * 插件的整页 iframe 在切走时不会 unload，光靠 `document.hidden` 判不出来。
   */
  /**
   * ⚠️⚠️ **`layout` 必须声明在注册之前**（真实陷阱，本仓库记过同名事故：
   * `channels-tdz` 那次就是「先使用、后声明」被 per-channel 的 catch 静默吞掉）。
   *
   * `inject: () => ({ rpcCall, layout })` 是**惰性**求值（宿主调它时才读），
   * 但一旦宿主在 `let layout` 执行前就调用（注册是同步的，`ctx.inject` 回调可能
   * 在同一个 tick 里跑），读到的是 **TDZ** ⇒ `ReferenceError: Cannot access 'layout'
   * before initialization` ⇒ 整个主面板注册失败、插件页打不开。
   * ⇒ 声明提前到 `ctx.slots.inject` 之前，彻底消除这个窗口。
   */
  let layout;
  ctx.inject(["layout"], (scoped) => {
    layout = scoped.layout;
    return () => {
      layout = void 0;
    };
  });
  /**
   * 「打开本插件的详情页」——公告/更新弹窗里的「前往更新」按钮用它。
   *
   * 账号中枢（zhishu.html）是跨域 iframe，**拿不到宿主服务**（pluginNavigation 只有
   * client 插件这份 ctx 能取）；而 dsh-context 那个「Update」按钮用的正是
   * `ctx.get('pluginNavigation').openBundle(pkg)` —— 同一个入口。
   *
   * ⚠️ 服务是**可选**的（宿主没装插件管理器时 ctx.get 返回 undefined）⇒ 用 `?.`，
   *    拿不到就什么都不做（弹窗那边还有 toast 兜底说去插件页手动更新）。
   * ⚠️ 每次调用时现取：pluginNavigation 由 ui-plugin-manager 在它自己的
   *    `slots.inject('main')` 里 provide，注册时机可能在本插件之后。
   */
  const openPluginDetail = (pkg) => {
    /* ⚠️ 包名必须非空：`openBundle("")` 会把插件页开到空详情，比不跳更糟。 */
    if (typeof pkg !== "string" || pkg === "") return false;
    try {
      const nav = ctx.get && ctx.get("pluginNavigation");
      if (nav && typeof nav.openBundle === "function") { nav.openBundle(pkg); return true; }
    } catch { /* 取不到服务就当没有 */ }
    return false;
  };
  ctx.slots.inject("main", () => ctx.slots.register({
    name: "main",
    key: JET_HUB_PANEL_KEY,
    inject: () => ({ rpcCall, layout, openPluginDetail })
  }, JetHubMainPanelWithLayout));
  const deselectIfActive = () => {
    try {
      if (layout?.panelInfo?.getSnapshot?.()?.activePanelId !== JET_HUB_PANEL_KEY) return;
      layout.selectPanel(null);
    } catch (caught) {
      console.warn("[jet-hub] 撤销侧栏入口时取消选中失败", caught);
    }
  };
  ctx.slots.inject("sidebar.panellist", () => {
    let stopRow;
    const sync = (visible) => {
      if (visible && stopRow === void 0) {
        stopRow = ctx.slots.register({
          name: "sidebar.panellist",
          id: JET_HUB_PANEL_KEY,
          order: JET_HUB_SIDEBAR_ORDER,
          label: () => "JY First!"
        }, JetHubSidebarIcon);
        return;
      }
      if (!visible && stopRow !== void 0) {
        const stop = stopRow;
        stopRow = void 0;
        stop();
        deselectIfActive();
      }
    };
    const unsubscribe = subscribePanelEntry(() => sync(panelEntryShowsSidebar()));
    sync(panelEntryShowsSidebar());
    let disposed = false;
    void loadPanelEntry(rpcCall).then(() => {
      if (!disposed) sync(panelEntryShowsSidebar());
    });
    return () => {
      disposed = true;
      unsubscribe();
      if (stopRow !== void 0) {
        const stop = stopRow;
        stopRow = void 0;
        stop();
      }
    };
  });
  ctx.slots.inject("settings.section", () => {
    let stopSection;
    const sync = (visible) => {
      if (visible && stopSection === void 0) {
        stopSection = ctx.slots.register({
          name: "settings.section",
          id: JET_HUB_PANEL_KEY,
          order: 50,
          label: () => "JY First!",
          inject: () => ({ rpcCall, openPluginDetail })
        }, JetHubPageForFrame);
        return;
      }
      if (!visible && stopSection !== void 0) {
        const stop = stopSection;
        stopSection = void 0;
        stop();
      }
    };
    const unsubscribe = subscribePanelEntry(() => sync(panelEntryShowsSettings()));
    sync(panelEntryShowsSettings());
    let disposed = false;
    void loadPanelEntry(rpcCall).then(() => {
      if (!disposed) sync(panelEntryShowsSettings());
    });
    return () => {
      disposed = true;
      unsubscribe();
      if (stopSection !== void 0) {
        const stop = stopSection;
        stopSection = void 0;
        stop();
      }
    };
  });
}

// plugin-src/client/settings-card.js
var React14 = __toESM(require("react"), 1);
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
var OPTIONS = [
  { id: "sidebar", label: "仅侧栏" },
  { id: "settings", label: "仅设置页" }
];
var CARD_TITLE = "面板入口";
var CARD_DESC = "决定 JY First! 出现在哪里。两个入口是同一个页面，任一时刻只保留一个。";
var CARD_DESC_READ_FAILED = "⚠️ 未能读取当前设置，下面显示的是默认值。重新选一次即可写回。";
var CARD_DESC_WRITE_FAILED = "⚠️ 刚才那次没有保存成功，下面仍是原来的设置。请再选一次。";
function currentEntry() {
  return panelEntry() ?? "sidebar";
}
function JetHubPanelEntryCard({ rpcCall }) {
  const [entry2, setEntry] = React14.useState(currentEntry);
  const [open, setOpen] = React14.useState(false);
  const [busy, setBusy] = React14.useState(false);
  const [readFailed2, setReadFailed] = React14.useState(() => panelEntryReadFailed());
  const [writeFailed, setWriteFailed] = React14.useState(false);
  const busyRef = React14.useRef(false);
  React14.useEffect(() => subscribePanelEntry(() => {
    setEntry(currentEntry());
    setReadFailed(panelEntryReadFailed());
  }), []);
  React14.useEffect(() => {
    if (typeof rpcCall !== "function") return;
    void loadPanelEntry(rpcCall).then(() => {
      setEntry(currentEntry());
      setReadFailed(panelEntryReadFailed());
    });
  }, [rpcCall]);
  const selectedLabel = OPTIONS.find((option) => option.id === entry2)?.label ?? OPTIONS[0].label;
  const choose = React14.useCallback(async (next) => {
    if (typeof rpcCall !== "function") return;
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await setPanelEntry(rpcCall, next);
      setWriteFailed(false);
    } catch (caught) {
      console.error("[jet-hub] 切换面板入口失败:", caught);
      setEntry(currentEntry());
      setWriteFailed(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [rpcCall]);
  return React14.createElement(
    "div",
    { className: "dim-jh-cardStack" },
    React14.createElement(
      "div",
      { className: "dim-jh-cardRow" },
      React14.createElement(
        "div",
        { className: "dim-jh-cardRowText" },
        React14.createElement("div", { className: "dim-jh-cardTitle" }, CARD_TITLE),
        React14.createElement(
          "div",
          { className: "dim-jh-cardDesc" },
          // 两种失败各有各的说法：读失败说「读到的是默认值」，写失败说「刚才那次没存上」。
          writeFailed ? CARD_DESC_WRITE_FAILED : readFailed2 ? CARD_DESC_READ_FAILED : CARD_DESC
        )
      ),
      React14.createElement(import_dsh_client_ui_primitives.Menu, {
        open,
        onClose: () => setOpen(false),
        items: OPTIONS.map((option) => ({ id: option.id, label: option.label })),
        selectedId: entry2,
        onSelect: (id) => {
          setOpen(false);
          void choose(id);
        },
        align: "end",
        // ⚠️ **必须开**：卡片在插件页的滚动 detail 列里，就地展开的列表会被
        //    overflow 裁剪（两个参考实现都踩过并留了这条注释）。
        portal: true,
        anchor: React14.createElement(
          "button",
          {
            type: "button",
            className: "dim-jh-cardSelector",
            "aria-haspopup": "menu",
            "aria-expanded": open,
            disabled: busy,
            onClick: () => setOpen((value) => !value)
          },
          selectedLabel,
          React14.createElement(import_dsh_client_ui_primitives.IconChevronDownOutlineRegular, { className: "dim-jh-cardChevron" })
        )
      })
    ),
    React14.createElement(JetHubUpdateRow, { rpcCall })
  );
}

/** 插件详情页卡片里的「检查更新 / 一键更新」行。 */
function JetHubUpdateRow({ rpcCall }) {
  const [status, setStatus] = React14.useState(null);
  const [checking, setChecking] = React14.useState(false);
  const [installing, setInstalling] = React14.useState(false);
  const [result, setResult] = React14.useState(null);
  const [error, setError] = React14.useState(null);
  const check = React14.useCallback(async (force) => {
    if (typeof rpcCall !== "function") return;
    setChecking(true);
    setError(null);
    try {
      const next = await rpcCall("update.check", { force: force === true });
      setStatus(next ?? null);
    } catch (caught) {
      setError(String(caught?.message || caught));
    } finally {
      setChecking(false);
    }
  }, [rpcCall]);
  React14.useEffect(() => { void check(false); }, [check]);
  /* 退出详情页再进来也能恢复「正在更新中…」（2026-12-26 用户报障修复）：
     挂载时先问后端有没有正在跑的更新任务；有就置 installing=true 并每 2.5s 轮询，直到任务结束。 */
  React14.useEffect(() => {
    if (typeof rpcCall !== "function") return void 0;
    let alive = true;
    let timer = null;
    const poll = async () => {
      try {
        const p = await rpcCall("update.progress", {});
        if (!alive || !p) return;
        if (p.status === "installing") {
          setInstalling(true);
          timer = setTimeout(() => { void poll(); }, 2500);
        } else {
          if (installing) setInstalling(false);
          if (p.status === "done" && p.result && (p.result.restartRequired === true || p.result.alreadyInstalled === true)) {
            setResult(p.result);
          } else if (installing) {
            if (p.status === "error" || (p.result && p.result.ok !== true)) {
              setError(p.error || p.result?.error || "更新失败");
            }
          }
          void check(true);
        }
      } catch { /* 进度查询失败静默 */ }
    };
    void poll();
    return () => { alive = false; if (timer !== null) clearTimeout(timer); };
  }, [rpcCall, installing, check]);
  const install = React14.useCallback(async () => {
    if (typeof rpcCall !== "function" || installing) return;
    setInstalling(true);
    setError(null);
    setResult(null);
    try {
      const answer = await rpcCall("update.install", {});
      setResult(answer ?? null);
      if (answer?.ok !== true) setError(answer?.error || "更新没有成功");
      else if (answer?.restartRequired === true) setStatus((prev) => (prev ? { ...prev, newer: false, current: answer.version ?? prev.current } : prev));
    } catch (caught) {
      setError(String(caught?.message || caught));
    } finally {
      setInstalling(false);
    }
  }, [rpcCall, installing]);
  if (typeof rpcCall !== "function") return null;
  const current = status?.current;
  const latest = status?.latest;
  const newer = status?.newer === true;
  const installDone = (result?.ok === true && result?.restartRequired === true) || status?.restartRequired === true;
  /* 按钮状态（2026-12-25 用户报障修复）：
     原实现条件 `newer && !installing && result?.ok !== true` 导致一点「一键更新」，
     `installing` 变 true 就立刻切换成「检查更新」按钮置灰，看起来像退回检查更新。
     ⇒ 安装进行中或已安装完成（待重启）时**保持同一个「一键更新」按钮**（仅改文案+置灰），
       失败（error 非空且未成功）才恢复「一键更新」可点以允许重试。 */
  let title = "检查更新";
  let desc = current ? `当前版本 v${current}` : "查看有没有新版本";
  let tone;
  let btnText = "检查更新";
  let btnDisabled = false;
  let onBtnClick = () => { void check(true); };

  if (installing) {
    title = "正在更新中";
    desc = `正在下载并更新到 v${latest ?? ""}，请稍候，别关 DSH…`;
    tone = "ok";
    btnText = "正在更新中…";
    btnDisabled = true;
  } else if (installDone) {
    title = `已安装新版本 v${result?.version ?? status?.diskVersion ?? latest ?? ""}`;
    desc = "文件已更新完毕，完全重启 DSH 后生效（退出 App 重新打开，不是热重载）";
    tone = "ok";
    btnText = "已更新";
    btnDisabled = true;
  } else if (newer) {
    title = "发现新版本";
    desc = error || `当前 v${current} → 新版本 v${latest}，点右边按钮一键更新`;
    tone = error ? "err" : "ok";
    btnText = "一键更新";
    btnDisabled = checking;
    onBtnClick = () => { void install(); };
  } else {
    // 无新版本 / 检查失败 / 状态未知：显示「检查更新」按钮
    if (checking) { desc = "正在检查更新…"; btnText = "检查中…"; btnDisabled = true; }
    else if (error) { desc = error; tone = "err"; }
    else if (status?.error) { desc = status.error; tone = "err"; }
  }

  return React14.createElement(
    "div",
    { className: "dim-jh-updateRow" },
    React14.createElement(
      "div",
      { className: "dim-jh-updateText" },
      React14.createElement("div", { className: "dim-jh-updateTitle" }, title),
      React14.createElement("div", { className: "dim-jh-updateDesc", "data-tone": tone }, desc)
    ),
    React14.createElement("button", {
      type: "button",
      className: "dim-jh-cardSelector",
      disabled: btnDisabled,
      onClick: onBtnClick
    }, btnText)
  );
}

// plugin-src/client/model-label.js
var React15 = __toESM(require("react"), 1);

// src/model-promotions.ts
function clockMinute(value, role) {
  if (typeof value !== "string") return void 0;
  const match = /^(\d{1,2}):(\d{2})$/u.exec(value.trim());
  if (match === null) return void 0;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return void 0;
  if (minute > 59 || hour > 24) return void 0;
  if (hour === 24) return role === "end" && minute === 0 ? 24 * 60 : void 0;
  return hour * 60 + minute;
}
var MAX_ZONE_FORMATTERS = 16;
var minuteFormatters = /* @__PURE__ */ new Map();
function cachedFormatter(cache, zone, build) {
  const hit = cache.get(zone);
  if (hit !== void 0) return hit;
  const formatter = build();
  if (cache.size < MAX_ZONE_FORMATTERS) cache.set(zone, formatter);
  return formatter;
}
var ISO_WEEKDAY_BY_ABBR = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7
};
function zonedClock(nowMs, timeZone) {
  const zone = timeZone === void 0 || timeZone === "" ? "UTC" : timeZone;
  try {
    const parts = cachedFormatter(minuteFormatters, zone, () => new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    })).formatToParts(new Date(nowMs));
    const read = (type) => {
      const item = parts.find((part) => part.type === type)?.value;
      if (item === void 0) return void 0;
      const value = Number(item);
      return Number.isFinite(value) ? value : void 0;
    };
    const hour = read("hour");
    const minute = read("minute");
    const weekdayAbbr = parts.find((part) => part.type === "weekday")?.value;
    const isoWeekday = weekdayAbbr === void 0 ? void 0 : ISO_WEEKDAY_BY_ABBR[weekdayAbbr];
    if (hour === void 0 || minute === void 0 || isoWeekday === void 0) return void 0;
    return { minuteOfDay: hour % 24 * 60 + minute, isoWeekday };
  } catch {
    return void 0;
  }
}
function withinDailyWindows(windows, clock) {
  return windows.some((window2) => {
    if (window2.weekdays !== void 0) {
      if (!Array.isArray(window2.weekdays)) return false;
      const days = window2.weekdays.filter(
        (day) => typeof day === "number" && Number.isInteger(day) && day >= 1 && day <= 7
      );
      if (days.length === 0) return false;
      if (!days.includes(clock.isoWeekday)) return false;
    }
    const nowMinutes = clock.minuteOfDay;
    const start = clockMinute(window2.start, "start");
    const end = clockMinute(window2.end, "end");
    if (start === void 0 || end === void 0) return false;
    if (start === end) return false;
    if (end > start) return nowMinutes >= start && nowMinutes < end;
    return nowMinutes >= start || nowMinutes < end;
  });
}
function promotionWithinAbsoluteWindow(promotion, nowMs = Date.now()) {
  const schedule = promotion.schedule;
  if (schedule === void 0) return true;
  if (schedule.validFrom !== void 0) {
    if (typeof schedule.validFrom !== "number" || !Number.isFinite(schedule.validFrom)) return false;
    if (nowMs < schedule.validFrom) return false;
  }
  if (schedule.validUntil !== void 0) {
    if (typeof schedule.validUntil !== "number" || !Number.isFinite(schedule.validUntil)) return false;
    if (nowMs >= schedule.validUntil) return false;
  }
  return true;
}
function promotionWithinDailyWindow(promotion, nowMs = Date.now()) {
  const schedule = promotion.schedule;
  if (schedule === void 0) return true;
  if (schedule.dailyUnusable === true) return false;
  if (schedule.daily === void 0 || schedule.daily.length === 0) return true;
  const clock = zonedClock(nowMs, schedule.timezone);
  if (clock === void 0) return false;
  return withinDailyWindows(schedule.daily, clock);
}
function promotionActiveAt(promotion, nowMs = Date.now()) {
  return promotionWithinAbsoluteWindow(promotion, nowMs) && promotionWithinDailyWindow(promotion, nowMs);
}
function promotionRunningAt(promotion, nowMs = Date.now()) {
  if (promotion.timeDeclared) return promotionActiveAt(promotion, nowMs);
  return promotion.schedule?.snapshotActive === true;
}
function promotionStandingAt(promotion, nowMs = Date.now()) {
  if (promotion.badge.display === "activeOnly") return false;
  if (!promotion.standingEligible) return false;
  if (promotion.schedule?.dailyUnusable === true) return false;
  return promotionWithinAbsoluteWindow(promotion, nowMs);
}
function sortPromotions(promotions) {
  return [...promotions].sort((a, b) => b.priority - a.priority || (a.source === b.source ? 0 : a.source === "promotion" ? -1 : 1));
}
function selectPromotionAt(promotions, nowMs = Date.now()) {
  if (promotions === void 0 || promotions.length === 0) return void 0;
  const sorted = sortPromotions(promotions);
  const running = sorted.find((promotion) => promotionRunningAt(promotion, nowMs));
  if (running !== void 0) return running;
  return sorted.find((promotion) => promotionStandingAt(promotion, nowMs));
}
function promotionBadgeColor(promotion) {
  const color = promotion.badge.color;
  if (color === void 0) return void 0;
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/iu.test(color) ? color : void 0;
}

// src/promotion-tooltip.ts
function promotionReaderLanguage() {
  if (typeof navigator === "undefined") return "";
  return navigator.language ?? "";
}
function readerIsEnglish(language) {
  return (language ?? "").toLowerCase().startsWith("en");
}
function pickCopy(copy, english) {
  if (copy === void 0) return void 0;
  const first = english ? copy.en : copy.zh;
  return first ?? (english ? copy.zh : copy.en);
}
function formatPromotionDay(ms, language, timeZone) {
  try {
    return new Intl.DateTimeFormat(language === "" ? void 0 : language, {
      year: "numeric",
      month: "short",
      day: "numeric",
      ...timeZone === void 0 ? {} : { timeZone }
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}
function promotionLifetimeText(promotion, language) {
  const schedule = promotion.schedule;
  if (schedule === void 0) return void 0;
  const zone = schedule.timezone;
  const from = schedule.validFrom === void 0 ? void 0 : formatPromotionDay(schedule.validFrom, language, zone);
  const to = schedule.validUntil === void 0 ? void 0 : formatPromotionDay(schedule.validUntil - 1, language, zone);
  if (from === void 0 && to === void 0) return void 0;
  if (from === void 0) return `– ${to ?? ""}`;
  if (to === void 0) return `${from} –`;
  return `${from} – ${to}`;
}
function promotionHoursText(promotion) {
  const schedule = promotion.schedule;
  if (schedule === void 0 || schedule.dailyUnusable === true) return void 0;
  const daily = schedule.daily;
  if (daily === void 0 || daily.length === 0) return void 0;
  const windows = daily.map((window2) => `${window2.start}–${window2.end}`).join(", ");
  const zone = schedule.timezone;
  return zone === void 0 ? windows : `${windows} (${zone})`;
}
function promotionTooltip(promotion, language = promotionReaderLanguage()) {
  const parts = [];
  const copy = pickCopy(promotion.hover, readerIsEnglish(language));
  if (copy !== void 0 && copy.length > 0) parts.push(copy);
  const lifetime = promotionLifetimeText(promotion, language);
  if (lifetime !== void 0) parts.push(lifetime);
  const hours = promotionHoursText(promotion);
  if (hours !== void 0) parts.push(hours);
  return parts.join(" · ");
}
function promotionBadgeLabel(promotion, language = promotionReaderLanguage()) {
  const badge = promotion.badge;
  if (readerIsEnglish(language) && badge.labelEn !== void 0) return badge.labelEn;
  return badge.label;
}
function promotionChipColor(promotion) {
  return promotionBadgeColor(promotion);
}

// plugin-src/client/model-label.js
var MODEL_LABEL_PRIORITY = -200;
var CANDIDATES_CACHE_MS = 6e4;
var CLOCK_TICK_MS = 6e4;
var candidatesSnapshot = null;
var candidatesAt = 0;
var candidatesInflight = null;
var boundRpcCall = null;
var listeners2 = /* @__PURE__ */ new Set();
var tickTimer = null;
function notify() {
  for (const fn of [...listeners2]) {
    try {
      fn();
    } catch {
    }
  }
}
function subscribeTick(listener) {
  listeners2.add(listener);
  if (tickTimer === null) {
    tickTimer = setInterval(() => {
      if (boundRpcCall !== null) void loadCandidates(boundRpcCall);
      notify();
    }, CLOCK_TICK_MS);
    if (typeof tickTimer.unref === "function") tickTimer.unref();
  }
  return () => {
    listeners2.delete(listener);
    if (listeners2.size === 0 && tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  };
}
async function loadCandidates(rpcCall) {
  if (candidatesSnapshot !== null && Date.now() - candidatesAt < CANDIDATES_CACHE_MS) {
    return candidatesSnapshot;
  }
  if (candidatesInflight !== null) return candidatesInflight;
  const run = async () => {
    try {
      const value = await rpcCall("promotion.candidates", {});
      const providers = value !== null && typeof value === "object" ? value.providers : void 0;
      if (providers === null || typeof providers !== "object") return candidatesSnapshot;
      candidatesSnapshot = providers;
      candidatesAt = Date.now();
      notify();
      return candidatesSnapshot;
    } catch {
      return candidatesSnapshot;
    }
  };
  candidatesInflight = run().finally(() => {
    candidatesInflight = null;
  });
  return candidatesInflight;
}
function resolveHostBadgeText(text, languageOverride) {
  if (typeof text === "string") return text;
  if (text === null || typeof text !== "object") return void 0;
  const language = (languageOverride ?? promotionReaderLanguage()).toLowerCase();
  const table = text;
  if (language !== "" && !language.startsWith("en")) {
    const native = table[language];
    if (typeof native === "string" && native.length > 0) return native;
    const zh = table.zh;
    if (typeof zh === "string" && zh.length > 0) return zh;
  }
  const en = table.en;
  if (typeof en === "string" && en.length > 0) return en;
  return void 0;
}
var HOST_TONES = Object.freeze(["neutral", "info", "success", "warning"]);
function hostBadgeToneOf(tone) {
  return HOST_TONES.indexOf(String(tone)) >= 0 ? String(tone) : "neutral";
}
function ModelLabel(props) {
  const provider = props.provider;
  const model = props.model;
  const rpcCall = props.rpcCall;
  const [, setTick] = React15.useState(0);
  React15.useEffect(() => subscribeTick(() => setTick((n) => n + 1)), []);
  React15.useEffect(() => {
    if (typeof rpcCall === "function") void loadCandidates(rpcCall);
  }, [rpcCall]);
  const language = promotionReaderLanguage();
  const providerId = provider !== null && typeof provider === "object" ? String(provider.id ?? "") : "";
  const modelId = model !== null && typeof model === "object" ? model.id : void 0;
  const rows = candidatesSnapshot !== null && typeof candidatesSnapshot === "object" ? candidatesSnapshot[providerId] : void 0;
  const list = Array.isArray(rows) ? rows.filter((row) => row !== null && typeof row === "object" && row.modelId === modelId) : [];
  const weOwnThisRow = list.length > 0;
  const selected = selectPromotionAt(list.map((row) => row.promotion), Date.now());
  if (selected !== void 0) {
    const label = promotionBadgeLabel(selected, language);
    const tooltip = promotionTooltip(selected, language);
    const color = promotionChipColor(selected);
    return React15.createElement(
      "span",
      { className: "dim-jh-modelLabel" },
      React15.createElement("span", { className: "dim-jh-modelLabelName" }, String(model.name ?? "")),
      React15.createElement("span", {
        className: "dim-jh-modelPromoChip",
        "data-tone": "upstream",
        ...tooltip.length > 0 ? { title: tooltip } : {},
        ...color === void 0 ? {} : { style: { color, borderColor: color } }
      }, label)
    );
  }
  const badge = weOwnThisRow || model === null || typeof model !== "object" ? void 0 : model.badge;
  const hostText = badge === null || typeof badge !== "object" ? void 0 : resolveHostBadgeText(badge.text);
  if (hostText === void 0) return React15.createElement("span", null, String(model.name ?? ""));
  return React15.createElement("span", { className: "dim-jh-modelLabel" }, ...orderBadgeParts(
    props.placement,
    React15.createElement("span", { className: "dim-jh-modelLabelName" }, String(model.name ?? "")),
    React15.createElement("span", { className: "dim-jh-modelPromoChip", "data-tone": hostBadgeToneOf(badge.tone), title: hostText }, hostText)
  ));
}
function orderBadgeParts(placement, nameNode, chipNode) {
  return placement === "trigger" ? [chipNode, nameNode] : [nameNode, chipNode];
}
function registerModelLabelSlot(ctx, rpcCall) {
  const refuse = (error) => {
    try {
      ctx.logger.warn(`[jet-hub] 模型名槽位注册失败（宿主与其余功能不受影响）: ${String(error)}`);
    } catch {
    }
  };
  boundRpcCall = typeof rpcCall === "function" ? rpcCall : null;
  try {
    return ctx.slots.inject("conversation.input.model.label", () => {
      void loadCandidates(rpcCall);
      try {
        return ctx.slots.register({
          name: "conversation.input.model.label",
          priority: MODEL_LABEL_PRIORITY,
          inject: () => ({ rpcCall })
        }, ModelLabel);
      } catch (error) {
        refuse(error);
        return () => {
        };
      }
    });
  } catch (error) {
    refuse(error);
    return void 0;
  }
}

// plugin-src/client/index.js
var name = "jet-hub-client";
var inject = ["slots", "connection", "modelDirectories", "sessions", "remote", "remote.session"];
var JetHubPanelEntryCardGuarded = withErrorBoundary(JetHubPanelEntryCard, { label: "插件详情页卡片" });
var UsageBadgeGuarded = withErrorBoundary(UsageBadge, { label: "用量徽标" });
function apply(ctx) {
  ctx.effect(() => installJetHubStyles(), "jet-hub: install styles");
  const rpcCall = async (endpoint, payload, signal) => {
    const raw = await callManagementRpc(ctx.connection, JET_HUB_RPC_CHANNEL, endpoint, payload, signal);
    return unwrapRpcResult(raw);
  };
  ctx.effect(() => startCarrierContribution({ rpcCall }), "jet-hub: zcode 内部载体贡献循环");
  registerJetHubPanelEntries(ctx, rpcCall);
  registerModelLabelSlot(ctx, rpcCall);
  ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
    name: "plugins.bundle.config",
    key: "dsh-aggregation-free-jy",
    inject: () => ({ rpcCall })
  }, JetHubPanelEntryCardGuarded));
  ctx.slots.inject("conversation.input.right", () => ctx.slots.register({
    name: "conversation.input.right",
    id: "jet-hub-usage",
    order: 100,
    inject: (sessionId) => ({
      // ⚠️⚠️ **必须惰性取目录，不能在 inject 里取**（真机事故 2026-10-02）。
      //
      // 原写法 `directory: ctx.modelDirectories.directoryFor(sessionId).store`
      // 有两个问题：
      // 1. `directoryFor` 是**惰性 getter** —— 写 `directoryFor(sessionId).store`
      //    里的 `.store` 才触发求值，而求值发生在**槽位 inject 期**（即会话
      //    输入区渲染的同步路径上）。桌面版此时它内部要访问未注入的
      //    `remote.session`，直接抛 `cannot get property "remote.session"
      //    without inject`（Web 版不走那条分支，故只在 desktop 复现）。
      // 2. 该异常发生在渲染关键路径上，**会让整个会话输入区渲染中断** ——
      //    表现为模型选择器点不动（用户报障），远不止「徽标不显示」。
      //
      // ⇒ 改为交出一个**取值函数** `resolveDirectory()`，由组件在自己的
      // effect 里调用：失败被组件自身的 try/catch 兜住，影响面收敛到
      // 「徽标不显示」，绝不影响模型选择器。
      //
      // ⚠️⚠️ **必须同时交出 `store` 与 `load`（真机事故 2026-10-02 的真正根因）
      //
      // 读 `dsh-client-ui-model-selection` 的 `ModelDirectory` 源码得到两个事实：
      //   ① 它的**公开方法是 `load()` / `syncInputs()`，没有 `getSnapshot()` /
      //      `subscribe()`** —— 那两个在 `this.store` 上。我第一版只交出实例，
      //      组件调 `directory.getSnapshot()` 得到 `undefined` → TypeError →
      //      被 safe() 吞掉 → `provider` 恒为空 → **徽标永不显示**。
      //   ② `store` 的初值是 `{ current: null, status: 'idle' }`，**只有
      //      `await load()` 之后** `syncInputs()` 才把真实 `current` 填进去。
      //      徽标自己不发模型目录请求（`usage.badge` 按 provider 查），
      //      所以必须由它调 `load()`，否则 `current` 永远是 null。
      //
      // 两者缺一不可：只给 store 不 load → current 为 null；
      // 只给实例不 load 也不 store → getSnapshot 不存在。
      resolveDirectory: () => {
        const directory = ctx.modelDirectories.directoryFor(sessionId);
        return {
          store: directory.store,
          load: () => directory.load()
        };
      },
      providerLabel,
      /**
       * 当前**会话** id —— 「轮换起点」的作用域键。
       *
       * ⚠️⚠️ **必须用宿主在 `inject(sessionId)` 里给的这个**：宿主 dispatch 时
       * 会把同一个 id 作为 `GenerateOptions.sessionId` 传给适配器，而选号层正是
       * 按它查偏好。插件自己编一个 ⇒ 键对不上 ⇒ **选了永远不生效且零报错**。
       */
      sessionId,
      /** 「轮换起点」读取（打开面板时调一次）。`modelId` 用于判「逐模型限流」。 */
      readRotation: (provider, sid, modelId) => rpcCall("account.getRotation", { provider, sessionId: sid, modelId }),
      /**
       * 「轮换起点」写入；`position === null` = 恢复默认起点。
       *
       * ⚠️ 传**位次**（1-based），不是 accountId —— 用户 2026-11-10 要求「跟随位次」：
       *    选「位次 1」后去管理界面拖拽，回来仍是「位次 1」= 新的第 1 个号。
       */
      writeRotation: (provider, sid, position) => rpcCall("account.setRotation", { provider, sessionId: sid, position }),
      readBadge: (provider, options) => rpcCall("usage.badge", { provider, ...options }),
      /**
       * 输入框胶囊 v4 的「全池读数」（`usage.pool`）。
       *
       * ⚠️ 缺省**不带 force**：宿主那边是纯内存读（渠道级余额快照 + 90 天明细账 +
       * Token 账本），零上游请求 —— 面板一展开就打开，不能让它去逐个渠道查余额。
       * 用户在面板里点「刷新」时才传 `{ force: true }`。
       */
      readPool: (options) => rpcCall("usage.pool", options === void 0 ? {} : options),
      /**
       * 聚合 provider「上次**实际**转发成功的渠道」（P3）。
       *
       * ⚠️ 宿主侧该端点是**纯内存读**（零网络零余额查询）—— 徽标在**门控阶段**
       * 就要用它把 `aggregate` 重定向成真实渠道，而门控是同步渲染路径。
       * ⚠️ 返回 `{ provider: null }` 表示无历史 ⇒ 徽标**不渲染**。
       */
      readActiveProvider: (canonicalId) => rpcCall("aggregate.activeProvider", canonicalId === void 0 ? {} : { canonicalId }),
      // ⚠️ **这里曾有一个 `readExpiryOrder` prop，已删除**（真实死代码，审计实测指出）：
      //    它在 `c12b3ab` 上就已**零消费者** —— `AggregatePanel` 自己直接
      //    `rpcCall('aggregate.expiryOrder', {})`（`jet-hub.js`），从不经过本 prop。
      //    本仓库把死代码视为缺陷（会让人以为「面板是通过 prop 取数的」而找错地方）。
      //    ⚠️ **该端点并不存在**（2026-11-23 全仓核实：`jet-hub-rpc.js` 没有
      //    `case 'aggregate.expiryOrder'`，各 `*-rpc.js` 也没有；全仓除这段注释外
      //    只有注释里提到它，没有真实调用方）。原注释写「端点本身仍在」是错的，
      //    会让人以为面板是通过这个端点取数的 —— 别照着它去找。
      //    后端**只有** `aggregate.catalog` 与 `aggregate.activeProvider` 两个聚合端点
      //    （`jet-hub-rpc.js` 里逐个 `case` 数得出来），链路数据走的是 HTTP `/routes`。
      //    这里删掉的只是一个没人用的转发 prop，没有任何功能损失。
      writePreference: (preference) => rpcCall("usage.badgePreference", { preference }),
      /**
       * 「聚合 · 待发」那颗占位小球的高度（用户 2026-12-13 要求：点它就能调）。
       *
       * ⚠️ 读/写都走 `usage.capsuleSize`，存在后端 `ui-settings.json` 的
       *    `capsule.dockH` —— 与面板尺寸同一份配置、同一套跨源共享理由。
       * ⚠️ 返回值里 `value.capsule` 是**后端归一化后**的值（夹到 14–22），
       *    客户端要以它为准，否则显示与落库会分叉。
       */
      /* `rpcCall` 已经 unwrapRpcResult 过一层 ⇒ 这里拿到的是 `{ capsule }`。
         兜底再认一层 `value.capsule`（万一哪天有人改回未解包的调用）。 */
      readCapsule: () => rpcCall("usage.capsuleSize", {}).then((res) => {
        const capsule = res?.capsule ?? res?.value?.capsule;
        return capsule !== null && capsule !== void 0 && typeof capsule === "object" ? capsule : null;
      }),
      writeCapsule: (capsule) => rpcCall("usage.capsuleSize", { capsule }).then((res) => {
        const saved = res?.capsule ?? res?.value?.capsule;
        return saved !== null && saved !== void 0 && typeof saved === "object" ? saved : null;
      }),
      // 自动签到开关（全局一个，不分渠道）：宿主在「打开」时会立刻跑一轮。
      setAutoCheckin: (enabled) => rpcCall("usage.autoCheckin", { enabled }),
      // 关闭那行**常驻**的自动签到状态文字（只关当前这一轮，下一轮会重新出现）。
      dismissAutoCheckin: () => rpcCall("usage.autoCheckin", { dismiss: true }),
      // 一键领取：每日签到 + （buddy / workbuddy 的）成长中心任务。
      //
      // ⚠️ runTasks 缺省**必须为 false** —— 同一个方法也是「每日首次启动自动签到」
      // 的执行体（宿主 auto-checkin 的 claim 回调）。成长一轮单账号 90～270s、
      // 全串行，默认开启等于每次开机自动打几十个上游请求。
      // budgetMs 缺省由宿主取 10 分钟；传 0 或负数表示不限时。
      claimCredits: (provider, runTasks, budgetMs) => rpcCall("credits.claimAll", { provider, runTasks, budgetMs })
    })
  }, UsageBadgeGuarded));
}

    return module.exports;
  }
});
