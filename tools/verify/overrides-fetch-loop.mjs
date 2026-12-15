// **无限循环护栏**：链路面板的「参数覆盖表」只许拉一次（2026-12-10）。
//
// 真实故障（用户逐版本二分定位到 **1.7.19**）：
//   打开插件 WebView 压力大涨；点对话退出瞬间卡死、CPU 再翻倍；
//   单核长期 100%，一直烧到切回原生才停，机身 39.9℃；1.4.2 完全正常。
//
// 根因是 `render()` 里那段「补拉覆盖表」：
//   `Object.keys(window.MM_OVR).length===0` 想表达「还没加载过」，
//   实际表达的是「加载完了但一条覆盖都没有」*（`mmLoadOverrides` 空结果就写 `{}`）*
//   ⇒ 没改过任何参数的用户**永远**满足条件 ⇒ 请求 → 回调 `render()` → 再请求…
//   一个永不停止的自激循环。
//
// 这里用**运行时**验证：让 mmLoadOverrides 每次回调前都调用 render（最坏情况），
// 断言总调用次数有上限。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const html = readFileSync(new URL('lib/ui/zhishu.html', root), 'utf8');

// ① 源码层面：不许再拿 `Object.keys(MM_OVR).length===0` 当「没加载过」的判据
{
    const code = html.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/[^\n]*/gm, '');
    assert.doesNotMatch(code, /Object\.keys\(window\.MM_OVR\)\.length\s*===\s*0\s*&&\s*!window\.MM_OVR_LOADING/,
        '不许再用「MM_OVR 为空」当「没加载过」的判据 —— 它就是 1.7.19 无限循环的根');
    assert.match(code, /__ovrFetchTried/, '必须用独立的一次性标记 __ovrFetchTried');
}

// ② 运行时：模拟「空结果 + 回调里再 render」的最坏情况
{
    const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const el = () => ({
        style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' },
        dataset: {}, innerHTML: '', textContent: '', className: '', children: [],
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        appendChild(c) { this.children.push(c); return c; },
        addEventListener() {}, removeEventListener() {},
        querySelector: () => null, querySelectorAll: () => [],
        getAttribute: () => null, setAttribute() {}, removeAttribute() {},
    });
    const byId = new Map();
    let fetchCount = 0;
    const sb = {
        console, Date, Math, JSON, Number, String, Array, Object, Map, Set, RegExp,
        parseInt, parseFloat, isFinite, isNaN,
        setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
        requestAnimationFrame: () => 0, performance: { now: () => 0 },
        document: {
            getElementById: (id) => { if (!byId.has(id)) byId.set(id, el()); return byId.get(id); },
            querySelector: () => null, querySelectorAll: () => [], createElement: () => el(),
            body: el(), documentElement: el(), hidden: false, visibilityState: 'visible',
            addEventListener() {}, removeEventListener() {},
        },
        localStorage: { getItem: () => null, setItem() {} },
        sessionStorage: { getItem: () => null, setItem() {} },
    };
    sb.window = sb; sb.globalThis = sb;
    sb.addEventListener = () => {}; sb.removeEventListener = () => {}; sb.dispatchEvent = () => true;
    sb.location = { href: '', hostname: '127.0.0.1', origin: '', search: '' };
    sb.navigator = { userAgent: 'node' };
    vm.createContext(sb);

    const blk = blocks.find((b) => b.includes('__ovrFetchTried'));
    assert.ok(blk, '找不到含 __ovrFetchTried 的脚本块');
    vm.runInContext(blk, sb, { timeout: 5000 });

    /* 环境：接口可用、覆盖表为空（真实世界的默认状态）、render 可被回调触发 */
    sb.API_LIVE = () => true;
    sb.API_LIVE.call = undefined;
    Object.defineProperty(sb, 'API_LIVE', { value: () => true, writable: true, configurable: true });
    sb.ROUTES = [];
    sb.CHANNELS = [];
    /* 最坏情况：每次「拉覆盖表」都返回空，并立刻回调 */
    sb.mmLoadOverrides = (done) => { fetchCount += 1; if (fetchCount > 50) throw new Error('循环过深'); sb.MM_OVR = {}; done && done(); };
    sb.MM_OVR = {};
    sb.renderModelMgr = () => {};
    sb.routeCapSummary = () => [];
    sb.capChips = () => '';
    sb.toast = () => {};
    sb.CH_MAP = {};
    sb.fmtPts = (v) => String(v);
    sb.fmtTok = (v) => String(v);
    sb.unitOf = () => 'pts';
    sb.unitLabel = () => '积分';
    sb.fmtAmt = (v) => String(v);
    sb.mmParams = () => {};
    sb.__rerenderRoutes = () => {};

    /* 直接驱动 render()；新实现里它最多拉一次 */
    const render = sb.render ?? sb.renderRoutes;
    if (typeof render === 'function') {
        for (let i = 0; i < 10; i += 1) render();
    }
    assert.ok(fetchCount <= 2,
        `覆盖表最多只该拉 1 次（保存后允许再拉 1 次），实测 ${fetchCount} 次 —— 这就是自激循环`);
}

// ③ 反向对照：旧写法（以「MM_OVR 为空」为判据）在该场景下**必然递归失控**
//    （实测 1001 次才被守卫截住）。把这段写进闸门，是为了让后来人一眼看到
//    「为什么不能那样写」，而不是只看到一条干巴巴的断言。
{
    const oldLogic = `
      var calls = 0;
      var MM_OVR = {};
      function load(done){
        calls++;
        if (calls > 1000) throw new Error('LOOPED ' + calls);
        MM_OVR = {};            // 空结果：真实世界「一条覆盖都没改」时的样子
        done && done();
      }
      function render(){
        if(MM_OVR && Object.keys(MM_OVR).length===0 && !window.__LOADING){
          window.__LOADING = true;
          load(function(){ window.__LOADING = false; render(); });
        }
      }
      try { render(); } catch (e) { result = e.message; }
    `;
    const box = { window: {}, result: '' };
    box.window = box; box.globalThis = box;
    vm.createContext(box);
    vm.runInContext(oldLogic, box, { timeout: 3000 });
    assert.match(String(box.result), /LOOPED/,
        '旧写法没有被复现成循环？那这条闸门的前提变了，需要重新核对');
}

console.log('✓ 覆盖表只拉一次：不再以「空结果」为判据；旧写法在该场景必然递归失控（已复现）');
