// 渠道卡「模型管理」抽屉的三个交互缺陷（2026-12-11 用户报障）。
// 运行：node tools/verify/model-mgr-bulk.mjs
//
// 用户原话：
//   「你在那个渠道卡那里那个模型，然后你关闭模型的时候。它关一个它就跳到那个已关闭
//     那里，不应该跳的，关闭它就弹个提示出来就行了…可能要进行连贯地关闭，这样子一直跳，
//     要切换很麻烦。」
//   「下面那个一键关闭和一键开启，那个一键关闭不应该只放在那个已开启那里吗？
//     然后一键开启不是应该放在已关闭那里吗？而且好像点了没用啊，点了它显示说
//     已关闭多少多少个模型，但实际上好像没关。」
//
// 三条各自的根因：
//   ① `toggleModel` 收尾写 `mmTab = (c.off.indexOf(m)>=0) ? 'off' : 'on'` —— 跟着模型跳；
//   ② 两个批量按钮**永远并排**，不按当前 tab 取舍；
//   ③ `mmAllOff`/`mmAllOn` 只统计 `done`，**从不更新 `c.off`** ⇒ 重画时读到的还是旧值
//      ⇒ 列表不变 ⇒ 「显示关了、实际没关」。后端其实真的落库了（`pool.setModelDisabled`）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

/** 取一个 `window.NAME=function(...){ … };` 的函数体（到第一处行首 `};`）。 */
function fnBody(name) {
    const start = HTML.indexOf(`window.${name}=function`);
    assert.notEqual(start, -1, `找不到 window.${name}`);
    const end = HTML.indexOf('\n};', start);
    assert.notEqual(end, -1, `找不到 window.${name} 的结尾`);
    return HTML.slice(start, end + 3);
}
/** 去注释（本仓多次因「断言匹配到自己写的注释」假绿）。 */
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

// ---- ① 单条开关不许改 mmTab ----
{
    const body = strip(fnBody('toggleModel'));
    assert.doesNotMatch(body, /mmTab\s*=/, 'toggleModel 里不许改 mmTab —— 那正是「关一个就跳到已关闭」的成因');
    assert.match(body, /mmRefresh\(c\)/, '仍要重画列表');
    assert.match(body, /toast\(/, '仍要弹提示');
}

// ---- ② 两个批量按钮按 tab 二选一 ----
{
    const start = HTML.indexOf("h+='<div style=\"display:flex;gap:8px;margin-top:10px\">'");
    assert.notEqual(start, -1, '找不到一键按钮那一段');
    const block = strip(HTML.slice(start, start + 700));
    assert.match(block, /mmTab==='off'/, '一键按钮必须按当前 tab 取舍');
    assert.match(block, /mmAllOn\(\)/, '已关闭页要有「一键全部开启」');
    assert.match(block, /mmAllOff\(\)/, '已开启页要有「一键全部关闭」');
}

// ---- ③ 批量操作必须写回 c.off ----
for (const name of ['mmAllOff', 'mmAllOn']) {
    const body = strip(fnBody(name));
    assert.match(body, /c\.off\s*=/, `${name} 必须把结果写回 c.off —— 不写就「显示关了、实际没关」`);
    assert.doesNotMatch(body, /mmTab\s*=/, `${name} 不许跳 tab`);
    assert.match(body, /d && d\.ok===false/, `${name} 要把 {ok:false} 也算失败（不能只靠 catch）`);
}

// ---- ④ 反向控制：旧写法必须红 ----
{
    const OLD = "window.toggleModel=function(m){ var c=CH_MAP[mmCh]; if(!c) return; mmTab = (c.off.indexOf(m)>=0) ? 'off' : 'on'; mmRefresh(c); };";
    assert.match(OLD, /mmTab\s*=/, '反向控制样本应含旧写法');
    const OLDBULK = "function maybe(){ mmTab='off'; mmRefresh(c); toast('一键关闭完成：'+done+' 关'); }";
    assert.doesNotMatch(OLDBULK, /c\.off\s*=/, '反向控制样本应缺 c.off 写回');
}

console.log('PASS 模型管理：单条开关不跳 tab / 批量按钮按 tab 显示 / 批量结果写回列表');
