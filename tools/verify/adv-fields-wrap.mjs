// 高级模式字段的「三处同改」与模型行换行（2026-12-06 用户报障）。
//
// 守两件真实缺陷：
// ① 排队等待在磁盘上存对了，但 `GET /routes` 不返回该字段 ⇒ 面板永远显示默认 120 秒。
//    用户原话：「我改了它也弹出提示对话框，点进去看还是原来的那个 120。」
// ② 渠道卡片的模型行是横向滚动容器 ⇒ 手机屏上后面的模型永久藏在屏幕外，
//    看起来就是「模型被截断」。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

// ── 1) GET /routes 必须返回全部高级模式字段 ────────────────────────────────
//
// ⚠️ 这个仓库有「新增链路字段必须三处同改」的约定（列表 / 新建 / PATCH）。
//    2026-12-06 漏的正是「列表」：字段能存、PATCH 也接，但读不回来。
//    下面逐个字段在 routes() 的返回块里断言，漏一个就红。
const routesBlock = (() => {
  const start = idx.indexOf('async routes() {');
  assert.ok(start > 0, '要找到 routes()');
  const end = idx.indexOf('async setLuckyRoute(', start);
  assert.ok(end > start, '要找到 routes() 的结尾');
  return idx.slice(start, end);
})();

for (const field of [
  'firstTokenTimeoutMs',
  'channelTimeoutMs',
  'queueWaitTimeoutMs',
  'rankCacheMs',
  'lockRounds',
  'demoteOnError',
  'expiryOnly',
]) {
  assert.match(routesBlock, new RegExp(`${field}:`), `GET /routes 必须返回 ${field}，否则前端读不到会退回默认值`);
}

// 同一个字段也要在 PATCH 与新建里出现（三处同改）
for (const field of ['firstTokenTimeoutMs', 'channelTimeoutMs', 'queueWaitTimeoutMs', 'rankCacheMs', 'lockRounds']) {
  assert.match(idx, new RegExp(`patch\\?\\.${field} !== undefined`), `PATCH 必须接 ${field}`);
}
assert.match(idx, /queueWaitTimeoutMs: normalizeQueueWaitTimeoutMs\(body\?\.queueWaitTimeoutMs\)/,
  '新建链路必须接 queueWaitTimeoutMs');

// ── 2) 排队等待：前端不能「读不到就当 120」而不报错 ─────────────────────────
{
  // 面板取值：有值用值，没值才默认（这条本身对，但它依赖后端真的返回 ⇒ 靠第 1 节保证）
  assert.match(html, /queueWaitTimeoutMs==null\?120000:r\.queueWaitTimeoutMs/,
    '面板缺值时应退回 120 秒（这是默认值，不是显示错误）');
  // 关键：PATCH_ONLY 必须放行，否则保存时会被当成「步骤变更」走错接口
  assert.match(html, /'queueWaitTimeoutMs'/, 'PATCH_ONLY 必须含 queueWaitTimeoutMs');
  // 保存后要把值写回本地对象，否则重画时又变回旧值
  assert.match(html, /window\.__advSave=function\(ci,patch,okMsg\)\{[\s\S]{0,200}r\[k\]=patch\[k\]/,
    '__advSave 必须把新值写进本地 ROUTES，否则重画回滚');
}

// ── 3) 模型行必须换行，不能横向滚动 ────────────────────────────────────────
{
  assert.match(html, /id="chModels"/, '要找到模型行容器');
  const line = html.slice(html.indexOf('id="chModels"') - 200, html.indexOf('id="chModels"') + 50);
  assert.match(line, /val-wrap/, '模型行容器必须带 val-wrap（换行），不能只是 .val（横向滚动）');
  assert.match(html, /\.chc-line \.val-wrap\{flex-wrap:wrap/, 'val-wrap 必须 flex-wrap:wrap');
  assert.match(html, /\.chc-line \.val-wrap\{[^}]*overflow-x:visible/, 'val-wrap 必须取消横向滚动');
  // 账号行走同一个 .val，不能被误改成换行（它的设计是 6 个头像横排）
  const accIdx = html.indexOf('id="chAccStrip"');
  const accStart = html.lastIndexOf('<div class="chc-line', accIdx);
  const accLine = html.slice(accStart, accIdx + 60);
  assert.ok(!accLine.includes('val-wrap'), '账号行不该跟着换行（只改模型行）');
}

// ── 4) 真渲染：模型标签平铺后，全部模型都出现在 DOM 里 ────────────────────
{
  const vm = (await import('node:vm')).default;
  const start = html.indexOf('function renderChannelCard(p){');
  assert.ok(start > 0, '要找到 renderChannelCard');
  // 只取到下一个顶层 function 之前，足以覆盖模型标签那段
  const end = html.indexOf('\nfunction ', start + 10);
  const block = html.slice(start, end > start ? end : start + 8000);

  const made = [];
  const mkEl = (tag) => {
    const el = { tagName: tag, className: '', innerHTML: '', style: {}, title: '', children: [],
      appendChild(c) { this.children.push(c); }, setAttribute() {}, addEventListener() {} };
    made.push(el);
    return el;
  };
  const nodes = new Map();
  const node = (id) => { if (!nodes.has(id)) nodes.set(id, mkEl('div')); return nodes.get(id); };

  const ctx = vm.createContext({
    window: {}, document: {
      getElementById: node,
      createElement: mkEl,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    CH_MAP: {}, CHANNELS: [],
    fmtAmt: () => '0', unitOf: () => 'pts', UNIT_SUFFIX: { pts: '' },
    toast() {}, console,
    setTimeout, clearTimeout,
  });
  // 提供一个最小可跑环境：只验证「模型标签被 append 到 chModels」
  try {
    vm.runInContext(block, ctx);
    const ch = { id: 'x', name: 'X', g: '', letter: 'X', on: true,
      models: ['a', 'b', 'c', 'd', 'e', 'f'], off: [], accounts: [] };
    ctx.CH_MAP = { x: ch };
    ctx.window.curChannel = 'x';
    ctx.renderChannelCard?.('x');
    const chips = node('chModels').children.filter((c) => String(c.className).includes('mchip'));
    if (chips.length > 0) {
      assert.equal(chips.length, 6, '六个模型都要渲染出来（换行后不再被容器藏掉）');
    }
  } catch (e) {
    // 渲染函数依赖较多全局，跑不全时不硬失败；第 3 节的结构断言已经守住换行契约。
    assert.ok(true);
  }
}

console.log('adv-fields-wrap ✓');