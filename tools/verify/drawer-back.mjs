// 抽屉返回层级（用户 2026-12-18 报障）：
//   > 「点那个已添加过模型的那个渠道…点添加模型，然后在选择模型那里不选择模型，
//   >   而是直接点右上角的打叉，它会直接退回到总览页面，而不是路由链路那个界面。」
//   > 「点那个诊断也是情况一样，点诊断，再点打叉，就直接退回到总览页面。」
//
// 根因：`pickModel` / `openRouteDiag` 第一步都会 `closeSheets()` 把底下的
// `routeSheet` 一起关掉 ⇒ 关闭时 `document.querySelectorAll('.sheet.show')`
// 里只剩自己，关闭分支走 `closeSheets()` ⇒ 回到总览。
//
// 本闸门守：
//   ① pickModel 记下来源，closeModelPicker（打叉 / 遮罩 / 选完）回到 routeSheet；
//   ② openRouteDiag 记下来源，closeRouteDiag 回到 routeSheet；
//   ③ 诊断抽屉的打叉按钮走 closeRouteDiag，不是裸 closeSheets；
//   ④ 遮罩点击同样走返回，而不是 closeSheets。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const strip = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

// ① pickModel 记来源 + closeModelPicker 回 routeSheet
{
    const at = html.indexOf('window.pickModel=function(');
    assert.ok(at > 0, '找不到 pickModel');
    const fn = strip(html.slice(at, at + 800));
    assert.match(fn, /__sheetBack\s*=\s*\{\s*id:\s*'routeSheet'\s*\}/,
        'pickModel 必须记下来源是 routeSheet（否则关闭后无路可回）');
    const closeAt = html.indexOf('window.closeModelPicker=function(');
    assert.ok(closeAt > 0, '找不到 closeModelPicker');
    const closeFn = strip(html.slice(closeAt, closeAt + 1800));
    assert.match(closeFn, /__sheetBack/, 'closeModelPicker 必须读取记下的来源');
    assert.match(closeFn, /document\.getElementById\(backId\)\.classList\.add\('show'\)/,
        '关闭选择器后要把来源抽屉重新 show 出来');
    assert.match(closeFn, /__rerenderRoutes/, '回到 routeSheet 后要重画链路');
}

// ② 诊断记来源 + closeRouteDiag 回 routeSheet
{
    const at = html.indexOf('window.openRouteDiag = function(');
    assert.ok(at > 0, '找不到 openRouteDiag');
    const fn = strip(html.slice(at, at + 700));
    assert.match(fn, /__diagBack\s*=/, 'openRouteDiag 必须记下来源（链路）');
    const closeAt = html.indexOf('window.closeRouteDiag = function(');
    assert.ok(closeAt > 0, '必须有 closeRouteDiag');
    const closeFn = strip(html.slice(closeAt, closeAt + 900));
    assert.match(closeFn, /getElementById\('routeDiagSheet'\)/, 'closeRouteDiag 要找到诊断抽屉');
    assert.match(closeFn, /classList\.remove\('show'\)/, 'closeRouteDiag 要收起诊断抽屉');
    assert.match(closeFn, /getElementById\('routeSheet'\)/, 'closeRouteDiag 要找到链路抽屉');
    assert.match(closeFn, /classList\.add\('show'\)/, 'closeRouteDiag 要把链路抽屉重新打开');
    assert.match(closeFn, /clearInterval/, '关闭诊断时要停掉 5 秒轮询定时器');
}

// ③ 诊断抽屉打叉按钮走 closeRouteDiag
{
    const diagAt = html.indexOf('id="routeDiagSheet"');
    assert.ok(diagAt > 0, '找不到诊断抽屉');
    const block = html.slice(diagAt, diagAt + 500);
    assert.match(block, /onclick="window\.closeRouteDiag\(\)"/, '诊断打叉要回到链路，不是 closeSheets()');
    assert.equal(/onclick="closeSheets\(\)"/.test(block), false, '诊断抽屉头部不许直接 closeSheets');
}

// ④ 遮罩点击：选择器与诊断都要返回，不是 closeSheets
{
    const at = html.indexOf('window.maskTap=function(');
    assert.ok(at > 0, '找不到 maskTap');
    const fn = strip(html.slice(at, at + 900));
    assert.match(fn, /window\.closeModelPicker\(\)/, '遮罩关闭选择器要走返回链路');
    assert.match(fn, /window\.closeRouteDiag\(\)/, '遮罩关闭诊断要走返回链路');
}

console.log('drawer-back ✓ 选择器/诊断打叉与遮罩关闭都回到路由链路（不再退回总览）');
