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
.dim-jh-page { display: flex; flex-direction: column; height: 100%; }
/* 「侧栏」面板的宿主（main 槽）：中央面板自己不留白，只给顶部一条 28px 的
   标题带（插件市场页同款）。设置页里的 .dim-jh-page 则由 SettingsRoot 缩进，
   两条入口共用同一个组件、靠这一层补丁拉开差别。
   ⚠️ 顶部清障**只在 darwin 上叠加**（2026-10-26 修双重预留）：
   Windows 的框架已经把整块内容区按 padding-top: var(--dsh-windows-titlebar-height)
   （40px）下推过标题栏了，而 --dsh-frame-top-clearance 在 Windows 上正是同一个
   40px ⇒ 这里若无条件再叠一次，顶部就空出 40 + 28 + 40 = 108px，用户看到的是
   「卡片上方一大片白」。macOS 的框架不给这层 padding（红绿灯浮在内容上），
   所以只有 darwin 需要补。判据与插件市场页的 .V7pFBG_pageHead 逐字同源。
   ⚠️ 本文件是 JS 模板字符串，注释里**不能出现反引号**（会提前闭合）。 */
.dim-jh-panelHost { box-sizing: border-box; height: 100%; min-height: 0; display: flex; flex-direction: column; padding: 28px 24px 24px; }
[data-platform='darwin'] .dim-jh-panelHost { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.dim-jh-panelHost > .dim-jh-page { flex: 1 1 auto; min-height: 0; }
/* ⚠️ 左右 padding 为 0（2026-10-14）：宿主 SettingsRoot 已经把整个 section
   内容区按 padding 0 24px 24px 缩进了一层（类名 .wCInkW_options，见
   @deepseek-ai/dsh-client-ui-settings-general/SettingsRoot.module.css）。
   此前这里再写 24px，页头就比下方内容（.dim-jh-layout 无 padding）多缩进
   一层，按钮行看起来往里缩、与 provider 列表左边界对不齐。
   改为 0 后页头与内容对齐到同一条 24px 基准线，并净得 48px 横向空间
   （页头按钮多，这 48px 直接决定「渠道原生搜索」开关是否换行）。
   注意：本文件是 JS 模板字符串，注释里不能出现反引号。
   ⚠️ 不要加回来：它省不了任何东西，只会重新制造那层错位。
   ⚠️⚠️ 2026-11-09 审计（P3）：.dim-jh-header 这条规则**已删除** ——
   plugin-src/client/jet-hub.js 里的 header className="dim-jh-header" 在
   2026-11-05 侧边栏重构时整块删掉了，全仓零引用。本文件下面那段
   「留在样式表里的『无引用规则』没有任何价值」自己就是判据，那就不能只删
   brand / brandDesc 而把这条留下。
   ⚠️ 引用位置**不要写行号**（原文写的「第 30-37 行」在两次增删之后就指错了）——
   写引号里的原句，让 grep 自己去定位。 */
/* ⚠️ 页头左侧的标题块**已整块删除**（2026-10-07）：
   ① 「JY First!」标题本体（.dim-jh-brand / .dim-jh-brandName）—— 页头一排已有
      7 个按钮，标题只占宽度、不带任何操作。CSS 一并删除（留在样式表里的
      「无引用规则」没有任何价值，只会在下次重构时被误当成生效样式）。
   ② 副标题「提供商凭据与多账号管理」（.dim-jh-brandDesc）—— 2026-10-06，
      按钮太多，副标题既显示不全又挤占页头高度。
   ⚠️ **两者都不要加回来**：设置页语义由 .dim-jh-page 的 aria-label
   「JY First! Provider 设置」与宿主左侧「JY First!」导航项承担，不丢。 */

/* 布局：对齐 dsh-im 的两栏 */
.dim-jh-layout { display: flex; flex: 1; overflow: hidden; }

/* 左侧导航：align dsh-im .dim-rail */
/* ⚠️ 宽度 228px 是「尽量给右侧让位」与「最长行不出省略号」的交点。算式（含滚动条）：
     可用文字宽 = W − 12(rail padding 6×2) − 2(按钮边框) − 20(按钮 padding 10×2)
                     − 30(图标) − 8(图标间距) − 15(Windows 经典滚动条) = W − 85
     W = 228 ⇒ 可用 **143px**，刚好装得下最长行 WorkBuddy (国际版) —— 它实测要 141px
     （!25 的实测表：200px + 行尾开关时标签只剩 77px、该行超宽 64px ⇒ 77 + 64 = 141）。
   与 !25 的 243px 相比省出 15px，再加上开关移走后消失的那条 8px 空列
   ⇒ 右侧账号区净得约 23px。**再往回收就会截断最长行**（用户已报过一次
   「workbuddy国际版有省略号」），要更窄只能改短 label —— 但那会与
   RaccoonProduct / QODER_CN 等 displayName 的跨文件一致性断言冲突，故未做。
   ⚠️ 测量本身的三条坑（inline 元素 clientWidth 恒 0 会得到假阴性、不能靠行高判折行、
   滚动条吃掉约 15px）见工作区 jet-hub-provider-toggle-notes.md。 */
/* 侧边栏：上段是可滚动的开关列表，下段是固定的操作行（签到/网关/用量/设置）。
   ⚠️ 容器本身**不再滚动**（overflow 交给 .dim-jh-railScroll）—— 否则操作行
   会跟着列表一起滚走，用户必须滚到底才能看到「设置」。 */
.dim-jh-rail { width: 228px; border-right: 1px solid var(--dsw-alias-border-default, #e5e5e5); display: flex; flex-direction: column; min-height: 0; }
.dim-jh-railScroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 6px; display: grid; align-content: start; gap: 8px; }
/* 底部操作行：四个按钮**等分**一行（228px 窄栏里必须 nowrap）。
   算账：3 个汉字 × 11px + 左右各 4px padding = 41px，四个 = 164px，
   加 3 个 4px 间距 = 176px，加左右各 6px padding = 188px < 228px。 */
.dim-jh-railActions { flex: none; display: flex; flex-wrap: nowrap; align-items: center; gap: 4px; padding: 8px 6px; border-top: 1px solid var(--dsw-alias-border-default, #e5e5e5); }
.dim-jh-railActions > .dim-jh-btn { flex: 1 1 0; min-width: 0; padding: 6px 4px; font-size: 11px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: inline-flex; align-items: center; justify-content: center; gap: 4px; }
.dim-jh-railActions > .dim-jh-btn:disabled { cursor: default; }

/* 每个 provider 按钮：align dsh-im .dim-channel */
/* padding 与图标间距比 !25 各收窄 2px（12→10、10→8）：这两处是**纯开销**，
   省下的每一像素都直接变成标签可用宽度，比加宽 rail 划算 —— 正是靠这 4px
   才把「不截断」所需的 rail 宽度从 232px 压到 228px。 */
.dim-jh-provider { width: 100%; min-height: 48px; display: grid; grid-template-columns: 30px minmax(0, 1fr); align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l2, #eef0f3); border-radius: 14px; color: inherit; background: var(--dsw-alias-bg-layer-3, #fff); box-shadow: 0 2px 8px rgb(31 35 41 / 3%); font: inherit; text-align: left; cursor: pointer; transition: border-color .16s ease, background .16s ease, box-shadow .16s ease; }
.dim-jh-provider:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 25%, var(--dsw-alias-border-l2, #eef0f3)); background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 2%, var(--dsw-alias-bg-layer-3, #fff)); box-shadow: 0 5px 16px rgb(31 35 41 / 5%); }
.dim-jh-provider[aria-selected="true"] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 43%, var(--dsw-alias-border-l2, #dfe1e5)); color: var(--dsw-alias-brand-primary, #1677ff); background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 12%, var(--dsw-alias-bg-layer-3, #fff)); box-shadow: 0 3px 12px rgb(51 112 255 / 7%); }
.dim-jh-provider:focus-visible { outline: none; border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 72%, var(--dsw-alias-border-l2, #dfe1e5)); box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 24%, transparent) inset, 0 3px 12px rgb(51 112 255 / 7%); }

/* 图标容器：align dsh-im .dim-logo */
.dim-jh-providerIcon { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 9px; box-shadow: 0 1px 3px rgb(31 35 41 / 7%); overflow: hidden; }
.dim-jh-providerIcon img { display: block; width: 20px; height: 20px; border-radius: 2px; }
.dim-jh-providerIcon.codearts { background: white; }
/* MonkeyCode（国内站 / 国际站）：官方 logo 是透明底 + 黑绿猴子头像 ⇒ 白底容器。
   ⚠️ 两个站点共用同一个 logoClass 之外的图标素材，但 logoClass 各自是
      monkeycode / monkeycode —— 国际站的 logoClass 也是 monkeycode（见 registry），
      故这里一条规则覆盖两行。 */
.dim-jh-providerIcon.monkeycode { background: white; }
/* 百智云：官方 favicon 是透明底 + 深灰单色图形（已去掉 dark-mode 变白）⇒ 白底容器。 */
/* 腾讯 Marvis：占位图标自带蓝底 ⇒ 容器底色用白，避免与蓝底叠加偏色。 */
.dim-jh-providerIcon.marvis { background: white; }
.dim-jh-providerIcon.baizhi { background: white; }
.dim-jh-providerIcon.buddy { background: white; }
.dim-jh-providerIcon.workbuddy { background: white; }
.dim-jh-providerIcon.lobsterai { background: white; }
.dim-jh-providerIcon.qoder { background: white; }
/* Qoder 中国版：官方 ICO 缩图，白底容器中对比度足够。 */
.dim-jh-providerIcon.qodercn { background: white; }
.dim-jh-providerIcon.trae { background: white; }
/* Raccoon Work（商汤）：官方图标是深蓝底白色面具，白底容器中显示清晰。 */
.dim-jh-providerIcon.raccoon { background: white; }
/* MiniMax Code（中国版）：官方 logo **自带浅蓝底** #7DC6FF，白底容器中显示清晰。
   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里**不能出现反引号**（会提前终止）。 */
.dim-jh-providerIcon.minimax { background: white; }
/* MiniMax Code（国际版）：与上面中国版**共用同一个 logo**，故同样给白底容器。
   ⚠️ 每个 logoClass 都必须各自声明背景（本文件没有兜底规则），漏了会让该行容器
      没有底色、与其它行视觉不一致 —— 与 officeace 那次「注释失实且无守卫」同型。 */
.dim-jh-providerIcon.minimaxintl { background: white; }
/*
 * ZCode（智谱）：图标自带深色圆角底 + 青色 Z，本身即完整图形，
 * 故容器保持透明（加白底反而会出现一圈突兀的方块）。
 */
.dim-jh-providerIcon.zcode { background: transparent; }
/* Gemini Code Assist：内联 SVG 自带蓝紫渐变星形，白底容器中显示清晰。
   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里**不能出现反引号**（会提前终止）。 */
.dim-jh-providerIcon.gemini { background: white; }
/* Accio（阿里）：内联 SVG 自带品牌橙圆角方块 + 白色 A 字，白底容器中显示清晰。
   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里**不能出现反引号**（会提前终止）。 */
.dim-jh-providerIcon.accio { background: white; }
/* OfficeAce（华为 MaaS / 果办）：内联 SVG **自带不透明红底 + 白字 OA**，
   故容器用 transparent（与 zcode 同因：图标自己不透明，再叠白底是多余的）。
   ⚠️ 这一条是 2026-10-13 合并审计补的 —— 此前 provider-icons.js 的注释
      声称「样式见本文件」，而本文件**零命中 officeace**（注释失实且无守卫）。
   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里**不能出现反引号**（会提前终止）。 */
.dim-jh-providerIcon.officeace { background: transparent; }
/* AStudio：内联 SVG 自带不透明品牌蓝底 + 白字 A，容器白底与其它内联 SVG 家一致。 */
.dim-jh-providerIcon.astudio { background: white; }
/* 超级麦吉（Magicrew）：官方 favicon 自带紫蓝渐变圆底，本身即完整图形，
   故容器保持透明（与 zcode / officeace / codely 同因：图标自己不透明，再叠白底多余）。
   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里不能出现反引号（会提前终止）。 */
.dim-jh-providerIcon.magicrew { background: transparent; }
.dim-jh-providerIcon.doubao { background: transparent; }
/* 聚合 provider：内联 SVG（三渠道汇聚），白底容器中显示清晰。
   ⚠️ 加这一条是必要的 —— 上面每家的 logoClass 都各自声明了背景，
      没有兜底规则，缺了会让聚合的图标容器**没有背景**（与其它行不一致）。 */
.dim-jh-providerIcon.aggregate { background: white; }
/* Codely（Unity 团结引擎）：内联 SVG 自带深灰圆角底 + 白色 U，本身即完整图形，
   故容器保持透明（与 zcode / officeace 同因：图标自己不透明，再叠白底是多余的）。
   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里不能出现反引号（会提前终止）。 */
.dim-jh-providerIcon.codely { background: transparent; }

/* provider 文案：align dsh-im .dim-channelCopy */
.dim-jh-providerLabel { min-width: 0; display: grid; }
.dim-jh-providerLabel strong { overflow: hidden; color: inherit; font-size: 14px; line-height: 20px; font-weight: 680; text-overflow: ellipsis; white-space: nowrap; }

/* ── 供应商级一键开关（左侧 rail 的分组 + 行尾开关）── */
/* 分组：与 rail 同为 grid，组之间留出间隔。分组只是展示分组，不改变声明顺序。 */
.dim-jh-railGroup { display: grid; gap: 8px; }
.dim-jh-railGroup + .dim-jh-railGroup { margin-top: 10px; }
.dim-jh-railGroupTitle { padding: 2px 4px 0; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 每行：只有一个选择按钮（开关已搬到页头的「供应商开关」弹窗）。
   ⚠️ 列宽仍写 minmax(0, 1fr) 而不是 1fr：grid 项的 min-width 默认 auto，
   长供应商名会把行撑宽、撑出 rail（与模型行那次「开关不可见」的缺陷同型）。
   ⚠️ **不要再留第二列**：!25 时代这里是 minmax(0, 1fr) auto 给行尾开关用；
   开关移走后那一列虽为 0 宽，**8px 的列间距却照样计入**，于是在卡片右侧
   留下一条看着像「rail 没铺满」的空白。用户报障原话：
   「去掉开关后右边有片空白，要省略让右边的账号池区域显示更宽」。 */
.dim-jh-providerRow { display: grid; grid-template-columns: minmax(0, 1fr); }
.dim-jh-railPinned { display: grid; gap: 8px; padding-bottom: 10px; margin-bottom: 2px; border-bottom: 1px dashed var(--dsw-alias-border-l2, #e5e6eb); }
.dim-jh-provider--pinned { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 40%, var(--dsw-alias-border-l2, #eef0f3)); background: linear-gradient(135deg, color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 16%, var(--dsw-alias-bg-layer-3, #fff)), var(--dsw-alias-bg-layer-3, #fff) 75%); }
.dim-jh-providerSub { overflow: hidden; font-size: 11px; line-height: 15px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #8f959e); text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-providerRow .dim-jh-provider { min-width: 0; }
/* 已关闭的供应商整行置灰（2026-11-06 用户要求「已关闭的供应商置灰」）。
   ⚠️ 只降不透明度、**不改布局** —— 行高/宽度必须与打开态逐像素一致，否则
   「已打开」组与「已关闭」组的分界会随状态变化而跳动。
   ⚠️ **只灰按钮，不灰开关**：开关在关闭态本来就是灰色的，再叠一层不透明度
   会让用户以为它不可点 —— 而它恰恰是唯一能把供应商打开的东西。
   ⚠️ **选中态不置灰**：用户正在看的那一家必须保持清晰。 */
.dim-jh-providerRowClosed .dim-jh-provider:not([aria-selected='true']) { opacity: .55; }
.dim-jh-providerRowClosed .dim-jh-provider:not([aria-selected='true']):hover { opacity: .78; }

/* 右侧面板。
   ⚠️ 2026-10-26 用户要求「页头滚动时应该只滚动账号列表」：本容器改为
   **纵向 flex**，把「谁滚动」这件事交给子组件自己决定 ——
   .dim-jh-accountSection 内部只让 .dim-jh-accountList 滚，
   .dim-jh-aggPanel 自己滚。若本容器仍是普通块级 + overflow-y: auto，
   滚动会发生在**它**身上 ⇒ 账号管理页的标题/提示/按钮组跟着一起滚走。
   ⚠️ overflow-y: auto 保留为兜底（子项没撑开时仍能滚），正常路径下不会出现滚动条。 */
.dim-jh-panel { flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 24px; overflow-y: auto; }
.dim-jh-empty { text-align: center; padding: 40px; color: var(--dsw-alias-label-tertiary, #888); }
.dim-jh-empty p { margin: 8px 0; font-size: 14px; }

/* 账号卡片 */
.dim-jh-accountCard { position: relative; border: 1px solid var(--dsw-alias-border-l2, #eef0f3); border-radius: 14px; padding: 14px 16px; margin-bottom: 10px; background: var(--dsw-alias-bg-layer-3, #fff); box-shadow: 0 2px 8px rgb(31 35 41 / 3%); transition: border-color .16s ease, box-shadow .16s ease, opacity .16s ease; }
.dim-jh-accountCard:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 22%, var(--dsw-alias-border-l2, #eef0f3)); box-shadow: 0 5px 16px rgb(31 35 41 / 5%); }
.dim-jh-accountCard[data-enabled="false"] { opacity: 0.62; }

/* 拖拽排序 */
/* 抓取柄：独立的小区域，避免与卡片内的按钮/文本选择冲突 */
.dim-jh-dragHandle { flex: none; width: 16px; height: 20px; display: flex; align-items: center; justify-content: center; cursor: grab; color: var(--dsw-alias-label-tertiary, #9aa0a6); font-size: 12px; line-height: 1; letter-spacing: -1px; user-select: none; border-radius: 4px; }
.dim-jh-dragHandle:hover { color: var(--dsw-alias-label-secondary, #5f6672); background: rgb(31 35 41 / 5%); }
.dim-jh-dragHandle:active { cursor: grabbing; }
/* 正在被拖动的卡片：淡出以表明它已"拿起" */
.dim-jh-accountCard[data-dragging="true"] { opacity: 0.4; border-style: dashed; }
/* 拖拽悬停的目标位置：插入线。上方=插到该卡片之前，下方=之后。 */
.dim-jh-accountCard[data-dropBefore="true"]::before { content: ''; position: absolute; left: 0; right: 0; top: -6px; height: 3px; border-radius: 2px; background: var(--dsw-alias-brand-primary, #1677ff); }
.dim-jh-accountCard[data-dropAfter="true"]::after { content: ''; position: absolute; left: 0; right: 0; bottom: -6px; height: 3px; border-radius: 2px; background: var(--dsw-alias-brand-primary, #1677ff); }
/* 序号徽标：让当前优先级一目了然（顺序即自动选号优先级） */
.dim-jh-accountOrder { flex: none; min-width: 18px; padding: 0 5px; border-radius: 6px; font-size: 11px; line-height: 17px; font-weight: 600; text-align: center; color: var(--dsw-alias-label-secondary, #5f6672); background: rgb(31 35 41 / 6%); }
/* 排序提示：与按钮组同处 .dim-jh-panelHead 第二行（用户 2026-10-26
   「将按钮行合并到文案行最右侧」，随后「文案改为一行显示」）。
   ⚠️ white-space: nowrap 是这次需求的核心：提示必须单行，不随窗口变窄折行。
   折行会让第二行变成两行高、把按钮组挤到垂直居中的怪位置，观感也乱。
   ⚠️ flex: 0 1 auto 而**不是** 1 1 0：1 1 0 的基准宽是 0，nowrap 下浏览器
   仍按 min-content 撑开，结果是「要么整行、要么溢出」；0 1 auto 按内容宽
   起算，配合 min-width: 0 才能在空间不足时真正收缩。
   ⚠️ overflow: hidden + text-overflow: ellipsis 是 nowrap 的必要配套：
   没有它们，窄窗口下文本会溢出到按钮组底下互相压字。省略号是最后手段，
   完整文案挂在元素的 title 上，悬停仍可读全。
   ⚠️ 上下 margin 归零：这一行的高度由两者中较高者决定，旧值 margin: 0 0 10px
   是「独占一行」时代的遗留，留着会在按钮组下方多出一截空隙。 */
.dim-jh-orderHint { flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8f959e); }

/* 「严格手动顺序」开关行（只在走余额分档的渠道渲染，见 jet-hub.js 的 canStrictOrder）。
   ⚠️ 与 .dim-jh-orderHint 同在一行：开关在左、说明在右，说明块 flex: 1 1 auto
   + min-width: 0 让它在窄面板下省略，而不是把开关挤出可视区。
   ⚠️ 本文件是模板字符串，注释里绝不能出现反引号。 */
.dim-jh-orderMode { display: flex; flex: 0 1 auto; align-items: center; gap: 8px; min-width: 0; }
.dim-jh-orderModeHint { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8f959e); }

/* 顶部一行：状态点 + 名称 + 状态标签 */
.dim-jh-accountTop { display: flex; align-items: center; gap: 8px; }
.dim-jh-accountStatus { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-label-tertiary, #9aa0a6); }
.dim-jh-accountStatus[data-on="true"] { background: var(--dsw-alias-state-success-primary, #22c55e); box-shadow: 0 0 0 3px rgb(34 197 94 / 14%); }
.dim-jh-accountName { flex: 1 1 auto; min-width: 0; overflow: hidden; font-size: 14px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-accountTag { flex: none; padding: 1px 8px; border-radius: 999px; font-size: 11px; line-height: 17px; font-weight: 500; }
.dim-jh-accountTag[data-tone="on"] { color: #15803d; background: rgb(34 197 94 / 12%); }
.dim-jh-accountTag[data-tone="off"] { color: var(--dsw-alias-label-tertiary, #8f959e); background: rgb(143 149 158 / 12%); }
/* 「限额中」标记：与 metaRow 的 warn 同色系，让「沉到底部的原因」一眼可辨。 */
.dim-jh-accountTag[data-tone="warn"] { color: #b45309; background: rgb(227 116 0 / 12%); }
/* 状态徽章兼作启停开关（用户 2026-10-26：把底部「停用」按钮的功能合并进来）。
   ⚠️ 只加「可点」的观感，不动 data-tone 的配色 —— 绿 / 灰两态与合并前逐字一致。 */
/* 用户反馈「不明显」（2026-10-26）：只给 cursor 不够 —— 胶囊本身太像一个
   纯展示标签。加 1px 边框，把它做成按钮的样子。
   ⚠️ 边框会让盒子长 2px（上下各 1px），故 padding 各减 1px 抵掉，
   与旁边的静态标签（如「限额中」）**保持等高** —— 同一行里两枚标签差
   2px 高度非常显眼。
   ⚠️ 先给 transparent 兜底再按 tone 上色：这样即使以后新增 tone，
   也不会有哪一态突然变高。 */
.dim-jh-accountTag[data-clickable="true"] { cursor: pointer; user-select: none; padding: 0 7px; border: 1px solid transparent; }
.dim-jh-accountTag[data-clickable="true"][data-tone="on"] { border-color: rgb(34 197 94 / 45%); }
.dim-jh-accountTag[data-clickable="true"][data-tone="off"] { border-color: rgb(143 149 158 / 40%); }
.dim-jh-accountTag[data-clickable="true"]:hover { filter: brightness(0.94); }
/* hover 时把边框也压深：只靠背景亮度变化，在浅色主题下几乎看不出。 */
.dim-jh-accountTag[data-clickable="true"][data-tone="on"]:hover { border-color: var(--dsw-alias-state-success-primary, #15803d); }
.dim-jh-accountTag[data-clickable="true"][data-tone="off"]:hover { border-color: var(--dsw-alias-label-tertiary, #8f959e); }
.dim-jh-accountTag[data-clickable="true"]:active { transform: translateY(1px); }
/* 焦点圈：去掉它等于把「键盘可达」退化回只能用鼠标。 */
.dim-jh-accountTag[data-clickable="true"]:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #1677ff); outline-offset: 1px; }

/* 元信息：键值对齐的网格 */
/* ⚠️ 2026-10-27 用户报障「面板在仅设置页时按钮与信息重叠，其次将积分和详细积分
   进行分行处理，避免越界」：本容器同时是**容器查询的锚点**
   （见下方 @container 块）。设置页里的卡片比侧栏窄一截，同一套 nowrap 布局
   在那边会溢出到右侧按钮列上。
   ⚠️ container-type: inline-size 只影响本容器的**宽度计算**（让内部按容器宽
   而不是视口宽做响应式），不改变它自身的盒模型 —— 把它挂在这里而不是整个
   .dim-jh-accountCard 上，是为了把影响面收到元信息区，不碰卡片的拖拽指示线
   （那两条 ::before / ::after 是相对卡片定位的）。 */
.dim-jh-accountMeta { display: grid; gap: 3px; margin: 8px 0 0; container-type: inline-size; }
.dim-jh-metaRow { display: grid; grid-template-columns: 52px minmax(0, 1fr); align-items: baseline; gap: 8px; }
.dim-jh-metaRow dt { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8f959e); }
.dim-jh-metaRow dd { min-width: 0; margin: 0; overflow: hidden; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-metaRow dd[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary, #e37400); }
/* 积分未取到时的弱化提示。与 warn 区分：这不是异常，只是还没有数据 */
.dim-jh-metaRow dd[data-tone="muted"] { color: var(--dsw-alias-label-tertiary, #8f959e); }
.dim-jh-metaRow code { padding: 1px 5px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2, #f4f5f7); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }

/* 账号卡片上的积分余额。
   覆盖 metaRow 的 overflow:hidden / nowrap —— 这里要的是横向排列的
   数值 + 次要说明，而 dd 默认样式是为单行截断文本准备的。

   ⚠️⚠️ 2026-10-27 用户报障「面板在仅设置页时按钮与信息重叠」的**根因就在
   这一行**：原先这里是 display: flex + overflow: visible，而父规则
   .dim-jh-metaRow dd 带 white-space: nowrap ⇒ 那一整串
   「永久 1670.57 · 长期 500 · 临期 200」被当成**一个不可断行的整体**按内容宽
   撑开；dd 的宽度又被 minmax(0, 1fr) 钉住 ⇒ 内容直接画到右侧按钮列上
   （设置页卡片窄，症状最明显；侧栏宽，看不出来）。

   ★ 用户 2026-10-27 定稿方案：「详细积分也别换行了，就继续在后面，越界部分
   使用 ... 替代，悬浮可看详情」。故这里**不换行**（nowrap），越界走省略号，
   完整内容挂在 title 上（见 CreditBalanceRow 的 title 计算）。

   ⚠️⚠️ **不能保留 display: flex**：text-overflow: ellipsis 在 flex 容器上
   **不生效**（它只作用于块级容器的行内内容），实测表现为「flex 子项各自
   nowrap 撑开、整行照样溢出」。故改成 block，子元素回到 inline 流。
   ⚠️ 子元素之间的间距不再由 flex gap 提供，改由下面那条
   > * + * 的 margin-left 给 —— 否则改成 inline 后各段会黏成一团。
   ⚠️ 父规则已有的 text-overflow / overflow 不再被覆盖（这里刻意**不写**
   overflow: visible），省略号才能生效。 */
.dim-jh-metaRow dd.dim-jh-creditValue { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* inline 化：让主数值、分桶、独立池、资源包计数排在同一条不可断行的行内流里，
   省略号才有「一个整体被截断」的语义。 */
.dim-jh-metaRow dd.dim-jh-creditValue > * { display: inline; }
/* 段间间距（替代原 flex gap: 6px）。用相邻兄弟选择器，首段不带左边距。 */
.dim-jh-metaRow dd.dim-jh-creditValue > * + * { margin-left: 6px; }
.dim-jh-creditTotal { font-size: 13px; font-weight: 600; color: var(--dsw-alias-brand-primary, #1677ff); font-variant-numeric: tabular-nums; }
.dim-jh-creditPackages { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 分桶说明（三档带色）：永久绿 / 长期黄 / 临期红 + 倒计时（用户 2026-10-12）。
   ⚠️ 颜色语义与 credit-expiry.js 的 expirySplitParts 一一对应：
     permanent（服务端没给到期时间，真·永久）→ ok 绿
     longTerm（有到期时间但还早）              → warn 黄
     expiring（窗口内，再不用就作废）          → error 红
   ⚠️ 与 .dim-jh-badgeNotePart 同一套 tone 变量（深浅主题各自有定义）。 */
.dim-jh-creditPoolPart { font-size: 11px; font-variant-numeric: tabular-nums; }
.dim-jh-creditPoolPart[data-tone="ok"] { color: var(--dsw-alias-state-success-primary, #15803d); }
.dim-jh-creditPoolPart[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary, #b45309); }
.dim-jh-creditPoolPart[data-tone="error"] { color: var(--dsw-alias-state-error-primary, #d93025); }
.dim-jh-creditPoolPart[data-tone="muted"] { color: var(--dsw-alias-label-tertiary, #8f959e); }
.dim-jh-creditPoolSep { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 已失效额度：弱化的橙色提示，与主数值的蓝色明确区分 */
.dim-jh-creditExpired { font-size: 11px; color: #b45309; }
/* 用量（本月消耗）—— 三审 F🟡-8：与「已失效额度」同级但中性色，不得混成橙色警告 */
.dim-jh-creditUsage { font-size: 11px; color: var(--dsw-alias-label-tertiary, #6b7280); }
/* 独立池（AStudio 星火积分等）：与上方三档分桶并列的事实标注。
   用中性灰而**不是** warn 橙 —— 它不是「快过期」的告警，而是「这笔钱不能混用」
   的说明；用橙色会与临期档抢注意力。 */
.dim-jh-creditExclusive { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8f959e); }

/* 限额重置徽章行 */
.dim-jh-rateLimits { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; }
.dim-jh-rateLimitsLabel { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8f959e); }

/* 账号级封禁横幅（Gitee issue IKS2MV，2026-11-01）。
   ⚠️ 必须与「限流」视觉上**明显不同**：限流是黄字徽章（.dim-jh-ttlBadge，会自己好），
   封禁是**整块红色**底纹（整个账号不可用、只能重新登录）—— 用户报障的核心就是
   「8 个被封的号在面板上和好号长得一样」。
   ⚠️ 危险色用设计变量而不是硬编码红，深色模式下才不刺眼。 */
.dim-jh-policyBlocked { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; margin-top: 8px; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-danger, #f3b1ad); background: var(--dsw-alias-bg-danger, #fdecea); }
.dim-jh-policyBlockedLabel { font-size: 12px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-danger, #b3261e); }
.dim-jh-policyBlockedMsg { font-size: 11px; line-height: 18px; color: var(--dsw-alias-label-danger, #b3261e); opacity: 0.85; }
.dim-jh-policyBlockedHint { flex-basis: 100%; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8f959e); }

/* 操作按钮：横向一行，右对齐。
   ⚠️ flex-wrap: nowrap 是**有意**的（2026-10-26 之前就是），理由是账号卡片
   在侧栏里足够宽、行内按钮排成一条更好看。但它在**窄容器**（仅设置页那种
   宽度）里会让按钮组溢出卡片右边缘 —— 与积分文字重叠的那个报障同源。
   ⇒ 窄容器改由下方 @container 块覆盖成 wrap，宽容器逐字不变。
   ⚠️ 别直接把这里改成 wrap：宽容器下 nowrap + flex-end 是「按钮贴右、
   不换行」的既定观感，改了会波及侧栏（用户明确说那边不用处理）。 */
.dim-jh-accountActions { display: flex; flex-direction: row; flex-wrap: nowrap; justify-content: flex-end; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l2, #f0f1f3); }

/* 带操作按钮的积分行：第三列 auto 让按钮贴最右（用户报障「底部那排按钮
   别单独占一行」）。⚠️ 只有传了 actions 的调用方才带这个类名 —— 其余
   provider 的 .dim-jh-metaRow 仍是两列，逐字不变。 */
.dim-jh-metaRow--actions { grid-template-columns: 52px minmax(0, 1fr) auto; }
.dim-jh-accountMeta--modelscope > .dim-jh-metaRow { grid-template-columns: 64px minmax(0, 1fr); }
.dim-jh-accountMeta--modelscope > .dim-jh-metaRow--actions { grid-template-columns: 64px minmax(0, 1fr) auto; }
/* 挂进积分行后就不再需要「独立成行」的那些装饰（上边距 / 分隔线），
   否则会在按钮上方多出一条线并撑高行距。
   align-self: center 覆盖 metaRow 的 baseline —— 按钮是 flex 容器，
   按基线对齐会贴到文字基线下方。 */
.dim-jh-metaRow--actions .dim-jh-accountActions { margin-top: 0; padding-top: 0; border-top: 0; align-self: center; }

/* ── 窄容器（仅设置页那种宽度）：积分行改成两行，按钮组独占第二行 ──
   ⚠️⚠️ 2026-10-27 用户报障「面板在仅设置页时按钮与信息重叠」的**第二处根因**：
   三列 grid（52px | minmax(0,1fr) | auto）里按钮列是 auto ⇒ 它按内容宽
   吃走固定宽度，剩下给积分列的空间在设置页里只有 ~200px；而积分列里塞着
   主数值 + 三档分桶 + 独立池 + 资源包计数四五段文字。**光靠换行还不够**：
   换行只是把溢出从横向变成纵向，行高会涨到三四行，按钮仍与文字挨在同一行。

   正解是**结构换行**：容器窄时把第三列（按钮组）下移一行独占整宽 ——
   标签与积分占第一行，按钮组占第二行右对齐。侧栏宽度足够，不触发本块，
   观感与改动前逐字一致（用户明说「仅在侧栏显示的话，宽度足够，可以考虑
   不用处理」）。

   ⚠️ 阈值 420px 的由来：设置页里的卡片内容宽实测约 300–380px（弹层左右
   各留白 + rail 不出现），侧栏里约 520–700px。取 420 落在两档之间，两侧
   都有余量 —— 不要为了「更保险」往上调，那会把侧栏也拖进两行布局。
   ⚠️ 必须用 @container 而不是 @media：媒体查询看的是**视口**宽，而同一
   个组件在两处入口的宽度差来自**容器**（设置弹层 vs 中央面板），视口完全
   可能一样宽 —— 用 media 会得到「两处同时变/同时不变」的错误行为。
   ⚠️ 容器查询锚点是上面 .dim-jh-accountMeta 的 container-type: inline-size；
   删掉那一行，本块**整段静默失效**（浏览器不会报错，只是不匹配）。 */
@container (max-width: 420px) {
  /* 标签与积分占第一行，按钮组换到第二行并贴右。
     ⚠️ grid-template-areas 比数格子稳：三列变两行时不用重算列宽。
     ⚠️ align-items: start 覆盖基础规则的 baseline —— 窄容器下 dt / dd /
     按钮组各自独占一格，baseline 会让空标签把行高撑歪。 */
  .dim-jh-accountMeta--modelscope > .dim-jh-metaRow--actions,
  .dim-jh-metaRow--actions {
    grid-template-columns: 52px minmax(0, 1fr);
    grid-template-areas:
      "label value"
      "actions actions";
    row-gap: 6px;
    align-items: start;
  }
  .dim-jh-metaRow--actions > dt { grid-area: label; }
  .dim-jh-metaRow--actions > dd.dim-jh-creditValue { grid-area: value; }
  /* ⚠️ 这里**不再**让主数值独占一行（用户 2026-10-27 定稿：「详细积分也别
     换行了，就继续在后面，越界部分使用 ... 替代」）。积分行本身已是
     nowrap + ellipsis 的**单行**，窄容器下由省略号收尾、悬浮看全 ——
     再让它占整行只会把行数从 1 变成 2，与用户要求相反。 */
  /* ⚠️ 按钮组在第一列起、跨两列：它现在是整行，justify-content: flex-end
     让按钮贴右，与宽容器下的视觉位置一致（用户不会觉得按钮「跑到左边」）。 */
  .dim-jh-metaRow--actions > .dim-jh-accountActions {
    grid-area: actions;
    grid-column: 1 / -1;
    justify-content: flex-end;
    align-self: start;
    /* ⚠️ 窄容器下**允许换行**：这一行有 5～6 个按钮（新手任务 / 重测 / 重置 /
       测试 / 代理 / 令牌 / 删除），整行宽度在 300px 级容器里放不下 ——
       nowrap 会把最后一个（删除）推出卡片外，用户看不到也点不到。
       宽容器仍是 nowrap（见基础规则），观感不变。 */
    flex-wrap: wrap;
    /* 与上方积分行拉开一点距离，否则按钮紧贴积分文字。 */
    margin-top: 2px;
  }
}

/* 按钮：align dsh-im .dim-deliveryButton */
.dim-jh-btn { font-size: 12px; line-height: 18px; padding: 4px 12px; border: 1px solid var(--dsw-alias-border-l2, #dfe1e5); border-radius: 8px; background: var(--dsw-alias-bg-layer-3, #fff); cursor: pointer; color: var(--dsw-alias-label-primary, #1f2329); white-space: nowrap; transition: border-color .15s ease, background .15s ease, color .15s ease; }
.dim-jh-btn:hover:not(:disabled):not([aria-disabled='true']) { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 40%, var(--dsw-alias-border-l2, #dfe1e5)); color: var(--dsw-alias-brand-primary, #1677ff); background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 6%, var(--dsw-alias-bg-layer-3, #fff)); }
.dim-jh-btn[data-kind="primary"] { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #1677ff)); color: var(--dsw-alias-label-primary-foreground, #fff); border-color: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #1677ff)); }
.dim-jh-btn[data-kind="primary"]:hover:not(:disabled):not([aria-disabled='true']) { background: var(--dsw-alias-button-primary-hover, #0f5fce); border-color: var(--dsw-alias-button-primary-hover, #0f5fce); color: var(--dsw-alias-label-primary-foreground, #fff); }
.dim-jh-btn[data-kind="danger"] { color: var(--dsw-alias-state-error-primary, #d93025); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 35%, var(--dsw-alias-border-l2, #dfe1e5)); }
.dim-jh-btn[data-kind="danger"]:hover:not(:disabled) { color: var(--dsw-alias-label-danger, #b3261e); border-color: var(--dsw-alias-state-error-primary, #d93025); background: rgb(217 48 37 / 6%); }
.dim-jh-btn:disabled { opacity: 0.5; cursor: default; }

/* 设置弹窗里的一个分区（供应商 / 定时签到 / 备份与恢复 / 渠道原生搜索）。
   ⚠️ 2026-11-05 之前它是页头下方的**下拉卡片**（.dim-jh-checkinPanel，
   配 .dim-jh-checkinWrap 做定位锚点）；页头整个删掉、四个按钮搬进侧边栏
   底部之后，那五条规则全部失去 DOM 对应，已删除。 */
.dim-jh-settingsSection { display: flex; flex-direction: column; gap: 8px; }
.dim-jh-settingsSectionTitle { font-size: 13px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); }
/* 分区之间的分隔线：设置弹窗现在有 5 个分区（供应商 / 定时签到 / 备份恢复 /
   渠道原生搜索 / 思考强度），只靠 gap 已经分不清边界（用户 2026-11-11 报障
   「设置界面怎么出现下拉条了」时，视觉上也正是一整片挤在一起）。
   ⚠️ 用 border-top 而不是加 margin：margin 会让「内容超限」更早发生，
   而这里要的恰恰是把同样的内容**排得更紧、更清晰**。
   首个分区不画线（:first-child），否则顶部多一条悬空横线。 */
.dim-jh-settingsSection + .dim-jh-settingsSection { padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1, #eef0f3); }
/* 开关 + 文字的一行（可点区只包开关与文字，不包整行 —— 同 .dim-jh-checkinToggle
   的既有口径：包整行会让行尾空白也变成命中区）。 */
/* ⚠️ 允许换行：文案较长，窄弹窗下必须能折到第二行，否则会把弹窗撑出横向滚动条
   （横向滚动条会把右侧内容推出可视区，是本仓库踩过的形态）。 */
.dim-jh-settingsToggleLine { display: inline-flex; align-items: flex-start; gap: 8px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #4e5969); cursor: pointer; user-select: none; }
.dim-jh-settingsToggleLine > input { flex: none; margin-top: 3px; }
.dim-jh-settingsToggleLineFailed { color: var(--dsw-alias-label-tertiary, #8f959e); }
.dim-jh-settingsToggleText { min-width: 0; }
/* 分区内的说明文字：比 .dim-jh-modalHint 更紧（后者带 10px 顶边距，在分区里
   会把每个分区都撑高，5 个分区累计就是用户看到的那条滚动条）。 */
.dim-jh-settingsNote { margin: 0; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 分区内的行内失败提示（读取不到宿主状态等）：必须显眼但不喧宾夺主。 */
.dim-jh-settingsInlineFail { padding: 6px 8px; border-radius: 6px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 8%, transparent); font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-danger, #b3261e); }
.dim-jh-settingsSectionActions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dim-jh-checkinRow { display: flex; align-items: center; gap: 8px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #4e5969); }
.dim-jh-checkinRow > label { flex: none; }
/* 开关 + 紧邻文字的可点区（用户 2026-10-31：「按钮范围有点大啊」）。
   ⚠️ 只包开关和文字、**不包整行**：label 的语义是「点任意位置都切换 input」，
   包整行会让行尾空白也变成命中区。inline-flex 让可点区贴合内容。 */
.dim-jh-checkinToggle { flex: none; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; }
.dim-jh-checkinTime { width: 92px; padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l2, #dfe1e5); border-radius: 6px; background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-label-primary, #1f2329); font: inherit; font-size: 12px; }
.dim-jh-checkinTime:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #1677ff); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 20%, transparent); }
.dim-jh-checkinHint { font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-tertiary, #8f959e); }
.dim-jh-checkinStatus { margin-top: 2px; padding: 6px 8px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #4e5969); }
/* 「还没读回来」的骨架：**固定高度、无文字**（2026-11-01 审计 P3-1）。
   旧实现渲染一句「状态读取中…」，RPC 回来后替换成真值 ⇒ 用户看到文字闪一下
   （原始报障）。骨架保持同样高度，替换时不产生跳动。 */
.dim-jh-checkinStatusLoading { min-height: 34px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); opacity: 0.6; }


/* 纯图标按钮（如「领取新手任务」的礼物图标）。
   ⚠️ 存在的理由：.dim-jh-accountActions 是 flex-wrap: nowrap，
   行内已有 5 个文字按钮，再加一个「领取新手任务」会被挤出容器（用户报障）。
   故把它压成等宽等高的方形图标按钮，文案移到 title tooltip。
   正方形靠固定 padding（左右 = 上下）实现，不依赖内容宽度。
   ⚠️ 本文件整体是一个 JS 模板字符串，注释里**不能出现反引号** —— 会提前
   终止字符串（本次构建失败的成因）。 */
.dim-jh-iconBtn { display: inline-flex; align-items: center; justify-content: center; padding: 4px 8px; min-width: 26px; }
.dim-jh-iconBtn svg { display: block; }
/* 图标 + 短文字（如「模型列表」的列表图标 + 「模型」二字）。
   ⚠️ 与 .dim-jh-iconBtn 的区别：那个是纯图标（正方形，文案全在 title 里），
   这个是「图标打头、文字收尾」，横向排列且保留 6px 间距 —— 没有这条间距，
   svg 会紧贴文字，看着像一个怪字符。
   ⚠️ 本文件整体是 JS 模板字符串，注释里绝不能出现反引号（本行因此红过多次）。 */
.dim-jh-iconTextBtn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
.dim-jh-iconTextBtn svg { display: block; flex: none; }
/* 加载态：图标自转（「刷新积分」换图标后没有文字可换，只能靠动效表达进行中）。
   ⚠️ 必须尊重 prefers-reduced-motion —— 前庭功能敏感的用户会被旋转动画伤到，
   这是无障碍硬要求，不是可选项。降级后仍有 .dim-jh-btn:disabled 的 .5 透明度可辨识。
   ⚠️ 两条选择器缺一不可：纯图标按钮（刷新积分 / 新建账号 / 删除）用
   .dim-jh-iconBtn，而「图标 + 短文字」按钮（模型、永久积分）用
   .dim-jh-iconTextBtn —— 只写前者时，后者的图标在加载态**不会转**，
   用户眼神落在图标上就以为没点上。
   ⚠️ 本文件整体是 JS 模板字符串，注释里绝不能出现反引号（本行就因此红过一次）。 */
@keyframes dim-jh-spin { to { transform: rotate(360deg); } }
.dim-jh-iconBtn[data-loading="true"] svg,
.dim-jh-iconTextBtn[data-loading="true"] svg { animation: dim-jh-spin .9s linear infinite; }
@media (prefers-reduced-motion: reduce) {
  .dim-jh-iconBtn[data-loading="true"] svg,
  .dim-jh-iconTextBtn[data-loading="true"] svg { animation: none; }
}

/* 限流 TTL 徽章 */
.dim-jh-ttlBadge { display: inline-block; padding: 1px 8px; border-radius: 999px; background: rgb(227 116 0 / 10%); color: #b45309; font-size: 11px; line-height: 17px; font-weight: 500; }

/* 面板标题区：标题独占一行，操作按钮另起一行。
   此前用单行 space-between 把标题与 5 个按钮挤在一起，面板一窄就溢出被裁掉。

   ⚠️⚠️ **刻意不写 align-items（= 默认 stretch）**（2026-10-21 合并审计的**根因修法**）。

   原先这里是 align-items: flex-start ⇒ panelHead 是 column flex、交叉轴是**水平**
   ⇒ 每个子项按 fit-content 收缩到 **max-content**。后果是**一整类**「窄条/贴左」缺陷，
   而不只是账号卡片那一格：

   - .dim-jh-accountList：单账号时卡片缩成 ~257px 窄条（多账号时被那句约 1200px 长的
     排序提示撑宽，所以只有单账号暴露）—— 这是用户真机看到的那一格；
   - .dim-jh-probeNotice / .dim-jh-empty / 补偿卡片：**短文案**时渲染成带边框背景的
     **窄药丸**；其中 .dim-jh-empty 的加载文案 正在读取账号列表… 还带
     text-align: center ⇒ 每次开面板都看到一句**贴左**的加载提示（最常被看到的一格）。

   ⇒ 去掉 align-items 让全部子项 stretch 到面板宽，**一次修好账号列表 + 7 个兄弟**。

   ⚠️ **本次唯一的可见行为变化**：.dim-jh-headerActions 有 justify-content: center，
   而它此前是 max-content 宽（没有空余可分配 ⇒ 居中不生效、观感贴左）；现在它整宽 ⇒
   按钮总宽小于面板宽时**真的居中**（这正是它声明 center 的本意）。
   ⚠️ 2026-10-26 起改为贴右（见下方 .dim-jh-headerActions 段落），本段只保留
   「不要改回 flex-start」这条仍然成立的结论。

   ⚠️ **不要**把它改回 flex-start：那会同时复发上面那一整类缺陷
   （而下面 .dim-jh-accountList 那两条规则只能兜住账号列表这一格）。

   ⚠️ 2026-10-26 由 column 改为 **row + wrap**（用户要求「将按钮行合并到
   文案行最右侧」）。布局契约（同日第三次改后，账号列表已移出本容器）：
     第一行 = .dim-jh-panelTitle（flex: 1 0 100% 强制独占）
     第二行起 = 各条 .dim-jh-probeNotice（flex: 1 0 100% 各占一整行，见下方规则）
     最后一行 = .dim-jh-orderHint（flex: 0 1 auto）+ .dim-jh-headerActions
              （margin-left: auto 贴右）
   ⚠️ 账号列表**不再**是本容器的子项（它挪到 .dim-jh-accountSection 下，
   由那里负责滚动）—— 所以本容器里没有「第三行起 = accountList」那条了。
   ⚠️ 三个子项的 flex-basis 是**互相依赖**的：任何一项改成 auto，那一行就会
   与相邻项挤在一起。改布局时三处一起看，别只改一处。
   ⚠️ align-items: center 让「提示 + 按钮组」那一行里两种高度的元素垂直居中对齐。 */
.dim-jh-panelHead { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 16px; }
/* 标题行：标题 + 最右侧的「供应商开关」图标（2026-11-06 用户要求）。
   ⚠️ **为什么必须包一层 .dim-jh-panelTitleRow**：2026-10-26 用户要求
   「标题独占一整行、按钮组另起一行」，靠的是 flex: 1 0 100%。如果直接
   把图标作为 .dim-jh-panelTitle 的兄弟塞进 panelHead，标题就必须改成
   flex: 1 1 auto 才能与图标同行 —— 而那样**标题行 + 图标 + 按钮组会挤在
   同一行**（1400px 下有约 930px 富余，wrap 不会触发），2026-10-26 的需求
   就破了。包一层 flex 行容器既能保住「独占一行」，又能让图标靠右。
   ⚠️ 包容器**只对标题安全** —— 状态提示（.dim-jh-probeNotice）必须仍是
   panelHead 的**直接**子节点，别跟着包。
   ⚠️ min-width: 0 是必需的：flex item 默认 min-width: auto，长 provider
   名（如「MagiCrew (国际版) 账号管理」）会把图标挤出可视区。
   ⚠️ 本仓库第 N 次踩同一个坑：**CSS 注释里不能出现反引号** —— 会提前
   闭合 STYLES 模板字符串，而 node --check / tsc 都发现不了（闭合后仍是
   合法 JS），只有 esbuild 打包时报 Expected ";" but found "flex"。 */
.dim-jh-panelHead > .dim-jh-panelTitleRow { flex: 1 0 100%; display: flex; align-items: center; gap: 10px; }
.dim-jh-panelTitleRow > .dim-jh-panelTitle { flex: 1 1 auto; min-width: 0; }
/* 标题行右侧的「供应商开关」：36×20 的滑动开关，蓝色 = 已启用。
   ⚠️ 两态用 aria-checked 而不是 :checked —— 它是 button role=switch，
   不是 input type=checkbox。这样键盘推进由浏览器原生处理，视觉只跟
   aria 属性走，不会出现「视觉开着但可访问性上是关的」。
   ⚠️ 禁用态用 opacity 而不是 display: none —— 用户要能看到「这里有开关，
   只是现在点不了」（原因在 title 里）。
   ⚠️⚠️ 2026-11-09 审计（F1）：**选择器必须挂 [aria-disabled='true']
   而不是 :disabled** —— 那个按钮已经改用 aria-disabled + 点击早退
   （Chromium 不为 disabled 的控件显示原生 tooltip ⇒ 原因读不到）。
   改回 :disabled 会让「点不动」变成「看不出点不动也看不出为什么」。 */
.dim-jh-providerSwitch { flex: none; position: relative; width: 36px; height: 20px; padding: 0; border: 0; border-radius: 999px; background: #c9cdd4; cursor: pointer; transition: background-color .15s ease; }
.dim-jh-providerSwitch[aria-checked='true'] { background: var(--dsw-alias-brand-primary, #1677ff); }
.dim-jh-providerSwitch[aria-disabled='true'] { opacity: .5; cursor: default; }
.dim-jh-providerSwitchThumb { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .15); transition: transform .15s ease; }
.dim-jh-providerSwitch[aria-checked='true'] .dim-jh-providerSwitchThumb { background: var(--dsw-alias-label-primary-foreground, #fff); }
.dim-jh-providerSwitch[aria-checked='true'] .dim-jh-providerSwitchThumb { transform: translateX(16px); }
/* 面板级状态提示（探测结果 / 锁定状态 / 领取结果 / 新手任务 / 登录链接 / 补偿卡）。
   ⚠️ 2026-10-26 用户要求「信息应该在按钮行上方行，而不是下方行」：这些提示
   已从 section 直接子节点搬进 panelHead、排在按钮组之前，**必须各占一整行**。
   缺了 flex: 1 0 100% 这条，它们是 flex: 0 1 auto 的，会与按钮组挤在同一行 ——
   正是「补偿积分已领取」被挤到按钮组右侧那个报障的形态。
   ⚠️ margin-bottom 归零：行间距由 panelHead 的 gap: 10px 统一给，
   两套间距并存会让提示与按钮行之间多出一截。
   ⚠️ 必须是**直接子级**选择器：若哪天有人给这些提示包一层容器，本规则
   与下面那两条 tone 规则会一起失效（它们全部挂在直接子级上）。 */
.dim-jh-panelHead > .dim-jh-probeNotice { flex: 1 0 100%; margin-bottom: 0; }
/* 账号管理页：整页是一个纵向 flex，**只有账号列表滚动**（用户 2026-10-26
   「页头滚动时应该只滚动账号列表」）。
   布局契约：
     第一行 .dim-jh-panelHead   —— flex: none，页头恒在顶部，不参与滚动
     第二行 .dim-jh-accountList —— flex: 1 1 auto + min-height: 0 + overflow-y: auto
                                    （以及「正在读取 / 空态」那几个 .dim-jh-empty）
   ⚠️ min-height: 0 是必需的：flex 子项默认 min-height: auto，内容多时它会被
   撑到内容高而不是收缩，于是滚动条又跑回 .dim-jh-panel 上，页头照旧跟着滚。
   ⚠️ 非列表态（loading / error / 空账号）用的是 .dim-jh-empty，同样给 flex: 1 1 auto
   让它在剩余空间里居中，而不是把 section 撑出滚动。 */
.dim-jh-accountSection { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.dim-jh-accountSection > .dim-jh-panelHead { flex: none; }
.dim-jh-accountSection > .dim-jh-empty { flex: 1 1 auto; min-height: 0; overflow-y: auto; }

/* 账号列表容器：宽度与账号数量无关，并且**它就是滚动容器**
   （用户 2026-10-26「页头滚动时应该只滚动账号列表」）。
   ⚠️ 2026-10-26 第二次改：本容器此前是 .dim-jh-panelHead 的子项
   （那时用 flex: 1 0 100% 靠 wrap 强制独占一行）。现在它在
   .dim-jh-accountSection（**纵向** flex）里，那套 basis: 100% 的写法
   在纵向主轴下等于「高度取满容器且不许收缩」⇒ 内容多时直接溢出、
   滚动条跑回 .dim-jh-panel 上，页头又开始跟着滚。
   正确写法是 flex: 1 1 auto + min-height: 0 + overflow-y: auto。
   ⚠️ 根因已在上面 .dim-jh-panelHead 修掉（去掉 align-items: flex-start），
      故 align-self 现在是**冗余兜底** —— 保留是刻意的：万一有人把
      align-items: flex-start 改回来，账号列表（用户唯一明确报障过的那一格）仍正确。
   ⚠️ min-width: 0 在纵向 flex 的**交叉轴**方向是惰性声明，保留只为将来
      本容器改成横向排布时承重；**不要**把它当成「账号列表靠它才整宽」。 */
.dim-jh-accountList { flex: 1 1 auto; align-self: stretch; min-width: 0; min-height: 0; overflow-y: auto; }
.dim-jh-accountList > .dim-jh-accountCard { width: 100%; box-sizing: border-box; }
.dim-jh-panelTitle { margin: 0; font-size: 16px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); }

/* 操作按钮组。**两类页头共用同一个类名**，对齐方式不同：
   ① 全局页头（.dim-jh-header 内）：供应商 / 一键签到 / 备份 / 恢复 / 网关 /
      Token 用量 / 渠道原生搜索 —— **居中**；
   ② 账号管理页头（.dim-jh-panelHead 内）：模型列表 / 刷新 / 一键领取积分 /
      重测所有 / 重置所有 / 新建账号 —— **贴右**（与排序提示同一行）。
   ⚠️ 故基础规则写**居中**，贴右只在 .dim-jh-panelHead 的直接子级选择器下覆盖。
   2026-10-26 我先直接把基础规则改成 flex-end，结果把全局页头那排按钮也
   一起拖到了最右（用户截图报障「供应商…渠道原生搜索按钮行应该保持居中」）——
   共用类名改默认值会波及另一处，这是本文件最常犯的一类错。
   ⚠️ 允许换行：按钮数量随 provider / 状态变化，固定单行在窄窗口下必然溢出。
   ⚠️ 本文件 CSS 装在**模板字符串**里 —— 注释内绝不能出现反引号，否则提前
   闭合、esbuild 报 "Expected ; but found ..." 并把指针指到注释行（2026-10-07
   在同一天内踩了两次，故把这条写进最常改的页头段落）。
   ⚠️ 页头左侧标题块（.dim-jh-brand / .dim-jh-brandName）已删除（2026-10-07）。
   ⚠️ 全局页头的对齐历经三次调整，**当前是居中**：
   ① 有标题时：space-between 靠标题把按钮推到右边；
   ② 标题删除后：改 flex: 1 + 默认左对齐（贴左，注释原话「保持原观感」）；
   ③ 2026-10-14：用户要求改**居中**（justify-content: center）——
      按钮组是页头唯一内容，居中让整排在视觉上更平衡，也不与下方内容左边界打架。
   ⚠️ 居中与 flex: 1 1 auto 并存是**必需的**：去掉 flex 后容器宽度收缩到内容宽，
   justify-content 就没有可分配的空间、视觉上退回贴左。 */
.dim-jh-headerActions { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; flex: 1 1 auto; min-width: 0; }

/* 账号管理页头里的那一组**贴右**（用户 2026-10-26「将按钮行合并到文案行最右侧」）：
   margin-left: auto 是主手段（排序提示存在时把它顶到最右），
   justify-content: flex-end 是兜底（提示为 null、本组独占一行时同样贴右）。
   ⚠️ 两条缺一不可：只留 flex-end 时提示会与按钮组之间留一大段空白；
   只留 auto 时「账号 ≤ 1、提示不渲染」那种状态下按钮组会贴左。
   ⚠️ flex: 1 1 auto 在这里的作用是让本组吃掉第二行的剩余宽度，
   auto 外边距才有效（若本组收缩到内容宽，auto 外边距没有可分配空间，
   视觉上会贴着提示末尾而不是贴右）。 */
.dim-jh-panelHead > .dim-jh-headerActions { justify-content: flex-end; margin-left: auto; }

/* 上一次「重测 / 重置」的结果提示 */
.dim-jh-probeNotice { margin-bottom: 12px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2, #eef0f3); background: var(--dsw-alias-bg-layer-2, #f7f8fa); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); }
.dim-jh-probeNotice[data-tone="ok"] { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 35%, var(--dsw-alias-border-l2, #eef0f3)); background: rgb(34 197 94 / 8%); color: #15803d; }
.dim-jh-probeNotice[data-tone="warn"] { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #e37400) 35%, var(--dsw-alias-border-l2, #eef0f3)); background: rgb(227 116 0 / 8%); color: #b45309; }
.dim-jh-probeNotice[data-tone="error"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 35%, var(--dsw-alias-border-l2, #eef0f3)); background: rgb(217 48 37 / 8%); color: var(--dsw-alias-label-danger, #b3261e); }
.dim-jh-probeDetails { margin: 6px 0 0; padding-left: 18px; display: grid; gap: 2px; max-height: 200px; overflow-y: auto; -webkit-overflow-scrolling: touch; }
.dim-jh-probeDetails li { font-size: 12px; line-height: 18px; }
/* 签到结果通知：头部加「可关闭」，让长报错不再只能重进设置才能消掉。 */
.dim-jh-claimNotice { position: relative; padding-right: 34px; }
.dim-jh-claimNoticeClose { position: absolute; top: 8px; right: 8px; width: 22px; height: 22px; display: grid; place-items: center; border: none; border-radius: 6px; background: transparent; color: inherit; font-size: 15px; line-height: 1; cursor: pointer; opacity: .55; }
.dim-jh-claimNoticeClose:hover { opacity: 1; background: rgb(127 127 127 / 12%); }

/* 全局统计带（JY First! 页头下方：tab 按钮组与「已打开 / 已关闭」列表之间）。
   三格：总积分 / 剩余积分 / 账号数量（用户 2026-10-22 指定，其余已移除）。
   ⚠️ 跨 provider 求和是用户明确要求的聚合口径，数值仅作总量参考；
      「按单位分列」那条红线只约束一键签到的提示文案，不约束这里。 */
.dim-jh-globalStats { flex: none; display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 24px 0; }
/* min-width 给到 120px：积分动辄 5~7 位（如 1,234,567.89），96px 会把数字挤出卡片。 */
.dim-jh-globalStat { flex: 1 1 120px; min-width: 120px; display: flex; flex-direction: column; gap: 2px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2, #eef0f3); border-left-width: 3px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
.dim-jh-globalStat[data-tone="info"] { border-left-color: #3370ff; }
/* ⚠️⚠️ 这三条**必须**走 var(--dsw-alias-…, 回退值)，不能裸写语义色。
   PR #29 首版就是裸写的（#22c55e / #e37400 / #d93025），被
   tests/unit/jet-hub-styles-theme-tokens.spec.ts 当场抓住（3 条 offender）——
   那是 PR #54 建立的红线：裸写会让「宿主换主题时统计带的色条不跟」，
   而回退值写错又会「悄悄换掉主题色」。回退值逐字取自该 spec 的
   FALLBACK_SNAPSHOT 白名单（新增组合必须先证明是原值再登记，不许顺手加）。
   ℹ️ info / muted 两格的 #3370ff / #8f959e **刻意保留裸字面量**：
   它们不在该 spec 的 SEMANTIC 表里（表只覆盖 error/danger/success/warn 四类），
   强行包 var 反而要新增一条未登记的回退组合。 */
.dim-jh-globalStat[data-tone="ok"] { border-left-color: var(--dsw-alias-state-success-primary, #22c55e); }
.dim-jh-globalStat[data-tone="warn"] { border-left-color: var(--dsw-alias-state-warn-primary, #e37400); }
.dim-jh-globalStat[data-tone="danger"] { border-left-color: var(--dsw-alias-state-error-primary, #d93025); }
.dim-jh-globalStat[data-tone="muted"] { border-left-color: #8f959e; }
/* 字号取法：标签比正文小一档（12px vs 13px）、数值大两档（20px）。
   目的是让统计带读起来是「同一层级的摘要」而不是新的一层，避免与下方账号卡片标题（16px）打架。 */
.dim-jh-globalStatLabel { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8f959e); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dim-jh-globalStatValue { font-size: 20px; line-height: 26px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); font-variant-numeric: tabular-nums; }
.dim-jh-globalStatUnit { margin-left: 2px; font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 窄屏（手机 / 侧栏收窄）：数值降一档；格子最小 104px 靠 wrap 自动折行，不出现横向溢出。 */
@media (max-width: 720px) {
  .dim-jh-globalStats { gap: 6px; margin: 8px 12px 0; }
  .dim-jh-globalStat { flex: 1 1 104px; min-width: 104px; padding: 6px 10px; }
  .dim-jh-globalStatLabel { font-size: 11px; line-height: 16px; }
  .dim-jh-globalStatValue { font-size: 16px; line-height: 22px; }
}
/* 授权链接 + 复制按钮同行。链接不设 min-width: 0 时，300+ 字符的 URL 会把按钮顶出可视区。 */
.dim-jh-loginLinkRow { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 6px; }
.dim-jh-loginLink { flex: 1 1 240px; min-width: 0; color: var(--dsw-alias-link); word-break: break-all; }
/* 复制失败时把链接变成一次点击全选，用户能直接 Ctrl+C。 */
.dim-jh-loginLinkRow[data-copy-state="failed"] .dim-jh-loginLink { user-select: all; }

/* 登录弹窗 */
.dim-jh-loginOverlay { position: fixed; inset: 0; background: rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.dim-jh-loginDialog { background: var(--dsw-alias-bg-layer-1, #fff); border-radius: 12px; padding: 24px; min-width: 320px; box-shadow: 0 8px 32px rgba(0,0,0,0.15); }
.dim-jh-loginDialog h3 { margin: 0 0 8px; font-size: 16px; }
.dim-jh-loginDialog p { font-size: 13px; color: var(--dsw-alias-label-secondary, #555); margin: 0 0 16px; }
.dim-jh-loginActions { display: flex; gap: 8px; justify-content: flex-end; }

/* ── 模型列表弹窗（「显示列表」） ── */
/* 复用登录弹窗的遮罩模式：fixed 覆盖全屏，z-index 高于设置页内容。
   3000 高于 .dim-jh-loginOverlay 的 1000，保证两个弹窗同时存在时模型列表在上。 */
.dim-jh-modalOverlay { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(0,0,0,0.32); }
/* ⚠️ .dim-jh-modalOverlay--top（顶部锚定修饰类）已于 2026-10-26 **整体删除**，
   全仓已无任何 className 用到它。它当初存在的理由（2026-10-07 真实报障
   「输入文字后整个弹框的位置会发生改变，有点突兀」）并没有消失：
   align-items: center 会把「弹窗高度变化」直接翻译成「整体位置跳动」——
   模型列表弹窗搜索后从 32 项变 3 项，实测 top 从 4px 跳到 187px。
   当时的解法是把上边缘钉死在顶部（flex-start + 8vh）。
   现在用户要求**所有弹窗一律居中**（视觉一致性优先），故改为
   「居中 + 给弹窗兜一个 min-height」，把高度变化区间压到 (min-height, max-height]。
   见下方 .dim-jh-modal 的 min-height 注释。
   ⚠️ 若日后仍有「弹窗上下跳」的报障，正解是给**列表型**弹窗固定 height，
   而不是把本修饰类加回来（加回来就等于又一次违反「全部居中」）。
   ⚠️ 本文件整体是 JS 模板字符串，注释里**不能出现反引号**（会提前终止字符串）。 */
/* 弹窗本体：max-height 按视口封顶，min-height 兜住居中时的跳动幅度。
   min-height 取 300px 的由来：模型列表 3 项时内容高约 260px，兜到 300 后
   与「32 项撑满 640px」的位移差从约 380px 降到约 340px —— 仍有位移，但
   视觉上不再像「跳了一下」；再往上兜（如 480px）会让表单型小弹窗空出一大片。 */
.dim-jh-modal { display: flex; flex-direction: column; width: min(560px, 100%); min-height: min(300px, calc(100vh - 48px)); max-height: min(640px, calc(100vh - 48px)); padding: 20px 22px; border-radius: 14px; background: var(--dsw-alias-bg-layer-1, #fff); box-shadow: 0 16px 48px rgba(0,0,0,0.22); }
/* Token 用量弹窗：比通用弹窗宽一档（960px），高度上限 700px（2026-10-26 用户指定）。
   ⚠️ 这里同时把 min-height 压回 0：通用 .dim-jh-modal 的 min-height 是 300px
   （为居中时兜住「列表变短导致整体跳动」），但本弹窗的内容永远够高，
   那条兜底只会让它下边框多空出一截 —— 本弹窗要的是「上下收紧」。
   max-height 取 700px：比通用 640px 高、比原 820px 矮；1080p 下遮罩内边距
   24px×2 之后仍有余量，汇总区 3 张卡片 + 明细表十余行的常见形态不出滚动条。 */
.dim-jh-modal--ledger { width: min(960px, 100%); min-height: 0; max-height: min(700px, calc(100vh - 48px)); }
.dim-jh-modalHead { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dim-jh-modalTitle { min-width: 0; display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px; font-size: 15px; line-height: 22px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); }
.dim-jh-modalSubtitle { overflow: hidden; font-size: 12px; line-height: 18px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #8f959e); text-overflow: ellipsis; white-space: nowrap; }
/* 头部右侧按钮组与标题里的计数徽标 */
.dim-jh-modelPanelActions { flex: none; display: flex; align-items: center; gap: 8px; }
.dim-jh-modelPanelCount { font-size: 12px; line-height: 18px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #8f959e); }
.dim-jh-modalHint { flex: none; margin: 10px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 弹窗提示里的强调词：danger=危险操作（覆盖/不可撤销），warn=警示（妥善保管） */
.dim-jh-emph-danger { color: var(--dsw-alias-label-danger, #b3261e); font-weight: 600; }
.dim-jh-emph-warn { color: #b45309; font-weight: 600; }
.dim-jh-modal .dim-jh-probeNotice { flex: none; margin: 10px 0 0; }
/* .dim-jh-modelBulkBar（模型列表顶部「打开全部 / 关闭全部」工具条）已于
   2026-10-26 随按钮一起删除。分组按钮走 .dim-jh-modelGroupBtn，不受影响。
   ⚠️ 本条注释里**不能**出现反引号：STYLES 整段是模板字符串，写一个就提前闭合。 */
/* 搜索 + 状态筛选条（Cline 目录近 500 条，没有它就只能一页页翻）。
   允许换行：窄面板下搜索框与三个状态按钮放不进一行。 */
.dim-jh-modelFilterBar { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
/* 搜索框占据剩余宽度，最小 140px —— 再窄就输不下有意义的模型名片段。 */
.dim-jh-modelSearch { flex: 1 1 140px; min-width: 140px; width: auto; }
.dim-jh-modelStatusFilter { flex: none; display: flex; align-items: center; gap: 6px; }
/* 选中的筛选按钮高亮：三个按钮外观一致时用户看不出当前筛的是什么。 */
.dim-jh-modelStatusFilter .dim-jh-btn[data-active="true"] { border-color: var(--dsw-alias-brand-primary, #1677ff); color: var(--dsw-alias-brand-primary, #1677ff); background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 10%, var(--dsw-alias-bg-layer-3, #fff)); font-weight: 600; }
/* 设置弹窗容器：**单独抬高上限**（用户 2026-11-11 报障「设置界面出现下拉条」）。
   ⚠️ 根因不是「少写了一条 CSS」，而是**内容变多了**：设置弹窗从 4 个分区变成 5 个
   （新增「思考强度」），而 .dim-jh-modal 的 max-height 是 640px ⇒ 刚好越界，
   于是列表区开始滚动。这里只改设置弹窗这一处，**不动 .dim-jh-modal 的通用上限**
   —— 其它弹窗（模型中心等）内容本来就少，抬高它们会让空弹窗显得突兀。
   ⚠️ 仍保留滚动能力（overflow 在 .dim-jh-modalBody 上不变）：窗口很矮时
   （笔记本 768p）必须还能滚，否则底部按钮会被裁掉、用户点不到「完成」。 */
.dim-jh-settingsModal { max-height: min(760px, calc(100vh - 48px)); }
/* 列表区独立滚动：头部与说明固定，模型多时只滚中间 */
/* ⚠️ overflow-x: hidden 是**兜底**，不是主修复（主修复见下方 grid 的 minmax）。
   没有它时，任何一行的偶然溢出都会让整个弹窗出现横向滚动条，而横向滚动条会把
   每一行的**开关**一起推出可视区 —— 用户报障「开关在最右边，要横向滑动才看得到」。
   ⚠️ 本文件整体是 JS 模板字符串，注释里**不能出现反引号**（会提前终止字符串，
   本次就因此构建失败过一次）—— 说明 CSS 属性时一律不加反引号。 */
.dim-jh-modalBody { flex: 1 1 auto; min-height: 0; margin-top: 10px; overflow-y: auto; overflow-x: hidden; }
.dim-jh-modalBody .dim-jh-empty { padding: 24px; }

/* 每行一个模型：左侧名称 + id，右侧开关 */
/* ⚠️ grid-template-columns: minmax(0, 1fr) 是**必须的**，不能省。
   单列 grid 的列宽默认是 auto，而 grid 项的 min-width 默认也是 auto ——
   两者叠加会让列宽按**最宽内容**撑开，于是长 id 把行推宽、行末的开关被挤出
   弹窗右边缘（真实缺陷：Cline 有 300 个 id 超过 20 字符，几乎每行都中招，
   表现为「开关在最后，需要横向滑动，我看不到」）。
   minmax(0, 1fr) 把列的最小宽度显式压到 0，行才会跟着容器收缩。 */
.dim-jh-modelList { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
/* 行本身是 grid 项也是 flex 容器，两处都需要 min-width: 0 才允许收缩。 */
.dim-jh-modelRow { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 7px 8px; border-radius: 8px; cursor: pointer; transition: background .15s ease; }
.dim-jh-modelRow:hover { background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
/* 已关闭的模型整体降透明度：一眼能看出哪些被隐藏了 */
.dim-jh-modelRow[data-disabled="true"] .dim-jh-modelInfo { opacity: 0.5; }

/* 行首的供应商图标（2026-10-26，用户要求「所有页面供应商和模型左侧 + 图标」）。
   ⚠️ .dim-jh-providerIcon 的基类尺寸是 30px —— 那是给左栏 rail 的 48px 高按钮
   用的；模型行 padding 只有 7px，直接套会顶高整行、把行距撑开。
   故这里用**后代选择器**就地收窄，不动基类（rail 与两处弹窗共用同一枚 class）。
   flex: none 是必需的：同行的 .dim-jh-modelInfo 是 flex: 1 1 auto，
   图标若参与收缩会被长模型名挤成一条线。
   阴影也去掉 —— 22px 的方块配 30px 的那层投影会显脏。 */
.dim-jh-modelRow > .dim-jh-providerIcon { flex: none; width: 22px; height: 22px; border-radius: 6px; box-shadow: none; }
.dim-jh-modelRow > .dim-jh-providerIcon img { width: 15px; height: 15px; }
/* 已关闭的模型连图标一起降透明度：只淡文字会让图标显得「亮着但不可用」。 */
.dim-jh-modelRow[data-disabled="true"] > .dim-jh-providerIcon { opacity: 0.5; }

/* 「供应商开关」弹窗的行拖拽（2026-10-06）。
   视觉语言与账号卡片（.dim-jh-accountCard[data-dragging] 系）完全一致：
   源行淡出虚线、落点行画插入线。
   ⚠️ 这几行**必须带 .dim-jh-modal 作用域前缀**：.dim-jh-modelRow 是共享类名，
   ModelToggle（模型列表弹窗）与 GatewayPanel 也在用它们。那些行不设
   data-dropBefore/After，伪元素无 content 故不渲染，但给它们挂 position:relative
   仍是作用域过宽 —— 将来任一处加 absolute 子元素都会莫名受影响。
   与既有的 .dim-jh-modal .dim-jh-probeNotice 同一收窄惯例。
   ⚠️⚠️ 本文件整体是一个 JS **模板字符串**：注释里**禁止**出现反引号，
   否则会提前终止字符串、把后面的 CSS 当成代码解析（实测报 TS2304）。 */
.dim-jh-modal .dim-jh-modelRow { position: relative; }
.dim-jh-modal .dim-jh-modelRow[data-dragging="true"] { opacity: 0.4; border-style: dashed; }
.dim-jh-modal .dim-jh-modelRow[data-dropBefore="true"]::before { content: ''; position: absolute; left: 0; right: 0; top: -5px; height: 3px; border-radius: 2px; background: var(--dsw-alias-brand-primary, #1677ff); }
.dim-jh-modal .dim-jh-modelRow[data-dropAfter="true"]::after { content: ''; position: absolute; left: 0; right: 0; bottom: -5px; height: 3px; border-radius: 2px; background: var(--dsw-alias-brand-primary, #1677ff); }
/* 拖拽柄在弹窗行里略收窄：行高比账号卡片矮（padding 7px vs 14px），
   16px 宽的柄会顶着模型名，缩到 14px 并把 gap 让出来。 */
.dim-jh-modal .dim-jh-modelRow .dim-jh-dragHandle { width: 14px; }
.dim-jh-modelInfo { flex: 1 1 auto; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
/* 模型介绍（2026-11-17）：独占第二行。
   ⚠️ flex-wrap **只在有介绍的行上开**（.dim-jh-modelInfo[data-desc="true"]）：
   这个类是共享的，网关弹窗与供应商开关弹窗的每一行也用，它们没有第二行子元素，
   不该被本家需求顺带改变换行行为（远场风险为零才是零）。
   ⚠️ flex: 0 0 100% 是**承重**的 —— 父容器允许换行 + 本元素占满一行 ⇒ 自然换行。
   这样不需要给 .dim-jh-modelInfo 改成列方向、也不需要包一层容器（包裹会把
   name/id 从**直接子元素**变成孙元素，而 model-benefit-hint.spec.ts 的
   「角标在 id 之前」读的正是直接子元素顺序）。
   ⚠️ 没有介绍的模型这一格根本不存在（客户端判 undefined 不渲染）⇒ 行高与旧版一致。
   颜色/字号用行尾灰字口径，与 .dim-jh-modelId 拉开层级。
   ⚠️ 注释里**不许**出现反引号：本文件是内联在 JS 模板字符串里的，一个反引号
   就会终止字符串，esbuild 会报 "Expected ";" but found ..."（已踩过一次）。 */
.dim-jh-modelInfo[data-desc="true"] { flex-wrap: wrap; }
.dim-jh-modelDesc { flex: 0 0 100%; min-width: 0; overflow: hidden; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8f959e); text-overflow: ellipsis; white-space: nowrap; }
/* 名称与 id 都必须能收缩（min-width: 0 + 可收缩的 flex-basis），否则长内容会
   顶宽整行。展示名优先保留，故 id 另加 max-width 上限。
   ⚠️ id 早期是 flex: none（拒绝收缩）—— 那正是「开关被挤出可视区」最直接的成因。 */
.dim-jh-modelName { flex: 0 1 auto; min-width: 0; overflow: hidden; font-size: 13px; line-height: 19px; font-weight: 500; color: var(--dsw-alias-label-primary, #1f2329); text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-modelId { flex: 0 1 auto; min-width: 0; max-width: 46%; overflow: hidden; padding: 1px 5px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2, #f4f5f7); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8f959e); text-overflow: ellipsis; white-space: nowrap; }

/* ── 模型能力标记（如「可发图片」）──
   ⚠️ 只标在**支持**的那一类模型上：不标 = 不支持。这样用户扫一眼清单就知道
   哪些模型能发图，不必靠撞一次 unsupported_content 才发现。
   flex: none 是必需的 —— 它是行尾的固定标签，参与收缩会被 id/name 挤没。 */
.dim-jh-modelBadge { flex: none; padding: 1px 6px; border-radius: 5px; background: var(--dsw-alias-color-success-light, #e8ffea); color: var(--dsw-alias-color-success, #00875a); font-size: 11px; line-height: 16px; white-space: nowrap; }

/* ── 已下架（失效）模型（2026-10-06 复审 !66）──
   ⚠️ **必须放在上面 .dim-jh-modelName / .dim-jh-modelId 基础规则之后**：
   tests/unit/model-filter.spec.ts 的 ruleOf() 按**源码顺序**取第一条匹配规则，
   把带 [data-dead] 的规则写在前面会让它误取到本块、跳过基础规则。
   ⚠️⚠️ **本块内禁止出现反引号**（AGENTS.md 红线：样式是模板字符串，注释里的
   反引号会提前闭合模板；tests/unit/zcode-channel-dialog.spec.ts 有专门用例守着）。
   与「已关闭」**必须视觉可区分**：一个是用户的主动选择（开关可拨回），
   一个是系统判定上游已移除（只能点「重新显示」恢复）。若长得一样，用户会去拨
   那个根本不存在的开关，于是以为「模型被吞了、插件有 bug」。
   ⇒ 用左侧警示竖条 + 琥珀色角标，与「已关闭」的纯淡出区分开。 */
.dim-jh-modelRow[data-dead="true"] { box-shadow: inset 3px 0 0 var(--dsw-alias-warning, #d48806); }
.dim-jh-modelRow[data-dead="true"] .dim-jh-modelInfo { opacity: 1; }
.dim-jh-modelRow[data-dead="true"] .dim-jh-modelName { color: var(--dsw-alias-warning, #d48806); }
.dim-jh-modelDead {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-warning, #d48806);
  background: color-mix(in srgb, var(--dsw-alias-warning, #d48806) 12%, transparent);
}
/* ── 「需福利包」角标（Gitee issue IKJOF7）──
   标在「只由 benefit（免费额度）通道提供」的模型上：这类模型不带 maas_type 头
   会回 002002009.404，纯积分制账号则先被 4004.200 拒、降级重试后仍是 404 ——
   用户看到的最终错误与「模型名写错」同形，看不出真正原因。
   ⚠️ 与「已下架」**必须视觉可区分**：已下架是琥珀色 + 整行左侧竖条 + 名字变琥珀
   （那是「上游拿掉了」）；本角标是**信息性**的，只染这一枚标签、不动整行、不动
   名字与开关 —— 用户仍可正常开关它（换账号后就能用）。
   ⚠️ 本块内禁止出现反引号（样式是模板字符串，注释里的反引号会提前闭合模板）。 */
.dim-jh-modelBenefitOnly {
  flex: none;
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary, #8f959e);
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary, #8f959e) 14%, transparent);
}
.dim-jh-modelRestore {
  flex: none;
  padding: 2px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--dsw-alias-text-secondary, #4e5969);
  background: var(--dsw-alias-bg-layer-2, #f7f8fa);
  border: 1px solid var(--dsw-alias-border-l2, #dfe1e5);
  cursor: pointer;
}
.dim-jh-modelRestore:hover:not(:disabled) {
  color: var(--dsw-alias-brand-primary, #1677ff);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 40%, var(--dsw-alias-border-l2, #dfe1e5));
}
.dim-jh-modelRestore:disabled { opacity: 0.5; cursor: default; }
/* 顶部批量恢复条 */
.dim-jh-modelDeadBar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 6px 0;
  padding: 7px 10px;
  border-radius: 8px;
  font-size: 12px;
  color: var(--dsw-alias-text-secondary, #4e5969);
  background: color-mix(in srgb, var(--dsw-alias-warning, #d48806) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-warning, #d48806) 26%, transparent);
}

/* ── 思考档位对照表 ──
   与模型清单的行**刻意不同**：那两行的 id/name 用 ellipsis 截断（清单要紧凑），
   而对照表的内容本身就是用户要抄的东西 —— 截断等于让功能失效
   （真实反馈：「你这对照表字符过长都被省略了」）。
   故这里用 grid 竖排：第一行模型 id + 徽标，后两行整宽、可换行、可选中复制。
   ⚠️ 绝不能加 text-overflow: ellipsis / white-space: nowrap。 */
.dim-jh-effortRow { display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; min-width: 0; padding: 7px 8px; border-radius: 8px; }
.dim-jh-effortRow:hover { background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
.dim-jh-effortHead { display: flex; align-items: center; gap: 8px; min-width: 0; }
/* 模型 id 在这里允许换行（对照表不追求单行紧凑），但仍优先占满剩余宽度。 */
.dim-jh-effortModel { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary, #1f2329); }
.dim-jh-effortLine { min-width: 0; overflow-wrap: anywhere; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #4e5969); }
.dim-jh-effortLabel { color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 搜索结果为空时的提示（与其它空状态同款观感）。 */
.dim-jh-effortEmpty { padding: 8px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 档位对照行里的模型名也**不得截断**（用户 2026-10-04：「所有胶囊内容都没有
   完整显示」）。这里本就没写 ellipsis，但补一条**显式**声明把意图锁住：
   下面「网关弹窗里的胶囊」那条 .dim-jh-modelId 规则不该被误用到它身上，
   而将来若有人给 .dim-jh-effortModel 加上截断，这条会立刻在单测里变红。
   ⚠️ 本文件整体是一个 JS 模板字符串，注释里**不能出现反引号** —— 会提前
   终止字符串（见 .dim-jh-iconBtn 处的同款警告）。 */
.dim-jh-gatewayModal .dim-jh-effortModel { overflow: visible; text-overflow: clip; white-space: normal; overflow-wrap: anywhere; }

/* ── 网关弹窗的排版收紧（用户 2026-10-04 要求：「这几段话之间的行间距小一点」）──
   ⚠️ 必须加 .dim-jh-gatewayModal 前缀：.dim-jh-modalHint 是**共用**类，
   另有 24 处调用点（账号面板、opencode 弹窗、备份弹窗…），本次只该动网关弹窗
   —— 全局把 10px 改成 6px 会悄悄改掉那些页面的观感。
   本弹窗有 8 处说明行，10px × 8 ≈ 80px 空隙，收成 6px 后观感明显紧凑。 */
.dim-jh-gatewayModal .dim-jh-modalHint { margin-top: 6px; }
/* 弹窗顶部那三行是**同一段话**（推荐 / 协议 / 地址），彼此再紧一档，
   否则它们看起来像三个互不相干的段落。
   ⚠️ 现在「思考档位对照表」那段的两句说明也用这个类（同样是一段话拆成两行，
   为的是不让品牌名 CC Switch 在行尾被从中间切开）。 */
.dim-jh-gatewayModal .dim-jh-gatewayLine { margin-top: 4px; }

/* ── 三段功能区的**分隔**（用户 2026-10-04：「这三坨字全混在一起有点难看清」）──
   用户把弹窗分成三块：① 开关 + 连接信息（推荐 / 协议 / 地址 / API KEY）
   ② 模型 ID 清单 ③ 思考档位对照表。
   此前三段之间只靠一个 16px 的 margin，而每段内部又各有若干行 12px 灰字，
   视觉上连成一片 —— 用户找不到「下一块从哪开始」。

   做法：段间用**一条上边框 + 更大的上间距**切开，段内保持原有的紧凑。
   ⚠️ 用 border-top 而不是背景色块：弹窗会被截图，色块在深色主题下还要另配
   一整套 token（本文件别处同理，见 .dim-jh-gatewayCards 的注释）。
   ⚠️ 第一段**不要**上边框（它紧跟在弹窗标题下，加线会像多出一条分隔条）。 */
.dim-jh-gatewaySection { display: block; }
.dim-jh-gatewaySection + .dim-jh-gatewaySection {
  margin-top: 12px; padding-top: 10px;
  border-top: 1px solid var(--dsw-alias-border-l2, #eef0f3);
}
/* 段标题比正文说明重一档，作为「这块讲什么」的锚点。
   ⚠️ 不能沿用 .dim-jh-modalHint 那套 12px 灰字 —— 段标题与段内说明同为灰色时，
   分隔线的效果会被抵消（用户仍然分不清哪一行是标题）。 */
.dim-jh-gatewaySectionTitle { margin: 0; font-size: 13px; line-height: 19px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); }
/* 段内第一行紧跟段标题，不再叠那 6px。 */
.dim-jh-gatewaySectionTitle + .dim-jh-modalHint { margin-top: 3px; }
/* 弹窗末尾那条安全提示：与上面三段拉开，且**不属于任何一段**（它是整个弹窗的脚注）。 */
.dim-jh-gatewayModal .dim-jh-gatewayFootnote { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l2, #eef0f3); }

/* ── 密钥行：小号按钮，不让按钮把这一行撑高 ──
   ⚠️ 用户 2026-10-04 报障：「复制密钥」「显示明文」大到把这行撑开。
   根因是 .dim-jh-btn 是**通用**按钮（padding 4px 12px + line-height 18px
   ⇒ 约 28px 高），而同行只有 18px 高的说明文字 —— 按钮比文字高 10px，
   整行的高度就被它顶起来了。这里单独压到约 22px，与文字行接近。
   ⚠️ 不能直接改 .dim-jh-btn（30+ 处调用点：页头、卡片头、对照表…）。
   ⚠️ 用户随后又要求「下面的四个按钮也按复制密钥的大小来统一」，故把
   清单/对照表那两个操作行（.dim-jh-gatewayActions）并进同一条规则 ——
   两处必须是**同一条规则**，各写一份迟早一处改了另一处没改。 */
.dim-jh-gatewayKeyRow { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.dim-jh-gatewayKeyRow .dim-jh-btn,
.dim-jh-gatewayModal .dim-jh-gatewayActions .dim-jh-btn { padding: 2px 8px; font-size: 11px; line-height: 16px; border-radius: 6px; }
/* 「API KEY：」标签：与按钮同基线、不可压缩（否则窄面板下会折成两行）。 */
.dim-jh-gatewayKeyRow .dim-jh-gatewayKeyLabel { flex: none; margin: 0; }
/* 下方两个操作行（模型清单 / 思考档位对照表）的间距也向密钥行看齐（8px → 6px）：
   四个按钮既然压成小号，原来的 8px 间隔配小按钮会显得松散。
   ⚠️ 另加 flex-wrap: wrap：.dim-jh-modelPanelActions 默认是 nowrap
   （页头那两三个固定按钮用它没问题），而这两行的按钮文案带**动态计数**
   （「复制全部 1234 个 ID」「复制对照表（1234 行）」），计数一长，nowrap
   会把按钮推出容器、点不到。实测当前数据（15 个模型）在 364px 窄弹窗下不出问题，
   但那是**当前数据**的结论 —— 换行让它对任意计数都成立。
   ⚠️ 本文件整体是一个 JS 模板字符串，注释里**不能出现反引号**（会提前终止字符串）。
   我在这条注释里用反引号括了一次类名，直接把文件从中间截断、构建产物语法错误 ——
   写类名时**裸写**，要强调就用「」或**。 */
.dim-jh-gatewayModal .dim-jh-gatewayActions { gap: 6px; flex-wrap: wrap; }

/* ── 网关清单：**一个供应商一张卡片**（模型清单与档位对照表共用）──
   用户 2026-10-03 报障：此前按「一个模型一行」平铺，同一家的
   deepseek-account/deepseek-flash 与 deepseek-account/deepseek-v4-pro
   看起来毫无关系；用户真正要对照的是「哪家有哪些模型」，故改成分组卡片。
   分组判据在 openai-gateway-panel.js 的 groupGatewayEntries（纯函数，可单测）。
   ⚠️ 本文件整体是 JS 模板字符串，注释里**不能出现反引号**（会提前终止字符串）。 */
.dim-jh-gatewayCards { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
/* 卡片：细边框 + 圆角，与复用的分组头（.dim-jh-modelGroup）同一种规格语言。
   ⚠️ min-width: 0 是**必需**的：卡片是 grid 项，默认 min-width: auto 会被
   内部长 id 撑开，从而把整个弹窗顶出横向滚动条（模型列表踩过同一个坑）。 */
.dim-jh-gatewayCard { min-width: 0; border: .5px solid var(--dsw-alias-border-l3, #e5e5e5); border-radius: 10px; overflow: hidden; }
/* 卡片头：吸顶。清单很长时滚到底部仍要能看出「我在哪一家」。
   背景用不透明层色，否则卡内行会从下面透出来。 */
.dim-jh-gatewayCardHead { position: sticky; top: 0; z-index: 2; display: flex; align-items: flex-start; flex-wrap: wrap; gap: 4px 8px; min-width: 0; padding: 6px 8px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); border-bottom: .5px solid var(--dsw-alias-border-l3, #e5e5e5); }
/* 卡片标题（可点，折叠开关）：占满剩余宽度。
   ⚠️ 用户 2026-10-04 报障「网关里的胶囊内容都没有完整显示」：此处原先是
   ellipsis + nowrap，长供应商名（或展示名）被截成 deepseek-accou…，
   而卡片标题正是用户**唯一**能确认「这一家是谁」的地方。
   改为换行显示：整行放不下时 title 独占一行，计数与「复制本组」按钮落到第二行。
   ⚠️ 绝不能加回 text-overflow: ellipsis / white-space: nowrap。 */
.dim-jh-gatewayCardToggle { flex: 1 1 auto; min-width: 0; padding: 2px 0; border: 0; background: transparent; color: var(--dsw-alias-label-primary, #1f2329); font-size: 12.5px; line-height: 18px; font-weight: 600; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
.dim-jh-gatewayCardToggle:hover { color: var(--dsw-alias-brand-primary, #1677ff); }
/* 计数与按钮：可以掉到第二行，但**不换行、不截断**（flex: none 保证不被挤没）。 */
.dim-jh-gatewayCardCount { flex: 0 0 auto; margin-left: auto; font-size: 11px; line-height: 17px; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--dsw-alias-label-tertiary, #8f959e); }
.dim-jh-gatewayCardHead .dim-jh-gatewayCardBtn { flex: none; padding: 2px 8px; font-size: 11px; }
/* 卡片标题里的供应商图标（2026-10-26）。
   ⚠️ 基类是 display: grid（block-level）—— 直接塞进这个按钮会在图标前后**各断
   一行**，标题当场变成三行。而按钮本身不是 flex 容器（它是 flex: 1 1 auto 的
   **项**），故这里只能用 inline-grid + vertical-align 把它压回文字流。
   负的 vertical-align 是让 18px 方块的中线对准 12.5px 文字的视觉中线。 */
.dim-jh-gatewayCardToggle > .dim-jh-providerIcon { display: inline-grid; vertical-align: -5px; width: 18px; height: 18px; margin-right: 4px; border-radius: 5px; box-shadow: none; }
.dim-jh-gatewayCardToggle > .dim-jh-providerIcon img { width: 13px; height: 13px; }
.dim-jh-gatewayCardBody { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; padding: 3px 4px 5px; }
/* 一行模型（**只读**，无开关）：短名字 + 展示名 + 能力标记。
   ⚠️ 行内显示的是去掉供应商前缀的名字（见 gatewayModelKeyOf）—— 卡片头已经
   写清了是哪一家，再重复一遍前缀只会把整行挤到只剩省略号。
   ⚠️ 这里刻意**不用** .dim-jh-modelRow：那个类带 cursor: pointer 与 hover 底色，
   是给「整行可点切换开关」的 label 用的，用在这里会被读成可点。 */
.dim-jh-gatewayModelRow { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 5px 6px; border-radius: 6px; }
.dim-jh-gatewayModelRow:hover { background: var(--dsw-alias-bg-layer-2, #f4f5f7); }
/* ⚠️ 这里曾有一条「.dim-jh-gatewayModelRow .dim-jh-modelId { max-width: 52% }」
   （把模型列表那 46% 的上限放宽到 52%）。**已删除**，别再写回来：
   它的优先级 (0,2,0) 与下面那条两级通配 (0,2,0) **完全相同**，
   于是谁生效**只取决于源码先后** —— 一个纯粹靠「写在对的位置」维持的假象。
   下面那条把 max-width 直接设成 none（且覆盖了开关行与 curl 代码块），
   一行里本该完整显示的东西，不该还留一个 52% 的上限等着被谁「压过去」。
   ⚠️ 本文件是 JS 模板字符串，注释里**绝不能出现反引号**（我在这条注释上
   第四次踩到同一个坑）—— 类名与代码一律裸写。 */

/* ── 网关弹窗里的「胶囊」一律完整显示（用户报障 2026-10-04）──
   原话：「网关这里面的所有胶囊内容都没有完整显示，应当修正使其完整显示内容」。
   胶囊 = 行内的 <code> ID 块（.dim-jh-modelId）、能力标记（.dim-jh-modelBadge）、
   档位对照行里的模型名（.dim-jh-effortModel）。

   ⚠️ 根因是那三个类**天生带截断**，而且是给**别处**设计的：
   .dim-jh-modelId 是 max-width 46% + ellipsis + nowrap（模型列表要紧凑，
   一行里还得塞下开关）；.dim-jh-modelBadge 是 nowrap；模型名同理。
   而网关弹窗里这些内容**就是要被读/被抄的东西** —— 截断等于让功能失效。

   ⚠️ 只能加 .dim-jh-gatewayModal 前缀：.dim-jh-modelId 在模型列表里
   另有用途（那里的紧凑是刻意的，见 model-filter.js 的模块注释），
   全局去掉 max-width 会把整个模型列表撑坏。

   ⚠️⚠️ **选择器只能写「弹窗 + 类名」两级，绝不能夹中间祖先**（这里返工过一次）：
   第一版写的是「弹窗 + gatewayModelRow + modelId」这类**带中间祖先**的三条规则，
   结果**只覆盖到了卡片内的胶囊**。用户随即又截图框出三处仍在截断的地方，
   它们的祖先链各不相同：
     - 开关行：modalBody > modelRow > modelInfo > code
     - 两处 curl 代码块：modalBody > code
   三条祖先限定规则**一条都匹配不上** ⇒ 用户看到的还是「供 Pi / Cont…」与
   「curl … -H "…"」被吃掉。
   ⚠️ 当时的「机械审计」脚本也没抓到，因为它只检查**类名**有没有被某条网关规则
   覆盖 —— modelId 在卡片那条规则里「有覆盖」，于是整体判通过。
   **教训：判断一个元素会不会被截断，必须看它实际的祖先链，不能看类名是否出现过。**
   现在改成两级通配，弹窗内任何位置的这个类都生效（含 API KEY 明文那块 code）。
   ⚠️ 本文件整体是 JS 模板字符串，注释里**绝不能出现反引号** ——
   我在上面这段注释里用反引号括类名，第三次踩到了同一个坑（构建直接失败）。
   要强调就用「」或 ** 包住类名，永远裸写。 */
.dim-jh-gatewayModal .dim-jh-modelId,
.dim-jh-gatewayModal .dim-jh-modelName {
  max-width: none; overflow: visible; text-overflow: clip; white-space: normal; overflow-wrap: anywhere;
}
/* 能力标记（「可发图片」「需对照」）：短标签，但 flex: none + nowrap 会在
   窄面板下被挤出可视区 —— 允许换行远比被切掉好。 */
.dim-jh-gatewayModal .dim-jh-modelBadge {
  flex: 0 0 auto; white-space: normal; overflow-wrap: anywhere;
}
/* ⚠️ 顶部开关行的标题「启用本机网关」**不许被挤**（去掉 ID 胶囊的 max-width 后
   新引入的问题）：胶囊不再有 46% 上限，于是它把整行宽度吃光，
   而 .dim-jh-modelName 是 flex: 0 1 auto（可收缩）⇒ 标题被压成
   「启用本机网」「关」两行。
   判据：网关弹窗的开关行里，标题保持固有宽度（flex: none），
   让**副标题**去换行 —— 副标题是补充说明，标题是动作主体。
   ⚠️ 本文件是 JS 模板字符串，注释里**绝不能出现反引号**（又踩了一次，第五次）。 */
.dim-jh-gatewayModal .dim-jh-modelInfo > .dim-jh-modelName { flex: none; }
/* 搜索/空结果的容器：与对照表的 .dim-jh-effortEmpty 同款观感。 */
.dim-jh-gatewayEmpty { padding: 8px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary, #8f959e); }

/* ── 「Token 用量」弹窗（渠道 × provider × 模型 三级汇总 + 最近明细）──
   数据来自本机内存账本（usage.tokenLedger），记账点在注册收敛层。
   卡片结构与网关弹窗的供应商卡片同一规格语言（细边框 + 圆角 + 吸顶头），
   但不吸顶：本弹窗层级只有两级，吸顶收益小于复杂度。
   ⚠️ 本文件整体是 JS 模板字符串，注释里绝不能出现反引号 —— 类名一律裸写。 */
.dim-jh-ledgerFilters { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.dim-jh-ledgerFilterBtn { padding: 2px 10px; font-size: 11.5px; line-height: 17px; border-radius: 999px; opacity: .72; }
.dim-jh-ledgerFilterBtn[data-active="true"] { opacity: 1; font-weight: 600; }
.dim-jh-ledgerCard { min-width: 0; border: .5px solid var(--dsw-alias-border-l3, #e5e5e5); border-radius: 10px; overflow: hidden; }
.dim-jh-ledgerCardHead { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px; padding: 7px 10px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); border-bottom: .5px solid var(--dsw-alias-border-l3, #e5e5e5); }
.dim-jh-ledgerCardHead strong { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-primary, #1f2329); }
.dim-jh-ledgerCardSum { margin-left: auto; font-size: 11.5px; line-height: 17px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary, #4e5969); white-space: nowrap; }
.dim-jh-ledgerProvider { padding: 4px 10px 6px; }
.dim-jh-ledgerProvider + .dim-jh-ledgerProvider { border-top: .5px solid var(--dsw-alias-border-l3, #eef0f3); }
/* ══════════════════════════════════════════════════════════════════════════
   用量树的三层视觉语言（2026-11-11 定稿，用户从 4 个方案里选的「方案 3 + 档位 D」）

   provider（容器级）→ 账号（分组头）→ 模型（内容），三层同时靠三种手段拉开：
   ① 底色：淡色块 → 浓色块 → 无底色
   ② 缩进：0 → 30px → 54px
   ③ 字号/颜色：11.5px 粗体 → 12px 主文字 → 11px 最暗

   ⚠️⚠️ 两个真实报障（2026-11-11）必须记住：

   1. 色条曾经是白的 —— 我原先用 --dsw-alias-brand-primary，但它在 DSH 的深色主题下
      等于 --dsw-static-neutral-bluish-50 = #f9fafb（近白）。它是反色/对比色（给
      「深色按钮上的白字」用），不是蓝色。真正的蓝色品牌色是
      --dsw-static-deepseek-450 = #5686fe。CSS 里写了 #1677ff 回退值也没用 ——
      变量存在时回退值永远不生效，所以肉眼看到的是白条。
      ⚠️ 别再改成 brand-primary；要用蓝就写 --dsw-static-deepseek-450。

   2. provider 曾被画成账号 —— 历史日树的 provider 行写的是
      className: 'dim-jh-ledgerAccount'（实时卡那边一直是对的）。两个类名撞车后，
      账号的色块样式直接把 buddy / qodercn 染成了账号。现已改为
      dim-jh-ledgerProvider，两处类名必须各自独立。

   ⚠️ 本文件用模板字符串承载 CSS：注释里写反引号会提前闭合、esbuild 直接报错
      （本次已踩过三次，由 token-ledger-panel.spec.ts 的闸门兜住）。
   ══════════════════════════════════════════════════════════════════════════ */

/* ── 第一层：provider（容器级）—— 缩进 0 ──
   淡色块 + 左侧 3px 灰色竖线 + 11.5px 粗体。

   ⚠️⚠️ 底色**不能**用 --dsw-alias-bg-layer-2 / -3（2026-11-13 审计 P1 实测）：
   宿主那三层在**浅色主题下全是同一个值** ——
     body                     { --dsw-alias-bg-layer-1: #fff; -2: #fff; -3: #fff }
     body[data-ds-dark-theme] { -1: #232324; -2: #2c2c2e; -3: #353638 }
   （取自 dsh-client-ui-theme/lib/client.js 的 design_platform_css_default）
   而弹窗自身的底色就是 -layer-1 = #fff ⇒ 浅色主题下「色块」与背景**逐字节相同**，
   三层视觉语言的「底色」维度整条失效（只剩缩进与左边 3px 竖线）。
   ⚠️ 写回退值也救不了：变量存在时回退值永不生效 —— 与下面第 1 条是同一条教训。

   ⇒ 改用**跟随主题的混色**：把前景色 --dsw-alias-label-primary 按小比例掺进透明，
   两种主题下都可见、都自动跟随明暗，且不引入新颜色：
     浅色：4% x #0f1115 叠 #fff    = #f5f5f6（provider）
     深色：4% x #f9fafb 叠 #232324 = #2c2c2d（provider）
   账号层用 7% ⇒ 浅 #eeeeef / 深 #323233 ⇒ 仍然「账号比 provider 更浓」，
   与设计意图（淡色块 → 浓色块）方向一致。
   ⚠️ 不要退回任何 --dsw-alias-bg-layer-* 常量：那是本缺陷的成因。 */
.dim-jh-ledgerProviderHead {
  display: flex; align-items: baseline; gap: 8px;
  margin: 2px 0 3px; padding: 5px 8px; border-radius: 6px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 4%, transparent);
  border-left: 3px solid var(--dsw-alias-border-l2, #d0d3d9);
}
.dim-jh-ledgerProviderName { min-width: 0; font-size: 11.5px; line-height: 17px; font-weight: 700; color: var(--dsw-alias-label-primary, #1f2329); overflow-wrap: anywhere; }
.dim-jh-ledgerProviderSum { margin-left: auto; flex: none; font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, #8f959e); white-space: nowrap; }

/* ── 第二层：账号（分组头）—— 缩进 30px ──
   ⚠️ 单账号与多账号样式完全一致（用户 2026-11-11 决策）：层级由色块与缩进表达，
   不由账号数表达。原先的 data-single 分支已删除，不要再加回来。
   ⚠️ 底色用 7% 混色（比 provider 的 4% 更浓），原因见上面 providerHead 的注释 ——
      --dsw-alias-bg-layer-3 在浅色主题下是 #fff，与背景同色。 */
.dim-jh-ledgerAccount { min-width: 0; margin-left: 30px; }
.dim-jh-ledgerAccount + .dim-jh-ledgerAccount { border-top: .5px dashed var(--dsw-alias-border-l3, #eef0f3); }
.dim-jh-ledgerAccountHead {
  display: flex; align-items: baseline; gap: 8px;
  margin: 3px 0 2px; padding: 5px 8px; border-radius: 6px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 7%, transparent);
  /* ⚠️ 必须是 deepseek-450（真蓝），不是 brand-primary（深色主题下是近白）。 */
  border-left: 3px solid var(--dsw-static-deepseek-450, #5686fe);
}
.dim-jh-ledgerAccountName {
  min-width: 0; font-size: 12px; line-height: 18px; font-weight: 600;
  color: var(--dsw-alias-label-primary, #1f2329); overflow-wrap: anywhere;
}
.dim-jh-ledgerAccountSum { margin-left: auto; flex: none; font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, #8f959e); white-space: nowrap; }

/* ── 单模型账号的合并行（用户 2026-11-11 需求）──
   「账号 → 模型」拼在账号行里，**右侧统计与多模型时同款布局**：
   次数 + 首字/速率 + 总处理全部右对齐（margin-left: auto 由第一个右侧元素吃掉）。
   ⚠️ 顺序必须是 [账号] [→] [模型] ...... [次数] [首字…] [总处理]，
      中间那一段靠 margin-left: auto 顶到右边 —— 与 .dim-jh-ledgerModel
      的多模型行完全同构（那边是 [↳] [模型] ...... [次数] [首字…] [总处理]）。
   ⚠️ 结果：单模型行与多模型行的**数字右缘对齐**，一眼能纵向比对。 */
.dim-jh-ledgerAccountArrow {
  flex: none; font-size: 11px; line-height: 16px;
  color: var(--dsw-alias-label-tertiary, #8f959e); opacity: .85;
}
/* 模型名：等宽体 + label-secondary（比账号名淡一档，但比 tertiary 亮 ——
   用户从 3 个方案里选的「对比度更强」那一版）。 */
.dim-jh-ledgerAccountModel {
  min-width: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px; line-height: 16px; font-weight: 400;
  color: var(--dsw-alias-label-secondary, #4e5969); overflow-wrap: anywhere;
}
/* 次数：统计组的**第一格**。
   ⚠️ 它不再吃 margin-left: auto —— 推右的职责已交给父级
   .dim-jh-ledgerStatGroup（用户 2026-11-11：「统计信息要放在行中间」，
   靠单格各自 auto 会把「次数」推到参差不齐的位置）。 */
.dim-jh-ledgerAccountReq {
  flex: none; font-size: 10.5px; line-height: 15px;
  font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, #8f959e); white-space: nowrap;
}

/* ══════════════════════════════════════════════════════════════════════════
   统计组（2026-11-11 用户第三次修正：「统计信息放在行中间」；
            2026-11-16 第四次修正：「统计信息往右移，给左边腾空间」）

   账号行与模型行**共用同一个组**，保证「次数 / 首字 / 总处理」三列在整棵树里
   纵向对齐。

   ## 2026-11-11 那版的取舍（已废）

   改前：每个统计格各自 margin-left: auto ⇒ 被推成「各自最右」，
        而每组内容宽度不同 ⇒ 「次数」起始位置参差不齐（实测 4 种位置：
        714 / 720 / 726 / 732），账号名后面留一大片空白。
    ⇒ 改成「整组固定 460px + margin-left: auto 推右 + 组内左对齐」。

   ## ⚠️⚠️ 为什么现在去掉固定 460px（用户 2026-11-16 报障）

   460px 是**写死**的，而实测三格内容只需约 336px
   （最长的「首字 10.76s · P50 233.2 tok/s」约 175px + 「338 次」约 45px
    + 「总处理 106.35M」约 100px + 两个 8px 间隙）⇒ **白占 124px**。
   这 124px 本可以给左边的「账号 → 模型」信息区。
   面板越窄，这 124px 的浪费越致命（右侧栏 400px 时占了 31% 宽度）。

   ## 现在怎么做

   - flex: 0 1 auto：宽度由**内容**决定，且**允许收缩**（原来 flex: none 不让步）；
   - margin-left: auto：整组仍然推到右侧（保持原设计的「组整体靠右」）；
   - **三格的完整性分优先级**（用户 2026-11-16 明确要求）：
     「次数」与「总处理」**永远完整**，「首字·速率」在空间不足时才省略
     —— 前两个是扫一眼要的，第三个是细节。

   ⚠️ 窄屏（<700px）与右侧栏（@container）另有收窄规则，见下方媒体查询。
   ══════════════════════════════════════════════════════════════════════════ */
.dim-jh-ledgerStatGroup {
  display: flex; align-items: baseline; gap: 8px;
  /* ⚠️ 从 flex: none + width: 460px 改成内容自适应 + 可收缩。 */
  flex: 0 1 auto; margin-left: auto; min-width: 0;
}
/* ⚠️⚠️ 「总处理」与它左边那格之间**必须留出视觉间距**（用户 2026-11-16 两次报障：
   「统计信息太靠近总处理」「再左移一点，让它跟总处理间隔多一些」）。
   根因：margin-left: auto 会把剩余空间全吸到左侧，于是 gap: 8px 在视觉上等于
   「贴着」—— auto margin 吸走了本该是 gap 的空间。
   ⇒ 给一个**最小**左间距，同时保留 auto（组够宽时仍顶到组尾、右缘对齐）。
   ⚠️ 用户第二次要求「再左移一点」⇒ 由 20px 加到 32px。 */
.dim-jh-ledgerStatGroup > .dim-jh-ledgerModelTokens,
.dim-jh-ledgerStatGroup > .dim-jh-ledgerAccountSum {
  margin-left: auto;
  /* 左侧至少留 32px：视觉上「首字·速率」与「总处理」明确分开。 */
  padding-left: 32px;
}

/* ── 第三层：模型（内容）—— 缩进 54px，最暗最小，带 ↳ 前导 ──
   ⚠️ ↳ 用 ::before 而不是塞进文本节点：它是纯装饰，不该被复制/导出/读屏念出来
      （CSV 导出与 accountLabel 都不该看到它）。 */
/* ⚠️ 模型行（多模型账号下）:
   左缩进 54px + **右内边距 8px**。
   右内边距不是随便加的：账号色块（.dim-jh-ledgerAccountHead）有 padding: 5px 8px
   ⇒ 色块内统计的右缘比色块外缘内收 8px。模型行若右侧不留 8px，它的「总处理」
   就会比账号行的「总处理」往右多出 8px —— 实测（2026-11-11）合并行 sumRight=1132
   而模型行 tokensRight=1144，两条右缘**对不齐**，纵向比数字时会觉得错位。
   ⇒ 两边都收到同一个内缘，数字列才真正对齐。 */
.dim-jh-ledgerModel { display: flex; align-items: baseline; gap: 8px; min-width: 0; padding: 2px 8px 2px 54px; }
.dim-jh-ledgerModel::before {
  content: "↳"; flex: none; font-size: 10.5px; line-height: 15px;
  color: var(--dsw-alias-label-tertiary, #8f959e); opacity: .7;
}
.dim-jh-ledgerModelName { flex: 1 1 auto; min-width: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8f959e); overflow-wrap: anywhere; }
.dim-jh-ledgerModelReq { flex: none; font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, #8f959e); white-space: nowrap; }
.dim-jh-ledgerModelTokens { flex: none; font-size: 11.5px; line-height: 17px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary, #1f2329); white-space: nowrap; }
/* 均值格（首字 · 速率）：三级汇总行（渠道/账号/模型）共用，等宽数字对齐。
   ⚠️⚠️ **它是统计组里唯一可收缩的一格**（用户 2026-11-16 定案）。
   优先级从高到低：**总处理 > 次数 > 首字·速率**。
   - 空间够时：按内容自然宽度完整显示（上限 200px，实测最长 175px ⇒ 放得下）；
   - 空间不够时：**只有它收缩**（flex-shrink: 1 + min-width: 0），
     「总处理」与「次数」都是 flex: none ⇒ **永远不会被挤出容器**。

   ⚠️⚠️ 这里踩过两次**方向相反**的坑，都记下来：
   ① 最初 flex: none + max-width: 132px：132px 小于内容所需（175px）
      ⇒ 明明有空间也被省略（用户报障「怎么就省略不显示完整了」）。
   ② 我一度改成 flex: none + max-width: 200px：perf 不再省略了，
      但**统计组整体无法收缩** ⇒ 整组溢出容器 ⇒ **最右边的「总处理」被裁掉**
      （用户报障「总处理怎么会被顶走了」）。
   ⇒ 正确组合是「perf 可收缩（0 1 auto）+ 200px 上限」：
      空间够就完整、不够就它让位，总处理始终保住。 */
.dim-jh-ledgerPerf {
  flex: 0 1 auto; min-width: 0; max-width: 200px;
  font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, #8f959e);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
/* ── 历史视图（第 4 期）：GitHub 风格每日用量格 + 展开的日聚合树 ── */
.dim-jh-ledgerSection { margin-bottom: 14px; }
.dim-jh-ledgerSectionTitle { font-size: 13px; line-height: 19px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); margin-bottom: 6px; }
.dim-jh-ledgerHeatmapWrap { width: 100%; overflow-x: auto; padding: 4px 3px 8px; }
.dim-jh-ledgerOrigins { margin: 0 0 14px; padding: 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2, #eef0f3); background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
.dim-jh-ledgerOriginList { display: grid; gap: 4px; margin-top: 6px; }
.dim-jh-ledgerOriginRow { display: flex; gap: 10px; align-items: baseline; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); }
.dim-jh-ledgerOriginRow span:first-child { flex: 0 0 auto; min-width: 64px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); }
.dim-jh-ledgerHeatmap { display: grid; grid-auto-flow: column; grid-template-rows: repeat(4, 12px); grid-auto-columns: 12px; gap: 4px; width: max-content; }
.dim-jh-ledgerHeatmapCell { appearance: none; box-sizing: border-box; width: 12px; height: 12px; padding: 0; border: 1px solid rgba(34, 211, 238, .16); border-radius: 3px; background: rgba(34, 211, 238, .07); box-shadow: 0 0 2px rgba(34, 211, 238, .08); transition: background .12s ease, box-shadow .12s ease, transform .12s ease; }
.dim-jh-ledgerHeatmap button.dim-jh-ledgerHeatmapCell { cursor: pointer; }
.dim-jh-ledgerHeatmapCell[data-level="1"] { background: rgba(34, 211, 238, .25); box-shadow: 0 0 4px rgba(34, 211, 238, .16); }
.dim-jh-ledgerHeatmapCell[data-level="2"] { background: rgba(34, 211, 238, .46); box-shadow: 0 0 5px rgba(34, 211, 238, .28); }
.dim-jh-ledgerHeatmapCell[data-level="3"] { background: rgba(6, 182, 212, .84); border-color: rgba(103, 232, 249, .75); box-shadow: 0 0 7px rgba(34, 211, 238, .5); }
.dim-jh-ledgerHeatmapCell[data-level="4"] { background: #0e7490; border-color: #67e8f9; box-shadow: 0 0 12px rgba(34, 211, 238, .9), inset 0 0 5px rgba(103, 232, 249, .72); }
.dim-jh-ledgerHeatmap button.dim-jh-ledgerHeatmapCell:hover { transform: scale(1.18); border-color: #a5f3fc; box-shadow: 0 0 10px rgba(34, 211, 238, .8); }
.dim-jh-ledgerHeatmapCell[data-today="true"] { outline: 1px solid #cffafe; outline-offset: 1px; }
.dim-jh-ledgerHeatmapCell[data-active="true"] { outline: 2px solid #67e8f9; outline-offset: 2px; }
.dim-jh-ledgerHeatmap button.dim-jh-ledgerHeatmapCell:focus-visible { outline: 2px solid #cffafe; outline-offset: 2px; }
.dim-jh-ledgerDayPeek { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; min-height: 30px; margin-top: 7px; padding: 5px 9px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); color: var(--dsw-alias-label-secondary, #4e5969); font-size: 11.5px; }
.dim-jh-ledgerDayPeek strong { color: var(--dsw-alias-label-primary, #1f2329); }
.dim-jh-ledgerChartHint { margin-top: 7px; color: var(--dsw-alias-label-tertiary, #8f959e); font-size: 11px; }
.dim-jh-ledgerDeleteQuick { margin-left: auto; }
.dim-jh-ledgerDateRange { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.dim-jh-ledgerDateRange label { display: flex; align-items: center; gap: 5px; color: var(--dsw-alias-label-tertiary, #8f959e); font-size: 11px; }
.dim-jh-ledgerDateRange input { width: 136px; padding: 3px 6px; font-size: 11px; }
.dim-jh-ledgerExport { flex: none; }
/* 明细表：紧凑小字；模型列允许换行（长 wire 名不能截断 —— 网关弹窗同一条教训）。
   账号列（9 列版新增）**截断而不是换行**：账号名是给人认人的标签，
   换行会把整张表的行高撑乱；完整值靠 title 悬停（用户决策 Q2-A）。
   ⚠️ max-width 与列宽（LEDGER_ENTRY_COLUMNS 里 account 的 12.68% + @container 上下限
   88px / 172px）是两回事：
   列宽由 colgroup 决定，这里只是**兜底不让它撑破**（colgroup 缺失或旧产物时）。 */
.dim-jh-ledgerTable .dim-jh-ledgerEntryAccount { max-width: 172px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* ⚠️⚠️ 账号列的**基础宽度**必须在本文件里，不能挂在 col 元素的内联 style 上
   （PR #94 正向审计 P1-1）：内联 style 的层叠权重恒压过下面的 @container /
   @media 覆盖（它们没有 !important）⇒ 88px / 172px 的上下限会**全部失效**。
   col 只负责挂类名；宽度这里给基础值、下面按容器分段覆盖。
   ⚠️ 选择器**不要**加 .dim-jh-ledgerTable 前缀 —— 那会把特异性抬到 (0,2,1)，
   反过来压过下面 (0,1,1) 的分段覆盖，上下限照样失效。
   ⚠️ 本文件是 JS 模板字符串：注释里**禁止反引号**（会提前闭合模板）。 */
col.dim-jh-ledgerColAccount { width: 12.68%; }
/* ⚠️⚠️ **模型格必须单行 + 省略号**（用户 2026-11-16 报障：窄面板下模型名断成 4 行）。
   原先这一格**没有 white-space: nowrap** ⇒ 宽度不够时浏览器自由换行，
   trae/deepseek-v4.1-flash 被折成 trae/deep / seek-v4. / 1-flash 三行。
   配合 LEDGER_ENTRY_COLUMNS 里账号列的**纯百分比 12.68%** + @container 上下限
   （88px / 172px；⚠️ clamp/calc 在 col 上会被静默忽略，别改回去），
   到下限后不再缩、改由省略号截尾部 —— 悬停 title 看完整值。
   ⚠️ 本文件是 JS 模板字符串：注释里**禁止反引号**（会提前闭合模板，
   esbuild 报 Expected ";" but found ... 并把指针指到注释那一行）。本轮又踩了一次。 */
.dim-jh-ledgerTable .dim-jh-ledgerEntryModel { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-ledgerEntryTools { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 12px 0 5px; }
.dim-jh-ledgerEntryTools strong { margin-right: 2px; font-size: 13px; color: var(--dsw-alias-label-primary, #1f2329); }
.dim-jh-ledgerEntryCount { margin-right: auto; color: var(--dsw-alias-label-tertiary, #8f959e); font-size: 11px; font-variant-numeric: tabular-nums; }
.dim-jh-ledgerSearch { flex: 1 1 130px; width: auto; min-width: 120px; padding: 4px 7px; font-size: 11px; }
.dim-jh-ledgerSelect { min-width: 82px; max-width: 130px; padding: 4px 6px; border: 1px solid var(--dsw-alias-border-l2, #d0d3d9); border-radius: 6px; background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-label-primary, #1f2329); font-size: 11px; }
/* ⚠️ table-layout 必须是 **fixed**：列宽由 colgroup 的像素值决定，
   最后一列（模型）给 auto 吃掉剩余宽度。改成 auto 会让浏览器按内容
   重新分配，把右侧数字列挤成不等宽（数字对不齐，比列宽不准更难看）。 */
.dim-jh-ledgerTable { width: 100%; margin-top: 4px; border-collapse: collapse; table-layout: fixed; font-size: 11.5px; line-height: 17px; }
.dim-jh-ledgerTable th { position: sticky; top: 0; z-index: 1; padding: 4px 6px; text-align: left; font-weight: 600; color: var(--dsw-alias-label-tertiary, #8f959e); background: var(--dsw-alias-bg-layer-1, #fff); border-bottom: .5px solid var(--dsw-alias-border-l3, #e5e5e5); }
.dim-jh-ledgerTable td { padding: 3px 6px; border-bottom: .5px solid var(--dsw-alias-border-l3, #f0f1f3); font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary, #4e5969); vertical-align: baseline; }
.dim-jh-ledgerTable .dim-jh-ledgerEntryModel { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-primary, #1f2329); overflow-wrap: anywhere; }
.dim-jh-ledgerTable tbody tr[data-error="true"] td { color: var(--dsw-alias-state-error-primary, #d93025); }
.dim-jh-ledgerTable .dim-jh-ledgerError { cursor: help; font-weight: 600; }
.dim-jh-ledgerTable .dim-jh-ledgerSuccess { color: var(--dsw-alias-state-success-primary, #25803c); }
.dim-jh-ledgerPagination { display: flex; align-items: center; justify-content: flex-end; gap: 7px; padding: 7px 0; color: var(--dsw-alias-label-tertiary, #8f959e); font-size: 11px; }
/* ══════════════════════════════════════════════════════════════════════════
   「Token 用量」的**内嵌外壳**（pane 形态）—— 右侧栏标签页用。

   ⚠️⚠️ 这一块**只加** .dim-jh-ledgerPane 自己的规则，不改上面任何一条：
   modal 外壳的每一行都被 tests/unit/token-ledger-panel.spec.ts 按源码文本断言着，
   动它等于让上游自己的用例变红。

   ⚠️⚠️ **为什么用 @container 而不是 @media**：右侧栏宽度是**视口**的
   45%（dsh-client-ui-layout 的 RIGHTBAR_DEFAULT_RATIO = .45；1440 视口约
   648px、最低可拖到 300px），而上面那条窄屏降级写的是 media max-width 700px
   —— 媒体查询看的是**视口**宽，1440 视口下面板只有 648px 却**永远不会**触发它。
   故内嵌形态下明细表（8 列定宽 + 模型列 auto）会横向溢出、汇总树会被挤变形。
   本文件已在 .dim-jh-accountMeta 处采用同一手法（见该处注释），这里沿用。

   ⚠️ 本文件整体是 JS 模板字符串：注释里**禁止反引号**（会提前闭合模板，
   esbuild 报 Expected ";" but found ... 并把指针指到注释那一行）。本轮就踩了一次。
   ══════════════════════════════════════════════════════════════════════════ */
.dim-jh-ledgerPane {
  box-sizing: border-box; display: flex; flex-direction: column;
  width: 100%; height: 100%; min-width: 0; min-height: 0;
  padding: 10px 12px 12px; overflow: hidden;
  /* 容器查询锚点：让下面的 @container 按**面板**宽而不是视口宽生效。 */
  container-type: inline-size;
}
/* 内容区：模态那支用 .dim-jh-modalBody（flex:1 / min-height:0 / overflow-y:auto），
   pane 这支刻意不复用 —— 模态的 .dim-jh-modalBody 没有横向约束，而面板需要
   「纵向滚、横向交给表格自己滚」。 */
.dim-jh-ledgerPaneBody { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; }
/* 面板里的标题行不必再跟自己抢高度：宿主标签页已经给了外框。 */
.dim-jh-ledgerPane > .dim-jh-modalHead { flex: none; }
/* 说明行在面板里可以换行（弹窗里靠 nowrap + ellipsis 省高度，面板不缺这一行）。 */
.dim-jh-ledgerPane > .dim-jh-modalHint { flex: none; white-space: normal; overflow-wrap: anywhere; }
/* ⚠️ 8 列定宽（62+46+... + 模型列 auto）在 300~800px 的面板里必然超宽：
   给**横向滚动**容器，而不是压缩各列 —— 压缩会让数字列对不齐、模型名断成三行，
   比横向滚动更糟（这条判据与上方 700px 媒体查询里的那格同源）。 */
@container (max-width: 720px) {
  .dim-jh-ledgerPaneBody .dim-jh-ledgerTable { font-size: 10px; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerTable th,
  .dim-jh-ledgerPaneBody .dim-jh-ledgerTable td { padding: 3px 2px; overflow-wrap: anywhere; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerEntryTools { align-items: stretch; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerEntryCount { flex: 1 1 50%; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerSearch { flex-basis: 100%; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerSelect { flex: 1 1 30%; max-width: none; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerHeatmapWrap { overflow-x: auto; }
  /* ⚠️⚠️ 账号列的**下限**（用户 2026-11-16 明确要求：
     「要给帐号增加最大宽度限制呀，模型列就不需要了」）。
     colgroup 里写的是纯百分比 12.68%（clamp/calc 在 col 上会被静默忽略，
     详见 jet-hub.js 的 LEDGER_ENTRY_COLUMNS 注释），百分比本身没有上下限，
     故在这里按容器宽度分段锁死：
       - 窄容器（<720px）：12.68% 会掉到 90px 以下，账号名开始不可读 ⇒ 锁 88px
       - 宽容器：交给 12.68% 自然计算，上限 172px 由下面的 @container 覆盖
     ⚠️ **只约束账号列**：模型列必须继续吃掉全部剩余宽度（不设 max-width），
        否则长模型名会被无谓截断。 */
  .dim-jh-ledgerPaneBody .dim-jh-ledgerTable col.dim-jh-ledgerColAccount { width: 88px; }
  /* ══════════════════════════════════════════════════════════════════════════
     以下四条是给**本 PR 新增的「账号」列**配套的窄屏规则。

     本 PR 把明细表从 8 列加到 **9 列**（新增「账号」172px），并把统计信息收进
     固定宽 StatGroup。同一块面板塞进右侧栏（视口 45%，1440 视口约 648px）时，
     这四处各自都会撑破，故必须收窄。

     ⚠️ 它们只作用于 dim-jh-ledgerPaneBody 之内 —— **modal 弹窗不受影响**：
     弹窗宽 960px，那套 9 列 + StatGroup 正是为它实测调出来的（改这里等于改弹窗观感）。
     ⚠️ 本文件整体是 JS 模板字符串：注释里**禁止反引号**（会提前闭合模板，
     esbuild 报 Expected ";"、tsc 报一串看不懂的 Cannot find name）。
     ══════════════════════════════════════════════════════════════════════════ */
  /* ⚠️⚠️ max-width 不是修饰（2026-11-13 PR #69 对抗审计 P2 / B-2）：
     宿主右侧栏最低可拖到 300px，面板水平内边距 12+12=24px ⇒ 可用内容宽只有 276px，
     而统计组写死 width: 300px ⇒ 右侧「总处理」多出的 24px 被父级的
     overflow-x: hidden **静默裁掉**（用户看到数字被切一半，且没有滚动条提示右边还有内容）。
     ⚠️ 修法只能是「组宽不得超过容器」：面板体的 overflow-x: hidden 是
     tests/unit/ledger-pane-chrome.spec.ts:405 的既有契约（8 列定宽明细表靠它裁），
     改成 auto 会让那条契约红 —— 而且明细表本来就有自己的
     .dim-jh-ledgerTableScroll 横向滚动容器。 */
  /* ⚠️ 2026-11-16：统计组已从「写死 460px」改成**内容自适应 + 可收缩**
   * （见上方 .dim-jh-ledgerStatGroup 的注释），故这里**不再需要** width: 300px
   * 的覆盖 —— 组宽天然跟着内容走、且不会再超出容器。
   * 只保留 gap 收窄（窄面板里 8px 间隙相对更显眼）。
   * ⚠️ 但要显式 max-width: 100% 兜底：三格内容在极窄时仍可能超宽。 */
  .dim-jh-ledgerPaneBody .dim-jh-ledgerStatGroup { max-width: 100%; gap: 6px; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerStatGroup .dim-jh-ledgerPerf { max-width: 200px; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerAccount { margin-left: 14px; }
  .dim-jh-ledgerPaneBody .dim-jh-ledgerModel { padding: 2px 0 2px 26px; }
  /* ⚠️ 账号列宽度由 colgroup 的**纯百分比 12.68%** 决定（+ @container 上下限，
     见下方 col.dim-jh-ledgerColAccount），这里**不再压到 72px**：
     72px 低于 88px 下限 ⇒ 账号名会被截成 abc***…。
     与列宽方案的「两列一起收缩、到下限就停」保持一致。 */
  .dim-jh-ledgerPaneBody .dim-jh-ledgerTable .dim-jh-ledgerEntryAccount { max-width: 172px; }
  /* 9 列定宽必然超宽 ⇒ 横向滚动，而不是压缩各列（压缩会让数字列对不齐）。 */
  .dim-jh-ledgerPaneBody .dim-jh-ledgerTableScroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
}
@media (max-width: 700px) {
  .dim-jh-modal--ledger { padding: 14px 12px; }
  .dim-jh-ledgerPerf { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
  .dim-jh-ledgerEntryTools { align-items: stretch; }
  .dim-jh-ledgerEntryCount { flex: 1 1 50%; }
  .dim-jh-ledgerSearch { flex-basis: 100%; }
  .dim-jh-ledgerSelect { flex: 1 1 30%; max-width: none; }
  .dim-jh-ledgerTable { font-size: 10px; }
  .dim-jh-ledgerTable th, .dim-jh-ledgerTable td { padding: 3px 2px; overflow-wrap: anywhere; }
  /* 窄屏 9 列：账号列宽度由 colgroup 的**纯百分比 12.68%** 决定
     （clamp/calc 在 col 上会被浏览器静默忽略，详见 jet-hub.js 的列定义注释）。
     ⚠️ 这里**不能**再写 max-width: 72px —— 72px 低于 88px 下限，
     会把账号名截成 abc***…，与「到下限就停」的方案冲突。 */
  .dim-jh-ledgerTable .dim-jh-ledgerEntryAccount { max-width: 172px; }
  /* ⚠️ 窄屏必须收窄三层缩进：宽屏的 30/54px 在 <700px 时会把模型名
     （deepseek-v4.1-flash 这类长名）挤成三行、把行高撑乱。
     缩进减半后层级仍然看得出来（14/26px 相对 0 仍然错开），只是不再浪费宽度。 */
  .dim-jh-ledgerAccount { margin-left: 14px; }
  .dim-jh-ledgerModel { padding: 2px 0 2px 26px; }
  /* ⚠️ 2026-11-16：统计组改成内容自适应后，这里**不再需要** width: 300px
     （那会把组强行拉到 300px、与「按内容收缩」冲突）。只收窄 gap 并兜底 max-width。 */
  .dim-jh-ledgerStatGroup { max-width: 100%; gap: 6px; }
  /* 窄屏下「首字·速率」格最多 200px（用户 2026-11-16：「怎么就省略不显示完整了」
     ⇒ 由 132px 放宽到 200px，实测最长的「首字 10.76s · P50 233.2 tok/s」约 175px，
     200px 足够完整显示）。
     ⚠️ 「次数」「总处理」两格**不加 max-width** —— 用户要求它们永远完整。 */
  .dim-jh-ledgerStatGroup .dim-jh-ledgerPerf { max-width: 200px; }
  /* ⚠️ 窄屏 9 列 + 固定像素列宽必然超宽：**横向滚动**而不是压缩各列。
     压缩会把 9 列一起挤变形（数字列对不齐、模型名断成三行），比横向滚动更糟。
     只给明细表加滚动容器，不影响上面的汇总卡。 */
  .dim-jh-ledgerTableScroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
}

/* ⚠️⚠️ 账号列的**上限 172px**（用户 2026-11-16 要求「给帐号增加最大宽度限制」）。
   账号列宽度是纯百分比 12.68%（clamp/calc 在 col 上会被静默忽略，
   详见 jet-hub.js 的 LEDGER_ENTRY_COLUMNS 注释），百分比会随容器无限增长：
   820px 弹窗时 12.68% ≈ 104px（还算合理），但 1400px 宽屏时会到 177px、
   1600px 时到 203px —— 账号名最多 25 字符，再宽就是浪费。
   ⇒ 用 @container 在容器够宽时锁死 172px（与改前的固定值一致）。
   ⚠️ 只锁账号列：模型列**刻意不设上限**（它要吃满剩余宽度）。 */
@container (min-width: 1360px) {
  .dim-jh-ledgerPaneBody .dim-jh-ledgerTable col.dim-jh-ledgerColAccount { width: 172px; }
}
/* ⚠️⚠️ 这里**刻意没有** 那条「@media (min-width: 1400px) 锁 172px」的规则
   （PR #94 对抗审计 P2-2。旧版长成两行：媒体查询 + col 选择器。）两个问题都必须
   记下来，否则将来有人会「顺手加回来」：

   1. **弹窗根本用不到这个上限**：弹窗外壳是 .dim-jh-modal--ledger，
      宽度是 min(960px, 100%) ⇒ 12.68% 最多 121.7px，**永远够不到 172px**。
      那条媒体查询按**视口**宽（≥1400）触发，与弹窗宽度无关 ⇒
      在 1600px 视口的机器上会把 960px 弹窗里的账号列从 122px 顶到 172px，
      **比按比例还宽 41%**，白吃模型列的空间。
   2. **视口宽不是面板宽的代理**：右侧栏是视口的 45%，1600px 视口下
      栏宽约 720px ⇒ 12.68% ≈ 91px，而那条媒体查询会把它顶到 172px
      （占栏宽 24%）。面板的真实宽度只有容器自己知道 ⇒
      上限只能由 @container 表达。

   ⇒ 结论：**pane 外壳靠上面那条 @container（min-width: 1360px），
   弹窗靠 min(960px, 100%) 这个上限本身**，两条路径都不需要按视口的
   媒体查询。⚠️ 本文件是 JS 模板字符串：注释里**禁止反引号**。 */

/* ── 模型列表的「计费/来源」分组（订阅 / 免费 / Cline Cloud / 按量计费）──
   分组由 model-groups.js 的纯函数决定（判据见其模块注释）；这里只管观感。
   ⚠️ 组头是**独立的 div**，绝不能包进 .dim-jh-modelRow 的 <label> 里 ——
   label 内点任意位置都会切换可见性开关（见 jet-hub.js 里「刻意不做多选」的说明）。 */
.dim-jh-modelGroup { min-width: 0; }
/* 组头吸顶：按量计费那组展开后有 460+ 行，滚到底部时也要能看到「我在哪一组」。
   背景用不透明层色，否则行会从下面透出来。 */
.dim-jh-modelGroupHead { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 8px 5px; background: var(--dsw-alias-bg-layer-1, #fff); border-bottom: 0.5px solid var(--dsw-alias-border-l3, #e5e5e5); }
.dim-jh-modelGroupToggle { flex: 1 1 auto; min-width: 0; padding: 2px 0; border: 0; background: transparent; color: var(--dsw-alias-label-primary, #1f2329); font-size: 12.5px; font-weight: 600; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.dim-jh-modelGroupToggle:hover { color: var(--dsw-alias-brand-primary, #1677ff); }
.dim-jh-modelGroupCount { flex: none; font-size: 11px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 组头的两个按钮做紧凑处理：组头一行里要放下折叠标题 + 计数 + 两个按钮。 */
.dim-jh-modelGroupHead .dim-jh-modelGroupBtn { flex: none; padding: 2px 8px; font-size: 11px; }
.dim-jh-modelGroupBody { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; padding: 2px 0 6px; }

/* 开关：基于 checkbox 绘制，保持原生语义（可聚焦、可键盘操作、可读屏） */
.dim-jh-switch { flex: none; appearance: none; -webkit-appearance: none; position: relative; width: 34px; height: 20px; margin: 0; border-radius: 999px; background: var(--dsw-alias-border-l2, #d0d3d9); cursor: pointer; transition: background .18s ease; }
.dim-jh-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgb(31 35 41 / 20%); transition: transform .18s ease; }
.dim-jh-switch:checked { background: var(--dsw-alias-brand-primary, #1677ff); }
.dim-jh-switch:checked::after { background: var(--dsw-alias-label-primary-foreground, #fff); }
.dim-jh-switch:checked::after { transform: translateX(14px); }
.dim-jh-switch:focus-visible { outline: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 30%, transparent); }
.dim-jh-switch:disabled { opacity: 0.5; cursor: default; }

/* 「渠道原生搜索」开关（页头，取代原「关闭」按钮）。
   white-space: nowrap 是必需的：页头按钮行不换行，而 label 内的文字
   默认会在窄面板下折成两行，把整行高度撑开（与页头按钮同款约束）。
   字号与 .dim-jh-btn 对齐，视觉上仍是「一排控件」的一部分。 */
.dim-jh-nativeSearch { flex: none; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font-size: 13px; color: var(--dsw-alias-label-p, inherit); cursor: pointer; user-select: none; }

/* ── 账号备份（导出 / 恢复）── */
/* 口令输入框：宽度撑满弹窗内容区，避免在窄面板下挤坏布局。
   ⚠️ 背景必须用**真实存在**的 token。早期写的是 --dsw-alias-bg-input，而主题里
   根本没有这个 token（真实的是 bg-base / bg-layer-1/2/3）—— var() 遇不存在的
   token **不报错**，静默取 fallback #fff，于是深色模式下变成「浅色文字 + 白底」，
   文字完全看不见（用户报障）。这里对齐官方 Input 原语用的 bg-layer-1，
   并去掉 fallback 以免再次掩盖 token 拼错。 */
.dim-jh-input { box-sizing: border-box; width: 100%; padding: 6px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); font-size: 13px; color: var(--dsw-alias-label-primary); }
.dim-jh-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #1677ff); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 20%, transparent); }
/* placeholder 用官方 Input 的 dimmed 色：默认色在深色模式下对比度不足。 */
.dim-jh-input::placeholder { color: var(--dsw-alias-label-dimmed); }
/* 加密勾选行：勾选框 + 文案一行排开 */
.dim-jh-checkRow { display: flex; align-items: center; gap: 8px; margin: 10px 0 4px; font-size: 13px; color: var(--dsw-alias-label-primary, #1f2329); cursor: pointer; }
.dim-jh-checkRow input[type="checkbox"] { margin: 0; accent-color: var(--dsw-alias-brand-primary, #1677ff); }
/* 两次口令输入：纵向堆叠 */
.dim-jh-formRows { display: flex; flex-direction: column; gap: 8px; margin: 8px 0 4px; }
/* ── 账号勾选（导出选账号 / 导入选账号）── */
/* 「全部」那行与逐条列表同宽，列表可滚动：账号多时不把弹窗撑爆 */
.dim-jh-accountPick { display: flex; flex-direction: column; margin: 6px 0 2px; }
.dim-jh-accountPickList { display: flex; flex-direction: column; max-height: 200px; overflow-y: auto; padding-right: 4px; }
/* 逐条行：缩进一级，视觉上从属于上面的「全部账号」 */
.dim-jh-accountPickRow { margin: 2px 0; padding-left: 14px; font-weight: 400; }
.dim-jh-accountPickName { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
/* 昵称过长时省略，而不是把 provider 标记挤出可视区 */
.dim-jh-accountPickName > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-accountPickMeta { flex: none; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* ── 导入方式单选（整体还原 / 单独导入）── */
.dim-jh-modePick { display: flex; flex-direction: column; margin: 4px 0 8px; }
.dim-jh-modePick input[type="radio"] { margin: 0; accent-color: var(--dsw-alias-brand-primary, #1677ff); }
/* 弹窗底部动作区：右对齐（生成/确认按钮） */
.dim-jh-modalActions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
/* ── 备份 / 恢复弹窗的方向切换条（2026-10-27 合并两个入口后新增）──
   ⚠️ 这是「换一页」不是「选项」：两个按钮互斥、点即生效，故用按钮 + data-active
   而不是 radio（radio 的语义是随表单一起提交，这里没有提交动作）。
   ⚠️ 选中态沿用既有的 data-kind="primary" 观感（蓝底白字）**不**另起一套配色：
   本仓库反复记录过「两套样式看起来不像同一个 UI」。 */
.dim-jh-backupTabs { display: flex; gap: 8px; margin: 2px 0 10px; }
/* 选中态：与 .dim-jh-btn[data-kind="primary"] 逐字同形（背景/边框/文字三处）。 */
.dim-jh-backupTabs .dim-jh-btn[data-active="true"] { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #1677ff)); color: var(--dsw-alias-label-primary-foreground, #fff); border-color: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #1677ff)); font-weight: 600; }
.dim-jh-backupTabs .dim-jh-btn[data-active="true"]:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, #0f5fce); border-color: var(--dsw-alias-button-primary-hover, #0f5fce); color: var(--dsw-alias-label-primary-foreground, #fff); }


/* ── Cline「订阅额度」弹窗（官方额度窗口 + 请求记录）── */
/* 账号翻页器:⚠️ **一次只看一个账号**(参考实现同款,多账号全铺开会让
   额度卡与记录表都极长);额度窗口与请求记录**共享同一个索引**。
   ⚠️ 单账号时整行都不渲染(见 renderQuota)——箭头无处可去。 */
.dim-jh-quotaGroup { display: flex; flex-direction: column; gap: 12px; }
.dim-jh-quotaPager { display: flex; align-items: center; gap: 8px; }
/* 24×24 方形按钮(参考实现 .cp-usage-nav):箭头是导航控件,不是文字按钮。 */
.dim-jh-quotaArrow { box-sizing: border-box; width: 24px; height: 24px; flex: none; padding: 0; border: 0.5px solid var(--dsw-alias-border-l2, #d0d3d9); border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary, #1f2329); font-size: 13px; line-height: 1; cursor: pointer; }
.dim-jh-quotaArrow:hover { border-color: var(--dsw-alias-brand-primary, #1677ff); }
.dim-jh-quotaAccountName { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; }
.dim-jh-quotaAccountLabel { overflow: hidden; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-quotaIndex { flex: none; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 读数区:**多窗口并排卡片**(grid,参考实现同款)。
   ⚠️ auto-fit + 最小 170px:窄面板自动换列,不会把卡片压成一条。 */
.dim-jh-quotaWindows { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
.dim-jh-quotaWindow { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l2, #d0d3d9); border-radius: 8px; }
.dim-jh-quotaWindowHead { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.dim-jh-quotaWindowName { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary, #555); }
/* 百分比是这张卡唯一要读的数 —— 18px 大字(参考实现同款) */
.dim-jh-quotaWindowPercent { font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary, #1f2329); }
.dim-jh-quotaWindowPercent[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary, #d9822b); }
.dim-jh-quotaWindowPercent[data-tone="error"] { color: var(--dsw-alias-state-error-primary, #d93025); }
/* 进度条:宽度用的就是**夹取后**的百分比(与文案同一个值)。
   ⚠️ 正常档是**绿色**(参考实现 usageColor):全染品牌蓝会让「用掉九成」
   与「用掉一成」看起来一样,额度条就失去警示作用。 */
.dim-jh-quotaBar { height: 6px; overflow: hidden; border-radius: 999px; background: var(--dsw-alias-border-l2, #d0d3d9); }
.dim-jh-quotaBarFill { height: 100%; border-radius: 999px; background: var(--dsw-alias-state-success-primary, #2ea043); transition: width .3s; }
.dim-jh-quotaBarFill[data-tone="warn"] { background: var(--dsw-alias-state-warn-primary, #d9822b); }
.dim-jh-quotaBarFill[data-tone="error"] { background: var(--dsw-alias-state-error-primary, #d93025); }
.dim-jh-quotaReset { font-size: 12px; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 不可用 / 无窗口的静默文案(参考实现 .cp-muted) */
.dim-jh-quotaMuted { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-tertiary, #8f959e); word-break: break-word; }

/* 请求记录区:与额度区用上边框分开 */
.dim-jh-quotaLog { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-default, #e5e5e5); }
.dim-jh-quotaSectionTitle { margin: 0 0 4px; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); }
/* 说明「记录是本地流水」的提示:让用户知道重启会清空,而不是丢数据。 */
.dim-jh-quotaLogHint { margin: 0 0 8px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 表格容器:⚠️ 自带纵向滚动 + 表头 sticky(参考实现 .cp-history 的 280px):
   长列表在弹窗内滚,表头始终可见。 */
.dim-jh-quotaTableWrap { max-height: 280px; overflow: auto; padding: 0 4px 2px; }
.dim-jh-quotaTable { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 12px; }
/* ⚠️ td 默认 overflow:hidden:TOKEN / 延迟 / 错误列必须各自改成 normal+visible,
   否则它们继承的截断会把内容吃掉(参考实现踩过同一个坑)。 */
.dim-jh-quotaTable th, .dim-jh-quotaTable td { padding: 6px 0; border-bottom: 0.5px solid var(--dsw-alias-border-l2, #eee); font-size: 12px; vertical-align: middle; text-align: center; overflow: hidden; }
.dim-jh-quotaTable th { position: sticky; top: 0; z-index: 1; background: var(--dsw-alias-bg-layer-1, #fff); font-weight: 400; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8f959e); white-space: nowrap; }
.dim-jh-quotaTable tbody tr:hover td { background: var(--dsw-alias-bg-layer-2, #f4f5f7); }
/* 列宽:状态点 16px、时间 82px(参考实现实测值,防时间戳被截断)。
   ⚠️ 用复合选择器:单独一个类的优先级压不过 .dim-jh-quotaTable td 的 (0,1,1)。 */
.dim-jh-quotaTable .dim-jh-quotaDotCol { width: 16px; }
.dim-jh-quotaTable .dim-jh-quotaWhenCol, .dim-jh-quotaTable .dim-jh-quotaWhen { width: 82px; }
.dim-jh-quotaTable td.dim-jh-quotaWhen { color: var(--dsw-alias-label-tertiary, #8f959e); font-variant-numeric: tabular-nums; }
/* 状态点:绿=成功、红=失败(参考实现同款;错误消息在 title 里)。 */
.dim-jh-quotaDot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-state-success-primary, #2ea043); }
.dim-jh-quotaDot[data-tone="error"] { background: var(--dsw-alias-state-error-primary, #d93025); }
/* 模型列:等宽字 + 省略号(模型 id 是最该被扫到的标识);上游做成 tag。 */
.dim-jh-quotaModel { display: block; max-width: 100%; overflow: hidden; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-primary, #1f2329); text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-quotaMeta { display: flex; align-items: center; justify-content: center; gap: 6px; min-width: 0; overflow: hidden; margin-top: 2px; }
.dim-jh-quotaTag { padding: 1px 6px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2, #f4f5f7); font-size: 11px; color: var(--dsw-alias-label-tertiary, #8f959e); white-space: nowrap; }
/* TOKEN 列:⚠️ 必须**允许折行**(参考实现同款)—— nowrap 会让
   「↓12.3k ↑4.5k ⚡1.2k 🧠89」把表格撑出横向滚动。 */
.dim-jh-quotaTable td.dim-jh-quotaTokens { font-size: 11.5px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary, #555); white-space: normal; overflow: visible; }
/* 延迟列:三行(首字 / 总耗时 / 输出速率),标签左、数值右(参考实现同款)。 */
.dim-jh-quotaTable td.dim-jh-quotaLoad { font-variant-numeric: tabular-nums; white-space: normal; overflow: visible; }
.dim-jh-quotaLoadRow { display: flex; justify-content: space-between; gap: 5px; max-width: 112px; margin: 0 auto; font-size: 11.5px; line-height: 1.5; }
.dim-jh-quotaLoadRow > span { white-space: nowrap; }
.dim-jh-quotaLoadRow > span:first-child { flex: none; }
.dim-jh-quotaLoadRow > span:last-child { min-width: 0; overflow: hidden; text-align: right; text-overflow: ellipsis; }
.dim-jh-quotaLoadKey { color: var(--dsw-alias-label-tertiary, #8f959e); }
/* 失败行:错误消息随行横跨数据列。⚠️ 必须允许折行 —— 错误文案(429 / 11140)
   很长,继承 td 的 nowrap + hidden 会把表格撑出横向滚动(参考实现的原坑)。 */
.dim-jh-quotaTable tr[data-error="true"] td { color: var(--dsw-alias-state-error-primary, #d93025); }
.dim-jh-quotaTable td.dim-jh-quotaError { font-size: 11.5px; line-height: 1.5; white-space: normal; overflow: visible; text-overflow: clip; word-break: break-word; }

/*
 * ── ZCode 登录渠道弹窗（JY First! 设置页；dim-jh-zcDialog / dim-jh-zcSelect） ──
 *
 * 这套样式**只服务 JY First! 设置页**的「添加账号 → 登录渠道」弹窗
 * （BigModel 国内 / z.ai 国际，见 jet-hub.js 的 zcodeProvider 下拉）。
 *
 * ⚠⚠️ 随 Gitee issue IKJLHQ 一并移除的还有一整套「官方「模型卡片 → 编辑」内的
 * ZCode 账号区」样式（.dim-jh-zcSection / zcSummary / zcAccount / zcMeta / zcBtn
 * / zcEmpty / zcNotice / zcLink，以及 [data-jet-hub-hidden]）。那套 UI 靠占用
 * settings.models.provider-card 槽的 llm-pi-ai key 实现，而该 key 与第三方
 * pi-ai 扩展**物理互斥**（机制见 index.js 文件头的长注释）—— ZCode 账号管理
 * 现在只在 JY First! 页。**别把那套样式加回来。**
 *
 * 颜色一律走 --dsw-alias-* 令牌；变量取不到时用 CSS 系统色（Canvas / CanvasText）
 * 兜底，跟随系统深浅色。
 * ⚠ 本文件整体是 JS 模板字符串，注释里**不能出现反引号**（会提前终止字符串）。
 */
/* 登录渠道选择（BigModel 国内 / z.ai 国际） */
.dim-jh-zcProvider { display: inline-flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary, GrayText); font-size: 12px; line-height: 18px; }
/* ⚠ background/color 的变量**必须带 fallback**（真实报障 2026-10-03：下拉里两项
   全是白的，只有 hover 才看见内容）。
   两个原因叠加：
   ① 原写法 background 设为全透明（0 0）+ color 用了无 fallback 的变量
      —— 变量在弹窗 scope 里取不到时 color 整条失效，退回继承。
   ② ⚠ Windows/Electron 下 **option 的背景不继承 select 的 background**，
      由系统主题决定；文字却**继承** color。
   ⇒ 浅色系统上就是「白底 + 失效/白字」⇒ 看不见。
   修法：① 变量都带 fallback，且 fallback 用 **CSS 系统色**（Canvas/CanvasText），
   它跟随系统深浅色；② 给 option 单独声明背景与文字色。
   ⚠⚠ 本注释里**绝不能出现反引号**（STYLES 是模板字符串，见 AGENTS.md）。 */
.dim-jh-zcSelect { box-sizing: border-box; height: 28px; padding: 0 8px; border: .5px solid var(--dsw-alias-border-l3, #dee0e3); border-radius: 14px; background: var(--dsw-alias-bg-layer-3, Canvas); color: var(--dsw-alias-label-primary, CanvasText); font-size: 12px; line-height: 18px; cursor: pointer; }
/* ⚠ 必须单独声明：option 的背景不继承 select（见上）。缺这条就是「下拉项全白」。 */
.dim-jh-zcSelect option { color: var(--dsw-alias-label-primary, CanvasText); background-color: var(--dsw-alias-bg-layer-3, Canvas); }
.dim-jh-zcSelect:disabled { opacity: .4; cursor: default; }
.dim-jh-zcSelect:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--dsw-alias-border-l3, #dee0e3); }
.dim-jh-zcDialogMask { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, .45); }
.dim-jh-zcDialog { box-sizing: border-box; width: min(420px, calc(100vw - 32px)); padding: 18px 20px; border-radius: 10px; background: var(--dsw-alias-bg-layer-3, Canvas); box-shadow: 0 8px 32px rgba(0, 0, 0, .28); }
/* ⚠ 背景**必须**用 bg-layer-3（真实报障 2026-10-03：深色主题下弹窗是白的）。
   原先写的是 --dsw-alias-surface —— 那是**猜的变量名，DSH 里并不存在**，
   于是 fallback 里的浅色生效 ⇒ 深色主题下白底 + 浅色字，几乎看不见。
   本文件通篇用 bg-layer-1/2/3；fallback 用 CSS 系统色 Canvas（跟随系统深浅），
   这样变量取不到时也不会退回浅色。 */
.dim-jh-zcDialogTitle { margin: 0 0 6px; font-size: 15px; font-weight: 600; color: var(--dsw-alias-label-primary, CanvasText); }
.dim-jh-zcDialogHint { margin: 0 0 12px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-tertiary, GrayText); }
.dim-jh-zcDialog .dim-jh-zcProvider { display: flex; align-items: center; gap: 8px; margin: 0 0 16px; font-size: 13px; }
.dim-jh-zcDialogActions { display: flex; justify-content: flex-end; gap: 8px; }

/* ── 用量徽标（会话输入区，模型选择器旁） ────────────────────────────────
   折叠态是一枚紧凑按钮，浮层用 position:absolute + bottom:calc(100% + 8px)
   向上展开（贴着输入区上沿，不遮挡输入框）。
   ⚠ 输入区（RlGAzG_root / dock / trailing / standardControls）没有
   overflow:hidden（只有文本域 .RlGAzG_scroll 是 overflow-y:auto），故浮层
   不会被裁剪 —— 若将来上游给这些容器加上裁剪，这里要改成固定定位 + 锚点换算。

   浮层尺寸口径（用户 2026-10-02：「小巧、美观，但信息不能缺失」→「不够小巧和精致」
   →「额度那块文字居中 + 浅色模式下按钮和线条太不明显」三轮迭代后定稿）：
   - 宽 **280px**、正文字号 10–11px、节间距 7px、进度条 3px；
   - **每个订阅窗口只占一行**：名称 / 进度条 / 百分比 / 重置倒计时；
   - 订阅额度那块用 grid **整块水平居中**（justify-content: center），列仍对齐；
   - 按钮与分隔线一律用**主题描边**（--dsw-alias-border-l2，全不透明）——
     试过「去线条」，浅色模式下按钮和分区线会看不见，用户明确反馈后撤回；
   - 阴影双层（近处极淡 + 远处扩散），比单层大阴影更精致。
   信息项一项未减（渠道名、更新时间与缓存标记、偏好三态、窗口百分比与倒计时、
   套餐名称与到期与账号数、逐账号余额与分桶、停用/失败计数、两个签到按钮）。 */
/* ⚠️ 徽标宽度会**挤压右侧的模型选择器**（真机报障 2026-10-02）。
 *
 * ## 症状
 *
 * 徽标与模型选择器同在 composer 一行（徽标 order:100 在模型选择器左侧），
 * 而本元素是 flex: none —— 不参与收缩。原先 max-width: 280px 会把
 * 「图标 + 模型名 + ▾」的模型选择器压到只剩几十 px，**图标被挤没**，
 * 用户看到「只有放大到很大才能看到那个图标」。
 *
 * ## 为什么会暴露
 *
 * 早期徽标永不显示（store.current 恒为 null 的缺陷期），模型选择器独占
 * 整行所以一直正常；徽标修好后开始占位，才暴露出这个抢占。
 *
 * ## 两级收敛（用户定：1+2）
 *
 * ## 宽度：**内容自适应**，216px 只是上限（不是目标宽度）
 *
 * 胶囊本身是**内容自适应**的：宽度由实际文字撑开，短内容就短
 * （Cline • 5积分 仅 93px），不会有固定留白。下面的 max-width 只在
 * 内容**过长**时兜底，防止挤压右侧的模型选择器。
 *
 * ⚠️ 2026-10-03 上限从 150px 提到 **216px**（用户报障「供应商名字显示不完整」
 * 之后又提了一次）。两次报障、同一条链路的两个不同成因：
 * 1. **数字被截**（第一次）：整句塞进一个 overflow:hidden 的 span，省略号从右往左
 *    吃掉了余额。修法是**结构**（拆成可独立收缩的 span，见 badge-model.js 的
 *    readingOf 与 usage-badge.js 的三段式渲染）；
 * 2. **渠道名被截**（第二次）：结构修好后，186px 仍不够长渠道名 + 长余额，
 *    于是省略号落到**名字**上（用户截图：CodeArts (华为…）。216px 解决它。
 *
 * **216 是量出来的，不是拍的**：实测 13 个渠道展示名 × 10 种现实读数
 * （含 123456.78积分 / 9499.84积分 / 94.54MToken / 0积分）共 130 组，
 * 需要的最宽度是 **209.34px**（WorkBuddy (国际版) • 123456.78积分），
 * 216px 全部装得下且留 6.7px 余量（字体回退时字宽会变）。
 *
 * ⚠️ **上限不能再往上放**：实测把上限放到「无上限」时，极窄 composer（220px）
 * 下胶囊会**溢出容器 8.3px** —— 那正是 2026-10-02「模型选择器图标被挤没」
 * 的形态。内容自适应 + 合理上限，两者缺一不可。
 * 兜底退化顺序：超长时**渠道名**先出省略号，**余额一个字都不会少**
 * （.dim-jh-badgeReading 是 flex: none）。
 *
 * ⚠️ button 元素**本来就是 border-box**（UA 默认样式表），故下面的 box-sizing
 * 是**显式写出**（防止哪天元素换成 span/div 时语义悄悄变成内容盒），不是修复。
 * ⚠️⚠️ 本段注释里**不能出现反引号**（本文件整体是 JS 模板字符串，会提前终止）。
 * ② 容器再窄时（< 720px，媒体查询挂在**全局宽度**上：composer 宽度受
 *    侧栏影响，用容器查询无法表达「右侧还剩多少」）**只留状态点**，
 *    文字与 chevron 全部隐藏 —— 此时代理器优先级让给模型选择器。 */
/* ⚠️ flex: 0 1 auto（而非 none）：胶囊自身也要能收缩。它是 flex: none 时
   宽度只由 max-width 兜底，而 max-width 只在**内容超标**时生效 —— 容器更窄时
   它会连同右侧模型选择器一起溢出。允许收缩后，空间不足时胶囊与选择器一起让位，
   且胶囊内部退化是有序的（先名字出省略号，数字最后才动）。 */
.dim-jh-badge { position: relative; display: flex; align-items: center; flex: 0 1 auto; min-width: 0; }
/* ⚠️ box-sizing 是**显式写出**的，不是修复：button 的 UA 默认样式表本就是
   border-box（实测 offsetWidth 与 max-width 相等）。写上它只为在元素类型被改
   （span/div 默认是 content-box）时语义不悄悄漂移 —— 那种情况下 max-width 会从
   「占位宽度」变成「内容宽度」，胶囊会突然变宽 19px 而这行代码看着毫无变化。 */
.dim-jh-badgeBtn { box-sizing: border-box; display: flex; align-items: center; gap: 5px; max-width: 216px; min-width: 0; padding: 2px 9px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; line-height: 1.5; cursor: pointer; white-space: nowrap; font-variant-numeric: tabular-nums; transition: background .15s ease, color .15s ease, border-color .15s ease; }
.dim-jh-badgeBtn:hover { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }
.dim-jh-badgeBtn[aria-expanded="true"] { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 45%, var(--dsw-alias-border-l2)); }
/* 聚合「待首次请求」占位胶囊（用户报障 2026-10-08：「也没胶囊了？」）。
   ⚠️ 刻意与 .dim-jh-badgeBtn **外观一致但不共用类名**：那个类名带 cursor:pointer
   与 :hover 反馈，而这里没有任何可点的东西（无历史 ⇒ 没有余额可展开）。
   给一个点了没反应的按钮比没有按钮更糟。
   ⚠️ 宽度口径与 .dim-jh-badgeBtn 同步（gap 5px / padding 2px 9px / 字号 11px）：
   两者会在同一位置交替出现（首次请求成功后换成真胶囊），尺寸不一致会看到跳动。 */
.dim-jh-badgePending { display: inline-flex; align-items: center; gap: 5px; max-width: 216px; min-width: 0; padding: 2px 9px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 1.5; white-space: nowrap; }
.dim-jh-badgePending > span:last-child { overflow: hidden; text-overflow: ellipsis; }
/* 三段式文本容器：渠道名 + 分隔符 + 读数。
   ⚠️ 必须是 flex 容器，两个文本子项才能各自独立收缩（这正是「数字不被截」的前提）。 */
.dim-jh-badgeText { display: flex; align-items: center; min-width: 0; }
/* ⚠️ 让位顺序：中段说明(999) → 渠道名(99) → 读数(none，**不参与收缩**)。
   收缩量按 flex-shrink × flex-basis 加权分配，999 与 99 相差一个数量级，
   故「包名先走、渠道名其次」，读数一个字都不会少。
   flex-grow 一律为 0：胶囊是内容自适应宽度，任何 grow 都只会让它在宽容器里虚胖。
   min-width:0 是省略号生效的前提（flex 子项默认 min-width:auto，会撑破 max-width）。 */
.dim-jh-badgeName { flex: 0 99 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 分隔符「•」：定宽不收缩，两侧间距由 margin 给。
   ⚠️ 这里的 3px **不能**换成前后空格：flex 容器把 span 之间只含空白的文本节点
   渲染成**零宽**（实测 gap=0，节点还在但看不见），空格会静默消失。
   带空格的那份写法（BADGE_SEP = ' • '）只用于 title / aria-label 那句整文。 */
.dim-jh-badgeSep { flex: none; margin: 0 3px; }
/* 中段说明（只有套餐模式有值，如包名 Free Plan Subscription）。
   ⚠️ 收缩权重**最大**（999）：它比渠道名更该让位 —— 包名多为样板字、且长，
   而用户认得出自己选的渠道。
   ⚠️ 它被压到 0 宽时（内容过长）该节点仍在，会留下一个「悬空的分隔符」；
   这在胶囊这一行是可接受的（完整文案在 title 与弹窗里），故不额外做条件渲染。 */
.dim-jh-badgeDetail { flex: 0 999 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* ⚠️⚠️ 读数必须 flex: none（**完全不收缩**），不能写 flex: 0 1 auto。
   这是第二处、也是更隐蔽的一处「数字被截」成因，**靠截图才发现**：

   收缩量按 flex-shrink × flex-basis 加权分配，读数那一份虽小却**不为零** ——
   实测读数被分到 0.77px 的收缩（getBoundingClientRect 宽 78.23 / 内容宽 79）。
   而 text-overflow: ellipsis 的触发条件是 scrollWidth > clientWidth，
   **亚像素级的收缩就足以命中** ⇒ 最后一个字被换成「…」，
   视觉上和「整段被截」一样严重。

   ⚠️ 更坑的是**量不出来**：clientWidth 取整，53.97 报成 54，
   于是 scrollWidth > clientWidth 判为 false —— 我用它写的「数字是否完整」
   断言一路全绿，而截图里明明白白写着「347.87积…」。
   教训：判断省略号要看**截图**或用小数宽度（getBoundingClientRect），
   不能用取整后的 clientWidth。

   ⚠️ 类名刻意**不叫 .dim-jh-badgeValue**：那个名字已被弹窗读数占用，且那条规则
   （font-weight:600）排在样式表更后面 —— 同名会让胶囊数字被静默加粗。

   ⇒ 读数恒定完整；全部收缩由 .dim-jh-badgeDetail(999) 与 .dim-jh-badgeName(99)
   承担，两者最坏缩到 0 也放得下（读数最宽约 97px + 分隔符与内边距 ≈ 131px
   < 186px 上限）。 */
.dim-jh-badgeReading { flex: none; min-width: 0; white-space: nowrap; }
/* 「这个读数不完整」的标记（合计少算了账号时才出现），排在读数**之后**。
   ⚠️ 必须与读数同级 flex: none：它是**补语**，被省略号吃掉就等于没标 —— 而它要
   提醒的恰恰是「别把这个数字当真」，看不见比不标更糟。
   ⚠️ 用 warn 而不是 error：账号读不到多半是临时的（凭据过期 / 网络抖动），
   error 是留给「整个渠道都不可用」的（那会走 empty 模式）。
   字号小一档并压紧行高，让它读起来像角标而不是读数的一部分。 */
.dim-jh-badgeWarn { flex: none; font-size: 10px; line-height: 1; color: var(--dsw-alias-state-warn-primary); cursor: help; }

/* ② 窄屏收敛：只留状态点，文字与 chevron 让位给模型选择器。
 * 阈值 720px 是实测桌面版在 100% 缩放下「徽标 216px + 模型选择器 ≥ 240px」的临界值。
 * ⚠️⚠️ 本段的**位置**是功能性的，不要为了排版把它挪到 .dim-jh-badgeText 之前：
 * 它与 ".dim-jh-badgeText { display: flex }" 特异性相同（都是单个类），
 * 靠**源顺序**决定胜负 —— 一旦被排到前面，窄屏下 display:none 会被
 * 后面的 display:flex 覆盖，文字重新出现并挤压模型选择器（静默回归）。 */
@media (max-width: 720px) { .dim-jh-badgeText, .dim-jh-badgeBtn > svg, .dim-jh-badgeBtn > .dim-jh-badgeChevron { display: none; } .dim-jh-badgeBtn { max-width: none; padding: 2px 6px; } }
.dim-jh-badgeDot { width: 5px; height: 5px; flex: none; border-radius: 999px; background: var(--dsw-alias-state-success-primary); }
.dim-jh-badgeDot[data-tone="warn"] { background: var(--dsw-alias-state-warn-primary); }
.dim-jh-badgeDot[data-tone="error"] { background: var(--dsw-alias-state-error-primary); }
.dim-jh-badgeDot[data-tone="muted"] { background: var(--dsw-alias-label-tertiary); }
.dim-jh-badgePop { position: absolute; bottom: calc(100% + 8px); right: 0; z-index: 40; width: 280px; max-width: min(280px, 86vw); max-height: 58vh; overflow-y: auto; display: flex; flex-direction: column; padding: 9px 10px 10px; border: .5px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 1px 2px rgba(0, 0, 0, .06), 0 8px 24px rgba(0, 0, 0, .14); text-align: left; white-space: normal; }
/* 窄屏时徽标只留状态点，弹窗也随之收窄（否则它会盖住模型选择器）。
 * 宽度写 min() 而非媒体查询覆盖：弹窗是 absolute，媒体查询命中时按钮虽已
 * 收窄，但弹窗仍按 280px 渲染会显得与触发点不匹配。 */
@media (max-width: 720px) { .dim-jh-badgePop { width: 220px; max-width: min(220px, 76vw); } }
.dim-jh-badgeHead { display: flex; align-items: center; gap: 5px; padding-bottom: 7px; }
.dim-jh-badgeTitle { flex: none; max-width: 118px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dim-jh-badgeAt { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
/* 刷新：默认**无边框无底色**（降低视觉重量），hover 才浮起；文字说明放 title/aria-label
   ⚠️ 2026-10-02 用户反馈「浅色模式下按钮和线条不太明显」：这里从「完全透明」
   改回**主题描边 + layer-2 底**（浅色下 layer-2 与弹窗底色太接近，靠描边才立得住）。 */
.dim-jh-badgeRefresh { flex: none; width: 20px; height: 20px; display: grid; place-items: center; border: .5px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 1; cursor: pointer; transition: color .15s ease, background .15s ease, border-color .15s ease; }
.dim-jh-badgeRefresh:hover:not(:disabled) { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 45%, var(--dsw-alias-border-l2)); background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-brand-primary); }
.dim-jh-badgeRefresh:disabled { opacity: .5; cursor: default; }
/* 自动签到状态灯：与刷新键**同尺寸同描边**（浅色下靠描边才立得住），紧挨它左侧。
   ⚠️ 状态**不只用颜色**表达：灯本身有形态差异（关=空心环 / 开=实心点 /
   今天已跑=实心点带外环 / 进行中=省略号），且 title 与 aria-label 都带完整文字说明，
   故色觉障碍与读屏都能分辨「开还是关、今天跑没跑」。 */
.dim-jh-badgeAuto { flex: none; width: 20px; height: 20px; display: grid; place-items: center; border: .5px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 12px; line-height: 1; cursor: pointer; transition: color .15s ease, background .15s ease, border-color .15s ease; }
.dim-jh-badgeAuto:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 45%, var(--dsw-alias-border-l2)); background: var(--dsw-alias-bg-layer-3); }
.dim-jh-badgeAutoDot { width: 7px; height: 7px; box-sizing: border-box; border-radius: 999px; background: transparent; border: 1.5px solid currentColor; }
.dim-jh-badgeAuto[data-state="on"],
.dim-jh-badgeAuto[data-state="done"] { color: var(--dsw-alias-state-success-primary); }
.dim-jh-badgeAuto[data-state="on"] .dim-jh-badgeAutoDot,
.dim-jh-badgeAuto[data-state="done"] .dim-jh-badgeAutoDot { background: currentColor; border: 0; }
.dim-jh-badgeAuto[data-state="done"] .dim-jh-badgeAutoDot { box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-success-primary) 28%, transparent); }
.dim-jh-badgeAuto[data-running="true"] { color: var(--dsw-alias-brand-primary); }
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

/* ── 聚合 provider 的面板（AggregatePanel）──
   ⚠️ 本文件是模板字符串 ⇒ 注释里**禁止反引号**（会提前闭合）。
   ⚠️ 带属性选择器的规则必须放在**基础规则之后**（model-filter.spec.ts 的 ruleOf()
      按源码顺序取第一条匹配规则，写在前面会让它误取到新块、跳过基础规则）。 */
.dim-jh-aggPanel { flex: 1 1 auto; min-height: 0; padding: 16px 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
/* ⚠️⚠️ 面板的**直接内容子项必须 flex: none**（真实缺陷，用户 2026-10-27 报障
   「聚合页模型列表显示异常」：22 个聚合模型的每行都被压成几像素高的细线，
   右侧只剩一片横线，一个字都看不见）。
   根因链：2026-10-26 的账号页重排给本容器加了 flex: 1 1 auto + min-height: 0
   （目的：让面板自己滚，而不是把滚动条推给外层 .dim-jh-panel）——但本容器
   同时还是 display: flex / flex-direction: column，于是它成了「高度受限的
   纵向 flex 容器」，而**子项默认 flex-shrink: 1 会在内容超高时被压缩**，
   不是溢出。.dim-jh-aggModel 又带 overflow: hidden ⇒ 它的 min-height: auto
   自动下限**失效**，能被一路压到 0 高。
   ⇒ 约束高度 + 子项不收缩 + overflow-y: auto，三者齐备才是「内容保持原高、
     超出就滚动」。
   ⚠️ **不得用通配符 .dim-jh-aggPanel > * **。
   ⚠️ 2026-10-28 审计更正：原先这里写的理由是「会把 .dim-jh-aggCount 一起钉死」——
   那是**错的**：aggCount 是 .dim-jh-aggToolbar 的**孙节点**，子代组合器 > *
   根本选不到它（flex-basis: 100% 的换行不受影响）。
   真实理由两条：① 逐类名让「本面板有哪些直接子项」在 CSS 里**可读、可与渲染树对照**；
   ② 通配符会把**将来**新增的直接子项也一并钉成 flex: none —— 若新子项需要收缩
   （例如一条可压缩的提示条），它会静默失去弹性。 */
.dim-jh-aggPanel > .dim-jh-aggIntro,
.dim-jh-aggPanel > .dim-jh-aggToolbar,
.dim-jh-aggPanel > .dim-jh-aggNotice,
.dim-jh-aggPanel > .dim-jh-aggEmpty,
.dim-jh-aggPanel > .dim-jh-aggModel,
.dim-jh-aggPanel > .dim-jh-aggFooter { flex: none; }
.dim-jh-aggIntro { display: flex; flex-direction: column; gap: 4px; }
.dim-jh-aggTitle { margin: 0; font-size: 16px; font-weight: 600; color: var(--dsw-alias-label-primary, #1a1a1a); }
.dim-jh-aggIntroLine { margin: 0; font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-secondary); }
.dim-jh-aggIntroWarn { margin: 0; font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-tertiary); }
/* ⚠️⚠️ 工具行必须**允许换行**（真实缺陷，用户 2026-10-16 验收截图）：
   原本是 display: flex 且默认 nowrap ⇒ 面板一窄，「排序：按临期」/「拒绝非临期」
   这些多字按钮被压到只剩几个字符宽，**文字竖排**逐字折行（截图里正是那样）。
   ⇒ flex-wrap: wrap 让它们换行，而不是被压扁。
   ⚠️ 本文件是模板字符串：注释里**绝不能出现反引号**（会提前闭合模板，报错却指向
   注释那一行，看起来像 CSS 写错了 —— AGENTS.md 有专条记录，我这次又踩了一次）。 */
.dim-jh-aggToolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
/* ⚠️ 计数**独占一行**（用户 2026-10-16：「43 个聚合模型应该显示在按钮下面」）。
   两道措施：
   ① HTML 里它排在全部按钮**之后**（见 jet-hub.js 的工具行注释）；
   ② 这里给 flex-basis: 100% —— 强制换行到下一行，而不是「面板够宽时又跑到按钮右侧」。
      用户要的是**位置**（在按钮下面），不是「窄的时候才换行」。
   order: 1 是纵深防御：即使将来有人把它的 HTML 顺序挪回前面，它仍排在按钮之后。 */
.dim-jh-aggCount { flex-basis: 100%; order: 1; font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
/* ⚠️⚠️ 工具栏的按钮**不再有自己的样式类**（2026-10-16，用户第二次验收）。
   原先这里是自造的 .dim-jh-aggRefresh / .dim-jh-aggBtn（圆角 6px、无背景色、
   primary 只是描边变蓝），与全站标准按钮 .dim-jh-btn（圆角 8px、有底色、
   hover 变蓝、primary = 实心蓝底白字）**形态不一致** ⇒ 用户看到的是
   「拒绝非临期和切换排序为什么还是没有按按钮样式（图2）显示」。
   ⇒ 聚合工具栏与「保存顺序」现已统一用 .dim-jh-btn（那里自带 nowrap 与 :disabled），
     本处两个自造类**已删除**（零使用者的死样式是本仓库红线）。
   ⚠️ 唯一保留的自定义：工具行本身的 .dim-jh-aggToolbar（flex-wrap）与计数样式。 */
.dim-jh-aggNotice { padding: 6px 10px; border-radius: 6px; font-size: 12px; color: var(--dsw-alias-label-error, #c0392b); background: var(--dsw-alias-bg-error, rgba(192, 57, 43, 0.08)); }
.dim-jh-aggEmpty { padding: 12px; font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-secondary); }
/* ⚠️ 原先这里还有 .dim-jh-aggGroup / .dim-jh-aggGroupTitle（厂商分组标题），
   已按用户 2026-10-07 的要求删除 —— 渠道维度信息在**展开后的子列表**里逐条显示，
   分组标题冗余（且其中的「(2)/(5)」是**模型个数**，容易被误读成渠道个数）。
   ⚠️ 本文件的样式整体是一个模板字符串 —— 注释里**不能出现反引号**（会提前终止，
   有专门用例守着：usage-badge-client.spec.ts / zcode-channel-dialog.spec.ts）。 */
/* ⚠️ 模型块是这一页**唯一的重复单元**（22 个平铺），它的观感就是整页的观感。
   ⇒ 底色 / 边框 / 悬停 / 展开态四件套都在这几处定，别散落到别处去覆盖。
   「transition」 同时过渡边框与阴影：展开瞬间的抬升要有过程，不能是跳变。 */
.dim-jh-aggModel { border: 1px solid var(--dsw-alias-border-secondary); border-radius: 8px; overflow: hidden; background: var(--dsw-alias-bg-layer-1, #fff); transition: border-color .15s ease, box-shadow .15s ease; }
/* 悬停：边框提亮 + 一层极淡投影（暗示「这一块整体是一个可点单元」）。
   ⚠️ 阴影必须**极淡**（7% 以内）：22 个块若同时带明显投影，整页会发灰。 */
.dim-jh-aggModel:hover { border-color: var(--dsw-alias-border-l2, #d0d3d8); box-shadow: 0 1px 4px rgb(31 35 41 / 7%); }
/* 展开态：边框转品牌色 + 阴影加深 + **模型头底色加一层淡蓝**。
   ① 边框用 brand 而不是更深的灰 —— 22 个块里只有一个展开，
      要让它在滚动的长列表里**一眼能定位**（用户滚到中间时不至于找不到自己在看哪块）。
   ② 头部底色与边框同源（brand 6%）：单独染边、不染头会显得「框是框、内容是内容」。
   ③ 展开态优先于悬停，但两条腿的**取胜机制不同**（2026-10-28 审计更正）：
      · 边框 / 阴影：与 :hover **同特异性**（都是 (0,2,0)），靠**顺序在后**取胜；
      · 模型头底色：展开态那条写在 :hover **之前**，靠**特异性**取胜
        （[data-open=true] > .dim-jh-aggModelHead = (0,3,0)
        > .dim-jh-aggModelHead:hover = (0,2,0)）。
      ⇒ 别把「顺序在后」当成这两条的共同前提：底色那条挪到 hover 之后结果**不变**；
        它真正不能动的是**特异性**（少一个类名就会输给 hover）。 */
.dim-jh-aggModel[data-open='true'] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 45%, var(--dsw-alias-border-secondary)); box-shadow: 0 2px 8px rgb(22 119 255 / 10%); }
.dim-jh-aggModel[data-open='true'] > .dim-jh-aggModelHead { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 6%, transparent); }
/* 模型平铺后的行间距：原先由 .dim-jh-aggGroup 的 gap: 4px 提供，分组去掉后
   改由相邻兄弟选择器承担（与 .dim-jh-railGroup + .dim-jh-railGroup 同一模式）。 */
.dim-jh-aggModel + .dim-jh-aggModel { margin-top: 4px; }
/* 模型头：整块唯一的常驻行，高度与字号是这一页的「节奏基准」。
   ⚠️ padding 从 7px 提到 9px：22 行的列表里，行高过密会让点击目标过小
   （用户要连点十几下才能展开自己关心的模型）。9px + 13px 字号 ≈ 33px 行高，
   仍显著小于左栏 rail 的 48px，不会把列表撑得过分松散。 */
.dim-jh-aggModelHead { display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 10px; border: 0; background: none; font: inherit; font-size: 13px; text-align: left; color: var(--dsw-alias-label-primary); cursor: pointer; transition: background .15s ease; }
/* ⚠️ 悬停底色**必须弱于**展开态的 brand 6%：否则鼠标一划过，
   展开块与未展开块看起来一模一样，「data-open」 那层染色就白做了。 */
.dim-jh-aggModelHead:hover { background: var(--dsw-alias-bg-secondary, rgba(0, 0, 0, 0.03)); }
/* 模型名：这一行唯一吃剩余宽度的一格。
   ⚠️ 字重 500 而不是 600 —— 22 个块个个加粗会让整页看起来「到处都在喊」，
   而这里确实只有模型名值得这一档。 */
.dim-jh-aggModelName { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
/* 「候选全部未参与轮换」提示（规格 §5.2 要求显式提示，避免用户以为模型坏了）。
   ⚠️ 用 warning 色与说明文字区分开（它是**需要注意**的状态）。
   ⚠️⚠️ 2026-10-16（用户验收：「占太宽了把模型名字都挤没了」）三道防线：
   - 文案已缩到 ≤5 个汉字（解释性文字移进 title）；
   - white-space: nowrap 让帽子**不换行**（换行会变两行高、且吃掉模型名宽度）；
   - max-width: 40% + 省略号，帽子不得无限撑开。
   模型名那一格是 flex: 1 / min-width: 0，故剩余宽度全归它（超长才省略号）。 */
.dim-jh-aggAllRejected { flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 6px; border-radius: 4px; font-size: 11px; color: var(--dsw-alias-state-warn-primary, #b45309); background: var(--dsw-alias-bg-warn, rgba(180, 83, 9, 0.10)); }
/* 展开箭头：字符「▸」换成了 svg（用户 2026-10-27「美化聚合页模型列表」）。
   ⚠️ 之所以换 svg 而不是继续用字符：字符版**没有中间态**，展开时是从
   「▸」直接跳到「▾」，在高频点击的模型列表里显得很廉价；svg 走 transform
   旋转就有过渡。这也是全站图标化的既有口径（删除 / 刷新 / 模型 都是 svg）。
   ⚠️ 尺寸必须**钉死** 14px：svg 自带 12px，若不给容器定宽，「place-items: center」
   下它会与 13px 的文字基线对不齐，箭头看着偏上。 */
.dim-jh-aggChevron { flex: none; display: grid; place-items: center; width: 14px; height: 14px; color: var(--dsw-alias-label-tertiary); transition: transform .15s ease, color .15s ease; }
.dim-jh-aggModel[data-open='true'] > .dim-jh-aggModelHead > .dim-jh-aggChevron { transform: rotate(90deg); color: var(--dsw-alias-brand-primary, #1677ff); }
.dim-jh-aggCandidates { display: flex; flex-direction: column; border-top: 1px solid var(--dsw-alias-border-secondary); }
/* 候选行的行距（用户 2026-10-27「美化聚合页模型列表」）。
   ⚠️ 从 5px 提到 6px：分成四格之后横向元素变多，行与行贴太近时
   「哪一格属于哪一行」会看不出来（尤其是倍率徽章有底色，视觉重量比纯文字大）。
   ⚠️ 左内距 20px 是留给拖动柄的；拖动柄只在手工模式下出现，
   但**不能**因此把左内距改成条件式的 —— 那会让模式切换时整列文字左右横跳。 */
.dim-jh-aggCandidate { display: flex; align-items: center; gap: 6px; padding: 6px 10px 6px 20px; font-size: 12px; }
.dim-jh-aggCandidate + .dim-jh-aggCandidate { border-top: 1px solid var(--dsw-alias-border-tertiary, rgba(0, 0, 0, 0.04)); }
/* 悬停的高亮：这一页要「逐条比较渠道」，鼠标必须能确认自己停在哪一行。
   ⚠️ 用极淡底色而不是改边框 —— 候选行之间已有 1px 分隔线，
   再加边框会出现双线（视觉上像分组，而不是同行）。
   ⚠️ 必须在 .dim-jh-aggCandidateRejected 之前定义？不需要：opacity 是另一属性，
   两者叠加（未参与的候选悬停 = 淡底色 + 0.55 透明度）正是想要的效果。 */
.dim-jh-aggCandidate:hover { background: var(--dsw-alias-bg-secondary, rgba(0, 0, 0, 0.03)); }
.dim-jh-aggCandidateRejected { opacity: 0.55; }
/* 候选行里的供应商图标（2026-10-26）。
   ⚠️ 基类 30px 是给左栏 48px 按钮的；这一行 padding 只有 6px、字号 12px，
   照搬会把行高从 28px 撑到 40px，14 个模型的候选列表当场变长一倍。
   ⚠️ 这里**不需要**额外的淡出规则：未参与的候选整行走 .dim-jh-aggCandidateRejected
   的 opacity，图标作为子节点自然一起淡（与模型列表那处不同 —— 那边只淡了文字格）。 */
.dim-jh-aggCandidate > .dim-jh-providerIcon { flex: none; width: 18px; height: 18px; border-radius: 5px; box-shadow: none; }
.dim-jh-aggCandidate > .dim-jh-providerIcon img { width: 13px; height: 13px; }
/* ── 候选行的文字四格（用户 2026-10-27「美化聚合页模型列表」）──
   ⚠️⚠️ 改造前这里只有一条 .dim-jh-aggCandidateLabel，里面放整串
   「渠道名 · 模型 id · 倍率」—— 三者同色、同字号、同权重。
   而这一页的**唯一用途**就是逐条比较渠道，最该被一眼分辨的恰恰是
   「哪家渠道」和「哪个模型」，倍率只是附注。同权渲染让整列看起来
   是一堆等长的灰点，用户报障原话就是「美化聚合页模型列表」。
   ⇒ 拆成四格 + 四种视觉层级：渠道（次要色/小字/不换行）、模型 id
   （主要色/等宽数字/吃剩余宽度）、倍率（圆角徽章）、补丁（警示角标）。

   .dim-jh-aggCandidateLabel 仍是**外层容器**（类名不变）：
   「provider-icon-coverage.spec.ts」 用它在源码里的位置当锚点，
   换掉名字会让那条「图标必须在标签之前」的用例失去判据。 */
.dim-jh-aggCandidateLabel { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 6px; overflow: hidden; color: var(--dsw-alias-label-secondary); }
/* 渠道名：三格中**最次要**的一格。
   ⚠️ flex: none + max-width 28%：渠道名长度差异极大（「buddy」 5 字符、
   「workbuddy」 9、「astudio」 7），若允许它参与压缩，同一页里每行的
   「模型 id 起始位置」就会错落 —— 对比渠道时眼睛要来回找起点了。
   钉住它、把弹性全给模型 id。
   ⚠️ 2026-10-28 审计更正：这**不产生跨行对齐** —— 实测各行「模型 id 起始位置」随
   渠道名长度错落，最多差 **38px**（flex: none 让渠道格 = 内容宽，本来就各不相同）。
   真要跨行对齐，得给渠道格一个**固定宽度**（不是 max-width）。 */
.dim-jh-aggCandidateProvider { flex: none; max-width: 28%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
/* 模型 id：本行**唯一**吃剩余宽度的一格。
   ⚠️ font-variant-numeric: tabular-nums 与字号 12px：模型 id 里数字很多
   （「deepseek-v4.1-flash」、「glm-4.6」），等宽数字能让上下列的版本号对齐。
   ⚠️ min-width: 0 不可省 —— 少了它，flex 项的最小尺寸是内容宽度，
   ellipsis 永远不触发，长 id 会把右侧的到期提示与开关挤出可视区。 */
.dim-jh-aggCandidateId { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
/* 倍率徽章：观感沿用全站 .dim-jh-badgeBtn 的胶囊口径（999px 圆角 / 11px / .5px 边框），
   但**不共用类名** —— 那个类名带 cursor:pointer，而这里只是一枚只读读数。
   ⚠️ flex: none：徽章宽度由内容决定，不能被模型 id 那种弹性挤变形。 */
.dim-jh-aggCandidatePrice { flex: none; padding: 1px 7px; border: .5px solid var(--dsw-alias-border-l2, #d0d3d8); border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.03)); font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary); white-space: nowrap; font-variant-numeric: tabular-nums; }
/* 「免费」（倍率 0）：它与「x0.15」不是同一类信息 —— 前者是**该渠道不计费**，
   后者是折扣。用 success 色区分，否则用户会把「免费」当成倍率恰好为 0 的折扣。 */
.dim-jh-aggCandidatePrice[data-free='true'] { color: var(--dsw-alias-state-success-primary, #16a34a); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 40%, transparent); }
/* 补丁角标：规格 §7.1 要求人工核查的来源标记。
   ⚠️ 只有 viaPatch 的候选才有，所以必须 flex: none —— 它出现与否会改变
   本行星级的宽度分配，若允许它伸缩，同一模型的不同候选行的模型 id 宽度会不一致。
   ⚠️ 用 warning 色而非 error 色：补丁不是错误，是需要核查。 */
.dim-jh-aggCandidatePatch { flex: none; padding: 1px 6px; border-radius: 4px; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-state-warn-primary, #b45309); background: var(--dsw-alias-bg-warn, rgba(180, 83, 9, 0.10)); white-space: nowrap; }
/* 「按临期排序」后显示在候选行右侧的到期提示（相对时间，如「3 天」）。
   ⚠️ flex: none 让它不参与压缩（候选名那一格已经 flex:1 吃掉剩余宽度）。 */
.dim-jh-aggCandidateExpiry { flex: none; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.dim-jh-aggToggle { flex: none; padding: 2px 8px; border: 1px solid var(--dsw-alias-border-secondary); border-radius: 5px; background: none; font: inherit; font-size: 11px; color: var(--dsw-alias-link); cursor: pointer; }
.dim-jh-aggToggleOff { color: var(--dsw-alias-label-tertiary); text-decoration: line-through; }
/* ⚠️⚠️ 下面三组样式已**删除**（用户 2026-10-16 验收要求，别再写回来）：
   - .dim-jh-aggSegmented / .dim-jh-aggSeg / .dim-jh-aggSegOn：两段式排序 toggle
     ⇒ 改成**单个切换按钮**（照「锁定永久积分」的形态，激活态用 data-kind="primary"）。
     两段在窄面板下各占一列，会把工具行挤成**竖排文字**（同一个验收截图里的现象）。
   - .dim-jh-aggMove / .dim-jh-aggMove:disabled：上移/下移按钮
     ⇒ 用户明确要求「我们不应该有上下箭头就是应该鼠标拖动」。
     ⚠️ 拖动本身在此前是**坏的**（onDragStart 漏了 dataTransfer.setData ⇒
     浏览器不触发拖拽），所以那时只有箭头能用 —— 修好拖动后才删箭头。
   - .dim-jh-aggModelMeta：模型头的「N 个渠道 · 按渠道名/按临期」
     ⇒ 当前排序模式由顶部按钮表达，模型头不再重复（用户要求「可以不用显示」）。
   拖动相关样式保留：手柄与落点高亮仍是拖拽的**可发现性**信号。
   ⚠️ 本文件是模板字符串：注释里**绝不能出现反引号**（AGENTS.md 专条记录）。 */
/* 拖动手柄（只有「按手工」模式下的参与候选才有）。
   ⚠️ cursor: grab 是主要的可发现性信号（整行可拖时用户不知道能拖）。 */
.dim-jh-aggDragHandle { flex: none; cursor: grab; color: var(--dsw-alias-label-tertiary); font-size: 12px; user-select: none; }
.dim-jh-aggDragOver { outline: 1px dashed var(--dsw-alias-border-secondary); outline-offset: -1px; }
/* 未参与轮换的候选段（手工模式）：与参与段视觉分开，但仍留在同一个模型块里
   —— 用户要能一眼看到「还有哪些没打开」。 */
.dim-jh-aggInactiveSection { display: flex; flex-direction: column; border-top: 1px dashed var(--dsw-alias-border-secondary); }
.dim-jh-aggInactiveTitle { padding: 5px 10px 2px 20px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.dim-jh-aggOrderActions { display: flex; justify-content: flex-end; gap: 6px; padding: 6px 10px; border-top: 1px solid var(--dsw-alias-border-secondary); }
/* ⚠️ 原先这里还有 .dim-jh-aggBtn（「保存顺序」按钮），已删除 —— 改用全站标准
   .dim-jh-btn（理由见上面工具栏那段注释）。零使用者的死样式是本仓库红线。 */
.dim-jh-aggFooter { display: flex; flex-direction: column; gap: 2px; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-secondary); }
.dim-jh-aggFooter p { margin: 0; font-size: 11px; line-height: 1.7; color: var(--dsw-alias-label-tertiary); }

/* ── Accio：**没有**专属样式 ──
   ⚠️ 2026-10-13 删除了原先的「专属积分区」整段（dim-jh-accioPanel /
   accioHead / accioAccount* / accioCountdown / accioBuckets* 共 12 条）。
   原因：用户报障「accio 的显示和别的 provider 没统一，例如 loomy 的」——
   accio 原先另起一个独立区块，现改为与 loomy 同形（积分行直接进账号卡片，
   三类桶由 formatNamedPoolLine 逐池列出、倒计时作为同一行内的附注）。
   ⇒ 那 12 条样式已零引用，留着就是死代码（且会让人以为还有那个面板）。
   ⚠️ 图标底色 .dim-jh-providerIcon.accio 在文件上方，**仍在用**，别一起删。
   ⚠️ 本文件整体是模板字符串：注释里**绝不能出现反引号**（会提前闭合，
   esbuild 的报错会指向注释行、看起来像 CSS 写错）。本条注释就曾踩过。 */

/* ── 窄屏（手机 / 远程访问，max-width 720px）──
   POC（2026-10-17）：本插件此前**只有弹窗内部**有 3 处 media 查询，主布局
   .dim-jh-layout 是写死的左右两栏且 .dim-jh-rail 固定 228px —— 手机宽度约
   400px 时右面板只剩约 76px 可用，于是面板被压成一条窄缝、操作按钮被裁断、
   中文提示逐字竖排。
   修法：窄屏下改为**上下两段** —— 左栏降级为顶部横向可滑动的标签条，
   右面板获得整宽。**只新增本块，不改任何既有规则**（故 228px 那条断言不受影响）。
   ⚠️ **范围限定**（2026-10-20 审计订正）：本块只解决**本插件 settings 面板
   自身**的两栏布局问题。装了「把 DSH Web 包成手机 App」的外壳插件（如
   dsh-mobile）时，外壳接管的是**页面级**布局（替换宿主 root 槽位），本插件
   面板会以 drawer / surface 的形态呈现 —— 那种场景下的整体观感不由本块决定。
   故原描述里「解决手机端界面割裂」这个全局宣称已收窄。
   ⚠️ 本文件是模板字符串，本注释内不得出现反引号。 */
@media (max-width: 720px) {
  .dim-jh-layout { flex-direction: column; }
  .dim-jh-rail {
    width: auto; flex: none;
    display: flex; flex-direction: row; align-items: stretch;
    gap: 8px; padding: 8px 10px;
    /* ⚠️ 滚动**只能**在 .dim-jh-railScroll 上：给这里加 overflow-x: auto
       会让底部操作行（签到/网关/用量/设置）跟着列表一起滚走，用户必须
       滚到最右才看得到「设置」。 */
    overflow: hidden;
    border-right: 0;
    border-bottom: 1px solid var(--dsw-alias-border-default, #e5e5e5);
  }
  /* 窄屏下纵向变横向：这一层从「grid 列」变成「横向可滚动条」。 */
  .dim-jh-railScroll {
    display: flex; flex-direction: row; align-items: stretch;
    gap: 8px; flex: 1 1 auto; min-width: 0;
    padding: 0; overflow-x: auto; overflow-y: hidden;
  }
  .dim-jh-railActions { padding: 0; border-top: 0; }
  /* 分组外壳在横向条里不再需要：display: contents 让 provider 按钮
     直接参与父级 flex，避免每个分组各占一整行。 */
  .dim-jh-railGroup { display: contents; }
  .dim-jh-railGroupTitle { display: none; }
  .dim-jh-providerRow { flex: none; }
  .dim-jh-railPinned { display: contents; }
  .dim-jh-providerRow[data-pinned="true"] { padding-right: 8px; border-right: 1px solid var(--dsw-alias-border-default, #e5e5e5); }
  .dim-jh-providerSub { display: none; }
  .dim-jh-provider { width: auto; min-height: 40px; padding: 6px 10px; }
  .dim-jh-panel { padding: 14px 12px; }
}

/* ── 窄屏：用量浮层（聊天输入区那枚徽标展开的面板）──
   POC（2026-10-17，报障「对话框的这里 ui 也需要适配」，附窄屏截图）。
   ⚠️ 2026-10-20 审计整改：本块的**根因描述与 z-index 论证都被推翻重写**，
   下面每一段都标了「已订正」。原描述保留在末尾的「历史」段里供追溯。

   ## 已订正 ①：真正的失效机制不是「左边缘被裁」
   原描述说窄屏下浮层左边缘越出视口 89px。按宿主**真实** composer 布局复刻
   PRE-PR 形态实测：徽标在 .uV2eYG_trailing 里（该行有 margin-left: auto）
   ⇒ 徽标靠**右**（VW=492 时 L=334 R=468），浮层向左展开 220px 得
   popL=248 ⇒ **完全没有越界**。原描述里 badge=134~151（靠左）在宿主布局中
   不成立。⇒ 本块的真实收益是「浮层改为视口锚定、不再跟着徽标跑，且更宽」，
   不是「修裁切」。

   ## 已订正 ②：真正需要 CSS 兜底的是**旧内核的 containing block 偏差**
   宿主 composer 工具行 .uV2eYG_row 带 container-type: inline-size，而徽标
   是它的后代。实测两引擎行为不同：
     - Chromium 154：inline-size containment 只含 inline 轴，**不**创建 fixed
       的 containing block ⇒ fixed 仍按视口锚定（符合规范）；
     - Edge 122：把它当 layout containment ⇒ fixed 改为**相对该祖先**定位
       ⇒ left/right/bottom 全变成「相对 composer 行」的坐标，浮层跟着 composer
       跑、宽度被压缩（实测 popLeft 24→124、width 476→344）。
   ⇒ 只靠 CSS 无法在旧内核上做视口锚定，故窄屏浮层改由 usage-badge.js
   **portal 到 document.body**（body 之上无 containment 祖先，两引擎都按视口
   锚定）。本块仍保留全部承重声明作**兜底**：内联样式一旦被改坏，这里还能挡住。

   ## 已订正 ③：bottom 必须用宿主的 composer 高度变量，不能硬编码
   宿主用 ResizeObserver 把真实 composer 高度写进 --dsh-composer-height
   （dsh-client-ui-conversation 的 ConversationContent），其 CSS fallback 是
   **152px**（宿主三处都写 var(--dsh-composer-height,152px)）。
   原实现硬编码 88px —— 实测 composer=152px 时浮层**压住输入区 64px**，并
   **盖住「用量」徽标按钮**（命中测试点到的不是按钮，是浮层内的 DIV）
   ⇒ 用户点不到。改用变量后 gap=0、徽标可点（两引擎、多档 composer 高度均实测）。
   ⚠️ 该变量能被浮层继承：CSS 变量沿 **DOM 祖先链**继承，与定位方式无关；
   portal 到 body 后 body 仍在 scroller 的**兄弟**位置？—— 不是，body 是共同祖先，
   故变量照样继承得到（已实测 popover 侧 getComputedStyle 读到 152px/220px）。

   ## 已订正 ④：z-index 的区间是 (1101, 3000)，不是 (250, 1000)
   原论证的下限 250 只考虑了**外部外壳**（dsh-mobile），漏了**宿主自己**：
     - 宿主 79 处 z-index 里有 **6 处 1100**（chat 的 bRhRbq_panel、
       conversation 的 JObwrW_panel【composer 里的 ContextMeter，与徽标同一行】、
       model-selection 的 _7KE1Ra_menu【与徽标同一行的模型选择菜单】、
       plugin-manager、schedule ×2）；
     - 另有 **3 处全屏 overlay**：attachment 1000、settings-general 1000、
       settings-account 1001（还有 onboarding 900）。
   浮层若取 300，上述任一出现就把浮层整块盖住。
   原上限 1000 的锚点 .dim-jh-loginOverlay 是**死规则**：全仓 className 用法
   0 命中、git 历史从未渲染过（只剩一条 CSS + 注释）；且它与浮层**不在同一
   stacking context**（分属 settings 页树与 composer 树，两树中间的
   .dim-jh-page/.dim-jh-layout/.dim-jh-rail/.dim-jh-panel 全无 z-index）
   ⇒ z-index 本就不可比。
   ⇒ 改为按**真正同族**的 .dim-jh-modalOverlay(3000) 定上限，按宿主最高
   overlay(1001) 与 ContextMeter(1100) 定下限 ⇒ 取 **1200**（(1101, 3000) 内）。
   另注：dsh-mobile 的 [data-shell-overlay] 恰好是 z-index:300（带 !important），
   原取值与它**完全相等** ⇒ 同层级时后出现的 DOM 胜出，不可预测；1200 也消除了这点。

   ⚠️ 本注释内**不得出现反引号**：本文件整体是模板字符串，反引号会提前闭合它
   （AGENTS.md 红线；本文件的 usage-badge-client.spec.ts 有专条用例逐块扫描注释）。

   ## 历史（已推翻，勿据此改回）
   原描述：根因是「VW=492 badge=134~151 pop=-89~151 L_OVER=true」；取 300 的
   理由是「下限 > 250 压过 dsh-mobile details、上限 < 1000 因为
   .dim-jh-loginOverlay 是 1000」；bottom 硬编码 88px。上述三处均已订正。 */
@media (max-width: 720px) {
  .dim-jh-badgePop {
    position: fixed !important;
    /* 右锚点靠胶囊那一侧：宽度由行内 style 决定，left 必须 auto 否则宽度被两端夹死 */
    left: auto !important;
    right: 8px !important;
    top: auto !important;
    bottom: calc(env(safe-area-inset-bottom, 0px) + var(--dsh-composer-height, 152px)) !important;
    /**
     * ⚠️⚠️ **这里绝不能写 width/max-width/max-height 的 !important**（2026-11-22 定位到的真凶）。
     *
     * 原先是 width: auto !important; max-width: none !important —— 配合下面的
     * left: 8; right: 8，等于把面板**强制铺满屏宽**。而胶囊的尺寸（宽 / 屏占 /
     * 列表高）是组件用**行内 style** 下发的，行内样式在没有 !important 时
     * **输给 CSS 里的 !important** ⇒ 用户在「账号中枢 → 胶囊面板尺寸」里怎么拖滑杆
     * 都没反应，看起来像「尺寸改了不生效」。
     *
     * 同理 max-height 那条 !important 把面板顶到接近整屏高，这才是「一展开就吞掉
     * 半块屏」的直接原因。定位与层级仍由这里固定（JS 的 NARROW_POPOVER_STYLE 同值），
     * 但尺寸交给行内 style 决定。
     */
    /* ⚠️ 100dvh 而不是 100vh：移动端地址栏收放会让 100vh 与真实可视高度脱节。
       外加 max(120px, ...) 下限 —— 原写法在 vh<=140 时算出 0 或负值，实测
       vh=120 时 max-height 被压成 0px（浮层完全不可见却仍占位）、
       vh=60 时整块飞出屏幕上方。 */
    max-height: max(120px, calc(100dvh - 160px));
    z-index: 1200 !important;
  }
}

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
.dim-jh-cardChevron { flex: none; }
/* 焦点环：跟随本文件既有约定（outline:none + box-shadow），与 .dim-jh-switch /
   .dim-jh-zcSelect 一致。官方设置页的选择器**没有** outline 规则，故这里也不加，
   否则同一张插件页上本卡片会比其他控件多一圈描边。 */
.dim-jh-cardSelector:focus-visible { outline: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary, #1677ff) 30%, transparent); }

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
   浅色主题下会多出一块读不出来的黑斑。 */
.dim-jh-cap { box-sizing: border-box; position: relative; display: inline-flex; align-items: center; gap: 4px; flex: none; height: 22px; padding: 0 7px 0 6px; border-radius: 999px; border: .5px solid var(--dsw-alias-border-l2); background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 10px; line-height: 1.5; white-space: nowrap; cursor: pointer; font-variant-numeric: tabular-nums; transition: background .16s ease, transform .12s ease, border-color .16s ease; -webkit-user-select: none; user-select: none; }
.dim-jh-cap:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 9%, transparent); }
.dim-jh-cap:active { transform: scale(.955); background: color-mix(in srgb, var(--dsw-alias-label-primary) 11%, transparent); border-color: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
.dim-jh-capDot { width: 4px; height: 4px; border-radius: 50%; flex: none; background: var(--dsw-alias-state-success-primary); }
.dim-jh-cap[data-tone="mid"] { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 26%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); }
.dim-jh-cap[data-tone="mid"] .dim-jh-capDot { background: var(--dsw-alias-state-warn-primary); }
.dim-jh-cap[data-tone="mid"] .dim-jh-capVal { color: var(--dsw-alias-state-warn-primary); }
.dim-jh-cap[data-tone="high"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); }
.dim-jh-cap[data-tone="high"] .dim-jh-capDot { background: var(--dsw-alias-state-error-primary); }
.dim-jh-cap[data-tone="high"] .dim-jh-capVal { color: var(--dsw-alias-state-error-primary); }
.dim-jh-cap[data-tone="off"] { opacity: .6; }
.dim-jh-cap[data-tone="off"] .dim-jh-capDot { background: var(--dsw-alias-label-tertiary); }
.dim-jh-cap[data-tone="off"] .dim-jh-capVal { color: var(--dsw-alias-label-tertiary); }
.dim-jh-capVal { font-weight: 600; color: var(--dsw-alias-state-success-primary); letter-spacing: -.1px; }
.dim-jh-capVal[data-unit="tok"] { font-size: 9.5px; }
.dim-jh-capUnit { color: var(--dsw-alias-label-tertiary); font-size: 8.5px; margin-left: -1px; }
.dim-jh-capPend { color: var(--dsw-alias-label-tertiary); font-size: 10px; }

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
  /* ⚠️ 面板整体高度也要有上限：分区各自滚动后仍然可能叠加超屏，
     这里兜一层，超出就在面板内滚动（用户 2026-11-22：不能吞掉半块屏）。 */
  max-height: min(56vh, 460px); overflow-y: auto;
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
.dim-jh-capTitle { display: block; font-size: 11.5px; font-weight: 700; color: var(--capv-txt); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dim-jh-capSub { display: block; font-size: 9px; color: var(--capv-txt3); margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.dim-jh-capTag { flex: none; font-size: 8.5px; padding: 1px 5px; border-radius: 5px; color: var(--capv-acc2); background: rgba(34,211,238,.12); border: 1px solid rgba(34,211,238,.26); }
/* 自动签到开关（深色卡片配色）：与「快用完」tag 同在头部右侧，圆点表开/关。 */
.dim-jh-capAuto { flex: none; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 6px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.045); color: var(--capv-txt3); font: inherit; font-size: 12px; line-height: 1; cursor: pointer; transition: color .15s ease, background .15s ease, border-color .15s ease; }
.dim-jh-capAuto:hover:not(:disabled) { border-color: rgba(76,141,255,.45); background: rgba(255,255,255,.09); }
.dim-jh-capAuto:disabled { opacity: .5; cursor: default; }
.dim-jh-capAutoDot { width: 7px; height: 7px; box-sizing: border-box; border-radius: 999px; background: transparent; border: 1.5px solid currentColor; }
.dim-jh-capAuto[data-state="on"] { color: var(--capv-ok); border-color: rgba(52,211,153,.35); }
.dim-jh-capAuto[data-state="done"] { color: var(--capv-ok); background: rgba(52,211,153,.12); }
.dim-jh-capAutoErr { font-size: 9.5px; line-height: 14px; color: var(--capv-bad); }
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
/* 其他渠道列表：高度由后端 capsule.bodyH 决定，超出内部滚动 */
.dim-jh-capList { max-height: var(--capv-body-h, 96px); overflow: auto; -webkit-overflow-scrolling: touch; }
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
.dim-jh-capPanel .dim-jh-badgeSection {
  max-height: var(--capv-sec-h, 88px);
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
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
/* 白底元凶：这些都是 background: var(--dsw-alias-bg-layer-2) */
.dim-jh-capPanel .dim-jh-badgeAction,
.dim-jh-capPanel .dim-jh-badgeAutoStatus,
.dim-jh-capPanel .dim-jh-badgeMore,
.dim-jh-capPanel .dim-jh-badgeAutoDot,
.dim-jh-capPanel .dim-jh-badgePill {
  background: rgba(255,255,255,.045);
  border-color: rgba(255,255,255,.12);
  color: var(--capv-txt2);
}
.dim-jh-capPanel .dim-jh-badgeAction { border-radius: 999px; }
.dim-jh-capPanel .dim-jh-badgeAction:hover:not(:disabled) { background: rgba(255,255,255,.1); color: var(--capv-txt); }
.dim-jh-capPanel .dim-jh-badgeAutoStatus { border-radius: 8px; }
.dim-jh-capPanel .dim-jh-badgeAutoClose { color: var(--capv-txt3); }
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
function formatTokenCount(value) {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
  if (n >= 1e6) return trimZeros(n / 1e6) + "M";
  if (n >= 1e4) return trimZeros(n / 1e3) + "K";
  return n.toLocaleString("en-US");
}
function trimZeros(n) {
  return String(Math.round(n * 100) / 100);
}
function channelLabel(channel) {
  return channel === "gateway" ? "网关" : "直连";
}
function channelOrder(a, b) {
  return (a === "direct" ? 0 : 1) - (b === "direct" ? 0 : 1);
}
function tokenSummaryText(row) {
  if (!row || typeof row !== "object") return "—";
  return "总处理 " + formatTokenCount(totalTokensOf(row));
}
function totalTokensOf(row) {
  if (!row || typeof row !== "object") return 0;
  const total = Number(row.totalTokens);
  if (Number.isFinite(total) && total >= 0) return total;
  const count = (value) => {
    const n = Number(value ?? 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  return count(row.inputTokens) + count(row.cacheReadTokens) + count(row.outputTokens);
}
function tokenSummaryTooltip(row) {
  if (!row || typeof row !== "object") return "暂无 Token 用量";
  const lines = [
    tokenSummaryText(row),
    "↓ 输入 " + formatTokenCount(row.inputTokens ?? 0),
    "↑ 输出 " + formatTokenCount(row.outputTokens ?? 0)
  ];
  if ((row.cacheReadTokens ?? 0) > 0) lines.push("⚡ 缓存命中 " + formatTokenCount(row.cacheReadTokens));
  if ((row.cacheWriteTokens ?? 0) > 0) lines.push("✎ 缓存写入 " + formatTokenCount(row.cacheWriteTokens) + "（不重复计入总处理量）");
  if ((row.reasoningTokens ?? 0) > 0) lines.push("🧠 推理 " + formatTokenCount(row.reasoningTokens) + "（已包含在输出中）");
  lines.push("总处理量 = 输入 + 输出；缓存写入不重复计入");
  return lines.join("\n");
}
function entryTokenText(entry2) {
  if (entry2?.usageReported !== true) return "—";
  return tokenSummaryText(entry2);
}
function formatDuration(ms) {
  const n = typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? Math.round(ms) : 0;
  if (n === 0) return "—";
  if (n < 1e3) return n + "ms";
  return trimZeros(n / 1e3) + "s";
}
function formatTtft(entry2) {
  const n = typeof entry2?.ttftMs === "number" && Number.isFinite(entry2.ttftMs) && entry2.ttftMs > 0 ? Math.round(entry2.ttftMs) : 0;
  if (n === 0) return "—";
  return formatDuration(n);
}
function formatTps(entry2) {
  const v = entry2?.tps;
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return "—";
  return v + " tok/s";
}
function avgPerfText(row) {
  const ttft = typeof row?.avgTtftMs === "number" && row.avgTtftMs > 0 ? formatDuration(row.avgTtftMs) : null;
  const speed = typeof row?.p50Tps === "number" && row.p50Tps > 0 ? "P50 " + row.p50Tps : typeof row?.avgTps === "number" && row.avgTps > 0 ? "均值 " + row.avgTps : null;
  if (ttft === null && speed === null) return "—";
  return (ttft === null ? "" : "首字 " + ttft) + (speed === null ? "" : (ttft === null ? "" : " · ") + speed + " tok/s");
}
function avgPerfTooltip() {
  return "性能统计：首字时间取可测请求的算术平均；输出速率均值对离群样本敏感。完整样本的 P50/P90 使用对数直方图估算，桶宽约 9%。「首字」= 首个内容 chunk 到达前的耗时；「速率」= 全部输出 token ÷（首块之后 → 结束）的时长，要求解码时长 ≥ 100ms（过短视为不可测、不计入）。算术均值对离群样本敏感；旧版日账本没有分布数据，完成升级后新累计的完整日期才显示 P50/P90。";
}
function avgPerfDetailTooltip(row) {
  return avgPerfTooltip() + "\n均值 " + (row?.avgTps ?? "—") + " tok/s · P50 " + (row?.p50Tps ?? "—") + " tok/s · P90 " + (row?.p90Tps ?? "—") + " tok/s";
}
var HISTORY_RANGES = [
  { key: "today", label: "今日", days: 1 },
  { key: "7d", label: "近 7 天", days: 7 },
  { key: "30d", label: "近 30 天", days: 30 },
  { key: "all", label: "全部", days: 0 }
];
function rangeDaysOf(key) {
  const hit = HISTORY_RANGES.find((r) => r.key === key);
  return hit === void 0 ? 0 : hit.days;
}
function todayDayKey() {
  const shifted = new Date(Date.now() + 8 * 60 * 60 * 1e3);
  const pad = (x) => String(x).padStart(2, "0");
  return shifted.getUTCFullYear() + "-" + pad(shifted.getUTCMonth() + 1) + "-" + pad(shifted.getUTCDate());
}
function historyHeatmapCells(historyDays, days = 30, endDay = todayDayKey()) {
  const count = Math.max(1, Math.min(90, Math.trunc(Number(days) || 30)));
  const [year, month, date] = String(endDay).slice(0, 10).split("-").map(Number);
  const end = new Date(Date.UTC(year, month - 1, date));
  const today = todayDayKey();
  const totalsByDay = new Map((Array.isArray(historyDays) ? historyDays : []).filter((row) => typeof row?.day === "string").map((row) => [row.day, row]));
  const rows = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const d = new Date(end.getTime() - offset * 864e5);
    const day = d.toISOString().slice(0, 10);
    const row = totalsByDay.get(day);
    rows.push({
      day,
      isToday: day === today,
      requests: row?.totals?.requests ?? 0,
      tokens: totalTokensOf(row?.totals),
      level: 0
    });
  }
  const maxTokens = rows.reduce((max, row) => Math.max(max, row.tokens), 0);
  for (const row of rows) {
    if (row.tokens > 0 && maxTokens > 0) {
      row.level = Math.min(4, Math.max(1, Math.ceil(row.tokens / maxTokens * 4)));
    }
  }
  return rows;
}
function historyTitle(rangeKey) {
  const hit = HISTORY_RANGES.find((r) => r.key === rangeKey);
  return "历史用量 · " + (hit === void 0 ? "全部" : hit.label);
}
function formatEntryTime(ts) {
  const d = typeof ts === "number" && Number.isFinite(ts) ? new Date(ts) : null;
  if (d === null || Number.isNaN(d.getTime())) return "—";
  const pad = (x) => String(x).padStart(2, "0");
  return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}
function ledgerSubtitle() {
  return "本机流水 · 明细重启清空 · 日累计已存盘";
}
function accountLabel(accountId, nameMap) {
  if (typeof accountId !== "string" || accountId.length === 0) return "未归属";
  if (accountId === "-") return "（未知帐号）";
  const mapped = nameMap instanceof Map ? nameMap.get(accountId) : nameMap?.[accountId];
  if (typeof mapped === "string" && mapped.trim().length > 0) return mapped;
  return accountId;
}
function buildAccountNameMap(accounts) {
  const map = /* @__PURE__ */ new Map();
  if (!Array.isArray(accounts)) return map;
  for (const account of accounts) {
    if (account === null || typeof account !== "object") continue;
    if (typeof account.id !== "string" || account.id.length === 0) continue;
    const nickname = typeof account.nickname === "string" ? account.nickname : "";
    const accountName = typeof account.accountName === "string" ? account.accountName : "";
    const label = nickname.trim().length > 0 ? nickname : accountName.trim().length > 0 ? accountName : "";
    if (label.trim().length > 0) map.set(account.id, label);
  }
  return map;
}
function ledgerEntryModelText(entry2) {
  const model = typeof entry2?.model === "string" ? entry2.model : "";
  const provider = typeof entry2?.provider === "string" ? entry2.provider : "";
  if (model.length === 0) return "";
  if (provider.length === 0) return model;
  return provider + "/" + model;
}
function channelCardTitle(channelRow) {
  const requests = channelRow?.totals?.requests ?? 0;
  return channelLabel(channelRow?.channel) + " · " + requests + " 次请求";
}
function hasAnyData(snapshot) {
  return (snapshot?.entries?.length ?? 0) > 0;
}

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

// plugin-src/client/provider-icons.js
var CODEARTS_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAcgUlEQVR4nNV7eZBd1Znf7/vOufe+93pvtYQkJNQWYEALAjeYzSCBM7IAY1xOmj8ydpzMTHDFSVUmU5VKKjU1rU5VJqmKKy6XZ6rG2PGEOJmZSBlj4w0DtiQb8ILbIEDLaBegBbT09vot995zvtR37nutRkIbeKYmR7r93r33vHPPt6+XcHmDBKAxwJQAOgHwYLi87F2mDl7w/NCyi8955/nZ94pxZZTJPuzDgp4F/sDYkB8GPIVt/oaHAKQIwP8HQyCXvE++tAVBWwEjgMHf87EFYh8bGrOXigS6FOApfMye847u7l5K0y7nbVkkivR6DiGLuDWvExE6RdAl+l2SRIAEQNxaJUYad7bOW0esn52znym6Wt+Le86XmITJkpVc8rBvISsSUWbYN5MZmbk53jdJOx9J23sdwQiPYtRfCD57MeDHijlZ+9rLuOKqpNG4GbCr4OkqsO8WEBkxJCTCYXq4kgPkvYjAidfbgIcgAtiARJmP4NkD5CCeC/7yBmACGweICBmCd8zMiDzrol5IJwQEcM5iJsTJ2/VIDoy5JS+D8GqbXIuHNpqRMeBCSLCXQPlsBODhyvwFLnWDhOzDAhkSYBVIlgCuGzAMEp3vFXRVQgJRCDwoLKXgeRDrn7CyXi5wwK2jzYzt+wpg+LGeM8ARg7hQcMreBBZxID8BmLeF+MC0XbDsiVXHFzRq3XsW7i8fu3eMAuFUHM6nGO35gEdBj1y/PdyxcB43848TsF7gV5NgHghdQj5Ruoetk05XPFgQjH4LwBgmCHPYghKOyMCTgSGC120F2EyYEwirnwq4XiOGsHJMBEtRgaiW3Aq4oA5JWcADGcfLalIaylx5nYvx9J7l9b/CAbyu87euhZFt4t4NCfZCSkER8caVS0pTEzPXgXi9BR6swFRUyPQQOO8gTgJrF2u3Mae0DhYp0PzMff2rd/S8uKpX2p/hNwDcnLvF/fAYUXEp9uZJUahPsQxUEqFKUjL9/Q3nBsVnjBLv/i9DMrl8Oap4exYi5Rw5rxUQ5dWCDjrJbV22LJkYH7/W5rgLIjdWwBWdlyoDqzYUYpXSwKRnYPMqvMXTSG2y7lqvzTlwgYM8RA94mT1ERUvOHCweBiliTqVCNSljWmLMKKqtRcPytdMx3VuXfGjHYXSs24ZA/U3DCu87rYN9FwngFunk16dOddk0usmD7iTwwhwIFM/1A15/a0xgTDYGqq7a/xgGJnwW/GAK5UcRhCJ4sq3P4ry4HgOUFAcnED1MqThY3S61IoX4eGV/sUjFoC7WNyVydbZ5Ks7W2dBURL1TxENVkjfyDLsJNKWAPXuggO28CNgI0PAcrujITJfzWA1ShYfuoNZJt5CThze6HZV1/YFV8W3JPc/5Vyg4lec2IhQAC4GdRUSBABs+w8FxgYCApAIp4RwxHCJkiJFLhAYIVfJcJ6DJhBkjdso4mjDcUSW6qsm8FBHKbXjG66ARbKTROWbd4gIjE1cyBgsA7lcb3IQIiyOm3Fj2lAMuA03n4qchvk7iPMMRIWdCLnpAUiFvJTCe2ga1isGhdtAVRC2sJEHiz+wrg0gOsD7RQbhJnssMWPGI0KASTUtHPE2lrirb7owpqjMwZUDjxsu0tdQg6fBBUSvrnX/YszhAdsy9GaeeHGcecKRSqMxDEiy+Maot0CDm/Vb8Sz6XPc75yUBzJxHDOyHvYBRPxqtg65oOXNg/VRPUbFlJpb4BpLVXl+siYO/FW6emyDiKYkOJAwxNU9T5elwZnPDmQznhRlgbVUl4ir1UmSg1QF6oKTU0Z5TeSmB050ZRz+CSOCBnyi3cDMNXhaXPBgToPwpOWKy+i3VIyU/EOf2kfNrsmgZzjnpXDut60ZGfKiPvoC4/jZMEzIef9RYV0EPoxQRwehATy64uAp6JQ4Be6wW6VWLSEg7EYo+Y+aV7va1d9epL9T++5ZZrXuu0n7JCKGcqkvA1JppRviP1qch5kSkQpjyfceIuygE6dmLOSCmFpdMgnLJWBgyhpKpd7RExucSglDCuyUlOcyV9Zt6p+vQAnxb5EGYwVmj1RVNzKHDesQ04/Pg7L03O+U6EZf/El/7p49TQ04/2SATrb6ow39Bocokz5E2CcUadCGU21AA+wuKOghB+o+PAgXP3wmdfmN/SksEZiuOqh3kFTLs5YtdTIlMpgUyCnGKSKCaTROiJLN3EBhtOryrdefAqlGgMGSm3q6U8c9A7D3mX48x19eNHRoRH1opVZj78ODXWrt1iN2yQqylxHyPCLWLQ37CwVYak5J1q5MiwEdHn+53C8mptHDNt07d8+TstwDkcoKYvOOwANg+Dl2+emubOhc910slFFOEjlQjdQiSZ6gSiWP3bGSINc/qF5B+lTVexFFWBbHtYcC0I6yAYDTuQS4vDZq8LNm6kFRvByiA6Gr23LyHKP8uePsU5FmaKYl3YwrDnvP1zT/40IvkFxTO/6pvXUx1eDt68GW7z5kBXuaAIcAsB4wfAt6g6rr51Yu/85GXifEfG6DOGumKFmcBZMTfvYMQl0NIp5+9nw2+/vSzio43+PbTtrRndfPHUkcBtG8Ohiujdx0ZsJIxsxM5R0GYitxNIh4clnkhwJfLsIZ/TpyyZlQHQps/Vh2bWYKTwF3OvCgTb89i/+vT3escDHZSL2kg9a9izL7SMET02duZKT7lxsEn26SZR2TFuLxmUcoF3Hk4Roaivk6hXtMQb/xlnMdDPU/8DoF+2nslYOxpIuzF4ZaPnQwANDwu9DdAC9do2BzHCyXn4ADXy3wbzQ2TMtcGXDN4xCLlG4jCqm3KPKfZ43pP8IKbo8FmQneMGX9AK9IXIruXae0ycMLStTlIxkPkidH0EGFWvOiETOEfIVClWCIM1wQORTSeOrEyiim3soO2YaLOxDo0u1eS+QywKTwFK9faltZ+VkhtsLveT2QMs/EnjzGpFiWv6TJ1Niov9qTFSE52lOGaAHxGb54YOYGp6rdht2+DWrYPfNuf5F80IESCaW9PvY0MgehP1+ch2mYh+yIStmeBw3UM0uLOsFiGEvZFCkxJgDZbaCJ+Obf6vcjb37B9Czyyca2E3rgiIP6MERGjtVhg92ogIm1tUW2nr9Htk6HeQmOskLlwFsWIkErXD6hzCqd0XTDH57R54YekEDo7upPS664pnjI6eK/sX5QBquSpDnYFKRIfRkBuz3eMpnmp4E2toHDEtS4oMiJJTMlEzjKzMKFcslk442cBM9V4TJ8dvobF6R/MobTtjljYNw+xYMSKjRH6bht6tcesfT84rG1rh0/hj3MBDZO016lF7n2scZsgq6sEhr6LuRAMnGXiBSZ7OCfsfC3kAoUWL2hx2/iQpn+9GGwnYFuSwyEu8ghlK8Jyz+Csy2CaQ464dB2jMW+Q7Ir1W90Bi0GsZD5L3ny8Z90hvM1oxS3SA7qoPJRgcjLFp02yuce0XZCCO+KPe8O+jZD+Dkh0MsqK0tGIRkaeYQzihDqWHnxLjX3Am//M0r3/vRz/C6TYXbdyoe79whpgudHPuZrECEXYG+y7yW+g4cQwPQugBEv6IMViaGMRKwuD9qIPPcLFBUrFE00Fc6Oc5uR8a55+eybBv8cuaVT+zt48/eaQycTxagrTzNiJ7P5r+4ShJKjINuGraMBkZOLLkLGl21jcBqfuT0sDP4Phbpg9//exjFNynFcMS79ysHuDF0+N8KQgInLAzsHfBCc9gJvZ41kC+KownPGSPKsSSCfGxgx5MVqHWxEnZgJhlDRN+G0T/0sR8/1Prb+ifg+AodbWbpMv8Y1/yn6ckWs/lpOI06NacYQLrIxHErMEgRH1f+Coifp7If93m+G4beB07V6g4XVptgC5l0pyNMq5BhH2BEzRngFOr7T3euAcJtKFk6Gpr0KGcoDGhC2EdvDWwsQnZMdQdTot3W5js/z04eN3L/+ljf5a9vOyupVGOf9BVzTbYGoYiipBXnff1rIkmLIuN2Nlgb33NZWjiGJoYI2++a3yb8kJrP4tk2+OarAph2yUNezkICEnPFvAthKCP8rG3BVOJoYkc8kDq6c6eiLimAUMhCpFwqCmElIkx3G/T/O5YsoG42dy/ZOrAxO70w/M9oiEytNxo1Ftv6s4YEWwRPbPizvgZgRjZh4ifJue/Y1O8+sws5UnWDUpa+F2XBdPlD+WEvRsQXftUEItgt6sfxpqm5/UAP1AyWEGEBRqaqK1Miw8XIl42pjNvkvOQ431XTGy77uGJn1z7cPlw/8qFtc7FqDmbUy31Ud3ZyFnWxBM5gqv5Ks1k+6lpnmVvvz+wZvO2zY884t4r5d8TB7RHUIRPhTBzFtsd/didnfZTBHvIk9sgQp/sstTvjEEjxDli1EhoFkllAsw00BjvW7f3u90LZo6Zn3/wE3hpyVq83vEBmyaxt67uYyfsDaEx1fRE/CIsvm+8f6Y5ffJAAfx7p/z7QgBaXlyI8oZgsRyeNqMJ4KA8XB4fP1HVFE5cb2Z3lCkb6AQqsIgyZk2iSY3Za8q7I2/w4vEjpjc7hQRNFzfH0XHFHXyk64M0mczDhOOazXDa+vxvIPRdMZWnt/wRhYh9eFjM9ELYp76MbHT08il/WVbgfCPogjHk1PLZw7UnJyf2Lrji+YnO+X/qmb6GFK/ZHGlQAlodsobEMDOJEXVoEqDiGlhz7Of80O5v8MN/83X/oRM/oQ5M0HQFr9cjfKuv/tafLaye+PbN8d797eds3kzutv53cuHfJQfMjpZppC1rYbqqQ/Sdj3fKbaPbTqmBmLwNp3697LqrKsgHe5tT5Z50kjryZsib54bRjGJx1qDsauiuT6I7f4V78tNI2MG4Rr63+8aDb9Lyp578g+U/aMv3yMgWuxPzefPoyvdF+d8YAlpDNq4bQXXxQ6jfNcQoAj9c+9XjUx858MrJG47snvzw3ufm3/zGL+Olk4eK8NEAzlpNsLZKZKHYg4HG23Tb0WcxePqVxnTUO9nMzKl78WwAVFfdiHsxdmxINmHsN1Krp/e9QnA7w//CSQLwz772ta6JJTdd+YvBm271iVm/9PiR2+/c9eOr7ti3LV59ZAxLTu33Xel0yC66iJDaGN6wVsPIwkkkqYa5k2D8Ggm+f7qz7/k3upbuf6Jz+8m5VJcR8LsnW/6uECBCQ2NjtnN6SLbdq9nfYqz++Z7bOe4YTm15LShZjNx39c2criw7sZ9uOvRL3LnvGX/r6z+RpJZp9ZtmKmWw0bKqZ8OeIk2JAw1Y1BDTyYaNfy0xfzMns7X7y9UT4dGbYLCjqF/S6Lmprr9dERAhbAzZYT/WKp1r/u6vNxyYL6V4BeJovTj6ZEdsl8d5hhoEp7oXYKrc42eSbk7LFZN3d+P6t7ZjoHocFdE0uEdmbUibZ1oYMRx3lLmEyPdTwy0O3q/LS41/Hf9y3Pa9SY+8NROy7O+TE+g9IoA3/GBv1FV9OW/b4zVbxgels/FRX5JPmDi+GZ4WGyHDminJNXXE3sH6jmYNffXT9gMTB3DrgR/jvp3fcstPHQQSMc2kLCQ+9yxaVjZJTNp4ULj1jJNNj33E8izF0VPxF6o/C3GXAl90WaTvhRPsZc7XckOg/FMIdh/X7TrRFYe+gfrd3pj7ifBb3NmVSLUG12jWnSJBvE08WKIyu0oFbySV2sly30GTVg8PHfpJHaf2z9OljKVFlikkVnISNEUy8kWmCRENxJ4GcvFlTYXU/10Slbi5g0ahItF4r5zAlwW+CG3Yi2g2a7NFbOzdbYjksy6R30OFP8KVOPG1GkTrp9Acjld29rlWEiML51J1n15rlJPHD105NFKPKxtdxI95a55z4sdVqrVQxBpRKoWJolybCJQRItEU1PUwMszEn6+76AH5He2lme1piDFyeVxNlzxzRNS8zbLYjfv2LciapdWW8DAZs54Sc5328viZpkcjV7/cMNmIrMbCBr6ealH5JGduV+SzZwcax5/4/ro7dulau/9g0cAHTo3fLywfI0NDbORKG1GXFkScppgEOSzUZTDGapsQkHqZ9JAtPqJvSEQ/6/zD2rFZOo2AL1Uc+NKgF1qxcoe2foRx68435/ms9KA19DkwfUIYy2EspKnRv+OQsyNxoo6/NjppsYb9IW/kSWfcFz1H31jSGe1rr379F4+fbLJ9ysF9meC/7kVeTB2cSnaovxtkMMTaIxRicC2TWu4hy/cYQ//CsPzDyX+PebOc0A/NHvxmusRQyHyLwwQ37Tk6P2/kH5GIP8PE91Ep6ZFcU3CSI3deGMzW2lDm1p9mmJS0eQhWk6n5D3fJ5I+walXo5Hr0KyOVR49+F7eOjtXaQtt4NL4ewHoYfiiJsUosLVSKa5VTCzKhryr0WBHHJdL6cQ7IFuflK5WEf0r/dqboB1FF4EPDkrx3DhChtbO9gYI1B8d7swwbYPBpCO6SyPYom3qvLVHeeN0WUaZk40oJkjWbXrLnAXzdOf7zLCo/3wZex6KjaBzYubw5d4cJ0v3e8BPw/k884Zs5yTFNOnLRd5ODKQAfmowMkKhACN1Clj+bOnlQvqhl1VaEsBVaJqP3aAUo/K22PM5r9kiSzbzxQRhejyhaC+J5XnIvmfPeawYKxFFkVUoVI25m5pgXeUmce5LI/GjH6itCIDO8aZN5+9Zbo22Dg9loqwYQNvkIIqyAp1EldOMN+TRON5Kkpi04LpP7bESDSYRE1W8alCO8dh9oSBpF1OcI93hP9XqttEe+0ngJj6KOx0Jp7pxex4tzgGiSWyt/QOf0Vlny+gvliI5f4xLc7SI35DvtPFcxcJyLo5y99eSMZF77MyMLn+dHxbtNgPmyZ/udFasWaM07DPUbtg0OKhfMKqnApiuCR3cmqvxfmJmR5i9M5v7EEH1VIHtDl1mLE5QjtENBgdNGsiiiHohoVml9Viuvxp/O7xhrV7c2FfMukwPAIMo1X3/Nnj19ady8A0wfBWQJU6Z9S144c6QtEOXYiFZl08xJrXnI5vx0Lu5b7Jf+bPcqSndrunuL2Oq60HiZqx9xDr+1tLYMw2BFsVkaxRSQvSZ/WMoaPu9VxrJMHwycwEDTQyvCXn+p3VhsaJEQf9SnbmpGZl6/5TFU8Rggj57bG3QhBFCBrF/NYswZs8jF9fsoSu5kcJfLZnQxFs61aTPnxBpOLFxWPwyirycN+nZWqr2+c1VICocRYoVZhXqBsfldNmqmD6Ij+e/s7XER+ecwtLrVMqgrmiwUNEUbxCpCWJPm5lTsZSuAY2cXes4WBXvOw0ZGCKF4OS3YJOaa+/Z2NBv+es/ZatPT2ZM3UkhW15y7pYrVomTs0My4WjtKkO+BzRPbb7462PcVr22Ky43lMjY0LcA6d1Hg2xstdALLCtDPphDRKOpA84D81/KTaaN5RSMTa2O+OrEUK7ayPIhOrhqILHUy5HpxWDM10nm4C9UJrIRXTpjtsTyvDhAhrFxZ9LFinZu/Ykc5dc1V3s7c4m064Ewd3urRJB81nO/w8P0GOc+85U3jL73P/2eKFw62l9u5clwmhx7na/Z+02DrRm14uXhzts7ZDIaKwvAKvuN3z+gFdE8cFXZ/IRH9pYMcpbLAaFtR0XTazirAM+YL6J44cncB3d14pMVVm4pGwwtzwPD8YoJam2PPV3zsr/fO3SAkiW82HbwPbcsFoXInual6pC81TfydE8tu/lVYQsRs1i4n+lw26+1c4mjZbQXazW3YeW0YMX1ODUC6c+ZLtiweqyDSDUPdRrsVHFh7SUPzmQ39dCsR016U0l8TcDos8mxA7Pn7BIuxZxZDJn49ycksEsMLtcADTVMrlwQrzGqH6uKxXzh/1ZdbD5FN5pcTW7uGjryYjl15Sw1nD6XAeZwTpc7ZjkuI+2fQhY7OSP5NbxV3/G4TT/y36eyk2+7YLIaXNSaiTnWHnApZ6J+lEkXSB6JesLbzt+qxi87lQIsLjNzUlMHUJ+8k0WimaFMvmkEZyLSPrwGYfIDT7L4rpr+wxlUPUy06FL/Z12zOa/yHBkw25Ru1k951vTnZ858nLqQHFPhgrp7o6UGJr4RJF8JSL/qoIxi7ejXFj7+ktbZu009XeC04NAXaRq5d9loQUySG2rEG2IQSXLjzXsPhZmh6Vf8W5IpeJ30rQF2Qws9NiPKrBdkAKL/bFyGgJrpIJM0ochQme7vbkvs/PfiLn06Cxtt6aGRE22ZGtX5/hi3/d08vKny7ZxlmG62BUZ86sEcUuq7DNogRSwmCbngqh7CRIMaCtGmmzWFCws0zffihT/CyEGCdZM6kk2CuhiVjfXshF/GpE+3Gs2Ioph6KbA+1XpTQLu9WoiZ0CytZPE99kMhN28ZrM/Plj35xgkaren/rutApMosA+SE64NyNIGxgoofQzwNh/+ost5gv9K04gOvaoayVJo9cK5DBWsMoiTQ0IdAECZ2KIxPyFmEsv2iPEIW4t30m/fW6n/JHADoCo2VRY8RnXlzTa9ewFnxIfVOvff1zxSv0TrUsTgZWGXX5WsCfTCemD6iHrbPKV54289MVMqvsuG+eY3c3kdzNRP1q/IIPp0u1l2/jN9QZlCgEtpp0kByxvpZAhmuizWv7yGAPKNfUWTGmL6FJCm2PKSQ9Nta8TXYhz7cT5EZjkl4Yb7SVNezAOZFcvOShMUKb/NuWlkJ/v9aIJRfEVIL460RkJVkXEhg6JkrHuePIzJlNJVmnNOh6Iro2vHNRk9CZX/h6LRR4rSoEtlZ30pBGHyqnmlPWtmh1CZ1/iwkvwtJr6OqaEakWynUrvMYG5/cDSEEYVT5W4M0xoMGV5i6R+nMijd2+Pu2DJxuk0msePxWN/gJNlB2UKYIGUkpIYFvSNxtCDcmR07edoll5T5ZW3kkRp2o2eI/qLocXTloN6Pqsojcs7FHC+wRMyEL0qc/RrKBGpplU2WI72L2AeZU9+OGbzXZUqO722VbGnkP/8DJPC9s06k8A1YHq77/mJX7KO09U9TeQMf1g6qLYJMTtfqe56wb/rLB3uYev51URvAyRX5AV7eMLYwFqfuZER8FwukiWTInPXiRDC30uH+aI5iEKXWpK61YPX4tmai9UFFQ/aM7VyTSaOAmSVxzT06aOXXTLsWCGZd35w3463413+O0ybPpPLVnoOpIbrI/uAfnbAbeGI7OArfJdYWmK11zaCFDdk0Gq9VS8vEgsm3xknulP/IF9+HLB2jLC2kaqhAsJzdu0F757iatoLxkPG6bbkaA3LB+p79XCcwhtpEjIT3r9+zpIdjiPMcPup0hkF07UTtAjrbT5u/gX5+eA9mgD/6tHI9Bj2WngCAhHepr/cdy67Lj4/JBPs6Vout6Qwix6fXPR111Ic5m+Cck0VTIOkl9FEZ4+VvrS7uAtzeGwuRSgBxRrU/vr3058KUr0JYK3UcMifaHAU2DywsgEt1dfPkDKIifgcVjl3fjsJdxf294GVrbA0r3IL5QVIlxsnB3ByUhpYCbrEy89xL5sSL3xAo5MVbaaoEjzFcoODXGSZUj9xKL+k2/tpM3peR8zJ1LbMgK77r6B+ch8H+BKMMLq6oaJ+RyyqXLMOUXma4CbRjQzUSCxvfWLp8QubYQEyYhVNxfvZ2wavmBAFN6IUtf3fQz9vVL+UpOilz5+4wv+7Y3LAZ4ub2Wdv4mxY4dZ1gF2g1Pkjna/Yw2zuLvFcm8W5+iWw0Er7nSgzWdC2wsDoI3SFvPBSJYU6590dLR1f3F74oARNN8U1CFYAI8D8BrtXQ7b/z8C90qhMD+bxwAAAABJRU5ErkJggg==";
var CODEBUDDY_ICON = "data:image/png;base64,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";
var WORKBUDDY_ICON = "data:image/png;base64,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";
var LOBSTERAI_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0Ij48cmVjdCB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHJ4PSI1IiBmaWxsPSIjZTg1MDNhIi8+PHBhdGggZD0iTTEyIDUuNWMtMi40IDAtNC4yIDEuNi00LjIgNHY1LjJjMCAyLjMgMS44IDMuOCA0LjIgMy44czQuMi0xLjUgNC4yLTMuOFY5LjVjMC0yLjQtMS44LTQtNC4yLTR6IiBmaWxsPSIjZmZmIi8+PGNpcmNsZSBjeD0iMTAuMyIgY3k9IjEwLjIiIHI9IjEiIGZpbGw9IiNlODUwM2EiLz48Y2lyY2xlIGN4PSIxMy43IiBjeT0iMTAuMiIgcj0iMSIgZmlsbD0iI2U4NTAzYSIvPjxwYXRoIGQ9Ik04LjQgNy4yIDYuMiA0LjltOS40IDIuMyAyLjItMi4zTTkuOSAxOC41bC0xLjQgMm02LjYtMiAxLjQgMiIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utd2lkdGg9IjEuNCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBmaWxsPSJub25lIi8+PC9zdmc+";
var QODER_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0Ij48cmVjdCB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHJ4PSI1IiBmaWxsPSIjMWYyYTNmIi8+PGNpcmNsZSBjeD0iMTEiIGN5PSIxMSIgcj0iNC42IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMS44Ii8+PHBhdGggZD0iTTEzLjkgMTMuOSAxNyAxN2EwLjk1IDAuOTUgMCAwIDEtMS4zNSAxLjM1bC0zLjEtMy4xIiBmaWxsPSIjZmZmIi8+PC9zdmc+";
var QODERCN_ICON = "data:image/png;base64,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";
var TRAE_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjM4IDM4IDQzNSA0MzUiIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCI+PHBhdGggZmlsbD0iIzMyRjA4QyIgZmlsbC1ydWxlPSJldmVub2RkIiBkPSJNNTggMTE2aDM5NXYyNzlIMTE1di01NUg1OHpNMTE1IDE3MmgyODF2MTY4SDExNXoiLz48cGF0aCBmaWxsPSIjMzJGMDhDIiBkPSJNMjE1LjUgMjE1LjVsMzkgMzktMzkgMzktMzktMzl6TTMyOSAyMTUuNWwzOSAzOS0zOSAzOS0zOS0zOXoiLz48L3N2Zz4=";
var CLINE_ICON = "data:image/png;base64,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";
var LOOMY_ICON = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Crect width="24" height="24" rx="6" fill="%23007aff"/%3E%3Ctext x="12" y="17.5" font-size="15" font-family="sans-serif" font-weight="700" fill="white" text-anchor="middle"%3EL%3C/text%3E%3C/svg%3E';
var RACCOON_ICON = "data:image/png;base64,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";
var MINIMAX_ICON = "data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODAiIGhlaWdodD0iODAiIHZpZXdCb3g9IjAgMCA4MCA4MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGcgY2xpcC1wYXRoPSJ1cmwoI2NsaXAwXzQ3XzY0MDUpIj4KPHJlY3Qgd2lkdGg9IjgwIiBoZWlnaHQ9IjgwIiBmaWxsPSIjN0RDNkZGIiBzdHlsZT0iZmlsbDojN0RDNkZGO2ZpbGw6Y29sb3IoZGlzcGxheS1wMyAwLjQ5MDIgMC43NzY1IDEuMDAwMCk7ZmlsbC1vcGFjaXR5OjE7Ii8+CjxwYXRoIGQ9Ik02Ni45NTc1IDUwLjY1NTZDNjYuOTU3NSA1MS43MDYgNjYuNDg1NSA1Mi43MDA4IDY1LjY3MTkgNTMuMzY1MUw1Ni4wMDgzIDYxLjI1NTZDNTUuMzgzOCA2MS43NjU1IDU0LjYwMjMgNjIuMDQ0IDUzLjc5NiA2Mi4wNDRIMTcuMTExOEMxNS4zMDA3IDYyLjA0NCAxMy44MzI1IDYwLjU3NTggMTMuODMyNSA1OC43NjQ3VjMxLjEwNzZDMTMuODMyNSAzMC4wNTQ3IDE0LjMwNjggMjkuMDU3OSAxNS4xMjM3IDI4LjM5MzZMMjUuODc2MyAxOS42NTAzQzI2LjUgMTkuMTQzMiAyNy4yNzkzIDE4Ljg2NjMgMjguMDgzMiAxOC44NjYzSDYzLjY3ODJDNjUuNDg5MyAxOC44NjYzIDY2Ljk1NzUgMjAuMzM0NSA2Ni45NTc1IDIyLjE0NTZWNTAuNjU1NloiIGZpbGw9ImJsYWNrIiBzdHlsZT0iZmlsbDpibGFjaztmaWxsLW9wYWNpdHk6MTsiLz4KPHBhdGggZD0iTTYwLjM5ODQgNDguMzY4NEM2MC4zOTg0IDQ4Ljg5NDYgNjAuMTYxNCA0OS4zOTI4IDU5Ljc1MzMgNDkuNzI1TDUzLjE3NDIgNTUuMDc4NUM1Mi44NjIzIDU1LjMzMjMgNTIuNDcyNCA1NS40NzA5IDUyLjA3MDMgNTUuNDcwOUgyMS41MzVDMjAuOTMxMyA1NS40NzA5IDIwLjQ0MTkgNTQuOTgxNSAyMC40NDE5IDU0LjM3NzhWMzMuMjYwMUMyMC40NDE5IDMyLjczMiAyMC42ODA1IDMyLjIzMjIgMjEuMDkxMSAzMS45MDAxTDI4LjYzNDcgMjUuNzk5OEMyOC45NDYyIDI1LjU0NzkgMjkuMzM0NyAyNS40MTA2IDI5LjczNTMgMjUuNDEwN0w1OS4zMDU4IDI1LjQyNDVDNTkuOTA5MyAyNS40MjQ3IDYwLjM5ODQgMjUuOTE0MSA2MC4zOTg0IDI2LjUxNzZWNDguMzY4NFoiIGZpbGw9IndoaXRlIiBzdHlsZT0iZmlsbDp3aGl0ZTtmaWxsLW9wYWNpdHk6MTsiLz4KPHBhdGggZD0iTTI2LjU1NDcgNDMuNjYxOUMyNi41NTQ3IDQyLjY5NTkgMjcuMzM3NyA0MS45MTI5IDI4LjMwMzcgNDEuOTEyOUgzMi40NTc1QzMzLjQyMzQgNDEuOTEyOSAzNC4yMDY0IDQyLjY5NTkgMzQuMjA2NCA0My42NjE5VjU2LjIzMjZIMjYuNTU0N1Y0My42NjE5WiIgZmlsbD0iYmxhY2siIHN0eWxlPSJmaWxsOmJsYWNrO2ZpbGwtb3BhY2l0eToxOyIvPgo8cGF0aCBkPSJNMzguMTQxOCA0My42NjE5QzM4LjE0MTggNDIuNjk1OSAzOC45MjQ5IDQxLjkxMjkgMzkuODkwOCA0MS45MTI5SDQ0LjA0NDZDNDUuMDEwNiA0MS45MTI5IDQ1Ljc5MzYgNDIuNjk1OSA0NS43OTM2IDQzLjY2MTlWNTYuMjMyNkgzOC4xNDE4VjQzLjY2MTlaIiBmaWxsPSJibGFjayIgc3R5bGU9ImZpbGw6YmxhY2s7ZmlsbC1vcGFjaXR5OjE7Ii8+CjwvZz4KPGRlZnM+CjxjbGlwUGF0aCBpZD0iY2xpcDBfNDdfNjQwNSI+CjxwYXRoIGQ9Ik0wIDIwQzAgOC45NTQzMSA4Ljk1NDMxIDAgMjAgMEg2MEM3MS4wNDU3IDAgODAgOC45NTQzMSA4MCAyMFY2MEM4MCA3MS4wNDU3IDcxLjA0NTcgODAgNjAgODBIMjBDOC45NTQzMSA4MCAwIDcxLjA0NTcgMCA2MFYyMFoiIGZpbGw9IndoaXRlIiBzdHlsZT0iZmlsbDp3aGl0ZTtmaWxsLW9wYWNpdHk6MTsiLz4KPC9jbGlwUGF0aD4KPC9kZWZzPgo8L3N2Zz4K";
var ZCODE_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAgklEQVR42u3XsRGAIAyF4UxgYe0g7j+FpZtgRwN36stLAhruqP+v4ICIdNaybsViy92yCj+CeMW7CO94gwgFRMUrIgFTAPbzgPe/Aa5nAInTAGicAtDE1QBtXAVgxGEAeuIpAFYYArDj81xEoQDLd+A1ID8k3wTkXDDEaDbEcBo1nl/XXoK4yMqvMgAAAABJRU5ErkJggg==";
var MODELSCOPE_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iIzYyNEFGRiIvPjxwYXRoIGQ9Ik02IDE3VjdoMi42bDMuNCA1LjJMMTUuNCA3SDE4djEwaC0yLjR2LTZsLTMgNC42aC0uMmwtMy00LjZ2Nkg2eiIgZmlsbD0iI2ZmZiIvPjwvc3ZnPg==";
var QINI_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iIzBBNkNGRiIvPjxwYXRoIGQ9Ik0xMiA1LjZjLTIuOSAwLTUuMSAyLjItNS4xIDUuMXYyLjZjMCAyLjkgMi4yIDUuMSA1LjEgNS4xIDEuMyAwIDIuNS0uNSAzLjQtMS4zbDEuOSAxLjkgMS4yLTEuMi0xLjktMS45Yy44LS45IDEuMy0yLjEgMS4zLTMuNHYtMS44YzAtMi45LTIuMi01LjEtNS4xLTUuMXptMy41IDUuMXYxLjhjMCAuNy0uMiAxLjMtLjUgMS45bC0yLjMtMi4zIDEuMi0xLjIgMi4zIDIuM2MtLjItLjEtLjQtLjItLjctLjJ2LTIuM2MwLTEuNy0xLjMtMy0zLTNzLTMgMS4zLTMgM3YyLjZjMCAxLjcgMS4zIDMgMyAzIC45IDAgMS43LS40IDIuMy0xbDEuMiAxLjJjLS45LjgtMi4xIDEuMy0zLjUgMS4zLTIuNCAwLTQuMy0xLjktNC4zLTQuM3YtMi42YzAtMi40IDEuOS00LjMgNC4zLTQuM3M0LjMgMS45IDQuMyA0LjN6IiBmaWxsPSIjZmZmIi8+PC9zdmc+";
var MONKEYCODE_ICON = "data:image/png;base64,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";
var BAIZHI_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGZpbGw9Im5vbmUiIHZpZXdCb3g9IjAgMCAxMjggMTI4Ij48cGF0aCBmaWxsPSIjMWExYTFhIiBkPSJNNTAuNCA3OC41YTc1LjEgNzUuMSAwIDAgMC0yOC41IDYuOWwyNC4yLTY1LjdjLjctMiAxLjktMy4yIDMuNC0zLjJoMjljMS41IDAgMi43IDEuMiAzLjQgMy4ybDI0LjIgNjUuN3MtMTEuNi03LTI4LjUtN0w2NyA0NS41Yy0uNC0xLjctMS42LTIuOC0yLjktMi44LTEuMyAwLTIuNSAxLjEtMi45IDIuN0w1MC40IDc4LjVabS0xLjEgMjguMlptLTQuMi0yMC4yYy0yIDYuNi0uNiAxNS44IDQuMiAyMC4yYTE3LjUgMTcuNSAwIDAgMSAuMi0uNyA1LjUgNS41IDAgMCAxIDUuNy00LjVjMi44LjEgNC4zIDEuNSA0LjcgNC43LjIgMS4xLjIgMi4zLjIgMy41di40YzAgMi43LjcgNS4yIDIuMiA3LjRhMTMgMTMgMCAwIDAgNS43IDQuOXYtLjNsLS4yLS4zYy0xLjgtNS42LS41LTkuNSA0LjQtMTIuOGwxLjUtMWE3MyA3MyAwIDAgMCAzLjItMi4yIDE2IDE2IDAgMCAwIDYuOC0xMS40Yy4zLTIgLjEtNC0uNi02bC0uOC42LTEuNiAxYTM3IDM3IDAgMCAxLTIyLjQgMi43Yy01LS43LTkuNy0yLTEzLjItNi4yWiIgLz48L3N2Zz4=";
var OPENCODE_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iIzEyMTYxZCIvPjxwYXRoIGQ9Ik02LjUgOC41IDEwLjUgMTJsLTQgMy41IiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMS44IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cGF0aCBkPSJNMTIuNSAxNmg1IiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMS44IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48L3N2Zz4=";
var GEMINI_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJnIiB4MT0iMCIgeTE9IjAiIHgyPSIxIiB5Mj0iMSI+PHN0b3Agb2Zmc2V0PSIwIiBzdG9wLWNvbG9yPSIjNDI4NUY0Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjOUI3MkNCIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PHBhdGggZD0iTTEyIDJjLjQgMy45IDIuMSA2LjYgNiA4LTMuOSAxLjQtNS42IDQuMS02IDgtLjQtMy45LTIuMS02LjYtNi04IDMuOS0xLjQgNS42LTQuMSA2LThaIiBmaWxsPSJ1cmwoI2cpIi8+PHBhdGggZD0iTTE5LjUgMTRjLjIgMS43LjkgMi45IDIuNiAzLjUtMS43LjYtMi40IDEuOC0yLjYgMy41LS4yLTEuNy0uOS0yLjktMi42LTMuNSAxLjctLjYgMi40LTEuOCAyLjYtMy41WiIgZmlsbD0idXJsKCNnKSIvPjwvc3ZnPg==";
var AGGREGATE_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PGNpcmNsZSBjeD0iNSIgY3k9IjUiIHI9IjIuNiIgZmlsbD0iIzRGOERGNyIvPjxjaXJjbGUgY3g9IjUiIGN5PSIxOSIgcj0iMi42IiBmaWxsPSIjOUI3MkNCIi8+PGNpcmNsZSBjeD0iMTkiIGN5PSIxMiIgcj0iMi42IiBmaWxsPSIjNEY4REY3Ii8+PHBhdGggZD0iTTcgNi4yIDE2LjQgMTFNNyAxNy44IDE2LjQgMTMiIHN0cm9rZT0iIzlCNzJDQiIgc3Ryb2tlLXdpZHRoPSIxLjciIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgZmlsbD0ibm9uZSIvPjxjaXJjbGUgY3g9IjEyIiBjeT0iMTIiIHI9IjEuNSIgZmlsbD0iIzlCNzJDQiIvPjwvc3ZnPg==";
var DOUBAO_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iIzMzNzBGRiIvPjxjaXJjbGUgY3g9IjEyIiBjeT0iMTAiIHI9IjQiIGZpbGw9IiNmZmYiLz48Y2lyY2xlIGN4PSIxMC40IiBjeT0iOS42IiByPSIwLjkiIGZpbGw9IiMzMzcwRkYiLz48Y2lyY2xlIGN4PSIxMy42IiBjeT0iOS42IiByPSIwLjkiIGZpbGw9IiMzMzcwRkYiLz48cGF0aCBkPSJNNyAxNi41YzEuNiAyIDguNCAyIDEwIDAiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIxLjYiIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjwvc3ZnPg==";
var OFFICEACE_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjIwIiBoZWlnaHQ9IjIwIiB4PSIyIiB5PSIyIiByeD0iNCIgZmlsbD0iI2M3MDAwMCIvPjx0ZXh0IHg9IjEyIiB5PSIxNS41IiBmb250LXNpemU9IjgiIGZvbnQtZmFtaWx5PSJBcmlhbCIgZm9udC13ZWlnaHQ9ImJvbGQiIGZpbGw9IiNmZmYiIHRleHQtYW5jaG9yPSJtaWRkbGUiPk9BPC90ZXh0Pjwvc3ZnPg==";
var ACCIO_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iI0ZGNkEwMCIvPjxwYXRoIGQ9Ik03LjQgMTcuMiAxMSA2LjhoMmwzLjYgMTAuNGgtMi4xbC0uNzItMi4yNEgxMC4ybC0uNzIgMi4yNEg3LjRaIiBmaWxsPSIjZmZmIi8+PHBhdGggZD0iTTEwLjc0IDEzLjI2aDIuNTJMMTIgOS41bC0xLjI2IDMuNzZaIiBmaWxsPSIjRkY2QTAwIi8+PC9zdmc+";
var ASTUDIO_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iIzFGNkZFQiIvPjxwYXRoIGQ9Ik0xMiA2LjIgMTcuNiAxOC4yaC0yLjJsLTEuMi0yLjlIOS44bC0xLjIgMi45SDYuNHoiIGZpbGw9IiNGRkZGRkYiLz48cmVjdCB4PSI5LjIiIHk9IjEyLjYiIHdpZHRoPSI1LjYiIGhlaWdodD0iMS41IiBmaWxsPSIjRkZGRkZGIi8+PC9zdmc+";
var AUTOCLAW_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0Ij48cmVjdCB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHJ4PSI1IiBmaWxsPSIjNDM2MWVlIi8+PHBhdGggZD0iTTcgOGwzIDNsLTItNG00IDBsMyA0bC0yLTNtNCAwbDMgNWwtMi00IiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+";
var CODELY_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iIzI0MjQyNCIvPjxwYXRoIGQ9Ik03IDZ2OGE1IDUgMCAwIDAgMTAgMFY2aC0yLjV2Ny44YTIuNSAyLjUgMCAwIDEtNSAwVjZaIiBmaWxsPSIjZmZmIi8+PGNpcmNsZSBjeD0iMTYuNiIgY3k9IjcuMiIgcj0iMS4zIiBmaWxsPSIjOUFFMjJFIi8+PC9zdmc+";
var MAGICREW_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAABbbUlEQVR42u39d5xm11Xmi3/X3vuc8+bK1Tm31GrlZMkRSQ4YA4NtmBbG5DT2cD0DDJ7hNzAXSQxxzFyTx+P7A2OMCZIBY8A4S7JlS5Yly8qh1VkdqyvXG07Ye98/9nnrrW51Kzib0fl8qqsrveHsvVd41rOeBS9cL1wvXC9cL1z/h17yr/WNee9l5Xu85ZZT3+uuXXiAG2+EG2/EiwgQvvfC9S220N57deut3njvTflZvszHUt6Hx/Hea++9esECfPOdaABVvnYnIu4sv69nZ2ksLDDqXBp7Y1stExFFkc9BOp2skyRxN8s66YYNtZMikj7Dc+v+f8/2fC9sgK/dwqtnuulTU75pbbYZ9IVaZKegtnvPBoS1Smh4T9N5F1cqSgsg5Tvu9jwgqXgyEeZz6+biSB1Ic3c40uqhzBa707R4bMuW6v7TN+Jtt6GnpvDXX48D+ZZ2G+abeOnl5ptRImLLG29KH12fPZFf7IheobR7hQgXKR+vb7VAqfAbRRE+rANrQXlFlg78u/eglIgSEoREa5oVrdZrw4VNFax+mhmWRPWOHLZPKs29WvtPpmlxt4g8DhT9x7r1Vm+uvRYr8q25EeSb0dTfdhv6uuuwIH7fPv/ixYXiHd1UjReFcrWWG9+yXk0ONSHPoNeDPAfvscFEg/dI+d6W35/I4P/e959q5dMCghfwzoP3KGNQUQxRFH5pcZHMe3ePde6zxvgPrpqM70TCxirdxLeci5BvvoWXInx9s969d9cbHrmfdznLeK8HlQpUqlBv4deuxY4MIRrEOmTlAp/9Oc7wvZWxf9g8eMC55R97Aec8YjS6WgUTQacD1rkvOKf+uii4Zf16OdR3WYD0LdcLG+C5BXfLpv6ee/zQjh388MGD7t89/JC66MB+yAus0UhkoDWEjAwhtSZMrIfJYWhUlxfseW0A70+9C94HtyESlt4PrEf/5x5wpcXQ9RoSJ7C0xKzz7u+ds+9esyb+/Ir3Jd/sFkG+wYuv+wv/xBMLE6OjtX9XS/RPdHts/dCH4IkncYV1kmVKqpVgimtVaDVgaAhaQ9BowuRqWDN59iz+aQt/lp+Vpv+URX+WDeQAZwym0YB2GxD78Szzv7NuXfSxFa7BfbPGCPKNiuzDTRZ3x6O+uXPcvkUp+YWhllrdbsPf3IJ95FEkK7wqcljo5FQSTWJU2AAtYXwUhpphAyQV2LAFNqyCvDh18Xw/X/SDN3v6SjhX2vqVi+855Q/6X/ozbzDvvXOgdLMVAtA8d58sCnXjunVyx+mb/f/oLODWW70RCX5+asr/YGS4oVHT5ywtwdIixefuQj34MBqg03XMtLuo3hJpO8LGNUbyGESjFWRZWPCRMTi4D+IEJoae7g6etvgrFtSdtqjLkaMMvu/PsnGWvyeIiNLew8ICFpBWU72q0+WVR47mf52l5pdFZN83o1v4uiFdN9zglfderrtOigMH0gtmZ+xHWjX+ItKcMzNDIYI/cRJz512oLPf0Uk+3Z7koneIN6gSvzA6wrX2I+fklZhcc8/MwtwALizA/C3kaNsHMfEgHfd+c+8HJ7X+9cmOs/FpksPDLG8U/BxO64nFE0CKo+UVsXkCzYX6gVueew4ez/yIiiIi79VZv/o9yASvN38kTxc9Fkfxararq8/PhtIigUPCBD8BDj0BeOBY6jk3dk7ymskBqLd2sh0277LFVvtDYwvBQk6GGptWEoQaMjcPEODRH4JztYFZE9KebcaT09+5USy/y9N9/rkGlP0OMUW5Cawy62YTFRfuZbse+bdu25IHSDfpvdGygvg6Lb0TEPn7Qr5uZsh8bHdHvdFbV5+awImgIufZnPwcPPwqCx4ligpRXNnpIFFF4QBlSHbHRz3PO4iFml1LaHcdSGxY7sLAAS0swMwVHjoKo006vDBbauYHfX/lzzzPY+hU/8n3rcerhx5/hT0XQRYGfm6WoVPUrak3z2b37s/8oIk5E/M03L8PM/7piAO+93HILSkSKgwfz17Ya7s/qNbV6ZoYC0EqhvQdj4MQUfPGLIbdSAs57Xt7KWaUSFjNLlAfgLVKKNKpwTu8k3XyC6bxK3HOksaLdgV43LPKJYzAyAq0aFHbFwrPCNaw0gXL2LOFsu0BOtwRy6s9PCRoFcR4zv4CNjGqMjanfO/BU8fKDM0tvecXFMvuNDBDV1zC3l+uvF3v0aPaLI0P6I1qp1eWpNytBG6XhC/fCyZMQR5AhbI1yzq/koDVGCVrpcDOdQyuF0Zq1S4fwacr8kqPd8bQ70O5AmkF7CQ49FRa8b9aXTX65eCIDn7/y+J7N55/ppPszOVK/vOin4AsAWqHzAj87SzE0pHdtnWx+5uGH0wtExH6j4gL1NSreeLkRpk/4P101Ef1WnolLU5xS6JWnJorgwH64/0sg4rEIw5HndSMZlUSvyOc8Rhu0NlhrwcQM53OsWjpK5jXdrqPbg+lZ6HYDRDx3Eg4fJVgU9/QFfNrqytlPvufMNv70YPH0mMP5sAlX/r4SBMHMzFDEkbpgZDz+zBN7/Guuu06Kb8QmUF+Lyt2HPnS4NvU2+4+jI/z4zDSFc2Wgd6pvxAOfvQvmFyCOA6j+0mbBurrgjUGE8sQrbP9ByiQ9imImOkehSMkLSFNPpwu9FLod6PbgyFMwtxiszMpUUOTU6N3zzCd/5Sn2Z4CQTwMUBxbCc1bfohVmcQnrHCONJv/80BOLP3jddVKURa9vvQ3QX/wDB/zIK166+hNjw/o7p2fJTzf5K0//Y4/D7iehWgWrYE3iubJlsaKIjEKJIAJKFM47nLMrynmGMd+lvniMzCvy3GNtSAs7XSgy6LTh+Ilycfp+uVz8lQsqz3Ty/dMX2j9DJuA5+6Kv/LnzoBQ6zXB5hhkfbfzFnv3F20S+vpZAfbUXv9XgI62WesnMDLlAdMbcU0JwdvfdoZoXRRBreMmIpVpVFOVxVVqRF44sL0o0b3A3rXcIsCGdoigKrIW88BRFOP1FDraA2ZMhOzDm1EXzzwXgOVui7J/+d/L09O8ZU8R+KqoElRfQ7eKaLf0Hu/f7t309LYH6agA8gH/ooeONVoN/aTa4qgR2orPlznEcTv+hw1CvgRPYlDguHQVnFMYoXOFw1mG0CpUXpfEBc8U6h3OezHlatovJUtKSA+B82ABLnbABOh04cWLFSX+W/H6lOV/p1/2pyN/TzLs7mwU4S7xwSlygEOeQdhs7PMQfPLmv+1YRKe65x0ff1BvAey833oi8+933msmJsb9rNbl6dpZCqbOnlyLBT3/+82HBoigEaRcOeyp1hbMepaW8+R7nPVoHF6BKskZhgzuwCFHRYyRfoFdAmjp8mePneZkVdGH6JCwulQjhc0jx/FmyAX8mkyEDf78yqZBnSinPsIFEEGtR7Ta23kj+18O7011XXin519oSfEUb4Lbb0CJi3/iGK/50Yky/ZmbmmRffuXD69+0PYE0SgwU21j0XDEFeBgvOemxZ5Pc+/N95h/eefjihRJU33jKSzqBVePxeVkb9PrCBsjxU6Y4ePTUiP+sJlTMHdafXEZYDWX/aRjhDmng6IHW2gFMppChQeS5uuGXe98Ref42IFF9LsMh8hQhfcXB/dsPEGD80M0OuFM9oskSgcPDFL4XFiWPIHbxoxNNqCu22W079tBacC3dbVNgIzjmsd2glZIUtizlCvTePKXJ8EpGlYDR0eqBVOPVpD2anYWEVDJfVulMqhmco9fkzpYAlO6QPBPXLx3La356pauj9c+OcK4VkGb5SUUm1Zm959NHZq3bulP3Pxo38ulqAErkqDu3vfd/qVdGNs7MU3j/zZur7/n0HYN9eSBJAw/qq57xhyBGUElzhBidLCOlfKLehtS5vksJ7QmYgQuwyKkWP3EFhw+pYWwaDRViQbqe0AqdVBleieP5sAdsZNsIyd0DOnAn4Z2AhPYdNoLpdbBTpiUqj9Tfe+wiQL5fu/lXdAN57pUTZY8f81lYr+X97PZy16OdCybI+QL698nR6gS01aNZlmYnjHbjco3QA8/v+vx8ABlfisWUlx3sQl4MvKKzHe0jTAfiTF+VHDnPTYSMofYb070yLeFo80P+eW4n2+ae7Dp5jJfFMbqj/2EqjFxcpmkPqqr0H3O+LiL3tNvQ3dAP0Id5fueFXlFa8t1plJE3xSj3z4vfz/ulp2LsnLIAoSBzsnPD4aHD3lBEcgxigf+LDwjuUCtiAc4P6q8KR2AznFUUeUkFXMoIhfHY2bLzpuTIYdCsW1p8B3vWnugk5Q2xwyqbxZ68leJ5jZTGkhcubTgQzP0tRa6i37t5b7CrTQ/0NiwH6pM3Dh/Kbxkd5+cmTzxz0rXxz2sDefQGoGR4Cr2C18awfFwoXtr534G0Z6K04fdY6XJ+l6T2FDTWBXpaBUnhrifIOIGgTLEWvJ0QmLL61IfMAOHY4lI1jM6jocVrqt3yaVzCE3BmAI/8MBFP/PE69nAVxlGA1VS/DxYm8+4lD7TuBw1/NeEA9H79/3XVSHD6cXt5qql9aUc591sWPDMzMwJe+FOIAyirgjlFPpEvKrRdQZcCHL0+cXzb/4aZ4nBtgAf1j6QFshhK3vOCFDYtWrIgFChvQwYW5QUp4tjr+6UGif5Zj7P3zX/zTrYeceXOorIdPqmrY58n/KvkD8g2LASJl/jCJlbH2VK79M13awJEjAZAxOqR+DYFzRwQrgigBHXy/KxwmUisqaCoEh+VGcCtigQG2LyAK6wIWkBcepYLZz7Jw+q0LmyDtBWTwTFH/6ZF63ye7s4A+Z2IWP9+FX/mc/jTAaHkTKPTcPHZoWH/3k/vyN4qI/Wq5AvV8GD1HnsreOjamXjK/8NxO/8obeeipsjYvHhPDmtgzNiShxaYIZTMpO3tc4dEmFH7Cie9H/h4lCqVCcejUdxJjtCBqEOmnWcAB8nyACTgH8/NlfCBnP7GnP/wzwsZfxuk/06lfSVvzT8ebpNvDe6Xeed99s8NhWb7yrEA9x8DPHzzoR5NY/2qngxP13Pd7/6CdOBkCnDgStMCauieuD9o8RYPSUqZVffDHl0FfMPX9YHD5eytpuS7HOdBK8M7TyzzWhecUFTaDcyFDWFwIlqHfSsZpdHB/GjB0trTQnwEAei7X6WyilX+7Mtg8pQIpqLSHbQ2rTdVm7e1lDKD73dE33+z1rbcud0dr772++ebQ4Vx+yJcbBCoRsceP+p8bGVET09PYlXX9Zw3+dCB7TJ8MxZwoEpTA6hHBR0AGEgu+F066lAVzZ/1pJtqXLwactcvMIRTkylG40B+WW09kwmNYC7kNC290eD15HggjvV7AIvxplDHnVpA5nsup9l+Gr5enB3v+tNjDn2YVym/rhXmcjszP7dvn//8isv/5vIoz9SiY58DfdwcOdLfGsXv7woJyp9f1nzXNMKEuv7QESRKa7xLxDEUBB1BxeROMQOZXwKV+OehTIkQmhu4SPYnoIBRRgvddHF2cOKRoUxQ5iEfriMJ6RAnOhufxPuABTpVZQReGh09F8tyzQLXL+b18+Sbfn/ZH4p+efp6pB6GMFSTPsSOjqt5p85+89z97eGZmfWe6FvfI1xtjNmlMBZefLAqcxDJbqeu50cS1h4Z+a++KRlvpb4JnswAiIu7Y4fwXhlqqWlb5zPPZ8aJgZiEwdYaGwjurCDRrYXEoP7z3IQVcLtgE/++8x1mLj6sUlSZu5jjd0e3YHDwnWeq2UcpT+IAaVpMo5NJuANcaFQpDWoFEIRjsdJ8eA3j/zAf8aeDP8zT5crZ6wIrVdivSUbdsgsN9VAJKeZO1xXcW+Mm7j7mX+6K53eYqNpVKkiTlvSQCgbzMeGbF9eLKf/vS/iO/9Meb1vzDX5ZBpIjI2StNN9xwgwLcnj2Lq6LIvHlhAR/A2+d+9ZG9+bnl2jfOw2hVqNchLzdIn6+njOByj5QmT4vCWocXwXYXaasqzlQws4doT+ykk6cU6TRpsUQ3EbSOyhQx7FJXtopD4BvqEhdI01Al7KN6Sp7dsp9pk8hzBHj679ut7CNYYdpPB6QCFyJQ2yFQ3LJecFvdJSFLkSylZoy6rNNRIe0t8FrhClvGWgniPIJDokRVRkbUi5Xw4ocXXv/j3vvX33jjjW3/TPj9tdfeqESkOHaseMvICMPP9/SXmDadLhw7HhZaa1AGRioeFQk+G0RAIuDLlegTP5z3iAjOWbqFxfbmWaqNo7odJO8wVxvHdY/RyWbRQsgayjflfejzznOITIg7irxs/ixv6jPh/nIW+tdzdf/+tLrBKdXF077u/1zrYK2shc4idNuwOB8CVpvD0mKwZEpAG7yz+LxAQpaEOIfuZy/954ii8N+TJ3H1p3DnnB9f9+jj3Z+56aabfvvaa2805hkif/voo1NN8by13cbzPH2/84HlM70Ii4shFujnvcNxaet0KbVQhKPgrUdMiOL9igZ+7z3zPmbJ1HGFo6iM0pWIXqXFgaiBdDJqyjCJwtoC4hDeOy/LJ6ywsLAULIFRIGawAssdQisRQHk63fv5oHtnqhL6M20QKa0T4ZRPzcDMNCwtBMyibxXanRDA6pIrm3cQpRBrw/f7WY4qN1AIwD14JI4FrdFpHfY+gVuz3vy098f/SESWzJkh39v0ddddV5w4UbxuuKnXLDzfvH/FDe11wsmrxMEKiINmM2QAkpU32IDkA5TFe0+RW6zzge6lIlITURQpXlfpIcz6iCztgo6ZVSpkk+JxvqAoTFlODqe/l0LiQ9TfakISQaVeuhkdMgQhWIdl8McNIGB/Wt+gf67dQv7M0J4rN0cUgytgYRqOHwnNLZ1O+F7ZCkFRBCBL6wHHoSh/3s9q+r0P3oUA1bpQdhcl5HlwJdUKZDk6z/HDo9G2/fubFwF3mjOb/2sdgLfy01+pdFpe4vBJHHanEY/KCNBvv9teCa4IbqF/q72H3FrywtKxirYVsuoQaRzT1gmLPcdMZ4rC58SV1USmQWSEKKpgrS9lQoRq2U5erUCzAcMj4Rk6i/DYIxBXAilVK0iqkJjwspI43Mw+0cSWN//LvRl9cKpPirE5nDwKRw6FFLmPS5yyqCV30rkAYq280qx0adbjEHpZqK84C0XPEWcppsiwWrGgK4jWjDQVSuE7bej1osoZs4B+oeGppzobIqNe2m4jzx0xfHoG0OuGN9APTrwScl2aWAkWAQsqAtvt1/Id3vlw44ucBRtRqAib5cx5jR2JaWnFfM8gohmub2OytZpqFSqJptN1NOqKoSaMDIVTb6LAESzyEAx22+HDGJj2wQz3X3Nkwum0LrSfD4+UgVUcTpY9Q+B4Wr7+dIi5rH80KyEtfvKxcOLzfMBlFClRSxdeQ5b3W83D5tA6HKY0DRXPzAmZFfKeRXd7jHXnGbGLVHxOy/cw4jE6ZtrHfJoxOt1hr3Wsul3w3s2fLQ1UgDMm/s6hIWqzs88t+PNnIVbOzQ3MqS/9fp57sKGsi+pLbwhFanGFxxYW5xx5YSk8zFlNVo2ZA4o8Z/rEDJVqnXrUJDE1WtU6a1clJAlUEhgZUrSa4YZFJty0ioRFy1JQ+QCk6tPH+pvXFmW2MBc2zdICnDgeTtbqtbBpI6R5sGzPli2sBHwqCdge3P8g7NkzgKLTNJjzPjdSqXBY+lbA6PA684LlDigrQppBpdtmVXuakXyelmtTocAoFZ5Ya4yOiIxhUjmmekvcl9VwNibP3dKqVXbqbBvAASivv6+spz8n7Z0zRs6lyeulnjgWChturrOnYqASC3QDGdQV4fTnhaWbZvTyLoVNyBp1ejHMzLcRX9BLU+rVhPHRBuOjmmplEGf0T0+/CVSp4Fsb9XBT9QqOgFLBKuQZVGrhTfRTx34gmPWCS1iaD91GtQZUk2ANzoYJSNmR1H89h/fDIw/B3GyZ5qmySGUH8K8ipHpZHr5nHWTSzww8mRO8gsrsIpsWDjOSzdAyDo9gRYGKQ7CmNEkUE+kodKcazWgR4qQ4Bq2ZHx2dnX7aBuib/z17OhuN4WXt9pdJG/Mr5dgC/t9H4iSCuXSFu1AhE5AYpBd+ryhCRc85SycvML4g6xSoah3vOygVs2Z8iOEhYagVbnA/eIsk3MC+P+2frH5k3AdWKAmklRIOzkq+QKUaXpMtyo0qwRJQ+tfpYzCtYGgUVq8u/zZfUUPwg8UzGrTAA/eGxS/KDdevTPZ7FK0DZYOFtG5gmeKorGgW0EmFaKHDtoXDDHWmiXyGRBE5Udk8IxhlSKIYpTSxiYiNRrSiYQSdglHKVxJEaT8Na3tP2wC33RbMf60Wv7TRoPZM0b8/C5nCc6rIkokCjm8tOBci8wUrZfAXikDOenwONgunvygcnV5Gp9emY4XFpMJSavGJY8OaJkprxkeFJA7Bk0jYBCIDfxpqBmHTaRUWaXEpZAK2lHcsCvBJ6ZrKv82zsFl0+Xh9C1EUZQoGaB+swZEcWqPBsvRrDshg8dIUPnsHPHUouI2iCMFotxc2WBwPon2tBg2rebmh8syTeaHIYPjEEdYuHaPh2hSicDrCiKJfl6vGFYw2VKIErRVaC7UkRilFVXly49FivNZQq8lepcTdcINX5tToP5xdo/SrynzTP5f6hz+D/3N+EEQpkRDElFSsqaVw+ky1DH6MgPiQ/y+b/5S0yFmUYeaHJ9HVKo3Y02oZjA43KcsH+IJ1wZLEUckrLIOuuTmo18vTVJ68SjJY1BVtWsFdrWATZ3lA5JQuF6sEjyITNkF7MVDOh8ZgYiL8rLDheXtd+PSnQvMr/VMuARjr9sJGKIoy5tADYcte6olKSUyrhaiTsvHobka606HwpSOMVggeowyRiYiNwZiYSGuqlYjIKCKt0VrQkUEXOSd9TLVqfKOBT5LiifIAn7oBQpvyrcbjXpKmCu/LXsznUhfvw5orAoGiKFU7GrDUDqegomE+h5MLnnV1wQl4C74AQShyR5ZZ8rzLoq9ycmg1WVJhuAa1WrAgrsyhlzFzNzg9hR0EftVK6DzqdssOJDdIqfqfs6zkDpQuIDIlPcEPcADtIVuBybvSQvQBnNnjAe9YvRbq1eDnP/MpOHo8ZAxFvsI12FDi7rsBY8Jj2iK0tlXiMji0glrsMXn4MYbSE7i4ihYVzDqCVoo4ioijhFgbkjh8RFqjlJBUDDrSVBPDQkeY94bYKFWrIY2m/2w48LcNXEDf/2/efO16wZ1T3hB5NqHFpwVBfoCseV/KujUDCudKP1co2HPcs2EiBDUi4IvA9Mlzi/eO+UJzsLWOfNUwLXNq7d75kEfrsnDU95VxFDZAH4Zud0IMYKIBmEIxSLO8Dzfe+4Ef79cN+nCxCPhogNxJH6cv44q+img+Ex6rNQSf/TQcPRZ8d170Mw2PLnPHyIQNp0qhK+c8Jgoxg0MocmieOMrYid1USZGkRqTVMg8i0hFJFBObCKU0SWyoJRHGaLRRxLHGxJq4ElGvKPa2PXM68aurKKXd7ItfnHy+BPycOV0vqF7n/EZNxe02y6Xfs3Y5nxb6nyK6VKZ9URwCqzS1VBIddr2FxxeES+c8jVEhLzdX3nHY3NIRw1xrNW60RTUJgVTfjPafr3/ilZSNnz6AI0pCs0mlQkkRC//XZWYgKkT1UhkAKlm2ImBcAeFK6RaUHdwgXT6XK6P3tGxuRSDtwMHpAWBUFKU7soHjmGWBD9HtDQJX7z3GSAg68djMMfnUo7RmDxDFMTpK0OXCa1FE2lBLqssLX6/GaKVIEkMcG0ykUEYRGY1KNMrA/q4Co9zoCLpa5XMicvyGG7y66SZ5+gZwzl6aJJp2ux+mPTsZsh/JcoYWbGNg7Vp4+BGhlzqMUSgHJ6zw6BHHi+vQWwLbc2S9gk43YzaqMrumhdaKPPWhx7y88UqVZQQzyNutDa5mYgKqtUD8nJ4ON7/XF4xWpyJ5fep4uxu+n8SDfLzXKzdVmY8nQ2HBrYW4dD8rGcNFmdba0qSPjYb6Ry8tiSbl/XEestwTR7IcqGotCIG74HNhzVOP0pzdj04qRNpQjQyRMUQmJolijDIYrVFaqMYRkdFERpNUIuIkQOCIoGOFjgVbOI6kiiQxfnwUxifsP52C95x+sA36POfOzEw5q2CSOzuJwjk49xz49B0hwDE6mNjIwEOzwsVTARTKU0d3vscJVWVP1GDRKnQBhRNiMyCXWFvWFGRg6ndeAJddBqsmPEktLNb8Ajz8oHD/fQOgJ4pCLFJJQjyiZBDw9WOJfqTfB2OqlYHquHfho3/qozj8Dj5kM3130v9ZwPFd+T3B2mABnAun3nnI0sCBQMHosQNUFo+hGqPECoyJSCJDrDVGa2ITrIHWQq0SE0caYzRJNSKuGKJILzOrTVVjtDC1aDnhDKPD6Ch2+drN/g6AG2/E3XTTqTm+C/+4c4vwRsQ/g/1f7pDxp5Y3Tw8a8xzWrYftWxVFLqSZY6kTTtfhXPj0IcimeqQnO5zwhgcqQzyVGVy2Aj/3Azi5XxRx5QINtWDnxUEmzlmh2w6/12rBK671vPil4ff6HcNJMiieFMXAt2f5IIXzDOBXpUIskOcDpZGsPNm9UodA6cF775dja9UywCtvSJaH4E/rPtrnyQsf4hIFQ1PHacweIU9GyE2TojZJEteoJRW0NqVIRnjhlThsjMhoKuXia6MQFdrrdKwQE9LkA4VhSUd2rOWlUXcP79z2D48GdbrQV2BWUoQOHvRVcGvzvHSz/iwNkv4MillyZpzAOUg0XHopPPhw+LrbC4WaJIZPtRUdBVUf8UVd43hXEOspCIGelHfWuoCIBbNZpnACc/Pwudth3QY4ZwuMjwvG+OXegKtf7JmbE754T3AbfQi4b5Lz0hLIinauNBu4jX6Obswgi6jXS9DGlu6gdEX9rEGpgA2MDofHz4tSAseFUrcrU2JnPT2raMzN0jx5mF5jHD02QlGt4Je6aFLEZUQEMYxg7hXVJEJrRZQYkmoUYgSlMNWwCUSBioTCee6fVRiDn5wQhkb9B0Wutzfc4M1NNwVCtqzcAAcOtNdWk8pjUaSaRY4XWTEOww9OCKdp4Ch5BtkUH05IlsJ7/szz+JMZlcSg9YDvn6aOsTETTG3mS/6/LN/0gOkPTGffyvRLuH3ad6vl2boFrrpS2LotpFzVBszOwnv/VJZxgGXNwBIsqlYGQWz/d6IyKu9/ljLYjMv5AX2UsyRdhJuuB4ckS0MzzJHjIe/vpaea0kiDU4JfShk5eZyiXqdoNdC1iLqGdb0OraJHtdchtjlGa2rVmCTSaK1IahFxbIjiEA+IEaKqRkWC6MC8PjFj+f0nlK8Oac7bTudlr0gv2769sntlZ5FZCeTVarWmOBq2WOYrnprqndYNK2cSWJSnY+K2gEYDXny1sO+AZrHTWe74BcX4aEKkIes5vJdlP2K04HVYyF7qqVZkuYii1WDBkiS8pvl5+Ngnu3zi9owfenOTV36bprPkqVXDqZ2ZKYNIP3AnMEgd+5vNmAGNqw9hR2YA0aa9sBGcLYNfgk6xKwZZitYhIK2XWoV9oEeW2+SFxYWMpL3I4uQkrl4J1mWxTS3vUasKSZGhcSSRCVG+UWHxqxGVSoSJw45TkcJUFDpRyxS7SMNDi0JHxK0fQrWa7tbt2yu7V5r/ZZy/P1LNWkajGHF9DvZpTBl3eovUGfTxzhQMKhXSsYsvhgvPN1ir6OVdTi5MIzqnXlUsLXl6qcM6j7Vh5EcvdfS6LlDEgTQbPHmwROHrfrtYsymMjyacnOvwrvcd5u8+lDM1LdhCljOAPkZv7YrTmg1qBc4OavLLCCMDiDbPBxuvl64gjpQ4vnfB1Zgo4B9rV0GzXr7S8nfSzDE3t0h3YZ681qStK3SXLMpaGvWIoVYFayJy0Yg2RLEJPj821JsJSTVCaUFHQmUkRkdSVlVL6xIL80uO++Y1tVj5sTFkdFX6Oe+93HDrqdC+Adi1a9lcj5kAUjgfeixOqWefPlnjlIBPBhTnsxEiogi+47Vw7Hid3ftz1kwkTI606PY8aeaCGe3zAt3A3djco1SAJfPco5VHKYUqXYO1EoIs8Wij2L5hNUempvnz9y8wNTXK2tXC4mKwGoUdLPbKxV3mK6xI2UxU1gUkCE4kMctBXJaFn/d5BH3r0dcldOVGqNZgYgy8F+YWQnzRWbJ0FxeQShMnEb6wNBuapAI+0pAJkbUkukLNBSxfK6Fai4lig45UwEBKc58MG2xeMqqVEGt4YEmYSr1fNSamUmH23O3y1yLib7jBu7M2hvR6nbhZS/A+NFYEtS71NMRPOJXv9oxa+itcQdqD1WvgjW+Ef/nwMABz8+Hkh4WX0BauyoXWUp5xodPNKKzDmAq5VRgdImojnjgOfqHwkERCq6mwbgwR2P04PHWgpKSXAWteDPy3WlG27W8EIdDGvC+tRVnc0WpAyVIK4pLNbKLBG1X9WoQddEU3W6EGMDvvaXcKFtvzENepVetUE6FeVyHWMLAay4gARlFVilqh0OKo1uIA8pTt8br093iPzUA3AslWaWh3HJ8+JkSJspPjmKERd/OaNdV9N9/s9fXXnypJewoQtHlzrd33iQHFE9ptsM4PhvLI8+iZWym6VNaivYdaJfjUqRlPp+ewhUOUx2hNnjus90Rak2bFoD+QCp1sjumpe2kv7CazXZK4SbW5g6HmOQxVmlQMeK8RBbWKwroQNxgzqLD1IWDnBn6+sIE310cX42gFH7/E/1f68X6XEdEKUeoyoPRmUEns092TJABVi0vCYhswMVrFgc5LiHGSRKh7T8X6QKgVT107akBUSYgTTRRrdEWhIhVcQCynVmNjiBw8Oe05kikaNVSjBTsu6P0zeGHXWVrDbrnlFgD/1v/4q1ePjk6y/8A+4jjhRVdczff+m9cRRUGIUZQ8rXvlGaZoLGcAUel1pqfhnnvgwYcCuyXLg2nTkcb6IP2mjcbltozUPVmhKLywe+9f8tjDf0h37mEQOyDY6Tqja17G9vN+hlVjL2bEVTA6IokHjJwsC3wDbQb1dluEd99n2hZFWHBbLmKfvGld6CHoVx3xgQxSqZxGM1sBKHlAR6Hu4OyAB7hhHbQ7ESdnBKWD+kkcQ7UmjCSejUUwG0ZDUyyVWJM4IepnTXEAeFSZ6okIEoGqSmBUW8Fbx2enFF6JGx9BWi33xNaNtU+C+F149/QNsGuXvv766+3WnS9/1cc++ambsjyza1av0+Pj6/iLv/4r7rv/Pv7b23+eZqNGXvhyPMYzd8f0Yc44CUycPXtg/77QIr6wOBjMFJUk0CzzeCvLlOdqxZCmBYWNWOwe487P/QdOHv4XLrv6Wl7+il/n3HN2oo3m6LHjfPGLd3P3XR/n7tvexI4rfosdW95MFClAkySyLCnjvQT4t6zx+373kBrg/1kxcBH942HL8m6eh9L2VVfBlq2ealnKnpkWDu6Dpw4O3EofDSzyFZyXMpMYH4XZ+RrdbtiQlUSoxWAjYV4UIy4EHVFFUzNC7DTaCDpR6FihSg6FKAnU9vJEOh/S2fsOCE+kwkgDPzaOGhm27xXRnZtvPrMiueGWWxCB+bnZt2uT0Gg1fKPeYMuWi5mfO8odd97OO36/wq//328ny/2p0mhnawhV4SY+fD8c2Bvk4LNsQLEOeXSIzJfaDhMJSvmyiTMwRZMkYqE7xSc/9m8YH7X87/f8i3/NK1/BqkkltTJv7y7B3Pz3+vsf/Rne8+d/Ln93y69QSSYZ2vZ6RBxKFEQSYho5larVRzKX5wmtKACtbNFWEl776tXwPa+H8Um/TMkWoNn0bNoMx4/CnXcIaa8sXPULQW6FGEVZG4mMoUMeupjTYFkjGzQTrBMazjLqCqpKE1UUJlHoiipdlCwTaVQllNLRoSzdW3R8+rAQx7hWHRXHHL308uxPwcuuXWdWyTP9/osszcYlrLAcemq/z4tCjDEkcew/8vF/5vXf9V3y4it3stQeCDae0d8TXty9n4cH7y/VwPo4fpkHd4sBkFKpCN2uKxskggaAeEjzgk98/Ec455wh/viPP+AvOm9UKhVP2rZ89N6Cuw965noJooyMFE2uvfYNaJXyjx/+PTasfjnjzREqKpz8flzT198RdWr0rmRgvlmRKvY3S7cLW7bAyDAszQdL5UuUpCj94Oq1cPVL4dZPgEsHcUD/ffc1iSpJeJw002SZpy0hTtniLcN5wUjiWVP1DIkQVxRRQ5foXngfYsKCiwkcCkp4uqrgE0/BU5kwPoQbHcOMT9p3NRqNY2c7/eUGuEbB7c4YfWe3273SOuu77UWZmZ6iVm+gtZG5uVk+87nP8bKrd54ybvNMi68kKHEdPFAigOVJkBVl3GpSYuw5JLEQGUWW9SkqIRi87bPvYHTkOO9+96f8uZuHpZJYHt8Nf/zRgn2SQARLex+l15snHprATNfYEF3M+jV3cPDQJ1lzyffjnEWrATrlyvQujgd9g33f3ccJ+pI2Qlh4rQL583N3eVInjAxBvQFrVgm1JFBqlPKkPZhY5VmzTjh6eHBjrA2pXz+oVCpMOxNRdLoB79hkLMPOUY886xNLK9JEdYOp6mDujQTqTtnR5G3pBqIAlBng+FHHndNCq4FPYnSc2O6Oi9t/1dd3eAaRqNstIBfv3P6rj+458No8t+fW6nVXbzRFypOepSl79u2WvPCnCjOcLpHiwgvLspD2rJzL4/s8OwZ0Z6NCfm1tKQ4BGK05fnKag4f+ij/6oz9g28ZhqVQdDz/k+bW/Lehtr5A9/gUe+8ffZGbv53G2oMAzcc5rOVz7DlwxQjZ/B510F61ScjbMG5Dlsm2/g6Z/+vul4X5lU2CZo1DGZRw9Cn97i8eT43zGmrWa7ZsTVq1STK4StmwOgM/EKjh8aIWbsSvcTkkG6dPjhoaERuEZKmOrpKZxkaAiIaqbsOhRuKf4sPgSSSDQlhVEFJge3DUldJXQFFyrhV69qvjVDZNDu8+U+p2yAW644Qa56aab/AUXXF1v+6SxMD/v6vU6q1dvEqMNM7NH0Vr7Vmu0XHx/Zl6gXxY+ptMJegDWBZNH6RaMgPEeHUPXCbmDqodqRUgzTy+1RJHhwYf+kle/+sW88pqXeaOtHD8Mv/n3PYqdDU587K/54l+9De9zomoL6zznnHMef/S7P8mRk5obf+si5qbvpNObZ7Q5QmEdkVHLi99/7f1soC8jZ3Qgdi7rCftBV5BW0GpK2bQSY23EyeOO40fCoscJXHghvOjqgfhErXZaqlly/6Io/GxqOriKkdijPVQix7CGoUSI6+XJj0EqsrwB+jFK2f2NtVDx8Ohxz/0LQrMafP/adfaxV756/g/L0/+MamLmpptuQkT83Q/d9675+YW1edorxsbGzMT4RoaGVmPt50nTVB5/8nEe232Yc7euo5uGap4/CzlksRzgRLnTqzWY9I5J76jG4VQuAAeVoqMlABlVoZIo8gLm5u/mdd/xZmoJJEbx3o/PMr9uhPzR+/niX/5HdBIhqo5WQpot8uY3v4lXvfpaAD780Xv5+w9FOLuIUiNkhUe5oOqQrWiuXEbv1GB0TNSv+PXLziuEG/ubJTB5hFpVL2czWgXAaW5mUK1cBpHsaQMqfUAUh4ZAdTzN3FHRnjUtGFeeWk2jqgHTlzgIaKwk54sK1tSVr/fEUc8/7IakEQ7Y2DiycQPvEFm19Gynf5kV8t3/9v/akuf5q5YWF7zH6yzL/OzcUWZnj+B8GLX01FP7/T/884dDSfU02Sx/xnkAHu8cqYVq7tiMY+2IYt2oYuuk4pxRxWWJZ1R5lAmpmtaK9vw846PCJZdc6mOD7D/Q4QvThnpdePTvfwNPiqio1ASyKFPj7//+g+zdf5wv3Pskd97xAZKkQpFnpBlEWpYLQM77EJSV0vKmZPyufN0hPR00YvZh3cJ6epmj23NkuSfN/HLblvNhk/d6pckvSab9zCe4tsGmAxiuwxpnWVf17GhZ1sVQqyq8FlQMqgqiS4xflz5/RRygktBK9w9PwKIWDNhGHVWrF/dfdIn+qxtu8Opskf/TgKC9h/aslYLIO+fzLKfdXuLo0X1MTx+hKHJ6vR5aKT73+c/5qZM/LM1GhdwOlLtlJTuIwRvOCk/dwLhzVCpCpEEKRyVS1GtQiwS96Hms5zmhJJjc3gIb1qxhbGyEWMOD+xfImqvpPvEoswc+R1wbWg7lnbOYpMqXvngvV73kleR5xuL8AmPrvx2PCZRrFWjpga4ty00ifU6AzctyrgxqA/3eAl9GhSIO5zR4WZacCy1bjjhRy2ATEeQa9AquQRQPsg/rwKcQVSAuHKMJbBgRxpTCVDQqVuhK2S29EuXTg8Cvz9ypFPCJJ+CoEoaiEH5NTsKmbfYGkahbRv7PbQNs27B99uBTB4LeorV0u12x1npjwpCmPM+pJAlHjx3myX37ufqK88jaA2TQn0YBq9WDHpAyGik8STRonNBlYGaAqobhmrBTPKrwnMyFuJ4wEa/HlM5z7+EMqQhLx+7DFR2S6nhQRihHyNiiIKnWmJs9iUggSURmhCRpLfMXVub5ee6XA86+C8APTno/bw+BW0iylWgW23D85EHavUXQhlplNc3qEM2KI4ohiQOen5URf1LS1jvdUgitn3r2O5O0MJzAkLVErQhdFSQSdH0At0vUt9GnLb6GJw967msLww2wFl+roNZsZPqyi5PbfIB9n3Xx+xtA/cPNv//oJVd/16cr1fo1nfaiTXs9nWeZKKWWIV8l4rPcMjMzv0LH5zQtuxIPHx4ON6CzCBNxAZnDFoqi48kqChVpuhlUTNgEhYG1CpYUDI2NQG8deZ4BMd0y+gUbBKT70xh1FAYNIdgix5jA1HQI1dokSdTAe7esK+xciTyWPVx9CNiUTSImGsQGgdDqUFpz4vhx7rnvf/HEno+SLe4FcagkoTWyg7WbrmfT+u9jrD7KcMuhtVruP+jjDf1mmH5bWL94VEmgIUJjLEK1FLqxortYnTa4egXmXtGw/5Dnw0+FgTxlz4HbcT56dB1PiMj8ShGo57ABdomIuFd/z0+8fW7u8U+mvW7Te+eNicTEgWmhtEYVhYiIbzZrT5+gdRoDyMSBHz+9CHVjSPIMcodLFKkDU4Sbk/cJFEbIOx4tnmYtoleM0+kuoXSTiYbBLkBSX4fSCdoYBL+c3nmvyuxEcLZLY/QyJsaupBLFiCqwTi37du/D3fQqLIIuGzL6XUVKQWQCH8GL4gtfvJndj/9P1q2r86brX8Lo2PczO9fhkUce5rGH7+SRu97G8fUf4qLL/geizicyQaKub1H6ugOig1pKPyDMi/B1lCjiccFVV1Dr+vfWDQqx/eg/dnDPo567lgRVgTqhw2pyHL9+BywsFV8CuG2gvfJcNsAtDpA7PvaX96zefMUBpfRF1UrNZlmqe+0lkmoV54Q8z6jV6owMDw2mcZ6hHmBdwKQ3bIR9+xy2l4OGAsGWI+CKsnzm65CthvqwsD0TRjNP1oMHH9nJgYOz7Nyyxu9YXxe5L6e15UpqrQ1YOwdi8D7sIgFER+S9eSq1taza+CbWTlxAFJWikf70GUCl3podCFL328KU8ojyOKv4yMf+G/sP/Q3n7nwjE2svhcpqVq8Z48d/aDMjo4n/zF275X1/8Wd85EPv4t7ej2Gvfg9a76Ra1ctZQJGDjlc0g8pAjQQlVKseVSmlZ0tyqBScQseyCioKiiW4fa/nngUhjoPpTosAKm2/GCk0eCt3Ue6A53rpa665xhw4cMBd+fI3/or18v1xEheXX3GN2brtQmbnjvnO0pJorfHeMTIyIW/e9QPUqhXsaTKa/rQKoPehL84XBcNGobxHl522DoUeA3VRTmutojUqDE/AujXCmnWe9WvrnJy1Uq0L29ZU5a6HF+iOjlCLhjn24D+ho4CEeO/w3pEtTZPUJ7nglb9HjXE2r7kg0Ld8GW9EUtLIpBxFJ8uLVLbSE0eglMMXmo999Oc5cPJJJte8jhNHD/HoI3eyd98CR+Yu5t49wsZVWr73uzbxile8GlPdwh23vp/Fpb0MT347raSKKhm5fZ6gXkEWdTagh1UN59ShNibYEt5dlq1T4EriSQU4ecLzqT1wf0do1EKc0U2Dp9hxEb65GtVdckWcFL/0rt//tenNf3Yjt99003NyAer222+33nvp9rrfu7S4gLOFzM9P0W7P0hoaodZo4rwjLwpGR4b96lVDZYrnzygL26dOrV4Fo2NCHmkyZfG5pWeFpSyY3azhIMm8FofYMrf1gSa9cZPn6isnOHaiIHPO//DVCe3jHVZd928573t+GyVVfNoJLT6FY+3F/4YX/6ePMDI8wdbxbRhjgmfRgY0bOHqDyuBKkufyaS0sUaT57N3v4PD8EYabaznwyO+RLX6cP/idH+F3fvVCpg/9V5ZGHL/3mQqf/Mwim9Zpfvk//yA/8ZabmD70MY4du51eHpox0myg29PnHxo96HASd5qIVNnz6EpouipBUOJLezwfeBIOKqFeVld7WbAQ510Aw+vwSoHAI5fcm+zx3stNz0NKfrmgaKIosrbwaS+X/fue8MYYsiwr0T2NVpqDBw/I+/7mg/zoD7wB66Rk8ihOn7LlHCQVz6pJYXpK0zaeusvwaYHREanxaO2oFA5rc++UFl1qxng8WR6kXXae05KjRzPOXRvx4xemvO/RlInrfoDxi1/JwsHHyLs9Kuu2UV+1ifjQQ0yaCtHExmVWUWTCSe83jC5nIQyGMzgfMp9aVbPvwH08tv9etAhH972PIi34nh/8Cf7dT74JgIcefIw/ee9P8+2/9nH+5C7PhdszxldHvP3nforbP3UL+3b/BTu3v5FWXZZVPawtGUN2gDgqgbxsYZNSJEu5oG0gQGcOnpiGe054pvOgc6RL4SdKwYgLL4E1OwJ9rx6j8q67Q67X/RnExXPdAOqaa67RIuK16C9UKjVxzubtdpuFhQXpdDrirEWUoigKiiL3f/Jn7/a//c53ceipY1STwLo5o4iyEjZv9phEsdj1tMWSqoKOS8lGcrq6Q5YWZLbA+qLU9StTnpKJW616tm6JUZWIb7+8zttf6theyakOrWL0/GvYdMWr2NiM2LT/Xs7L1lGp78QYT7USiBZJUur9lB24cTywVLXqoH6fJIJIwRN77qBW28DJox9HRcMoU+VLX7yHg4dnyAvPvkMzLB65ndlH7mZmuMqd+xziLNu3VHnzm3+cuZNfot05jveCEr+s99PXKViuLTiwAos52A7IAvSmA3XtM/d7/u4xz8cPQ1uHglNRysClWZiIes5OWH3u8hAMlQdCyt8DTF37/HSszLXXXutuv/122XHetl9Zumfxu7txdcy5Au+cFQnZZ1HkJEnC8MgYadrhnz7yQX/XF+6Wn/2//gOveMllodFD5BSqeJbDmnWesVGY2+9pAzrJ6eqITHJauucLq7DWkNncK9HinaARML4/LQNRnpFhIS8UL72oyiWbHbsP5Rzcn7Ewk1HIONn4Jro51HJPlkspuyLLJFBfcvwgwKtJEm6md2C0p1pVTB07gKzezvwTf11y+hxRUuGhB7/Et13zHQwNt3jwwYcRiTjy0KfYcv5VPHbQ8vqrIqzzvOZV38Zv/bZiYf4w+erVIKENrLClAooMmkz6Uf3dC8I9M6GW0Ms9XSsUKgR5jTj0FmTl5slyqERw4eVh8bMsiJZECarbdQfX1MxnAa4H97w2wE033eQAed+7f/vgeVe+5lqj5ecK9BtEm7Eizxyg8l6Xyy97GQcO7sZah9aeEycO+nf/6bvlwvPfSb1WSrOtqBQ6C9W64rLLPZ84mbAQxajqIlGrQ9zM8Q4pishnmQ2pEqm3KhLjFcYGyrNSIN6X5WSPA2ot4bLzI87fFjEzWy+j68CIFS90Umgveorcs9QWpqeEEycCNNvLBiNkTYkBWAfaO6b9NHltnqXpR9BxE7wNuH2lxoED+2CvpdJokhaKbPEExsFUakgzQWJh08Z1TEysJks7yyd9ecEZVB1tCTW7Ahaz/kgQgtKHlMSOdjD3fREMRSggXXAFTGwaqKIArlpFFb3iXzZuTLq33urNdSLFlzMzyAPy2D0ffwj4qR07Xvori4X9HW2iH5g7ecxdeNFVqttrk6YdqtVaGOEO7D+wx+/Zt0+uuGwnWdsvB1r96DrNYOs2OOdcz4G90K2Cr2ZEfkDNDo0XHsjxxnlPFKbOeo9TgjYrUjlVjpn3YejEug0rytM+SNF476jEIdpKUzhy3HNwn+XYUc3UlLC0GF6XMSFdTTNBXIfK1mEW7jhGkfeIk9YK/V5HpVJZVizFe0THiIEUjXOCeE+tWqFRr+NRyylong+IsH5FrcG6gIwuLYaNUk1CttDprlBUKyuISQRbzoVtF0JUH2gW9F14t4OPtbwHYGrq+csYntYdfIPimtvU47fffsR7/4PDkzuuGBkdP6egsMcOPKGGhoapVKr0el3SNGVubppHH9vDy1+yk17ql2vfp4hFIFz+Isf8Qo6PslIvKHTKdtNCjFFeaQmERizWOe+9wygjkVFBPJoAPTrl0KLKTeHJcznl+ZQKOoGP7T7BianjjA2vYt3qSZrnG9ZNWDq5YuqksH9v6BIyJtzkkVaGaY5iiy5yBrZTf2CVqMAMba46hwIYdh2SuBGmlxcpzseMDK0emHszEKNYqaAaml4GH4vtQcd0f75RpGFyEi59MYyuLbGEFSIW3uOqNaTbtvdfvTO6u0T/7Fc4Newmx+24K664IhKRfPuF1/wFyvzq4UP7faPZJEkqNBotsdb6Xi8jjpw8fP8I//RPcNHFoT+/32XTl/wuCmFoSHPhpT0eeTxHROO8pZsKWltEMqzz1Co6kDkjRW4LnA/WIJBMQzE/SRJfOC+264krZUFa99Fhj3eK//JLv8vffvAffFKJabVGZNXEGK+97tV873e/gcmmsGGzZ/t24eGH4cknAiS7arXHpBmV6ioiE6GjCF+UQyq8XyH8bDHxCOPnXYPtwda1CToC42HqxFHanSpjI5tQ0he5HkjW9aVf+s2phQ1kmDR1aB2slVZCvQqbN8G2HTCxPpSD+/WF0w6Xj2OU7fL/ioh/vtH/Mw6MuPfeewtAGsPVdx0+cPw/aG3GtTbeey9ZlmKtxRiPMasRdRF33AH3f0lx2eVw+ZWOSkUts4eLAnqZZ9vWGp1uxv7Di1SVwloJmv04UVJ47zxJopdh0PDKCi8oPJbCer74wBOMDNf91k3r8T0jcSIoH5LoSqL5m7+9lf/n93+PtWtWyZo1q/327ZdTrbX481s+wB1f+Dzv+LX/yurVQ1QrjmZL0WjAIw9Cvd5gTfcY4ztewaH6BLqSYPMAfvVdi6iI3uJRNl7x4wyfu52loz0uf6kid2Hy2f0PPIgxFzIyZIhjizF6+dQn0YAp3dc4iE0Qx6YUtF49IazfCJu2w/DkgLJeZE9vuacM/pbm3bEkW+rTvp736eeZ9f+vMccOfnKpNbp+o4niq5MkLsCrbrcNaNpLxxkdeaNsXH8t1uUsLnkeerDgE3ccppftxShLnnvq9YQkEZwTxkYSFpZ6tDsFWg9MbZY7GXQYy0BbV3yJmHicN3zsU1+Qj3z0Y/LSl16NUl680whhgFSnq/x733+LPPLwfVRrDQqbU0lqctEFV3DxhS/h3i/ezR133um/4zXXiDaayHjWrAkQbNoxFP4Eu805tKTNiSc+Q1RpoqMEZWK01hTdaYYmr+CKt/wBi0WFF1VTvv/VMZ0skFl/8x3vxUS72LJhFdVKOM39XoN+3UEkFMkqleD3d1wgXPZS4YKLhZ2XwPrtEDdCfGCLM+stlKffNlvoPJV3XnZB9V+uvfZGs2XLlzdH8BkkYK91cLvUmrV39zrpz3S7Hd3rlnVBWfDdblM2X/JmvHNBQKGw5HTZfeA4s3MPUv2+izlx4kmGR+psXD/Opo2TTIzVueKS1dzx+adIs6AZlOYe44TFJSvOeS8iWOcxhcM7Q1TWxa1NufLKq/FeWGpnRCbMEldl4Xx2KWVi1blorSiKnPm5BXniifv88eMHWLN2q4wMN7nni/fywX/8FD/2g9/JQrsgMppLLoJHH4F6dzWbj+yB7/kFjCge/9wHsPkcrigQXWXV+d/LBbtuIquPMHxigZ9+U4VchEZN8dnP3c8TT07yypdfRBQ58kJh9AqBbL1Cyt1BAoyOw7ZLoVcMiCLddMWiy1lp994Y9OICs5HmD7+S0/8sG+AmB7v03gdveXDt1he9J03dT3pnrYjoLOvIjvN+h3ptNXlekFtPL+uR24I4ciwsthkZbtDrWaamFjhw8Bif+7xn3ZoJLjp/AxfsGOeJvYsURRYIoRKKHmlmBSCOtY+MwhaexOrlSl6tEliSh546TrWynkqSkYl4JUq873HhRVdx8SXfxr33fJyh4Um6nZ7kxZSfm5+hklSYm51hZmZmwGEte/d27HQcOdzku8+f4/1fOsy5r/9FtrzkzRzecxd5UVBbcxnVzeex1IHJ6Xl++Y2GdRsMWapY6rb53T/6JJdd9OMMNx0OWWb/9s1+v5dQlQIXfTCo1w3k0/6iq+c2i802W5j5WffHl56rT/RH+n2NRsfeEsp2Mb/oO/Z7RWQo7c36Vet/Rjasew3e9ci9LiXQNM716HTn2bomZ9PGSZ+mVrKsQBvF4uICDzy8m7vvuZfxsRoTExsZGt1Ms1GnsBbng5sorKMonESRIo61L0qFrdA86v3adZvksd0HZMP6tR7vkJpCvPhqRbNudeR/6EfeLrVak/vu+xTdborWRpQydDodNmzYIt/9ulcFNlPZ6+h8kLJds9YxMraBVvMQf3v3Xk741bQu3rUs/qimu7xuTcoPvbHC6GQlSLXnXd7xjg/RqryBc7eN4F3IcPoKo1oG4hlStp1FSQkFFwMdgecxZNrFMWph1k41XPudz4X0+ZXODnZwjTny2O3T67Zd9Yeddvv/Hhr/t8WGzT9gfNENYvv0p3pFKGfodefYvHGMNatazM13cd4xP98JXay2IIk0x08cZc+egwyPHOCqq7+N4eEmeZHjnCpZOUEtNMudxLHzAdUT8sKyft04szOHeeSx3Vx84U6kmxHHEUrBqvEYd+6Yb/3Yz8v4xCTHjh5kYXEBrS3bt27lP73t37N92xo63UFzy/ImiIXIeK68dAPnbC54ZM88x+aXEGNYNSpcsKHB6jUVCiekXcfx49P8zd89SJ5ew4suX8vcgse7gQZQH35eOT2tjwOYKBS/8g6Y1kCq9lklmB2+VkfPTRW/cf5FQ9Nf6el/jnMDb7fgVZZM/o+R+k9dP7Hxzecqh7XO6jTPytGuGmtzrC1wtsNlF59HtaIZaiXeujExfUotwvzCPMPDqzA6YmHhBHfe+SmuvPIVjE9MUBQpReHJCynbvz1pZkXrgciicxnnnXcBDzxwt9TrNb9j+2a6vZRKooljzcZ1dU6cOO4vu/RyednP/Eevpcf4SE3WTlaJEsrFlzNrHwsgjuaw4cVXji23ebtyasf+/UHI8tBTCzzy8CKt+GWMbU1odxyVqlouifeBHZsPelh9OZOgX362FooexEPBgT+7JDu2WkfPTRcPXn1h8oc33xxmAPIVXs9pDMyuXReoL9z+3vT8y9/5OCb5ESPaa9Xv6FdYV5AWGSeXjqDZw8+/9RqqlQqZzYOQg4oE78r+ekWeFygdoSSj05nj0MEncdYxNLwKEY21thReFqxTFHZA4xIJTR6TE6u5/4H7pd3pMjmxJjR35jnaGPbtP8p5565n++YhhhoJjUpFbOGwPtC2Vt5tV3aCDMYgS3lSPV5CH2A3hV4mWCcsLSrSXpVmc4S0a+j0PK2qYjiBVXWYSMJQiFqYZhvKu2cYN973+c2RUP9/1uVXeGNQLk+/f/1kvG/XrhvVhRfK12cDPPLILf6aa241n/nEy57ceO5btoqpX2aLnvWgCleQFSkpKcen9nLZBZ4f/f6rabcLQbnlN22diC2ychyMxjqHUhFKWbIsZf/+Bzl0aB9DQ6toNEZKbT5XSrZLqR3UJ3k44kizbu0Gnti9R3Y/8RjVWp1mc4xuN+PIkaOy87xN4aQHQp1opYLU2mk0tkYttAo/nd5QyrJGQV+o2YSh4YDOrVsHa9Z61qzzrG4K2xPhglWOrRPCOZOwaQw2j0JDQ89CSqlwVnIEtRookzVbZZPnM7gB53DDI+jOQvG/rjq/8sfee33hhV+Z6X8+o2ODI7j9WgteVPPBnysWF16tTWNtbjNnvVW5z/CSk3aP8J2vvjx03njrlQjGKIxRVCqxj5OKNOqONK3gnA1CUfRHu1bZs+cL3PnZD3HFld/GS1/2RsbGN5AVGbEPVTKjhTjyy0oiSsGVV7yYpw4flo9/4jPUapo1a7awceMGj9TopilJ5HDeeeu0xNagTbBblYowM5fxp+/9ON/+qpewYf0oXtwZW99Wzhron95KIqyaFEaqoI+DyhVEZXGplJXZWKaBu7uw0FkhSSeDDqT2PIy0wiaRM6d9rlpDL87bfU2Z+8X+NFe+StfzGAR5E7t2XaA/8jev7Gze8e+/lON+NLeZ8xRSkMvC9F7WTszw8//+NfQy77Mw2pM8d+S5I8steW7FlZRu7zVRFGGdRamIeqOGzVMee+wL7Nn9IPv23c/oyCpGRibx3mCL/th4teK0Cs7lDA212LzlPLqp44EH7mHvnidkZmYGpWO0qZSCDaHbxjpHmhccOT7HFx94kuNT09JoNP2qsTHpL8yZVkJWKIispEB5BRYBCzpfoZq+3E3k6UpohbP5IB6wrhSY9NAcDa7iTOuvNU6LEzL3hovPb+2+4IKvjun/MjbAwBV8+mNX71l7zk9aZWqvyrLpAjurjx/dzY+9+QJ/9VU7WGy3w+DmwpefgwS8c0iWZWXLlKfd6VGpVIiihMI6kqTGgf2PECc1ZqeP8MADDzG/WGX1ZIVqrYF1IeX0DqxXYQCFD4MllWSsXrWGnTsvZ2RkgqmT07Jnz145dPiwTM8ssnvPEfYfOsGJqVlOnJxhdm5RLt65Vb79uksZGxkTa0tNIi+nSNE+26gcm4fhFyoPwiXYkt5VhA9fCFMLwmw2IHaUSqx4F1xAc5wzuCDwUAwPE3Xmi5tedGH857fe6s13f/dXx/RzBqG35/w311xzq7799uuKl3zPw//ibfYd08fuK1ZPpuZdv/smH0eaNLPl0AZPXji6PcviUipZWpAXGdPTc6RpjkfR61mKomBxaRHvhdtvu5nHHruXWrVJtz1DIVvZvO21XPdt29l53naUaZVUdU8SKZQRjIIockQ6uIUoiqlVK95aK86l3jmLsxnVqmZsZIh6rSZD9QpaQ5YXiKhySHVQHtNGAsdAn1kFdSXnIc8EFiCeGqiKewdp7tEE3f99U54ne8LC0qBJVElgJZ1/JfjKYDzNis1VDA1jFmbth158gXn9pz7lzXXXYVfKN341LvVl/I2/9trbHHgZSkZ+JInzJ5Jqy/zQ919hPZrZuR6LSzm9zNLpFXR6BWlaAAqPY35uEaUMrWaNejWiVjVEkaFRb5AkMZdceg2VpEJhc5LaELE+xIF9t/F3H7qXj378bk4cO4CoAu91KfXu6KWeXqropprCapwt6PaWEMl9tRIzPNRg04bVrFuzinqjglL4pU7mlzoBewhzBhXOh56APPNBWzAPA677Oj/9U9v/7PowbknnznphFF0671FLge51csZTlJL0aTroQup1YXgMdH0wQWzF4ttqDdNZtI9NVhd/1Dkvt912o/tqL/7zdgGDgPB2f8MNN6o/+eNWe9PWbZ987SvPf9OVV2yrzc13XJo5leUOaz2driXLrBSFl06nw9Fj0zSbDUZGWsu0rUhDHOllpvHI6CqMMeze/SXiuBK4/+4Yae8kB44YHt99nKWFWYZbmlqtAmKCglfuS8WvkK45h1jrJC9smETqLM46bH9gkFC2l3mc8+J8X01EEK9KLeCy/9GHD1dK4rsCiiwIUHoLagraU2AXwXc9i+0Q8M0twXwPZq0wVQpLZ3kQ0Fi1DjZfVNLe5BT9RRfFaG/d3MLC0nWXnT9y5IILbtRve9t1jq/BJV/JH99ww63mppuuK+646/FXHDpsb9daSZbnNoq0joyhKG/+wsIic/NtNm5cx9BQHedcqd5d0OumFEVKmhYstVO63Rwvin/55/dy35c+TbM5grWWIlvCM4zEF+JkhInROhddsIWdOzewZvUaoqQWJOIkzNyJIiEyEEfBt1cToV6LvInCqJUkEqJYle3cfVRQlYMZBBERKYcyhcwhZB9aDRpMe9bR3u8xBzTZkseXLeXZiqnoCw4OeGGuZCL1urBjJ2y/LNDAWZH+eYczEaLEZmTutZefH9/+1UD7vuoWYGAJ3utuuOFW86M/fOX+173uBx9RkXmdLXzl5Mk5O7+wpDrdlIOHDtNuL7B9+1ZGR5tERnxSMcRxmGoRJ7GYKEJrgzGhcpZmjq1bL2Jh/iRPPbWHJElQOsH7Ni47hFJCN6+y7+AMj+8+xNEjcwiWRk1IkgTnzXJrtnWhLJtbj7VOfDmVPGxCT1GuQn+qh8dReIu1jsJZLCUnwItY58lyFzIJ55ifcSzuEYpOUOzKXSjuOB/+31NwGGF2MfD5xcOO8+Gcy8puIHcqwyeUjS1Lc4vXv/iSxkdvvdWbLVu+dov/FVuA0+cNfeCfHt40NjT0R7VG7bv27j9h7/vSgzrSnssuvYRmq061YnxU4gJhQngw21nmyLKCTtfK0tISCwuLzC9kiGg+8Ym/4a67PkKlUkfrCOdy8rSNdQ1MZTti1mB9RBxV2bC2zqaNm7nk4vVMTk4Sx9Ug+arDpBKtoZp4klgRG+NN5IPoslGI0oOGEa3w3i4PZ9JaEFGIWJyHXlexOJeITCn0cSgyH0a+eOgWYSJI28AJhJNtoUgDkLT9Ili1aUAR7y++c7jIoLSxbn62s+vaK1p/97/v8dFbrpScr/ElX60H6qtReO+jEzPcMjfvXn/rbZ8vJiYmTLNZpVaNfKUS9O77cmeulN+wzlPYkC2kaSHzCx3m5xaYmW0jKua++27nEx//G9KsR7VaB1Hk6RJ5moLUiaqbEDNKYZsoXWV4aIRtW9dy0QVb2LhxLa1WC+8tSmyYnKkURgdt4iRSxCbGROK1smit0VGYvtnP45XWAXgSwRWGXrcinaOKaMqTLzryzFMgFApcJXyesYp2Fpg/k+tg+4Wgq6eROkMwaeMEbTTtuenFH/q2K1sfvOceH135dVj8r+oGWLkJbn3PvsrxVueJ1sjYBqOKvNWMTaWiicqBhqqcbOG9X67+FdaTZZascPR6jnYnk9nZRaZOzuKc4ciR/dx++9+xd+9DOA+VSj0ITuVd8qwXNhM1RNdxvoEXgzGjrF83yUtfci6bNl3C6Pg6RCRQwk3Q3e27HaM9Wntio4ki7SOtUNqECRxGh7JwL5LuYkSno8k7kM063KKniASvJXD4ddD0iWKYXB1o3NXWQHpmJb7gHUW1jvHWzfjUfd9lO6PbbvXPn9r9TbMB+u4A8P/yyacuarZqfzs53tyeZ+3cGDGm3ACyooPEl6mXMZo4CiXfPLcUhWep45hf6MlTh6eZm+/S6+U8+eSD3HvvJ9m79xGcc0RRgtYa7xzO5di8bJwrI/zCOrQ2RHGdN735Z/me1+9ibr5D2ivIsyKog0pQD0miIMlqtBAZR7UiaDEYFYM3ZL2ILFf0Oor2YuA05nnw55EpJ42Pw9A41IZD7T9MQD8VT/BBSqVoDWO6S8XuotN749WXNR++9VZvrrvu67f4X5MNELKDMJLssccWxp2Sv1i9qvHa+fl2EYJrpVRZceurdTbrhpPTc3zhSzNy/yPzzMx2EfFMjsf+/B0ttm4epdvzcvDQNGlqWer02LvnUR579Avs2/cos3MnKfKsjNPDphIluHIoQBTFbN92Ea/59h/kRVddxLbzt5B2LTbN6PZskKvvpORFFmRcrKavfWKUIVZVnDPYTOGswfeLR6WQdL0BrXLRTRxSu/6MxNPZvN7j8DA0jOp23EfTTudHX3Jx8/jXOtr/um6A4A5u1tdff7313suhw73/Wa8lPy9eSLO8UArj8YjX1GrCP338IO9630H2HOhRq3qGm0H/f3GxS5r2uOi8hH/7Pev9RRdu5eTJtrQ7PbqdnG6vYG5+jpNTh3nqqX1MTR1jcXGaLOsSRVVarVFGRlexbt1WGo0xKpUKSay4+uVX0GjVTxn7EoZIuXKYpMdbR1YI3gd93lgHLMCWci06HiiOiSoXfYWE7NNU1cNmKKIYYwy4wv3GZdv1L690nXwDLvlaPvgNN9ygbrzxRi8i/vDh3hvq9eiPm021Zna2sIiXelWrP3rPI/zBny+xc2vEru9qcuVFo4yNVeiljkNH5v2n7zohH/xom7nZGX7mxzfxPa/b7qdnevSynHY7lSyzBIjZkaY5eVGQZUWgZimNs45ur83i4hzDQyPkueW889ax48Id5LkvS80rhl6fgYnrz8zOwZ+hxn/GyaoOh8K3Wuis6w7bwv3UFedFH/Hey403IjfdJI5v0CVfjye59dZbzXXXXVccONBe22pV/mezqd6kNfzJ+3cX//13T+rXf3tT/tvPbmViskav4zl8rE21Ylg9USEv8A89flJ+/fcP8OBjS/z2L6/lRZet9zOz3XL8iqXTyel0U0nTjLSXkecFaZaR5xZrYXpmniRJqCQJ1lmqFcNlV11CUq1ACf44t2I+zulDE0/rdnqud63sKbFJgokiKNLi/cXc7H++8srJo98If/8N2wBlcLjs4zod/6Yjx9q//u9+YXbrhnVL/MFvbC6azYr+0EcOyfv/bpon96c0G4oXX17jR3dtZNumJk/um+Yt/3UPIy3LH/7GeT7LDc458jyAM1lu6aWONCskzx29Xo+016Pb7XHsxAIjww2yrCi5AAnnnb+dtZuHWFqA3DqSWC2Pis3KyWVnEsV+PguvFKbVgl6HR4pedtOVFyQ3n34vvtGX/no90U033eS993LBBRfoSy+98MH3/eOl723Vx9T/7+dXXX7O1kby/g88Jb/yW9PWOSOvuKouzho+9mnLvoNTvOYVY2zc2GSs6Xnf35/k0vMbnLO1RV444jhM0grsHRVkYJSgxIiIcHJ6nnotIY4VeWHIsoKDBx7lyccfYG6+w8joBENDMUcOT3H0yBS9bsrQUIO4IuSZC+Vn/3SN5GdYeCeghoZQzrpZ8fKbqsNPXnqhue/mm72++eYbEfnGmfxvmAU43RooJdZ7WFjonTe7mP+Xt/7szJtXr24lN/xixKa1ddvupXLDbz2lPnt3wSu/rYt1ire/5Vze/LaHeMnlTX7hrdv89FyK0gFLSDO7TD7pppZ2J5e5uSWOHj1JvRbR6Sqe2P0gH//YX3H8xFMUeYHSmh3nXcSaNet48IF7SdOMoeEhv23beVz/Az8ul7/o0mXByDQNgx7PRCgtAU2vNbregLRLTwnvV+3eb150UXXPN9up/0rLwV/5rhOx3nvZtcvrVqvy2KZ1zZ84PBVf+eZdyXs2ra+3raDrtUS98hXDNpLEfvgTFf/4XqhUFatGahw96QAlkY5FiS4pWgFl7A9Vcs5z/MQ0zlmy3PDIo/fxl+9/B8eOH6LZGmbj5i1+/YaN/sknHuZjH/kgS0uLRLH23jsee+x+fuO//xf/kX/8Z+69+14efuBRcI5KtR8rhNPuQ6e6jSuooSG01swXKX8SG668ZKv81EUXVffceqs3X27n7tfjMt9A4+NvuQVbAkciIg+95hp+4oknur++alX8k/WG/4Ejx2ubtUpYP3mc//6f19lGNabXLdTIaE2MhsgonNc45/AyOJ157pmbnWd2bpF6rcVThw/x4Q//GaIMrWbTT0yMMza2SrIsZW56Cq019Xrdj4yOMTw8JgDTMyf8O//nTV5QNFpNduy4SH7ox97KOTvO9d2udVGkda2O9h7ylMfTHn/ZTHjPOevlUP/E33gj/psh0PumswCnWQMXTodXu3Z5fe651T1DQ/qX5mbnLrnz7rkfKYrFD/30j7WWLtzZ1IeOoY8cq8mOrbHTmiLMG/OOQBSmKBy9zLG42JXDR6exBXR7GXfe+VEWFmaI4wq1WoXJyQ1yzvaXMja6jsADAG00o6OTsm3blYyPbcBog4gSZRRr12yUpaU2f/R7v8mJ49MyMak13i6lXW52Od976VYuu3Sr/Oo56+XQzd7rsjhmv5Hp3beABXjaVnC33LIMJYuILADvA973mY/6Tdbyug99dPp1SPbS175y63hSVWqImKUlR2ELCuuKNHN+qZ3JialZOXFiRmr1BjPTR+X48X3UGy3BQ5JUMCYC8XR7S+RFjokSKpUqjcYIjfoo3c483jvStEetXpdGc4SJ8Y3+kUc/J3/15//7qV/9jV/6FckXPnn5jtGDg1TXm2uvxX6zmvpvgQ0wsAj9gdbX34I6/2G8iBwA3gW869d/78MTzfq5l5444V7mvX9RZu3FIGuQqsmKlKWlDnv3H2Z+/iQzs8d4+OHHWFycR4ny1jux1jI7e5xe73NMTR31znrRSUgp2515Dhz4EguL03S7vVBfsJZjx/b7xcUZX1grn/70R05uHPnl9/QRvHLqqhP55jb131RZwJdTW7jxRtQtt+BPh0wfOu4bDZtunJtOt+0/dPyCPXtPbLnrrk+Otjsndx4+ciw6eGipFetjE1GSKGedr1arEicJopRfmJ1xC/PzqlpvqEql4ltDQyRJQrfbZXFxwc2enPKVWl3XGw2U6EIbo0X8/f/7dz951W234b4VTPy/ig1wWg4pfqCn7Z4lp1bXXLOp9fihiZdEOv5wYAEVhTERShvTWVokzzPipGKVUpIkiSitnQi+yK1pLy2htEKJoKOIRqOFUvynx+77+Dt37dqlb7nlFvvCBviG74dlMXW57bbb5DbgkT+e8h/4wPfbZWUvYMvOl/1EFFf/R5ZlY0GsyZ7Met1fz4v8O5Nq4zW2CKol2kRUqzWcKz65MDf3AEp+xERxo16rncDzu0888Mn/hxtuUAR5PV7YAN8S73GXglvsq97ww2NPHTh+bdZLq3WtP/7QQ586fs01N5h9xz/xFq30WxVqnTLqqShJbpmoXfWbt99+U3HuudeMZ1rVa5Pj04/cfsvSM0zLfeH65r526Wf63q5du/SGHS9de+qhuMac1iatX7iP3+LW4JprrjFcc41ZsdBSfj1Y9tN/fuoMj39t5vGF6yxF3xeuF64XrheuF64Xrn/N1/8H84DzyRrfUXIAAAAASUVORK5CYII=";
var MARVIS_ICON = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iIzBCNUZGRiIvPjxwYXRoIGQ9Ik01IDE4VjZoMi42bDQuNCA3LjFMMTYuNCA2SDE5djEyaC0yLjVWOS45bC0zLjkgNi4yaC0xLjJMNy41IDkuOVYxOEg1eiIgZmlsbD0iI2ZmZiIvPjwvc3ZnPg==";
var PROVIDER_ICONS = {
  codearts: CODEARTS_ICON,
  buddy: CODEBUDDY_ICON,
  workbuddy: WORKBUDDY_ICON,
  lobsterai: LOBSTERAI_ICON,
  qoder: QODER_ICON,
  qodercn: QODERCN_ICON,
  trae: TRAE_ICON,
  cline: CLINE_ICON,
  loomy: LOOMY_ICON,
  raccoon: RACCOON_ICON,
  minimax: MINIMAX_ICON,
  // ⚠️ 与 `minimax` **共用同一个常量**（两站同一产品、同一品牌 logo）。
  //    漏加这一行会让 `provider-registry.spec.ts` 的「图标键集合 == registry id
  //    集合」断言变红（而不是渲染出空白图标）。
  minimaxintl: MINIMAX_ICON,
  zcode: ZCODE_ICON,
  opencode: OPENCODE_ICON,
  gemini: GEMINI_ICON,
  officeace: OFFICEACE_ICON,
  accio: ACCIO_ICON,
  astudio: ASTUDIO_ICON,
  autoclaw: AUTOCLAW_ICON,
  // ⚠️ 国际版与国内版**共用同一个图标**（同一产品，只是部署区域不同）。
  //    但键必须存在：`PROVIDER_ICONS` 的键集合与 registry 的 id 集合必须完全相等
  //    （`provider-registry.spec.ts` 有行为断言）。
  autoclawintl: AUTOCLAW_ICON,
  modelscope: MODELSCOPE_ICON,
  // ⚠️ 与 registry 的声明序一致：doubao 排在 magicrew 之前（magicrew 仍紧邻 aggregate）。
  doubao: DOUBAO_ICON,
  // ⚠️ 与 registry 的声明序一致：magicrew 紧邻 aggregate 之前（倒数第二）。
  magicrew: MAGICREW_ICON,
  // ⚠️ **MagiCrew 国际版**（2026-11-01）：与国内版**共用同一个图标**
  //    （同一个 Go 服务、同一个品牌的两个站点）。但键必须存在：
  //    `PROVIDER_ICONS` 的键集合与 registry 的 id 集合必须完全相等
  //    （`provider-registry.spec.ts` 有行为断言）。与 `autoclawintl` / `minimaxintl` 同型。
  magicrewintl: MAGICREW_ICON,
  // ⚠️ **本 fork 独有**（七牛云）：占位图标（见 QINI_ICON 注释，待替换官方 SVG）。
  qiniu: QINI_ICON,
  // ⚠️ **本 fork 独有**（MonkeyCode，2026-11-02）：**官方 logo**（见 MONKEYCODE_ICON
  //    注释）。漏加这行会让 `provider-icon-coverage.spec.ts` 红。
  monkeycode: MONKEYCODE_ICON,
  // ⚠️ MonkeyCode 国际站（2026-11-02）：与国内站**共用同一个官方 logo**（同产品、
  //    两套部署）。图标键集合守卫按**全量** registry 比对 ⇒ 漏加这行会红。
  monkeycodeintl: MONKEYCODE_ICON,
  // ⚠️ 百智云（2026-11-02）：**官方 favicon**（`https://baizhi.cloud/favicon.svg`）。
  //    原本带 `prefers-color-scheme: dark` 变白，而面板图标容器是白底 ⇒
  //    已去掉 media query 固定为深灰，两种主题下都可读。
  baizhi: BAIZHI_ICON,
  // ⚠️ 腾讯 Marvis（2026-11-09，本 fork 独有）：占位图标（见 MARVIS_ICON 注释）。
  //    漏加这行 ⇒ `provider-registry.spec.ts` 的「键集合 == registry id 集合」
  //    断言变红（而不是渲染出空白图标）—— 这正是把图标表做成纯数据模块的理由。
  marvis: MARVIS_ICON,
  aggregate: AGGREGATE_ICON,
  // ⚠️ Codely（Unity，本 fork 独有）：UI 先行阶段（registry 里 channel:false），
  //    但图标键集合守卫按**全量** registry 比对 —— 漏加这行会红（而非渲染空白图标）。
  //
  //    ⚠️⚠️ **本行必须留在 `}` 之前、且不得与上面的键重复**（2026-10-22 合并审计）：
  //    PR #1 的 `b69e6736 feat(codely)` 在追加本行时，把 `autoclaw` / `modelscope` /
  //    `aggregate` 三个键**又抄了一遍**（缩进也丢了）。重复键在 JS 里是「后者胜」，
  //    键集合不变 ⇒ **上面那条 `Object.keys()` 守卫照样全绿**，只有 esbuild 的
  //    `duplicate-object-key` 警告能发现它。三个值恰好相同所以当时没有功能后果，
  //    但「守卫全绿 + 有警告」这种组合正是本仓库记过的「假绿」形态：
  //    一旦哪天两处值不同，就会变成静默用错图标而无人报警。
  codely: CODELY_ICON
};

// plugin-src/client/jet-hub.js
var JET_HUB_RPC_CHANNEL = "/jet-hub";
var PROVIDERS = Object.freeze(
  PROVIDER_REGISTRY.map((d) => Object.freeze({
    id: d.id,
    label: d.label,
    icon: PROVIDER_ICONS[d.id],
    logoClass: d.logoClass
  }))
);
function providerLabel(id) {
  return PROVIDERS.find((p) => p.id === id)?.label ?? id;
}
function formatTokenCount2(value) {
  const n = Math.max(0, Number(value ?? 0));
  if (!Number.isFinite(n)) return "0";
  if (n < 1e5) return n.toLocaleString("en-US");
  if (n < 1e6) {
    const k = (n / 1e3).toFixed(1);
    return Number(k) >= 1e3 ? `${(n / 1e6).toFixed(1)}M` : `${k}k`;
  }
  return `${(n / 1e6).toFixed(1)}M`;
}
function csvCell(value) {
  let text = value === null || value === void 0 ? "" : String(value);
  if (/^\s*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function downloadCsv(filename, headers, rows) {
  const body = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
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
function TokenLedgerPanel({ rpcCall, onClose, chrome = "modal" }) {
  const mounted = React9.useRef(true);
  React9.useEffect(() => () => {
    mounted.current = false;
  }, []);
  const [snapshot, setSnapshot] = React9.useState(null);
  const [phase, setPhase] = React9.useState("loading");
  const [error, setError] = React9.useState("");
  const [selected, setSelected] = React9.useState(null);
  const [historyRange, setHistoryRange] = React9.useState("30d");
  const [historyFromDay, setHistoryFromDay] = React9.useState("");
  const [historyToDay, setHistoryToDay] = React9.useState("");
  const [history, setHistory] = React9.useState(null);
  const [historyPhase, setHistoryPhase] = React9.useState("idle");
  // 三维记账（来源/设备/设备×模型）只读视图。
  const [origins, setOrigins] = React9.useState(null);
  const loadOrigins = React9.useCallback(async () => {
    try {
      const res = await rpcCall("usage.origins", {});
      if (!mounted.current) return;
      setOrigins(res?.origins ?? { origins: {}, peers: {}, peerModels: {} });
    } catch (caught) {
      console.error("[jet-hub] load usage origins failed:", caught);
    }
  }, [rpcCall]);
  React9.useEffect(() => { void loadOrigins(); }, [loadOrigins]);
  const [deletingHistoryDay, setDeletingHistoryDay] = React9.useState(null);
  const [historyDeleteError, setHistoryDeleteError] = React9.useState("");
  const [expandedDay, setExpandedDay] = React9.useState(null);
  const [hoveredDay, setHoveredDay] = React9.useState(null);
  const [entryQuery, setEntryQuery] = React9.useState("");
  const [entryChannel, setEntryChannel] = React9.useState("all");
  const [entryStatus, setEntryStatus] = React9.useState("all");
  const [entrySort, setEntrySort] = React9.useState("newest");
  const [entryPage, setEntryPage] = React9.useState(1);
  const load = React9.useCallback(async () => {
    setPhase("loading");
    setError("");
    try {
      const res = await rpcCall("usage.tokenLedger", {});
      if (!mounted.current) return;
      setSnapshot(res?.snapshot ?? null);
      setPhase("ready");
    } catch (caught) {
      if (!mounted.current) return;
      console.error("[jet-hub] load token ledger failed:", caught);
      setError(caught?.message || "Token 用量读取失败");
      setPhase("error");
    }
  }, [rpcCall]);
  React9.useEffect(() => {
    void load();
  }, [load]);
  const loadHistory = React9.useCallback(async (rangeKey, fromDay = historyFromDay, toDay = historyToDay) => {
    if (rangeKey === "custom" && fromDay && toDay && fromDay > toDay) {
      setHistory(null);
      setHistoryPhase("ready");
      return;
    }
    setHistoryPhase("loading");
    try {
      const days = rangeDaysOf(rangeKey);
      const payload = rangeKey === "custom" ? { ...fromDay ? { fromDay } : {}, ...toDay ? { toDay } : {} } : days > 0 ? { sinceDays: days } : {};
      const res = await rpcCall("usage.tokenLedgerHistory", payload);
      if (!mounted.current) return;
      setHistory(res ?? null);
      setHistoryPhase("ready");
    } catch (caught) {
      if (!mounted.current) return;
      console.error("[jet-hub] load token ledger history failed:", caught);
      setHistory(null);
      setHistoryPhase("error");
    }
  }, [historyFromDay, historyToDay, rpcCall]);
  const deleteHistoryDay = React9.useCallback(async (day) => {
    if (typeof day !== "string" || !confirm(
      `确认删除 ${day} 的历史用量？只清除这一天的日累计，不会清除实时明细、其他日期或账号设置。`
    )) return;
    setDeletingHistoryDay(day);
    setHistoryDeleteError("");
    try {
      await rpcCall("usage.tokenLedgerDeleteDay", { day });
      if (!mounted.current) return;
      setExpandedDay(null);
      await loadHistory(historyRange);
    } catch (caught) {
      if (!mounted.current) return;
      console.error("[jet-hub] delete token ledger history failed:", caught);
      setHistoryDeleteError(caught?.message || `${day} 历史用量删除失败`);
    } finally {
      if (mounted.current) setDeletingHistoryDay(null);
    }
  }, [historyRange, loadHistory, rpcCall]);
  React9.useEffect(() => {
    void loadHistory(historyRange);
  }, [historyRange, historyFromDay, historyToDay, loadHistory]);
  const [accountNames, setAccountNames] = React9.useState(() => /* @__PURE__ */ new Map());
  const namedProviders = React9.useRef(/* @__PURE__ */ new Set());
  const ledgerProviderKey = React9.useMemo(() => {
    const ids = /* @__PURE__ */ new Set();
    const collect = (rows) => {
      for (const row of Array.isArray(rows) ? rows : []) {
        const providers = Array.isArray(row?.providers) ? row.providers : [];
        for (const providerRow of providers) {
          const id = providerRow?.provider;
          if (typeof id === "string" && id.length > 0) ids.add(id);
        }
      }
    };
    collect(snapshot?.channels);
    for (const day of Array.isArray(history?.history) ? history.history : []) collect(day?.channels);
    for (const entry2 of Array.isArray(snapshot?.entries) ? snapshot.entries : []) {
      const id = entry2?.provider;
      if (typeof id === "string" && id.length > 0) ids.add(id);
    }
    return [...ids].sort().join(",");
  }, [snapshot, history]);
  React9.useEffect(() => {
    const wanted = ledgerProviderKey.length === 0 ? [] : ledgerProviderKey.split(",");
    const pending = wanted.filter((id) => !namedProviders.current.has(id));
    if (pending.length === 0) return;
    for (const id of pending) namedProviders.current.add(id);
    for (const provider of pending) {
      void rpcCall("account.list", { provider }).then(
        (res) => {
          if (!mounted.current) return;
          const map = buildAccountNameMap(res?.accounts);
          if (map.size === 0) return;
          setAccountNames((prev) => {
            const next = new Map(prev);
            for (const [id, name2] of map) if (!next.has(id)) next.set(id, name2);
            return next;
          });
        },
        // ⚠️ **不冒泡成面板报错**（名字是辅助信息，账本主数据照常显示，只是回落 id），
        //    但**必须有诊断**（2026-11-13 PR #69 正向审计 P2 / 我自己的 D4）：
        //    该 provider 已被上面登记为「拉过」⇒ 整个挂载期不会再拉 ⇒ 账号列恒显裸 id，
        //    而「全是裸 id」有三种成因（provider 真没有账号 / 端点拒答 / 连接断开），
        //    零日志时**无法区分**，等于把三种症状压成一个不可诊断的形态。
        // ⚠️ 同时**撤销登记**：本次失败不算「拉过」，将来 `ledgerProviderKey` 变化
        //    导致 effect 重跑时能重试（不额外加定时器 —— 那会带来卸载后仍触发的清理负担）。
        (error2) => {
          namedProviders.current.delete(provider);
          console.warn(
            "[jet-hub] 读取 " + provider + " 的账号名失败（该渠道的账号列将回落裸池 id）:",
            error2
          );
        }
      );
    }
  }, [ledgerProviderKey, rpcCall]);
  const channels = React9.useMemo(() => {
    const list = Array.isArray(snapshot?.channels) ? [...snapshot.channels] : [];
    list.sort((a, b) => channelOrder(a?.channel, b?.channel));
    return selected === null ? list : list.filter((c) => c?.channel === selected);
  }, [snapshot, selected]);
  const perfCell = (row) => React9.createElement("span", {
    className: "dim-jh-ledgerPerf",
    title: avgPerfDetailTooltip(row)
  }, avgPerfText(row));
  const renderModelRow = (modelRow, key) => React9.createElement(
    "div",
    {
      key,
      className: "dim-jh-ledgerModel"
    },
    React9.createElement("span", { className: "dim-jh-ledgerModelName", title: modelRow.model }, modelRow.model),
    React9.createElement(
      "span",
      { className: "dim-jh-ledgerStatGroup" },
      React9.createElement(
        "span",
        { className: "dim-jh-ledgerModelReq", title: "请求数（含失败）" },
        modelRow.requests + " 次"
      ),
      perfCell(modelRow),
      // ⚠️ 模型行的「总处理」**加粗**：用户要「一眼看到每个帐号下每个模型的请求总量」。
      React9.createElement(
        "span",
        { className: "dim-jh-ledgerModelTokens", title: tokenSummaryTooltip(modelRow) },
        tokenSummaryText(modelRow)
      )
    )
  );
  const renderAccountRow = (accountRow, keyPrefix) => {
    const models = Array.isArray(accountRow?.models) ? accountRow.models : [];
    const single = models.length === 1 ? models[0] : null;
    const statRow = single ?? accountRow.totals;
    const reqRow = single ?? accountRow.totals;
    return React9.createElement(
      "div",
      {
        key: keyPrefix + accountRow.accountId,
        className: "dim-jh-ledgerAccount"
      },
      React9.createElement(
        "div",
        { className: "dim-jh-ledgerAccountHead" },
        React9.createElement(
          "span",
          { className: "dim-jh-ledgerAccountName", title: accountRow.accountId },
          accountLabel(accountRow.accountId, accountNames)
        ),
        ...single === null ? [] : [
          React9.createElement("span", { key: "arrow", className: "dim-jh-ledgerAccountArrow" }, "→"),
          React9.createElement("span", {
            key: "model",
            className: "dim-jh-ledgerAccountModel",
            title: single.model
          }, single.model)
        ],
        /**
         * ⚠️⚠️ 右侧统计包成**固定宽度的组**（`dim-jh-ledgerStatGroup`）。
         *
         * 用户 2026-11-11 第三次修正：「统计信息（红框内）要放在行中间」。
         *
         * 改前靠 `margin-left: auto` 把每一格各自推到最右 ⇒ 因为每组内容宽度不同，
         * 「次数」一列的**起始位置参差不齐**（实测 6 行的起始 x 是
         * 714 / 720 / 726 / 726 / 732 / 720 —— 4 种位置），账号名后面留一大片空白。
         *
         * 修法：整组给固定宽度 460px，`margin-left: auto` 推到右边，**组内左对齐**
         * ⇒ 所有行的「次数」都从同一条竖线开始（实测全部 510px）。
         *
         * ```
         * [账号 → 模型]              | 338 次  首字 …  总处理 …
         * [账号]                     | 90 次   首字 …  总处理 …   ← 同一竖线
         *   ↳ [模型]                 | 75 次   首字 …  总处理 …
         * ```
         */
        React9.createElement(
          "span",
          { className: "dim-jh-ledgerStatGroup" },
          React9.createElement("span", {
            key: "req",
            className: "dim-jh-ledgerAccountReq",
            title: "请求数（含失败）"
          }, reqRow.requests + " 次"),
          perfCell(statRow),
          /**
           * ⚠️⚠️ **只有「单个模型」的 Total 才加粗**（用户 2026-11-11 第四次修正）：
           * 「当帐号行有两个模型及以上时，帐号行的总处理是不加粗的，保持原来的就行…
           *  我只要每个模型的总处理结果是加粗的就行，这样方便我一眼看到每个帐号下
           *  每个模型的请求总量」。
           *
           * | 行 | 语义 | 样式 |
           * |---|---|---|
           * | 单模型合并行 | 就是那个模型的用量 | `ledgerModelTokens`（**加粗亮白**）|
           * | 多模型账号行 | 账号合计（不代表任何单个模型） | `ledgerAccountSum`（灰，不加粗）|
           * | 缩进模型行 | 单个模型的用量 | `ledgerModelTokens`（**加粗亮白**）|
           *
           * ⇒ 判据是 `single === null`（多模型）→ 用 AccountSum；否则用 ModelTokens。
           * ⚠️ 别为了「账号行也统一」把它改成无条件 ModelTokens —— 那会让账号合计看起来
           *    像一个模型的用量，正是用户这次要修掉的。
           */
          React9.createElement("span", {
            className: single === null ? "dim-jh-ledgerAccountSum" : "dim-jh-ledgerModelTokens",
            title: tokenSummaryTooltip(statRow)
          }, tokenSummaryText(statRow))
        )
      ),
      ...single === null ? models.map((modelRow) => renderModelRow(modelRow, keyPrefix + accountRow.accountId + "#" + modelRow.model)) : []
    );
  };
    const renderOrigins = () => {
    const o = origins;
    if (o === null) return null;
    const rows = Object.entries(o.origins ?? {});
    const peers = Object.entries(o.peers ?? {});
    if (rows.length === 0 && peers.length === 0) return null;
    const fmt = (v) => (Number.isFinite(v) ? (v >= 1e4 ? (v / 1e4).toFixed(1) + "万" : Math.round(v * 10) / 10) : "—");
    const originLabel = { direct: "直连对话", gateway: "网关调用", legacy: "其它" };
    return React9.createElement(
      "div",
      { className: "dim-jh-ledgerOrigins" },
      React9.createElement(
        "p",
        { className: "dim-jh-gatewaySectionTitle" },
        React9.createElement("strong", null, "来源统计")
      ),
      rows.length > 0 ? React9.createElement(
        "div",
        { className: "dim-jh-ledgerOriginList" },
        rows.map(([key, row]) => React9.createElement(
          "div",
          { key: key, className: "dim-jh-ledgerOriginRow" },
          React9.createElement("span", null, originLabel[key] ?? key),
          React9.createElement("span", null, `${row?.calls ?? 0} 次 · ${fmt(row?.outputTokens ?? 0)} tok`),
          React9.createElement("span", null, `失败 ${row?.failed ?? 0}`)
        ))
      ) : React9.createElement("p", { className: "dim-jh-modalHint" }, "暂无来源数据（有请求后自动累计）。"),
      peers.length > 0 ? React9.createElement(
        "div",
        { className: "dim-jh-ledgerOriginList" },
        React9.createElement(
          "p",
          { className: "dim-jh-modalHint", style: { margin: "8px 0 4px" } },
          "设备用量："
        ),
        peers.map(([key, row]) => React9.createElement(
          "div",
          { key: key, className: "dim-jh-ledgerOriginRow" },
          React9.createElement("span", null, row?.name || key),
          React9.createElement("span", null, `${row?.calls ?? 0} 次 · ${fmt(row?.outputTokens ?? 0)} tok`),
          React9.createElement("span", null, `失败 ${row?.failed ?? 0}`)
        ))
      ) : null
    );
  };
  const renderSummary = () => {
    if (phase === "loading" && snapshot === null) {
      return React9.createElement("div", { className: "dim-jh-empty" }, "正在读取 Token 用量…");
    }
    if (phase === "error") {
      return React9.createElement(
        "div",
        { className: "dim-jh-empty", role: "alert" },
        React9.createElement("p", null, error),
        React9.createElement("button", { className: "dim-jh-btn", onClick: () => void load() }, "重试")
      );
    }
    if (!hasAnyData(snapshot)) {
      return React9.createElement(
        "div",
        { className: "dim-jh-empty" },
        React9.createElement("p", null, "还没有任何请求记录。"),
        React9.createElement(
          "p",
          null,
          "本插件在每次模型请求结束时记录 token 用量（含直连与网关两条通道），重启 DSH 后清空。"
        )
      );
    }
    const present = Array.from(new Set((snapshot?.channels ?? []).map((c) => c?.channel)));
    const filterRow = present.length > 1 ? React9.createElement(
      "div",
      { className: "dim-jh-ledgerFilters", key: "filters" },
      [null, ...present].map((key) => React9.createElement("button", {
        key: key === null ? "all" : key,
        className: "dim-jh-btn dim-jh-ledgerFilterBtn",
        "data-active": selected === key ? "true" : "false",
        onClick: () => setSelected(key)
      }, key === null ? "全部" : channelLabel(key)))
    ) : null;
    const renderProviderBody = (providerRow) => {
      const accounts = providerRow.accounts ?? [];
      if (accounts.length === 0) return [];
      return accounts.map((accountRow) => renderAccountRow(accountRow, accountRow.accountId + "#"));
    };
    return React9.createElement(
      React9.Fragment,
      null,
      filterRow,
      // 汇总卡：渠道 → provider → 账号 → 模型（第 2 期加了账号层）。
      // provider / 账号行带自身小计（与模型行同列对齐）。
      channels.map((channelRow) => React9.createElement(
        "div",
        {
          key: channelRow.channel,
          className: "dim-jh-ledgerCard"
        },
        React9.createElement(
          "div",
          { className: "dim-jh-ledgerCardHead" },
          React9.createElement("strong", null, channelCardTitle(channelRow)),
          perfCell(channelRow.totals),
          React9.createElement(
            "span",
            { className: "dim-jh-ledgerCardSum", title: tokenSummaryTooltip(channelRow.totals) },
            tokenSummaryText(channelRow.totals)
          )
        ),
        channelRow.providers.map((providerRow) => React9.createElement(
          "div",
          {
            key: providerRow.provider,
            className: "dim-jh-ledgerProvider"
          },
          React9.createElement(
            "div",
            { className: "dim-jh-ledgerProviderHead" },
            React9.createElement("span", { className: "dim-jh-ledgerProviderName" }, providerRow.provider),
            perfCell(providerRow.totals),
            React9.createElement(
              "span",
              { className: "dim-jh-ledgerProviderSum", title: tokenSummaryTooltip(providerRow.totals) },
              tokenSummaryText(providerRow.totals)
            )
          ),
          renderProviderBody(providerRow)
        ))
      ))
    );
  };
  const entries = Array.isArray(snapshot?.entries) ? snapshot.entries : [];
  const visibleEntries = React9.useMemo(() => {
    const query = entryQuery.trim().toLowerCase();
    const filtered = entries.filter((entry2) => {
      if (entryChannel !== "all" && entry2.channel !== entryChannel) return false;
      if (entryStatus === "success" && entry2.error !== void 0) return false;
      if (entryStatus === "error" && entry2.error === void 0) return false;
      if (query) {
        const model = ledgerEntryModelText(entry2).toLowerCase();
        const accountId = String(entry2.accountId ?? "").toLowerCase();
        const accountName = String(accountLabel(entry2.accountId, accountNames)).toLowerCase();
        if (!model.includes(query) && !accountId.includes(query) && !accountName.includes(query)) return false;
      }
      return true;
    });
    const tokenValue = totalTokensOf;
    filtered.sort((a, b) => {
      if (entrySort === "tokens") return tokenValue(b) - tokenValue(a) || b.ts - a.ts;
      if (entrySort === "duration") return (b.durationMs ?? 0) - (a.durationMs ?? 0) || b.ts - a.ts;
      if (entrySort === "speed") return (b.tps ?? 0) - (a.tps ?? 0) || b.ts - a.ts;
      return b.ts - a.ts;
    });
    return filtered;
  }, [entries, entryChannel, entryQuery, entrySort, entryStatus, accountNames]);
  React9.useEffect(() => {
    setEntryPage(1);
  }, [entryChannel, entryQuery, entrySort, entryStatus]);
  const entryPageCount = Math.max(1, Math.ceil(visibleEntries.length / 50));
  const safeEntryPage = Math.min(entryPage, entryPageCount);
  const pageEntries = visibleEntries.slice((safeEntryPage - 1) * 50, safeEntryPage * 50);
  const exportEntries = () => downloadCsv(
    "token-usage-details.csv",
    [...LEDGER_ENTRY_CSV_COLUMNS],
    visibleEntries.map((entry2) => [
      Number.isFinite(entry2.ts) ? new Date(entry2.ts).toISOString() : "",
      channelLabel(entry2.channel),
      accountLabel(entry2.accountId, accountNames),
      ledgerEntryModelText(entry2),
      entry2.error === void 0 ? "成功" : "失败",
      // ⚠️ 未收到 usage 的失败行导出**空串**而非 0：界面用 `—` 与真实的 0 严格区分
      //（见 token-ledger.ts 的「0 会被读成瞬间完成、没花 token」注释），
      // CSV 若写 0 就与界面自相矛盾，且 Excel 里再也分不出「没数据」与「真的是 0」。
      entry2.usageReported === false ? "" : totalTokensOf(entry2),
      entry2.usageReported === false ? "" : entry2.inputTokens ?? 0,
      entry2.usageReported === false ? "" : entry2.outputTokens ?? 0,
      entry2.cacheReadTokens ?? 0,
      entry2.cacheWriteTokens ?? 0,
      entry2.reasoningTokens ?? 0,
      entry2.ttftMs ?? "",
      entry2.tps ?? "",
      entry2.durationMs ?? "",
      entry2.error ?? ""
    ])
  );
  const renderEntries = () => {
    if (entries.length === 0) return null;
    const toolbar = React9.createElement(
      "div",
      { className: "dim-jh-ledgerEntryTools" },
      React9.createElement("strong", null, "最近请求"),
      React9.createElement("span", { className: "dim-jh-ledgerEntryCount" }, `${visibleEntries.length} / ${entries.length}`),
      React9.createElement("input", {
        className: "dim-jh-input dim-jh-ledgerSearch",
        type: "search",
        value: entryQuery,
        // ⚠️ 文案要如实说「两个都能筛」：只说「筛选模型」时用户不会去试账号名
        // （用户 2026-11-12 要求把这里做成「模型或帐号」）。
        placeholder: "筛选模型 / 帐号",
        "aria-label": "按模型或账号筛选请求",
        title: "匹配模型名（含 provider 前缀）、账号显示名与账号 id；不区分大小写",
        onChange: (event) => setEntryQuery(event.target.value)
      }),
      React9.createElement("select", {
        className: "dim-jh-ledgerSelect",
        value: entryChannel,
        "aria-label": "按渠道筛选请求",
        onChange: (event) => setEntryChannel(event.target.value)
      }, [
        React9.createElement("option", { key: "all", value: "all" }, "全部渠道"),
        React9.createElement("option", { key: "direct", value: "direct" }, "直连"),
        React9.createElement("option", { key: "gateway", value: "gateway" }, "网关")
      ]),
      React9.createElement("select", {
        className: "dim-jh-ledgerSelect",
        value: entryStatus,
        "aria-label": "按请求状态筛选",
        onChange: (event) => setEntryStatus(event.target.value)
      }, [
        React9.createElement("option", { key: "all", value: "all" }, "全部状态"),
        React9.createElement("option", { key: "success", value: "success" }, "成功"),
        React9.createElement("option", { key: "error", value: "error" }, "失败")
      ]),
      React9.createElement("select", {
        className: "dim-jh-ledgerSelect",
        value: entrySort,
        "aria-label": "请求排序方式",
        onChange: (event) => setEntrySort(event.target.value)
      }, [
        React9.createElement("option", { key: "newest", value: "newest" }, "最新优先"),
        React9.createElement("option", { key: "tokens", value: "tokens" }, "Token 量最多"),
        React9.createElement("option", { key: "duration", value: "duration" }, "耗时最长"),
        React9.createElement("option", { key: "speed", value: "speed" }, "速率最高")
      ]),
      React9.createElement("button", {
        className: "dim-jh-btn dim-jh-ledgerExport",
        onClick: exportEntries,
        disabled: visibleEntries.length === 0,
        title: "导出当前筛选后的请求明细 CSV"
      }, "导出明细")
    );
    if (visibleEntries.length === 0) return React9.createElement(
      "div",
      { key: "entries" },
      toolbar,
      React9.createElement("div", { className: "dim-jh-empty" }, "没有符合当前筛选条件的请求。")
    );
    return React9.createElement(
      "div",
      { key: "entries" },
      toolbar,
      // ⚠️ 明细表包在**滚动容器**里：9 列是固定像素宽（合计约 912px），
      //    窄屏放不下时横向滚动而不是压缩各列 —— 压缩会把 9 列一起挤变形
      //    （数字列对不齐、模型名断成三行），比横向滚动更糟。
      React9.createElement(
        "div",
        { className: "dim-jh-ledgerTableScroll" },
        React9.createElement(
          "table",
          { className: "dim-jh-ledgerTable" },
          // ⚠️ `table-layout: fixed` 下必须有列宽，否则 9 列等分把模型名压成三行
          //（8 列时勉强够，加一列就崩）。列宽与表头同源（`LEDGER_ENTRY_COLUMNS`）。
          React9.createElement(
            "colgroup",
            null,
            LEDGER_ENTRY_COLUMNS.map((column) => (
              /**
               * ⚠️ 账号列额外挂一个类名 `dim-jh-ledgerColAccount`：
               * 它的宽度是纯百分比（12.68%，见 `LEDGER_ENTRY_COLUMNS` 里的长注释），
               * 而百分比在窄容器里会掉到不可读的宽度 ⇒ 由 `jet-hub-styles.js` 的
               * `@container` 块按容器宽度给它锁上下限（88px / 172px）。
               * ⚠️ 只给账号列加；模型列**刻意不加**（它必须吃掉全部剩余宽度）。
               */
              React9.createElement("col", {
                key: column.key,
                className: column.key === "account" ? "dim-jh-ledgerColAccount" : void 0,
                /**
                 * ⚠️⚠️ 账号列**不许**走内联 `style`（PR #94 正向审计 P1-1）：
                 * 内联 style 的层叠权重恒压过样式表里 `@container` / `@media` 的
                 * 上下限规则（那 4 条没有 `!important`）⇒「窄锁 88px / 宽锁 172px」
                 * **全是死代码**，账号列在所有宽度下都恰好等于 12.68%
                 * （300px 面板里只有 ~35px，比改前的 172px 更不可读）。
                 * ⇒ 账号列的宽度整条交给 `jet-hub-styles.js`（基础 12.68% + 分段覆盖）。
                 */
                style: column.key === "account" ? void 0 : { width: column.width }
              })
            ))
          ),
          React9.createElement(
            "thead",
            null,
            React9.createElement(
              "tr",
              null,
              // ⚠️ 列头与下面的 `<td>` 由同一个列定义表驱动（`LEDGER_ENTRY_COLUMNS`）：
              //    两处各写一份必然错位，而错位是「所有列都不对」——比不加列更糟。
              LEDGER_ENTRY_COLUMNS.map((column) => React9.createElement("th", { key: column.key, title: column.title }, column.label))
            )
          ),
          React9.createElement("tbody", null, pageEntries.map((entry2, index) => React9.createElement(
            "tr",
            {
              key: entry2.ts + "-" + index,
              "data-error": entry2.error !== void 0 ? "true" : "false"
            },
            React9.createElement("td", { title: new Date(entry2.ts).toLocaleString() }, formatEntryTime(entry2.ts)),
            React9.createElement("td", null, channelLabel(entry2.channel)),
            // ⚠️ 账号格：只显示名字，**完整 id 靠悬停**（用户 2026-11-10 决策 Q2-A）。
            //    `entry.accountId` 是可选的（取不到时为空串）⇒ `accountLabel('')` 给「未归属」。
            //    ⚠️ `title` 为空串时不挂这个属性（空 title 在浏览器里表现为**没有** tooltip，
            //    留着它只会让人以为「悬停没反应是坏的」）。
            React9.createElement("td", {
              className: "dim-jh-ledgerEntryAccount",
              title: typeof entry2.accountId === "string" && entry2.accountId.length > 0 ? entry2.accountId : "未归属账号"
            }, accountLabel(entry2.accountId, accountNames)),
            // ⚠️ 模型格显示 `provider/model`（用户 2026-11-11 要求，见 ledgerEntryModelText）。
            //    `title` 挂完整串：窄屏下模型列可能被省略号截断，悬停要能看全。
            React9.createElement("td", {
              className: "dim-jh-ledgerEntryModel",
              title: ledgerEntryModelText(entry2)
            }, ledgerEntryModelText(entry2)),
            React9.createElement("td", { title: tokenSummaryTooltip(entry2) }, entryTokenText(entry2)),
            React9.createElement("td", null, formatTtft(entry2)),
            React9.createElement("td", null, formatTps(entry2)),
            React9.createElement("td", null, formatDuration(entry2.durationMs)),
            React9.createElement("td", {
              className: entry2.error !== void 0 ? "dim-jh-ledgerError" : "dim-jh-ledgerSuccess",
              title: entry2.error !== void 0 ? entry2.error : "请求成功",
              "aria-label": entry2.error !== void 0 ? "失败详情：" + entry2.error : "请求成功"
            }, entry2.error !== void 0 ? "失败 ⓘ" : "成功 ✓")
          )))
        )
      ),
      React9.createElement(
        "div",
        { className: "dim-jh-ledgerPagination" },
        React9.createElement("span", null, `第 ${safeEntryPage} / ${entryPageCount} 页，每页 50 条`),
        React9.createElement("button", {
          className: "dim-jh-btn",
          disabled: safeEntryPage <= 1,
          onClick: () => setEntryPage((page) => Math.max(1, page - 1))
        }, "上一页"),
        React9.createElement("button", {
          className: "dim-jh-btn",
          disabled: safeEntryPage >= entryPageCount,
          onClick: () => setEntryPage((page) => Math.min(entryPageCount, page + 1))
        }, "下一页")
      )
    );
  };
  const historyDays = Array.isArray(history?.history) ? history.history : [];
  const heatmapDays = historyRange === "custom" ? Math.min(90, historyFromDay && historyToDay ? Math.max(1, Math.round((Date.parse(historyToDay + "T00:00:00Z") - Date.parse(historyFromDay + "T00:00:00Z")) / 864e5) + 1) : 30) : rangeDaysOf(historyRange) || 90;
  const heatmapEndDay = historyRange === "custom" && historyToDay ? historyToDay : todayDayKey();
  const heatmapCells = historyHeatmapCells(historyDays, heatmapDays, heatmapEndDay);
  const selectedHistoryDay = historyDays.find((d) => d?.day === (hoveredDay ?? expandedDay)) ?? null;
  const invalidHistoryRange = historyRange === "custom" && historyFromDay && historyToDay && historyFromDay > historyToDay;
  const exportHistory = () => downloadCsv(
    "token-usage-history.csv",
    ["日期", "请求数", "总处理量", "输入", "输出", "缓存命中", "缓存写入", "推理"],
    historyDays.map((day) => [
      day.day,
      day.totals?.requests ?? 0,
      day.totals?.totalTokens ?? 0,
      day.totals?.inputTokens ?? 0,
      day.totals?.outputTokens ?? 0,
      day.totals?.cacheReadTokens ?? 0,
      day.totals?.cacheWriteTokens ?? 0,
      day.totals?.reasoningTokens ?? 0
    ])
  );
  const renderHistory = () => {
    const rangeRow = React9.createElement(
      "div",
      { className: "dim-jh-ledgerFilters", key: "historyRanges" },
      HISTORY_RANGES.map((r) => React9.createElement("button", {
        key: r.key,
        className: "dim-jh-btn dim-jh-ledgerFilterBtn",
        "data-active": historyRange === r.key ? "true" : "false",
        onClick: () => {
          setHistoryRange(r.key);
          setExpandedDay(null);
        }
      }, r.label)),
      React9.createElement("button", {
        key: "custom",
        className: "dim-jh-btn dim-jh-ledgerFilterBtn",
        "data-active": historyRange === "custom" ? "true" : "false",
        onClick: () => {
          const today = todayDayKey();
          const [year, month, date] = today.split("-").map(Number);
          const fromDefault = new Date(Date.UTC(year, month - 1, date - 6)).toISOString().slice(0, 10);
          setHistoryFromDay((value) => value || fromDefault);
          setHistoryToDay((value) => value || today);
          setHistoryRange("custom");
          setExpandedDay(null);
        }
      }, "自选"),
      historyRange === "custom" ? React9.createElement(
        "div",
        { className: "dim-jh-ledgerDateRange", key: "dateRange" },
        React9.createElement("label", null, "从", React9.createElement("input", {
          type: "date",
          className: "dim-jh-input",
          value: historyFromDay,
          onChange: (event) => setHistoryFromDay(event.target.value)
        })),
        React9.createElement("label", null, "到", React9.createElement("input", {
          type: "date",
          className: "dim-jh-input",
          value: historyToDay,
          onChange: (event) => setHistoryToDay(event.target.value)
        }))
      ) : null,
      React9.createElement("button", {
        className: "dim-jh-btn dim-jh-ledgerExport",
        disabled: historyPhase !== "ready" || historyDays.length === 0,
        title: "导出当前日期范围的每日汇总 CSV",
        onClick: exportHistory
      }, "导出历史"),
      React9.createElement(
        "span",
        {
          className: "dim-jh-ledgerPerf",
          style: { marginLeft: "auto" },
          title: history?.totals ? tokenSummaryTooltip(history.totals) : void 0
        },
        history !== null && history.totals !== void 0 ? "总处理 " + formatTokenCount2(history.totals.totalTokens) + " · " + (history.totals.requests ?? 0) + " 次" : ""
      )
    );
    const body = invalidHistoryRange ? React9.createElement("div", { className: "dim-jh-empty", key: "histRangeError", role: "alert" }, "起始日期不能晚于结束日期。") : historyPhase === "loading" ? React9.createElement("div", { className: "dim-jh-empty", key: "histLoading" }, "正在读取历史用量…") : historyPhase === "error" ? React9.createElement("div", { className: "dim-jh-empty", key: "histError" }, "历史用量读取失败（不影响明细）。") : historyDays.length === 0 ? React9.createElement(
      "div",
      { className: "dim-jh-empty", key: "histEmpty" },
      "还没有历史用量。请求完成后会立即按 UTC+8 日期累计，历史最多保留 90 天。"
    ) : React9.createElement(
      React9.Fragment,
      { key: "histBody" },
      // GitHub 风格用量格：固定四行，按日期顺序排列，点击可展开当日详情。
      React9.createElement(
        "div",
        { className: "dim-jh-ledgerHeatmapWrap" },
        React9.createElement(
          "div",
          { className: "dim-jh-ledgerHeatmap", role: "group", "aria-label": "每日 Token 用量热力图" },
          heatmapCells.map((cell) => React9.createElement("button", {
            key: cell.day,
            className: "dim-jh-ledgerHeatmapCell",
            type: "button",
            "data-level": String(cell.level),
            "data-today": cell.isToday ? "true" : "false",
            "data-active": expandedDay === cell.day ? "true" : "false",
            title: `${cell.day}
总处理 ${formatTokenCount2(cell.tokens)}
请求 ${cell.requests} 次
${tokenSummaryTooltip(historyDays.find((day) => day.day === cell.day)?.totals)}
点击展开当日明细`,
            "aria-label": `${cell.day}，总处理 ${formatTokenCount2(cell.tokens)}，${cell.requests} 次请求。点击展开`,
            onMouseEnter: () => setHoveredDay(cell.day),
            onMouseLeave: () => setHoveredDay(null),
            onFocus: () => setHoveredDay(cell.day),
            onBlur: () => setHoveredDay(null),
            onClick: () => setExpandedDay((prev) => prev === cell.day ? null : cell.day)
          }))
        )
      ),
      selectedHistoryDay ? React9.createElement(
        "div",
        { className: "dim-jh-ledgerDayPeek" },
        React9.createElement("strong", null, selectedHistoryDay.day),
        React9.createElement("span", null, "总处理 " + formatTokenCount2(selectedHistoryDay.totals?.totalTokens)),
        React9.createElement("span", null, (selectedHistoryDay.totals?.requests ?? 0) + " 次请求"),
        React9.createElement("span", { title: tokenSummaryTooltip(selectedHistoryDay.totals) }, "悬停查看 Token 拆分"),
        React9.createElement("button", {
          className: "dim-jh-btn dim-jh-ledgerDeleteQuick",
          onClick: () => setExpandedDay(selectedHistoryDay.day),
          title: "展开当日详情与删除入口"
        }, "查看 / 删除")
      ) : React9.createElement(
        "div",
        { className: "dim-jh-ledgerChartHint" },
        "悬停查看当日用量，点击日期展开详情"
      ),
      ...expandedDay !== null ? historyDays.filter((d) => d?.day === expandedDay).map((dayRow) => renderDayTree(dayRow)) : []
    );
    return React9.createElement(
      "div",
      { className: "dim-jh-ledgerSection", key: "history" },
      React9.createElement(
        "div",
        { className: "dim-jh-ledgerSectionTitle" },
        historyTitle(historyRange)
      ),
      rangeRow,
      body
    );
  };
  const renderDayTree = (dayRow) => React9.createElement(
    "div",
    { key: "day-" + dayRow.day, className: "dim-jh-ledgerCard" },
    React9.createElement(
      "div",
      { className: "dim-jh-ledgerCardHead" },
      React9.createElement("strong", null, dayRow.day + " · " + (dayRow.totals?.requests ?? 0) + " 次请求"),
      perfCell(dayRow.totals),
      React9.createElement(
        "span",
        { className: "dim-jh-ledgerCardSum", title: tokenSummaryTooltip(dayRow.totals) },
        tokenSummaryText(dayRow.totals)
      ),
      React9.createElement("button", {
        className: "dim-jh-btn",
        "data-kind": "danger",
        disabled: deletingHistoryDay === dayRow.day,
        title: "只删除此日期的历史累计",
        onClick: () => {
          void deleteHistoryDay(dayRow.day);
        }
      }, deletingHistoryDay === dayRow.day ? "删除中…" : "删除此日")
    ),
    historyDeleteError ? React9.createElement("div", { className: "dim-jh-empty", role: "alert" }, historyDeleteError) : null,
    dayRow.channels.map((channelRow) => React9.createElement(
      "div",
      { key: channelRow.channel, className: "dim-jh-ledgerProvider" },
      React9.createElement(
        "div",
        { className: "dim-jh-ledgerProviderHead" },
        React9.createElement("span", { className: "dim-jh-ledgerProviderName" }, channelLabel(channelRow.channel)),
        perfCell(channelRow.totals),
        React9.createElement(
          "span",
          { className: "dim-jh-ledgerProviderSum", title: tokenSummaryTooltip(channelRow.totals) },
          tokenSummaryText(channelRow.totals)
        )
      ),
      // ⚠️⚠️ provider 行**必须**用 `dim-jh-ledgerProvider`：这里原先写的是
      //    `dim-jh-ledgerAccount`，于是 `buddy` / `qodercn` 这些**供应商**被套上了
      //    账号行的色块样式，界面上看起来「provider 变成了账号」（用户 2026-11-11 报障）。
      //    实时汇总卡那边一直是对的，只有历史日树写错了 —— 两处各写一份类名正是
      //    这次分叉的来源，改样式时**两边一起核对**。
      channelRow.providers.map((providerRow) => React9.createElement(
        "div",
        {
          key: providerRow.provider,
          className: "dim-jh-ledgerProvider"
        },
        React9.createElement(
          "div",
          { className: "dim-jh-ledgerProviderHead" },
          React9.createElement("span", { className: "dim-jh-ledgerProviderName" }, providerRow.provider),
          perfCell(providerRow.totals),
          React9.createElement(
            "span",
            { className: "dim-jh-ledgerProviderSum", title: tokenSummaryTooltip(providerRow.totals) },
            tokenSummaryText(providerRow.totals)
          )
        ),
        // ⚠️ 与实时汇总卡**同一条判据**：账号层一律渲染（单账号也分层），0 个账号
        //    给空数组。历史日树原先还是「>1 才分层」，与改后的实时卡分叉 —— 同一天
        //    的数据在两处显示不同的层级，用户会以为其中一份算错了。
        // ⚠️ 也**不再**按账号数缩进/挂 `data-single`：样式统一，层级靠账号行色块表达
        //    （用户 2026-11-11 决策「单账号与多账号完全一样」）。历史树原先那条
        //    内联 `padding` 会把同一套色块挤歪，故一并删掉。
        // ⚠️⚠️ 账号行**必须复用 `renderAccountRow`**，不许在这里再写一份：
        //    单模型合并（账号 → 模型）的判据只有一处实现才可能两处同时正确。
        //    历史日树曾经因为「各写一份」漏掉过 `>1 → >0` 与 provider 类名两次修正。
        (providerRow.accounts ?? []).length > 0 ? (providerRow.accounts ?? []).map((accountRow) => renderAccountRow(accountRow, "")) : []
      ))
    ))
  );
  if (chrome === "pane") {
    return React9.createElement(
      "div",
      { className: "dim-jh-ledgerPane", "data-chrome": "pane" },
      React9.createElement(
        "div",
        { className: "dim-jh-modalHead" },
        React9.createElement(
          "div",
          { className: "dim-jh-modalTitle" },
          React9.createElement("strong", null, "Token 用量"),
          React9.createElement("span", { className: "dim-jh-modalSubtitle" }, ledgerSubtitle())
        ),
        React9.createElement(
          "div",
          { className: "dim-jh-modelPanelActions" },
          React9.createElement("button", {
            className: "dim-jh-btn",
            disabled: phase === "loading",
            title: "重新读取本机 Token 账本。",
            onClick: () => void load()
          }, phase === "loading" ? "读取中…" : "刷新")
        )
      ),
      React9.createElement(
        "p",
        {
          className: "dim-jh-modalHint",
          title: "总处理量 = 输入 + 输出；缓存写入不重复计入。输出速率的均值对离群样本敏感；P50/P90 是完整分布估算。速率要求解码时长至少 100ms。明细最多保留最近 500 笔，重启清空；按日累计写入 token-ledger.json。"
        },
        "按渠道、供应商、账号和模型统计用量。悬停数字查看 Token 拆分与性能口径；逐笔明细重启后清空，按日历史会保留。"
      ),
      React9.createElement(
        "div",
        { className: "dim-jh-ledgerPaneBody" },
        renderHistory(),
        renderSummary(),
        renderEntries()
      )
    );
  }
  return React9.createElement(
    "div",
    {
      className: "dim-jh-modalOverlay",
      onClick: (event) => {
        if (event.target === event.currentTarget) onClose();
      }
    },
    React9.createElement(
      "div",
      {
        role: "dialog",
        "aria-modal": "true",
        "aria-label": "Token 用量",
        className: "dim-jh-modal dim-jh-modal--ledger"
      },
      React9.createElement(
        "div",
        { className: "dim-jh-modalHead" },
        React9.createElement(
          "div",
          { className: "dim-jh-modalTitle" },
          React9.createElement("strong", null, "Token 用量"),
          React9.createElement("span", { className: "dim-jh-modalSubtitle" }, ledgerSubtitle())
        ),
        React9.createElement(
          "div",
          { className: "dim-jh-modelPanelActions" },
          React9.createElement("button", {
            className: "dim-jh-btn",
            disabled: phase === "loading",
            title: "重新读取本机 Token 账本。",
            onClick: () => void load()
          }, phase === "loading" ? "读取中…" : "刷新"),
          React9.createElement("button", {
            className: "dim-jh-btn",
            "data-kind": "primary",
            onClick: onClose
          }, "完成")
        )
      ),
      React9.createElement(
        "p",
        {
          className: "dim-jh-modalHint",
          title: "总处理量 = 输入 + 输出；缓存写入不重复计入。输出速率的均值对离群样本敏感；P50/P90 是完整分布估算。速率要求解码时长至少 100ms。明细最多保留最近 500 笔，重启清空；按日累计写入 token-ledger.json。"
        },
        "按渠道、供应商、账号和模型统计用量。悬停数字查看 Token 拆分与性能口径；逐笔明细重启后清空，按日历史会保留。"
      ),
      React9.createElement(
        "div",
        { className: "dim-jh-modalBody" },
        renderOrigins(),
        renderHistory(),
        renderSummary(),
        renderEntries()
      )
    )
  );
}
function ZhishuFrame({ rpcCall, onLegacy }) {
  const [src, setSrc] = React9.useState("");
  const [err, setErr] = React9.useState("");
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
      if (!data || data.type !== "fjy-open-url" || typeof data.url !== "string" || data.url === "") return;
      try { window.open(data.url, "_blank", "noopener"); } catch { /* 宿主不允许就交给用户复制 */ }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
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
var __tokenLedgerPanelForTest = TokenLedgerPanel;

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
  const [activeProvider, setActiveProvider] = React10.useState(null);
  const isAggregate = provider === AGGREGATE_PROVIDER_ID;
  React10.useEffect(() => {
    if (!isAggregate || typeof readActiveProvider !== "function") return void 0;
    let alive = true;
    let timer = null;
    const refresh = () => {
      Promise.resolve().then(() => readActiveProvider(modelId)).then((value) => {
        if (!alive) return;
        setActiveProvider(value?.provider ?? null);
      }).catch(() => {
        if (alive) setActiveProvider(null);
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
    return React10.createElement("span", {
      className: "dim-jh-badgePending",
      role: "status",
      title: "聚合（跨渠道）：尚未发出过请求，还不知道会走哪个渠道。发送一条消息后这里会显示实际使用的渠道与积分。"
    }, [
      React10.createElement("span", { key: "dot", className: "dim-jh-badgeDot", "data-tone": "muted" }),
      React10.createElement("span", { key: "text" }, "聚合 · 待首次请求")
    ]);
  }
  if (typeof provider !== "string" || provider.length === 0) return null;
  // `modelId` 交给胶囊显示「渠道 · 当前模型」（v4 面板头部）：目录快照里的
  // `current.model` 就是当前选中的模型 id；拿不到时面板只显示渠道名。
  const modelIdOfState = state?.current?.model;
  if (provider === AUTO_PROVIDER_ID) {
    return React10.createElement(UsageBadgeActive, { ...props, provider, modelId: modelIdOfState });
  }
  if (!supportsCreditBalance(provider)) return null;
  return React10.createElement(UsageBadgeActive, { ...props, provider, modelId: modelIdOfState });
}
function UsageBadgeActive(props) {
  const { provider, providerLabel: providerLabel2, readBadge, writePreference, setAutoCheckin, dismissAutoCheckin, claimCredits } = props;
  const { sessionId, readRotation, writeRotation } = props;
  // 胶囊 v4 新增：当前模型 id（面板头部「渠道 · 模型」）与全池读数（面板展开才拉）。
  const { modelId, readPool } = props;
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
  const [claiming, setClaiming] = React10.useState(null);
  const [claimProgress, setClaimProgress] = React10.useState(null);
  const [claimNotice, setClaimNotice] = React10.useState(null);
  const [creditsExpanded, setCreditsExpanded] = React10.useState(false);
  // ── v4 胶囊：全池读数（展开面板才拉；缓存优先，点「刷新」才真拉）──
  const [pool, setPool] = React10.useState(null);
  const [poolBusy, setPoolBusy] = React10.useState(false);
  const [poolError, setPoolError] = React10.useState("");
  const [poolNotice, setPoolNotice] = React10.useState("");
  const root = React10.useRef(null);
  const popRef = React10.useRef(null);
  const read = React10.useRef(() => {
  });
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
    const timer = setInterval(() => {
      void load({ poll: true });
    }, BADGE_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load({ poll: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      read.current = () => {
      };
      clearInterval(timer);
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
        const next = await readPool({ force: true });
        if (Array.isArray(next?.channels)) setPool(next);
        const refreshed = Array.isArray(next?.refreshed) ? next.refreshed.length : 0;
        const timedOut = Array.isArray(next?.timedOut) ? next.timedOut.length : 0;
        setPoolNotice(timedOut > 0 ? `已真拉 ${refreshed} 个，${timedOut} 个超预算仍是缓存值` : `已真拉 ${refreshed} 个渠道`);
      } catch (error) {
        setPoolError(describeBadgeError(error, "刷新全池失败"));
      } finally {
        setPoolBusy(false);
      }
    }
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
  const value = snapshot?.value;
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
  const onToggleAutoCheckin = async () => {
    if (auto === void 0) return;
    const next = auto.enabled !== true;
    setAutoError("");
    try {
      await setAutoCheckin(next);
      read.current();
      if (next) setTimeout(() => read.current(), 12e3);
    } catch (error) {
      setAutoError(describeBadgeError(error, "自动签到开关保存失败"));
    }
  };
  const onDismissAuto = async () => {
    setAutoError("");
    try {
      await dismissAutoCheckin();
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
  // ── 折叠态（v4）：状态色点 + 该渠道余额 + 单位标，高 22px，只占 40–52px ──
  const capTone = failed && snapshot === null ? "off" : capToneOf(view.tone);
  const capBalance = capsuleBalanceOf(view);
  const capLoading = snapshot === null && !failed;
  const capText = capLoading ? "…" : fmtCap(capBalance.value, capBalance.unit);
  const capUnit = capLoading || capBalance.value === null ? "" : capUnitTag(capBalance.unit);
  const capTitle = [view.text, view.incompleteNote, view.failureReason].filter((part) => part !== "").join("\n");
  const capAria = `${label} 余额：${capText}${capUnit === "" ? "" : capUnit}${view.incompleteNote === "" ? "" : `（${view.incompleteNote}）`}`;
  const pill = React10.createElement("button", {
    key: "btn",
    type: "button",
    className: "dim-jh-cap",
    "data-tone": capTone,
    "aria-expanded": open,
    "aria-label": capAria,
    title: capTitle,
    onClick: () => setOpen((was) => !was)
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
    open ? renderPopover() : null
  ]);
  /**
   * v4 展开面板：头部 → 全池 → 当前渠道 → 账号明细 → 其他渠道 → 刷新 / 签到。
   *
   * ⚠️ 顺序照 v4 §3（先看全池总量，再看当前渠道，最后才是其他渠道），
   * 账号明细是用户 2026-11-22 明确要求保留的（订阅窗口被明确去掉）。
   */
  function renderPopover() {
    const stamp = snapshot === null ? "" : formatUpdatedAt(snapshot.at);
    const rows = Array.isArray(pool?.channels) ? pool.channels : [];
    const currentRow = rows.find((row) => row.id === provider);
    const children = [
      React10.createElement("div", { key: "head", className: "dim-jh-capHead" }, [
        React10.createElement("span", { key: "dot", className: "dim-jh-capDot" }),
        React10.createElement("div", { key: "main", className: "dim-jh-capHeadMain" }, [
          React10.createElement("b", { key: "t", className: "dim-jh-capTitle" },
            `${label}${typeof modelId === "string" && modelId !== "" ? ` · ${modelId}` : ""}`),
          React10.createElement("small", { key: "s", className: "dim-jh-capSub" },
            snapshot === null
              ? "读取中…"
              : `${stamp === "" ? "已读取" : stamp}${value?.cached === true ? " · 缓存" : ""}`)
        ]),
        capTone === "high" ? React10.createElement("span", { key: "tag", className: "dim-jh-capTag" }, "快用完") : null,
        // 自动签到开关（用户 2026-11-22 要求放上）：沿用徽标那套状态机，
        // 只换成深色卡片下的配色。auto 未读到时禁用，避免误点。
        React10.createElement("button", {
          key: "auto",
          type: "button",
          className: "dim-jh-capAuto",
          "data-state": autoState,
          "data-running": auto?.running === true,
          "aria-pressed": auto?.enabled === true,
          title: autoTitle,
          "aria-label": autoTitle,
          disabled: auto === void 0,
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
     * 尺寸变量（宽度/列表高/分区高）统一走 CSS 自定义属性 + 宽度内联。
     * `--capv-sec-h` 管「账号明细 / 签到结果」那两个可滚动小格子，
     * 让它们固定高度**内部滚动**，而不是每多一条记录就把面板撑高一格。
     */
    const sizeStyle = {
      width: `min(${capSize.width}px, ${capSize.maxvw}vw)`,
      maxWidth: `min(${capSize.width}px, ${capSize.maxvw}vw)`,
      // 上限也走行内：窄屏旧样式里那条「接近整屏」的 max-height 是行内的，
      // 只改 CSS 压不住它（这正是「一展开吞半块屏」的直因）。
      maxHeight: "min(56vh, 460px)",
      "--capv-body-h": `${capSize.bodyH}px`,
      "--capv-sec-h": `${Math.round(capSize.bodyH * 0.92)}px`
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
function JetHubRoot({ rpcCall }) {
  // 主面板 = 账号中枢整页。旧界面（JetHubPage / JetHubPageForMain）代码保留在
  // 本文件里作回滚备份，但**不再有任何入口**（用户 2026-11-20 要求）。
  return React12.createElement(
    "div",
    { style: { position: "fixed", inset: 0, zIndex: 30, background: "#0a0f1c" } },
    React12.createElement(JetHubPageForFrame, { rpcCall })
  );
}
function JetHubMainPanel({ rpcCall }) {
  if (typeof rpcCall !== "function") return null;
  return React12.createElement(JetHubRoot, { rpcCall });
}
function registerJetHubPanelEntries(ctx, rpcCall) {
  ctx.slots.inject("main", () => ctx.slots.register({
    name: "main",
    key: JET_HUB_PANEL_KEY,
    inject: () => ({ rpcCall })
  }, JetHubMainPanel));
  let layout;
  ctx.inject(["layout"], (scoped) => {
    layout = scoped.layout;
    return () => {
      layout = void 0;
    };
  });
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
          inject: () => ({ rpcCall })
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

// plugin-src/client/ledger-tab.js
var React13 = __toESM(require("react"), 1);
var LEDGER_TAB_ID = "dsh-providers-fjy/ledger";
var LEDGER_TAB_KIND = "jet-hub-ledger";
var LEDGER_TAB_ORDER = 40;
var GUIDE_TITLE = "JY First! Token 用量";
var GUIDE_DESCRIPTION = "按渠道 / 供应商 / 账号 / 模型统计本机 token 消耗";
var TAB_TITLE = "Token 用量";
var LedgerTabBody = withErrorBoundary(
  function LedgerTabBody2({ rpcCall }) {
    if (typeof rpcCall !== "function") return null;
    return React13.createElement(__tokenLedgerPanelForTest, { rpcCall, chrome: "pane" });
  },
  { label: "Token 用量侧栏页" }
);
function registerJetHubLedgerTab(ctx, rpcCall) {
  if (ctx === null || typeof ctx !== "object" || typeof ctx.inject !== "function") return void 0;
  return ctx.inject(["sidebarRightTabs"], (scoped) => {
    const registry = scoped?.sidebarRightTabs;
    if (registry === void 0 || registry === null || typeof registry.register !== "function") return;
    const stops = [];
    stops.push(registry.register({
      id: LEDGER_TAB_ID,
      kind: LEDGER_TAB_KIND,
      /**
       * `extension` 而非 `builtin`：本插件是第三方，`builtin` 是宿主自带类型的带宽。
       * 同带宽的两个类型撞 `kind` 时会直接抛错，`extension` 才是正常入口。
       */
      priority: "extension",
      /**
       * 切走再切回**不重新挂载** —— 账本读取是异步的（`usage.tokenLedger` +
       * `usage.tokenLedgerHistory` 两发），不保活会让每次切标签都白拉一遍，
       * 用户还会看到一瞬「正在读取 Token 用量…」。
       */
      keepMounted: true,
      title: () => TAB_TITLE,
      guide: [{
        id: "open",
        order: LEDGER_TAB_ORDER,
        title: () => GUIDE_TITLE,
        description: () => GUIDE_DESCRIPTION
      }]
    }));
    stops.push(ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register({
      name: "sidebar.right.pane.tab",
      // ⚠️ 必须是 `definition.id`（`LEDGER_TAB_ID`），不是 `kind` —— 见文件头第 2 条。
      key: LEDGER_TAB_ID,
      inject: () => ({ rpcCall })
    }, LedgerTabBody)));
    return () => {
      for (const stop of stops.reverse()) {
        if (typeof stop === "function") stop();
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
    )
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
  registerJetHubLedgerTab(ctx, rpcCall);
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
