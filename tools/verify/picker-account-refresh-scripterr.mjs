// 用户 2026-12-14 的三条要求（本闸门覆盖第 1、2、3 件；诊断面板那条在
// `diag-cooldown-reset-order.mjs` 里验）。
//
// ## ① 选择模型时不要列「没有账号」的渠道
//   > 「我在添加链路的时候，能不能在选择模型那里，不要把我没有账号的渠道放上去。
//   >   现在它选择模型那里，它的那个渠道都是我未冻结的。」
//   原判据只有 `frozen` ⇒ 没冻结但没账号的渠道照样进选择器，选中后一发消息就被跳过。
//
// ## ② 渠道卡上「停用此渠道」关掉后，链路那边要跟着变灰/划线，并且**当场刷新**
//   > 「我把那个按钮关了之后，它能不能就在那个路由链路、选模型那里，把那几个模型…
//   >   变成灰色，或者说划一条横线…而且你要注意点，要让它关了之后就刷新一遍，
//   >   不然你关了它可能没刷新，它还不显示在那里。」
//   原来只 `refreshAll(true)`（重拉 `/channels`）—— 打开着的选择器不会重新过滤，
//   链路面板也不会重画。
//
// ## ③ 自检里的「脚本错误」红字粘住不走
//   > 「实际上用一点事没有…我去里面把那个保存并检测程序跑过一遍之后，它又显示正常了。」
//   ⇒ 全局兜底点亮后没人负责熄灭；而且它把 `apiDot`（接口健康）染成红 = 谎报。
//   要求：只提醒、不改健康判据、会自己退场、`setBar` 一写就立刻让位。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

/** 剥掉注释再匹配：否则「注释里写了这个词」也算通过（本仓库踩过 6 次）。 */
const stripComments = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

const code = stripComments(html);

// ── ① 选择器不列没账号的渠道 ────────────────────────────────────────────
{
    const pickModelAt = code.indexOf('window.pickModel=function(');
    assert.ok(pickModelAt > 0, '找不到 pickModel');
    const pickerFn = code.slice(pickModelAt, pickModelAt + 12000);
    assert.match(pickerFn, /hasAccount/, '选择器要按「有没有账号」过滤');
    assert.match(pickerFn, /window\.ACC\[c\.id\]\.length > 0|window\.ACC\[c\.id\]\.length === 0/,
        '判据必须读 `window.ACC`（账号表），不能自己猜渠道字段');
    /* 例外：当前这一步所属渠道必须留下，否则用户在这一步上选不动、还会以为渠道消失。 */
    assert.match(pickerFn, /!hasAccount && !isCurrent/, '当前步骤所属的渠道要留作例外');
    /* 不能被藏得无声无息：要写清还有几个渠道没配账号。 */
    assert.match(pickerFn, /noAccCount/, '要把「还有几个渠道没配账号」说出来');
    assert.match(pickerFn, /没配账号/, '文案要讲明原因');
}

// ── ①' 「加一步」自动挑模型时，同样跳过没账号的渠道 ──────────────────────
{
    const at = code.indexOf('function pickUnusedModel(');
    assert.ok(at > 0, '找不到 pickUnusedModel');
    const fn = code.slice(at, at + 2000);
    const hasSkip = /window\.ACC\[[^\]]+\]\.length === 0\) continue/.test(fn);
    assert.ok(hasSkip, '「加一步」自动挑模型时也要跳过没账号的渠道，否则自动塞一个注定被跳过的成员');
}

// ── ② 渠道卡开关关掉后：要重拉渠道 + 重画链路 + 就地重画选中的选择器 ──────
{
    const at = code.indexOf("body:{on:want}");
    assert.ok(at > 0, '找不到渠道卡开关的 PATCH');
    /* 从 PATCH 往后取足够一段，覆盖 .then 回调。 */
    const then = code.slice(at, at + 3000);
    assert.match(then, /refreshRoutesPicker/, '关掉后要重拉链路选择器数据');
    assert.match(then, /__rerenderRoutes/, '关掉后要重画链路面板（灰/划线就在那上面）');
    assert.match(then, /repaintModelPicker/, '选择器正开着时要就地重画，否则里面还列着刚停掉的渠道');
    /* 顺序：重画必须挂在 `refreshAll()` **完成之后**，否则重画时 `CHANNELS` 还是旧的 `on`。
       ⚠️ 这里查的是**接线**（`.then(after, after)`），不是文本先后 —— `after` 这个函数
       定义在调用之前，按行号查会得出相反结论（写这闸门时踩过一次）。 */
    assert.match(then, /refreshAll\(true\)\.then\(after, after\)/,
        '重画必须挂在 refreshAll 完成之后（否则重画读到的是旧的 on）；失败也要重画');
    assert.match(then, /\bfunction after\b|var after = function/, '要有统一的收尾回调 after');
}

// ── ②' 就地重画**不许**关抽屉（否则底下的链路面板会被一起收掉）────────────
{
    const at = code.indexOf('window.repaintModelPicker = function(');
    assert.ok(at > 0, '找不到 repaintModelPicker');
    const fn = code.slice(at, at + 1400);
    assert.equal(/closeSheets\(/.test(fn), false, '就地重画不能调 closeSheets（会收掉链路抽屉）');
    assert.equal(/pickModel\(/.test(fn), false, '就地重画不能重开 pickModel（它第一步就 closeSheets）');
    assert.match(fn, /mpBuildBody/, '要复用同一套分组构建，避免两套判据漂移');
}

// ── ③ 脚本错误：不改健康判据、会自己退场、setBar 一写就让位 ───────────────
{
    const at = code.indexOf('function show(msg){');
    assert.ok(at > 0, '找不到脚本错误的 show()');
    const fn = code.slice(at, at + 1800);
    /* ⚠️ 核心：不许再把 apiDot 染成 bad —— 那一格是「接口连不连得上」。 */
    assert.equal(/className\s*=\s*'bad'/.test(fn), false,
        '脚本错误不能把 apiDot 染成 bad（那等于谎报「接口连不上」）');
    assert.match(fn, /apiErrBadge/, '错误要用独立角标提示');
    assert.match(fn, /不影响使用/, '文案要说清「不影响使用」，否则用户以为插件坏了');
    assert.match(fn, /setTimeout/, '要会自己退场');
    /* 还原：退场后状态条要回到最后一次 `setBar` 写的真实状态。 */
    assert.match(code, /window\.__noteHealthyBar = function\(/, '要提供 setBar 的通知入口');
    assert.match(code, /window\.__noteHealthyBar\(state, txt, go\)/, 'setBar 必须每次都通知（否则红字还是要等下次重拉才没）');
    /* 不是错的拒绝：主动中止不算异常。 */
    assert.match(code, /AbortError/, '主动中止的请求不该被当成脚本错误');
}

// ── ③' 反例自检：旧的写法必须被判红 ────────────────────────────────────
{
    /* 用一段「旧实现」喂给同一判据，确认上面那条不是永远为真。 */
    const legacy = "function show(msg){ var d=document.getElementById('apiDot'); if(d) d.className='bad'; }";
    assert.match(legacy, /className\s*=\s*'bad'/, '判据本身要能识别旧写法');
}

console.log('✓ 选择器只列有账号的渠道 + 停用后即时刷新 + 脚本错误自愈');
