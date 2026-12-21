// 渠道目录来源 + 强制重拉（2026-12-05）。
//
// 守用户报障：「同一个渠道、同一版本、同一网络，一台手机 45 个模型，另一台 22 个。」
// 真实机制：Buddy 系目录是**两个端点的并集**——企业端点和配置端点各下发一份；
// 企业端点失败时整段走另一条分支，只剩配置端点那份。而这一步原先**完全静默**，
// 界面上只看得到「模型怎么少了」，也没有任何重试入口。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { BuddyAdapter } from '../../lib/buddy-adapter.js';
import { WORKBUDDY } from '../../lib/product.js';

const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
const srv = readFileSync(new URL('../../lib/openai-gateway/server.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

// ── 1) catalogue 来源快照：四个字段必须各自为真，不许「不完整也说完整」────────
{
  const outcome = { scopedOk: true, configOk: true };
  const adapter = new BuddyAdapter({
    product: WORKBUDDY,
    fetchRemoteModels: async () => [],
    catalogComplete: () => true,
    catalogOutcome: () => outcome,
    resolveCredential: async () => undefined,
    accountPool: { getAvailableAccount: async () => null },
  });
  adapter.remoteModels = [{ id: 'a' }, { id: 'b' }];
  adapter.remoteComplete = true;
  const s = adapter.catalogSources();
  assert.equal(s.scopedOk, true);
  assert.equal(s.configOk, true);
  assert.equal(s.complete, true);
  assert.equal(s.models, 2);
  assert.equal(s.fallback, WORKBUDDY.fallbackModels.length, '兜底条数要如实报，便于判断「少的是远端还是本地」');

  // 企业端点失败（= 只剩配置端点那份，正是 45 → 22 的形态）
  const half = new BuddyAdapter({
    product: WORKBUDDY,
    fetchRemoteModels: async () => [],
    catalogComplete: () => false,
    catalogOutcome: () => ({ scopedOk: false, configOk: true }),
    resolveCredential: async () => undefined,
    accountPool: { getAvailableAccount: async () => null },
  });
  half.remoteModels = [{ id: 'a' }];
  half.remoteComplete = false;
  const h = half.catalogSources();
  assert.equal(h.scopedOk, false, '企业端点失败必须如实报 false');
  assert.equal(h.configOk, true);
  assert.equal(h.complete, false, '残缺目录必须报不完整');
  // 没接线时不能凭空说「成功」
  const bare = new BuddyAdapter({
    product: WORKBUDDY,
    fetchRemoteModels: async () => [],
    resolveCredential: async () => undefined,
    accountPool: { getAvailableAccount: async () => null },
  });
  assert.equal(bare.catalogSources().scopedOk, false, '没有 outcome 时不许默认成成功');
  assert.equal(bare.catalogSources().configOk, false);
}

// ── 2) 重拉被节流时必须说真话，不能装作拉过 ────────────────────────────────
{
  const adapter = new BuddyAdapter({
    product: WORKBUDDY,
    fetchRemoteModels: async () => [{ id: 'a' }],
    catalogComplete: () => true,
    catalogOutcome: () => ({ scopedOk: true, configOk: true }),
    resolveCredential: async () => undefined,
    accountPool: { getAvailableAccount: async () => null },
  });
  // 让闸门认为「刚试过」⇒ 应命中 10 秒节流
  adapter.catalogGate.lastAttemptAt = Date.now();
  const r = await adapter.refreshCatalog();
  assert.equal(r?.throttled, true, '节流时必须回 throttled');
  assert.ok(r.retryInMs > 0 && r.retryInMs <= 10_000, '要给出还有多久能再试');
  assert.notEqual(r.refreshed, true, '被节流就不能说 refreshed');
}

// ── 3) 桥接层：只允许双端点渠道，别把 aggregate 的同名方法吃进来───────────────
assert.match(idx, /typeof adapter\?\.catalogSources !== 'function' \|\| typeof adapter\?\.refreshCatalog !== 'function'/,
  '判据必须要求 catalogSources —— aggregate 也有个同名 refreshCatalog，签名不同');
assert.match(idx, /async refreshCatalog\(channelId\)/, '桥接层要有 refreshCatalog');
assert.match(idx, /if \(result\?\.throttled === true\)/, '节流要单独处理，不能当成功');
assert.match(idx, /broadcastCatalogChanged\(ctx\)/, '拉完要广播目录变更，否则界面不刷新');
// 渠道接口必须带 catalog 字段，且非双端点渠道不给（不编造）
assert.match(idx, /catalog: typeof adapter\?\.catalogSources === 'function'/, 'channels 要带 catalog 快照');
assert.match(idx, /: undefined,/, '非双端点渠道必须是 undefined，不能编一个「完整」');

// ── 4) HTTP 路由 ───────────────────────────────────────────────────────────
assert.match(srv, /\\\/channels\\\/\(\[\^\/\]\+\)\\\/refresh-catalog\$/, '要注册 refresh-catalog 路由');
assert.match(srv, /bridge\.refreshCatalog\(/, '路由要调到桥接方法');

// ── 5) 界面：来源条 + 重拉按钮，且用真实刷新函数 ─────────────────────────────
assert.match(html, /catalog: c\.catalog \|\| null/, '渠道归一化要带 catalog');
assert.match(html, /目录来源：企业端点/, '抽屉里要显示企业端点成败');
assert.match(html, /配置端点/, '抽屉里要显示配置端点成败');
assert.match(html, /mmRefreshCatalog/, '要有重拉按钮');
assert.match(html, /refresh-catalog/, '按钮要打真实接口');
assert.match(html, /window\.applyChannels\(arr\)/, '拉完要用真实 applyChannels 重画');
assert.ok(!/window\.reloadChannels|window\.__rerender\b/.test(html), '不许调用不存在的辅助函数（会静默失效）');
assert.match(html, /throttled/, '界面要处理节流返回');

// ── 6) 真执行渲染：防「声明顺序错 ⇒ 抽屉整页崩、模型按钮全点不开」──────────
//
// 真实事故（2026-12-05）：我在 renderModelMgr 里插目录来源条时，`h` 的声明被留在了
// 后面，`h+=` 先执行 ⇒ ReferenceError ⇒ renderModelMgr 直接抛、整个模型抽屉渲染中断，
// 所有渠道的模型按钮都打不开。这类 bug 靠静态正则抓不到 —— **必须真跑一遍渲染**。
{
  const html2 = html;
  const start = html2.indexOf('function mmOffList(c){');
  const end = html2.indexOf('window.mmRefreshCatalog=function');
  assert.ok(start > 0 && end > start, '要找到模型抽屉脚本块');
  const block = html2.slice(start, end);

  const nodes = new Map();
  const node = (id) => {
    if (!nodes.has(id)) nodes.set(id, { id, style: {}, innerHTML: '', textContent: '', value: '' });
    return nodes.get(id);
  };
  /**
   * ⚠️ 沙箱必须先把页面第一个 script 块里定义的**全局转义函数**装进去
   * （2026-12-21 三轮排查）：本闸门只切「模型抽屉」那一段执行，而真实页面里
   * `window.__esc` 由**更早的块**定义。不装它 ⇒ 切片执行时 `window.__esc` 不存在
   * ⇒ 渲染抛 `window.__esc is not a function`，红的是一个**假缺陷**。
   * ⇒ 从同一个 HTML 里抽出真实定义注入，保持「一份实现」而沙箱环境与页面一致。
   */
  const escDef = html.match(/window\.__esc = window\.__esc \|\| function[\s\S]*?\n\};/u);
  assert.ok(escDef !== null, '页面里必须定义 window.__esc');
  const ctx = vm.createContext({
    window: {},
    document: { getElementById: node, querySelectorAll: () => [], querySelector: () => null },
    CHANNELS: [],
    toast() {},
    console,
  });
  vm.runInContext(escDef[0], ctx);
  assert.equal(typeof ctx.window.__esc, 'function', '沙箱里 __esc 必须可用');
  vm.runInContext(block, ctx);

  const makeChannel = (catalog) => ({
    id: 'workbuddy', name: 'WorkBuddy (国际版)',
    models: ['a', 'b', 'c'], off: [],
    catalog,
  });

  // 有 catalog：渲染必须成功，且来源条出现在 mmseg 之前
  ctx.CH_MAP = { workbuddy: makeChannel({ scopedOk: false, configOk: true, complete: false, models: 22, fallback: 23 }) };
  ctx.mmCh = 'workbuddy';
  ctx.mmTab = 'on';
  assert.doesNotThrow(() => ctx.renderModelMgr(), '有 catalog 时渲染不能抛');
  assert.match(node('mmBody').innerHTML, /目录来源：企业端点/, '来源条要渲染出来');
  assert.match(node('mmBody').innerHTML, /重新拉取目录/, '重拉按钮要渲染出来');
  assert.ok(node('mmBody').innerHTML.indexOf('目录来源') < node('mmBody').innerHTML.indexOf('mmseg'),
    '来源条要排在分段切换之前');

  // 无 catalog：不显示来源条，但抽屉照样能渲染
  ctx.CH_MAP = { workbuddy: makeChannel(null) };
  assert.doesNotThrow(() => ctx.renderModelMgr(), '无 catalog 时渲染不能抛');
  assert.ok(!node('mmBody').innerHTML.includes('目录来源'), '非双端点渠道不该显示来源条');
  assert.match(node('mmBody').innerHTML, /mmseg/, '没有来源条也要能渲染出分段切换');

  // 单端点成功 + 残缺也要能渲染
  ctx.CH_MAP = { workbuddy: makeChannel({ scopedOk: true, configOk: true, complete: true, models: 45, fallback: 23 }) };
  assert.doesNotThrow(() => ctx.renderModelMgr(), '完整来源也要能渲染');
}

console.log('catalog-sources ✓');
