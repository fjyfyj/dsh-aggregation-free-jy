// 账号中枢被父页面盖住时**停止轮询与重绘**（2026-12-09 用户报障，2026-12-10 保留）。
//
// 背景：iframe 是 `position:fixed` 的整页覆盖层，切到「对话」时它**不会 unload**，
// 而 `document.hidden` 仍是 `false` ⇒ 从自己的视角看不出被盖住。
// 「我在父页面里是否可见」只有父窗口知道（iframe 内的 IntersectionObserver 无效，
// 实测它只与本帧视口比较，父页面盖住时仍判为可见）。
//
// 本闸门只守这一件事。原先它混在 `ui-perf-and-homepage.mjs` 里，
// 那个文件同时装着几条**被证伪**的 GPU/性能断言，已一并删除。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const html = readFileSync(new URL('lib/ui/zhishu.html', root), 'utf8');
const client = readFileSync(new URL('lib/client/jet-hub.js', root), 'utf8');

// ① 子页：统一判据 + 三个定时器都走它
{
    assert.match(html, /window\.__shouldWork\s*=/, '必须提供统一的「该不该干活」判据');
    const ovSet = html.indexOf('window.__ovTimer = setInterval');
    assert.ok(ovSet > 0, '要能找到总览轮询的 setInterval');
    assert.match(html.slice(ovSet, ovSet + 600), /__shouldWork/, '总览轮询必须走 __shouldWork');

    const rd = html.indexOf('window.RD.timer = setInterval');
    assert.ok(rd > 0, '要能找到诊断面板轮询');
    assert.match(html.slice(rd, rd + 700), /__shouldWork/, '诊断面板轮询必须走 __shouldWork');

    const lg = html.indexOf('window.__loginWatchTimer = setInterval');
    assert.ok(lg > 0, '要能找到登录轮询');
    assert.match(html.slice(lg, lg + 900), /__shouldWork/, '登录轮询必须走 __shouldWork');
}

// ② 父窗口：从 layout 订阅「本面板是否活动」，并据此 postMessage
{
    assert.match(client, /layout\.panelInfo/, '必须从 layout.panelInfo 订阅「本面板是否活动」');
    assert.match(client, /activePanelId === JET_HUB_PANEL_KEY/, '判据必须比对 JET_HUB_PANEL_KEY');
    assert.match(client, /type:\s*["']fjy-visible["']/, '要 postMessage 通知可见性');
    assert.match(client, /send\(active === true &&/, '通知时必须把 active 算进去');
    assert.match(client, /\}, \[active\]\)/, '可见性 effect 依赖要含 active');
    /* ⚠️ TDZ 陷阱：`let layout` 必须先于注册（否则注册时读到 TDZ，整块失败）。 */
    assert.ok(client.indexOf('let layout;') < client.indexOf('JetHubMainPanelWithLayout));'),
        '`let layout` 必须声明在注册之前');
}

// ③ 运行时：被盖住 ⇒ 停手；恢复 ⇒ 继续
{
    const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const el = () => ({
        style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' },
        dataset: {}, innerHTML: '', textContent: '', className: '', children: [],
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        appendChild(c) { this.children.push(c); return c; }, insertBefore(c) { this.children.push(c); return c; }, remove() {},
        addEventListener() {}, removeEventListener() {},
        querySelector: () => null, querySelectorAll: () => [],
        getAttribute: () => null, setAttribute() {}, removeAttribute() {},
    });
    const byId = new Map();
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
    };
    sb.window = sb; sb.globalThis = sb;
    sb.addEventListener = () => {}; sb.removeEventListener = () => {}; sb.dispatchEvent = () => true;
    sb.location = { href: '', hostname: '127.0.0.1', origin: '', search: '' };
    sb.navigator = { userAgent: 'node' };
    sb.localStorage = { getItem: () => null, setItem() {} };
    sb.sessionStorage = { getItem: () => null, setItem() {} };
    vm.createContext(sb);
    const blk = blocks.find((b) => b.includes('__shouldWork'));
    assert.ok(blk, '找不到定义 __shouldWork 的脚本块');
    vm.runInContext(blk, sb, { timeout: 5000 });

    sb.__pageVisible = true;
    assert.equal(sb.__shouldWork(), true, '可见时应当干活');
    sb.__pageVisible = false;
    assert.equal(sb.__shouldWork(), false, '被父页面盖住时必须停手');
    sb.__pageVisible = true;
    assert.equal(sb.__shouldWork(), true, '恢复可见后要继续工作');
}

console.log('✓ 被盖住即停手：统一判据 + 三个定时器 / 父窗口通知 / 运行时开关');
