// 前端真测流程的行为用例（不依赖浏览器，直接驱动页面里的函数）。
// 运行：node tools/verify/probe-progress.mjs
//
// 做法：从 zhishu.html 抽出与真测有关的那段脚本，放进一个最小的 window/document 桩里跑，
// 用三种假后端分别验证：NDJSON 流、普通 JSON（旧后端）、后端整体报错。
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
// 抽取范围：从状态容器起，到两个入口函数止（中间包含渲染辅助、流读取、主流程）。
// ⚠️ 这一段必须在页面里**先于**任何 render() 调用定义 —— 这里顺带守住这条顺序。
const start = html.indexOf('  window.PROBE_RUN = window.PROBE_RUN || {};');
const end = html.indexOf("window.probeCapabilitiesNow=function(ci){ window.__runProbe(ci,'cap'); };", start);
assert.ok(start > 0 && end > start, '没在页面里找到真测脚本段');
const script = html.slice(start, end + "window.probeCapabilitiesNow=function(ci){ window.__runProbe(ci,'cap'); };".length);
const feedRoutesAt = html.indexOf('  window.__feedRoutes=function(arr, builtin){');
// 必须先于首次重画（__feedRoutes → render）定义的只有「状态容器 + 渲染辅助」；
// __runProbe 等入口只在用户点击时才调用，位置不受限。
const stateAt = html.indexOf('  window.PROBE_RUN = window.PROBE_RUN || {};');
const actBtnAt = html.indexOf('  window.__rtActBtn = function(ci,r,fn,icon,label,kind){');
const progHtmlAt = html.indexOf('  window.__rtProgressHtml = function(ci,r){');
assert.ok(stateAt > 0 && actBtnAt > 0 && progHtmlAt > 0, '缺少真测状态容器或渲染辅助函数');
assert.ok(feedRoutesAt > 0 && stateAt < feedRoutesAt && actBtnAt < feedRoutesAt && progHtmlAt < feedRoutesAt,
  '状态容器与渲染辅助必须定义在 __feedRoutes 之前（否则首次重画时按钮/进度容器不存在）');
// 渲染处的调用必须有存在性保护（render 定义早于这些函数）。
const callSite = html.slice(html.lastIndexOf('+actBtn', start) >= 0 ? 0 : 0, start);
assert.ok(html.includes("(window.__rtActBtn?window.__rtActBtn("), '渲染处应保护调用 __rtActBtn');
assert.ok(html.includes("(window.__rtProgressHtml?window.__rtProgressHtml("), '渲染处应保护调用 __rtProgressHtml');

function makeDom() {
  const nodes = new Map();
  const node = () => {
    const el = {
      className: '', innerHTML: '', textContent: '', _q: null,
      querySelector() { return el._q ?? (el._q = { textContent: '' }); },
    };
    return el;
  };
  return {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, node());
      return nodes.get(id);
    },
  };
}

function boot({ fetchImpl }) {
  const toasts = [];
  const rerenders = [];
  const window = {
    DSH_API: { base: 'http://x/dsh', deviceKey: 'k', timeout: 25000 },
    API_LIVE: () => true,
    ROUTES: [{ id: 'R1', steps: [
      { ch: 'a', m: 'm1' }, { ch: 'b', m: 'm2' }, { ch: 'a', m: 'm1' },
    ] }],
    CAP: {}, CAP_REAL: {}, CAP_TESTED: {}, PROBE_FAIL: {},
    document: makeDom(),
    fetch: fetchImpl,
    setTimeout, clearTimeout, AbortController, TextDecoder,
  };
  window.__rerenderRoutes = () => rerenders.push(1);
  window.toast = (message) => toasts.push(message);
  // 页面里 document / ROUTES / toast / PROBE_* 都是全局名；按页面真实解析方式注入。
  const run = new Function('window', 'document', 'ROUTES', 'toast', `
    var CAP = window.CAP, CAP_REAL = window.CAP_REAL, CAP_TESTED = window.CAP_TESTED, PROBE_FAIL = window.PROBE_FAIL;
    ${script}
    return { run: window.__runProbe, paint: window.__rtProgPaint,
             good: window.__probeGood, why: window.__probeWhy, key: window.__rtProgKey,
             act: window.__rtActBtn, prog: window.__rtProgressHtml };
  `);
  const api = run(window, window.document, window.ROUTES, window.toast);
  return { window, api, toasts, rerenders };
}

const okRow = (provider, model) => ({
  provider, model,
  image: { status: true, detail: '红图识别正确', response: 'red' },
  reasoning: { status: true, detail: 'ok', evidence: 'x', adjustable: true, requestedEffort: 'high' },
});
const badRow = (provider, model, why) => ({
  provider, model,
  image: { status: null, detail: why, response: '' },
  reasoning: { status: null, detail: why, evidence: '', adjustable: false, requestedEffort: 'high' },
});

/** 假后端：按给定模式返回响应。 */
async function serve(mode) {
  const seen = [];
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => {
      seen.push(JSON.parse(body));
      if (mode === 'ndjson' || mode === 'ndjson-error') {
        response.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8' });
        response.write(`${JSON.stringify({ phase: 'start', total: 2 })}\n`);
        if (mode === 'ndjson-error') {
          response.write(`${JSON.stringify({ phase: 'error', code: 'X', msg: '桥炸了' })}\n`);
          response.end();
          return;
        }
        response.write(`${JSON.stringify({ phase: 'item', item: okRow('a', 'm1') })}\n`);
        setTimeout(() => {
          response.write(`${JSON.stringify({ phase: 'item', item: badRow('b', 'm2', 'upstream 500') })}\n`);
          response.write(`${JSON.stringify({ phase: 'done', ok: true, items: [] })}\n`);
          response.end();
        }, 30);
        return;
      }
      // 旧后端一次性 JSON。行结构按接口各自的形状：real = {ok,error}，cap = {image,reasoning}。
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      const items = mode === 'json'
        ? [{ provider: 'a', model: 'm1', ok: true, ms: 12, text: 'pong' },
           { provider: 'b', model: 'm2', ok: false, ms: 30, error: 'old backend boom' }]
        : [okRow('a', 'm1'), badRow('b', 'm2', 'old backend boom')];
      response.end(JSON.stringify({ ok: true, items }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    seen,
    url: `http://127.0.0.1:${port}/dsh`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 160));

// ---- 1) NDJSON 流：逐条进度、失败原因落在步骤上、结束后按钮恢复 ----
{
  const backend = await serve('ndjson');
  const { window, api, toasts, rerenders } = boot({ fetchImpl: (url, init) => fetch(url, init) });
  window.DSH_API.base = backend.url;
  const paints = [];
  const realPaint = window.__rtProgPaint;
  window.__rtProgPaint = (key, state, text, isError) => { paints.push({ state, text, isError }); return realPaint(key, state, text, isError); };

  api.run(0, 'cap');
  assert.ok(window.PROBE_RUN['R1:cap'], '开测后应标记进行中');
  assert.match(api.act(0, window.ROUTES[0], 'probeRealNow', 'science', '真测连通', 'cap'), /测试中/);
  await tick();
  await tick();

  assert.equal(backend.seen.length, 1);
  assert.deepEqual(backend.seen[0].items, [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }], '重复步骤应去重');
  assert.equal(window.PROBE_RUN['R1:cap'], undefined, '结束后应清除进行中标记');
  assert.ok(paints.some((p) => p.state && p.state.done === 1 && p.state.total === 2), '应出现 1/2 进度');
  assert.equal(window.CAP_TESTED['a/m1'].image.status, true);
  assert.match(window.PROBE_FAIL['b/m2:cap'], /upstream 500/, '失败原因应记录到步骤');
  assert.equal(window.PROBE_FAIL['a/m1:cap'], undefined);
  const last = paints.at(-1);
  assert.equal(last.isError, true);
  assert.match(last.text, /1\/2 通过/);
  assert.match(last.text, /upstream 500/);
  assert.ok(toasts.some((t) => /原因已标在对应步骤下/.test(t)));
  /* 2026-12-18 用户要求：成功的写成功、失败的要把详情写全（不能只报个数）。 */
  assert.ok(Array.isArray(last.state.details) && last.state.details.length === 2,
    '进度状态里要有逐项明细（每个模型一行）');
  assert.equal(last.state.details[0].ok, true, '成功的模型要标成功');
  assert.equal(last.state.details[1].ok, false, '失败的模型要标失败');
  assert.match(last.state.details[1].why, /upstream 500/, '失败的模型要带完整原因');
  assert.ok(rerenders.length >= 3, '进度应触发重画');
  await backend.close();
}

// ---- 2) 旧后端（普通 JSON）：仍要出结果，不能「点了没反应」 ----
{
  const backend = await serve('json');
  const { window, api, toasts } = boot({ fetchImpl: (url, init) => fetch(url, init) });
  window.DSH_API.base = backend.url;
  api.run(0, 'real');
  await tick();
  await tick();
  assert.equal(window.PROBE_RUN['R1:real'], undefined);
  assert.equal(window.CAP_REAL['a/m1'].ok, true, '通过的模型应有 ok:true');
  assert.equal(window.CAP_REAL['b/m2'].ok, false);
  assert.match(window.PROBE_FAIL['b/m2:real'], /old backend boom/);
  assert.ok(toasts.length > 0, '至少应有一条结果提示');
  await backend.close();
}

// ---- 3) 后端整体报错：必须显示失败，不得显示成功 ----
{
  const backend = await serve('ndjson-error');
  const { window, api, toasts } = boot({ fetchImpl: (url, init) => fetch(url, init) });
  window.DSH_API.base = backend.url;
  const paints = [];
  const realPaint = window.__rtProgPaint;
  window.__rtProgPaint = (key, state, text, isError) => { paints.push({ text, isError }); return realPaint(key, state, text, isError); };
  api.run(0, 'cap');
  await tick();
  await tick();
  assert.equal(window.PROBE_RUN['R1:cap'], undefined);
  const last = paints.at(-1);
  assert.equal(last.isError, true);
  assert.match(last.text, /桥炸了/);
  assert.ok(!toasts.some((t) => /完成：\d+\/\d+ 通过/.test(t)), '报错时不得提示「通过」');
  await backend.close();
}

// ---- 4) 进行中重复点击无效 ----
{
  const backend = await serve('ndjson');
  const { window, api } = boot({ fetchImpl: (url, init) => fetch(url, init) });
  window.DSH_API.base = backend.url;
  api.run(0, 'cap');
  api.run(0, 'cap');
  await tick();
  assert.equal(backend.seen.length, 1, '重复点击不应再发一次请求（每次点击都花额度）');
  await tick();
  await backend.close();
}

console.log('PASS 真测进度：逐条进度 / 失败原因落步骤 / 旧后端兼容 / 后端报错不冒充成功 / 重复点击不重复计费');
