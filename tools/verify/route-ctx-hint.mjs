// 链路上下文提醒（用户 2026-12-29 要求；2026-12-30 重写）。
// 运行：node tools/verify/route-ctx-hint.mjs
//
// 守的是这条需求：
//   「每条链路卡片的**收起状态**下都要有一行黄字，写清最低上下文是多少、哪个模型给的、
//     要改就点该模型右侧的调节键。」（最高那条用户后来删掉了）
//
// ⚠️⚠️ 这份测试第一版是「从 HTML 里抠出纯函数单独调」，被审查当场打穿：
//   变异「只有第一条链路显示」和「把黄字塞进 display:none 容器」都能通过。
//   根因是**没有真跑 render()**，全靠字符串位置猜。
//   现在改成：用 vm + DOM 桩**真跑整块链路脚本**，从 innerHTML 里数黄字出现次数、
//   并解析层级确认它不在折叠容器里。锚点找不到一律 assert.fail，不许静默通过。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

// ── 1) 常量与身份必须从**源码**取，不能测试自己复制一份 ──────────────────
function grabAssign(name) {
    const start = html.indexOf(`window.${name} = function`);
    assert.ok(start >= 0, `页面里找不到 window.${name}`);
    let depth = 0;
    const i = html.indexOf('{', start);
    for (let k = i; k < html.length; k += 1) {
        if (html[k] === '{') depth += 1;
        else if (html[k] === '}') {
            depth -= 1;
            if (depth === 0) return html.slice(start, k + 1) + ';';
        }
    }
    throw new Error(`window.${name} 花括号不配对`);
}
function grabConst(decl) {
    const m = new RegExp(`^${decl}\\s*=\\s*([^;]+);`, 'm').exec(html);
    assert.ok(m, `页面里找不到 ${decl} 的赋值（锚点缺失必须报错，不能静默通过）`);
    return m[1].trim();
}

/** 极简 DOM 桩：够让链路块跑起来。 */
function makeDocument() {
    const byId = new Map();
    const el = () => ({
        style: {}, dataset: {}, innerHTML: '', textContent: '', className: '',
        children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        appendChild(c) { this.children.push(c); return c; },
        addEventListener() {}, removeEventListener() {},
        querySelector: () => null, querySelectorAll: () => [],
        getAttribute: () => null, setAttribute() {},
    });
    return {
        getElementById: (id) => {
            if (!byId.has(id)) byId.set(id, el());
            return byId.get(id);
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => el(),
        body: el(),
        documentElement: el(),
        addEventListener() {}, removeEventListener() {},
    };
}

/**
 * 把「链路块」脚本放进沙箱跑起来，返回可操控的沙箱。
 * 只跑含 `__feedRoutes` 的那个 script 块，避免被其它块的缺失全局拖累。
 */
function bootRouteBlock() {
    const sandbox = {
        console, Date, Math, JSON, Number, String, Array, Object, Map, Set, RegExp,
        parseInt, parseFloat, isFinite, isNaN, Promise,
        setTimeout: () => 0, clearTimeout: () => {},
        setInterval: () => 0, clearInterval: () => {},
        requestAnimationFrame: () => 0,
        performance: { now: () => 0 },
        document: makeDocument(),
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.addEventListener = () => {};
    sandbox.removeEventListener = () => {};
    sandbox.location = { href: '', hostname: '127.0.0.1', origin: 'http://127.0.0.1' };
    sandbox.navigator = { userAgent: 'node' };
    sandbox.DSH_API = { base: 'http://127.0.0.1:8326/dsh', deviceKey: 'test-key' };
    sandbox.API_LIVE = () => true;
    sandbox.dshCall = () => Promise.resolve({});
    sandbox.toast = () => {};
    sandbox.__esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    sandbox.CHANNELS = [];
    sandbox.CAP = {};
    sandbox.CAP_BUSY = {};
    sandbox.CAP_REAL = {};
    sandbox.CAP_TESTED = {};
    vm.createContext(sandbox);
    const block = blocks.find((c) => c.includes('__feedRoutes'));
    assert.ok(block, '应当能切出链路块脚本');
    vm.runInContext(block, sandbox, { timeout: 8000 });
    assert.equal(typeof sandbox.__feedRoutes, 'function', '链路块必须导出 __feedRoutes');
    return sandbox;
}

/** 造一条链路（`__feedRoutes` 的入参形状）。 */
const route = (id, name, steps) => ({ id, name, on: true, steps, strategy: 'fallback', order: 'expiry' });

/** 从渲染出的 HTML 里数 `class="rt-ctxhint"` 出现次数。 */
const countHints = (htmlText) => (htmlText.match(/class="rt-ctxhint"/g) ?? []).length;

/** 取出每段 rt-ctxhint 的文本内容。 */
function hintTexts(htmlText) {
    return [...htmlText.matchAll(/<div class="rt-ctxhint">([\s\S]*?)<\/div>/g)]
        .map((m) => m[1].replace(/<[^>]+>/g, '').trim());
}

/**
 * 判断某个片段是否落在 `display:none` 的容器里。
 * 做法：从左到右扫 `<div` / `</div>`，维护「当前打开的 div 栈」，
 * 遇到目标片段时检查栈里有没有带 `style="display:none"` 的。
 */
function insideHiddenDiv(htmlText, needle) {
    const at = htmlText.indexOf(needle);
    assert.ok(at >= 0, `渲染结果里找不到 ${needle}`);
    const head = htmlText.slice(0, at);
    const stack = [];
    const re = /<div\b([^>]*)>|<\/div>/g;
    let m;
    while ((m = re.exec(head)) !== null) {
        if (m[0] === '</div>') stack.pop();
        else stack.push(m[1] ?? '');
    }
    return stack.some((attrs) => /display\s*:\s*none/.test(attrs));
}

// ── 2) 真跑 render()：**两条链路、全部收起**，黄字必须出现两次且不在折叠容器里 ──
{
    const w = bootRouteBlock();
    w.CHANNELS = [
        { id: 'workbuddy', name: 'WorkBuddy', g: '#6c8cff', letter: 'W', modelNames: {} },
        { id: 'raccoon', name: 'Raccoon (商汤)', g: '#4ade80', letter: 'R', modelNames: {} },
    ];
    w.CAP = {
        'workbuddy/kimi-k3.2-flash': { contextWindow: 1_000_000 },
        'raccoon/sn-kimi-k3-2-flash': { contextWindow: 512_000 },
        'workbuddy/deepseek': { contextWindow: 1_000_000 },
        'raccoon/deepseek': { contextWindow: 1_000_000 },
    };
    /* 关键：ROUTE_OPEN 全空 ⇒ 两条链路都是**收起**状态。用户报障的就是这个状态。 */
    w.ROUTE_OPEN = {};
    w.__feedRoutes([
        route('combo:kimi', 'Kimi 链', [
            { ch: 'workbuddy', m: 'kimi-k3.2-flash' },
            { ch: 'raccoon', m: 'sn-kimi-k3-2-flash' },
        ]),
        route('combo:ds', 'Deepseek 链', [
            { ch: 'workbuddy', m: 'deepseek' },
            { ch: 'raccoon', m: 'deepseek' },
        ]),
    ], { id: '__builtin_lucky__', on: false });

    const out = w.document.getElementById('routeBody').innerHTML;
    assert.ok(out.length > 0, 'render() 必须真的产出 HTML');

    // 2a) 两条链路都要有黄字 —— 直接锁死「只有第一条显示」这个报障
    const n = countHints(out);
    assert.equal(n, 2, `两条链路各一行黄字，实际 ${n} 行：${hintTexts(out).join(' | ')}`);

    // 2b) 收起态可见：黄字不能在 display:none 的容器里
    assert.equal(insideHiddenDiv(out, 'class="rt-ctxhint"'), false,
        '收起状态（ROUTE_OPEN 全空）下黄字必须可见，不能落在 display:none 容器里');

    // 2c) 折叠的只是步骤区
    assert.ok(/class="rt-steps"[^>]*display:none/.test(out), '步骤区在收起时应当是 display:none');

    // 2d) 文案：只写最低、不写最高
    const texts = hintTexts(out);
    assert.ok(texts[0].includes('最低 512K'), `第一条应写最低 512K：${texts[0]}`);
    assert.ok(!texts[0].includes('全部成员一致'), `窗口不一致时绝不能写「全部成员一致」：${texts[0]}`);
    assert.ok(texts[0].includes('Raccoon (商汤)'), `要点出是哪个模型给的：${texts[0]}`);
    assert.ok(!texts[0].includes('最高'), `不得再出现「最高」：${texts[0]}`);
    assert.ok(texts[1].includes('上下文 1M'), `第二条全部一致应写「上下文 1M」：${texts[1]}`);
    assert.ok(texts.every((t) => t.includes('调节键')), '每条都要指路：点该模型右侧调节键');
    assert.ok(texts.every((t) => t.length <= 60), `文案要短：${texts.map((t) => t.length).join(',')}`);

    // 2e) **卡片头部**那个「Nk 上下文」标签必须与黄字同源同单位。
    //     只取 `.rt-cap`（头部汇总），不看步骤行里的 chip（那是另一处展示，刻意保留 k 写法）。
    const heads = [...out.matchAll(/<div class="rt-cap">([\s\S]*?)<\/div>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
    assert.equal(heads.length, 2, `两条链路各有一个头部能力汇总，实际 ${heads.length} 个`);
    assert.ok(heads[0].includes('512K 上下文'), `头部应与黄字同单位（512K，不是 512k 混用）：${heads[0]}`);
    assert.ok(heads[1].includes('1M 上下文'), `1M 不应在头部显示成 1000k：${heads[1]}`);
}

// ── 3) 有成员窗口未知时，绝不能声称「全部成员一致」 ──
{
    const w = bootRouteBlock();
    w.CHANNELS = [
        { id: 'workbuddy', name: 'WorkBuddy', g: '#6c8cff', letter: 'W', modelNames: {} },
        { id: 'raccoon', name: 'Raccoon (商汤)', g: '#4ade80', letter: 'R', modelNames: {} },
    ];
    /* 只探到 A；B 没有 CAP 条目（未知）。 */
    w.CAP = { 'workbuddy/a': { contextWindow: 1_000_000 } };
    w.ROUTE_OPEN = {};
    w.__feedRoutes([
        route('combo:x', 'X 链', [{ ch: 'workbuddy', m: 'a' }, { ch: 'raccoon', m: 'b' }]),
    ], { id: '__builtin_lucky__', on: false });
    const t = hintTexts(w.document.getElementById('routeBody').innerHTML)[0];
    assert.ok(!t.includes('全部成员一致'), `有成员未知时不得声称一致：${t}`);
    assert.ok(t.includes('未探到'), `要如实标出还有成员没数：${t}`);
    assert.ok(t.includes('最低 1M'), `未知时按已探到的最低写，不写「上下文」：${t}`);
}

// ── 4) 一个窗口都没有时也要有一行 ──
{
    const w = bootRouteBlock();
    w.CHANNELS = [{ id: 'workbuddy', name: 'WorkBuddy', g: '#6c8cff', letter: 'W', modelNames: {} }];
    w.CAP = {};
    w.ROUTE_OPEN = {};
    w.__feedRoutes([route('combo:e', '空链', [{ ch: 'workbuddy', m: 'nope' }])], { id: '__builtin_lucky__', on: false });
    const t = hintTexts(w.document.getElementById('routeBody').innerHTML)[0];
    assert.ok(t.includes('上下文未知'), `窗口全无也要留一行：${t}`);
    assert.ok(t.includes('调节键'), '未知时仍要指路');
}

// ── 5) 外部输入必须转义（渠道名来自上游配置） ──
{
    const w = bootRouteBlock();
    w.CHANNELS = [
        { id: 'evil', name: '<img src=x onerror=alert(1)>', g: '#f00', letter: 'E', modelNames: {} },
        { id: 'ok', name: 'OK', g: '#0f0', letter: 'O', modelNames: {} },
    ];
    w.CAP = { 'evil/x': { contextWindow: 512_000 }, 'ok/y': { contextWindow: 1_000_000 } };
    w.ROUTE_OPEN = {};
    w.__feedRoutes([route('combo:s', 'S 链', [{ ch: 'evil', m: 'x' }, { ch: 'ok', m: 'y' }])], { id: '__builtin_lucky__', on: false });
    const out = w.document.getElementById('routeBody').innerHTML;
    const hintPart = (out.match(/<div class="rt-ctxhint">[\s\S]*?<\/div>/) ?? [''])[0];
    assert.ok(!hintPart.includes('<img'), `渠道名里的标签必须被转义：${hintPart}`);
    assert.ok(hintPart.includes('&lt;img'), `转义后应以文本形式保留：${hintPart}`);
}

// ── 6) 探测闸门：所有链路都探，且必须有 CAP_BUSY 跳过（结构断言，不是字面量） ──
{
    const loopStart = html.indexOf('if(window.probeRoute && !window.__CAP_PROBING)');
    assert.ok(loopStart > 0, '锚点缺失必须报错，不能静默通过');
    const loopEnd = html.indexOf('ROUTES.forEach', loopStart);
    assert.ok(loopEnd > loopStart, '锚点缺失必须报错');
    /* 循环**入口到 body** 也要查：把闸门写在 forEach 之前同样是「只有展开才探」。 */
    const entrance = html.slice(loopStart, loopEnd + 2400);
    assert.ok(!/ROUTE_OPEN/.test(entrance),
        '这段（含 forEach 入口）不得出现 ROUTE_OPEN 条件 —— 那等于「只有展开的链路才探测}');
    const body = html.slice(loopEnd, loopEnd + 2400);

    assert.ok(!/ROUTE_OPEN\s*&&\s*!window\.ROUTE_OPEN/.test(body),
        '不得再按「是否展开」跳过探测（那正是「收起永远是未知」的根因）');
    /* ⚠️ 必须断言**分支语句**，不能只断言出现了 CAP_BUSY 这个名字（注释里也有）。 */
    assert.ok(/if\s*\(\s*window\.CAP_BUSY\s*&&\s*window\.CAP_BUSY\[k\]\s*\)\s*return\s+false/.test(body),
        '探测前必须真按 CAP_BUSY 跳过（否则 rerender 死循环）');
    /* 失败/缺失都要看冷却，不能再出现裸的 `if(!cp) return true;` */
    assert.ok(!/if\s*\(\s*!cp\s*\)\s*return\s+true/.test(body),
        '「没有结果」也必须走冷却判据，否则整轮失败后每次重画都重打一轮');
}

// ── 7) probeRoute 整体失败必须写冷却（变异「只在成功时写」要能挂） ──
{
    const i = html.indexOf('window.probeRoute=function(items, done){');
    assert.ok(i > 0, '找不到 probeRoute');
    let depth = 0;
    const j0 = html.indexOf('{', i);
    let end = j0;
    for (let k = j0; k < html.length; k += 1) {
        if (html[k] === '{') depth += 1;
        else if (html[k] === '}') {
            depth -= 1;
            if (depth === 0) { end = k + 1; break; }
        }
    }
    const src = `${html.slice(i, end)};`;
    const run = (reply, isReject) => new Promise((resolve) => {
        const win = {
            CAP: {}, CAP_BUSY: {}, CAP_RETRY_AT: {}, API_LIVE: () => true,
            dshCall: () => (isReject ? Promise.reject({ code: 'NET' }) : Promise.resolve(reply)),
        };
        const ctx = { window: win, Date, Promise, console };
        vm.createContext(ctx);
        vm.runInContext(src, ctx);
        win.probeRoute([{ ch: 'a', m: 'x' }, { ch: 'a', m: 'y' }], () => {
            resolve({ cap: Object.keys(win.CAP), retry: Object.keys(win.CAP_RETRY_AT), busy: Object.keys(win.CAP_BUSY) });
        });
    });

    assert.ok(/markRetry\(todo\)/.test(src), 'probeRoute 必须对整轮失败调 markRetry(todo)');
    assert.ok(/\.catch\(function\(\)\{\s*\n\s*markRetry\(todo\)/.test(src),
        'catch 分支必须真写冷却（不是只有注释/只在 then 里写）');

    const rejected = await run(null, true);
    assert.deepEqual(rejected.retry.sort(), ['a/x', 'a/y'], '整轮失败（网络/超时）必须给全部成员写冷却');
    assert.deepEqual(rejected.busy, [], '失败后必须清掉 BUSY，否则永久跳过');

    const okFalse = await run({ ok: false });
    assert.deepEqual(okFalse.retry.sort(), ['a/x', 'a/y'], 'ok:false 也要写冷却');

    const partial = await run({ ok: true, items: [{ provider: 'a', model: 'x', resolved: true, contextWindow: 1000 }] });
    assert.deepEqual(partial.cap, ['a/x'], '后端返回的成员要进 CAP');
    assert.deepEqual(partial.retry, ['a/y'], '后端少返回的成员要进冷却');

    const allOk = await run({ ok: true, items: [
        { provider: 'a', model: 'x', resolved: true, contextWindow: 1000 },
        { provider: 'a', model: 'y', resolved: true, contextWindow: 2000 },
    ] });
    assert.deepEqual(allOk.retry, [], '全部成功时不该有冷却');
}

console.log('route-ctx-hint ✓ 真跑 render：两条链路收起也各有一行、不写最高、只写最低、未知不冒充一致、整体失败进冷却');
