// 渠道官网链接（用户 2026-12-08 要求：「各个渠道添加那里的最底下都加上它的官网，
// 毕竟有时候需要登上官网看一下一些东西」）。
//
// 守四条：
//  1. 元数据的唯一真相源（PROVIDER_REGISTRY）里有 homepage，且是真 URL；
//  2. 后端 /channels 把 homepage 透出去（不能只加在注册表里没人读）；
//  3. **只在「添加账号」抽屉里**渲染（用户 2026-12-09 明确要求：渠道卡与渠道详情那两处去掉）；
//  4. 没有地址时**不渲染**、不编地址。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), 'utf8');

// ── 1) 注册表里的 homepage 都是真 URL ────────────────────────────────────
{
    const { PROVIDER_REGISTRY } = await import('../../lib/provider-registry.js');
    const withHome = PROVIDER_REGISTRY.filter((d) => typeof d.homepage === 'string' && d.homepage.length > 0);
    assert.ok(withHome.length >= 20, `应当有 ≥20 个渠道声明官网，实测 ${withHome.length}`);
    for (const d of withHome) {
        assert.match(d.homepage, /^https:\/\/[a-z0-9.-]+/i,
            `${d.id} 的 homepage 必须是 https 绝对地址，实际 ${d.homepage}`);
        assert.doesNotMatch(d.homepage, /\/v1|api\.|api-|openapi/,
            `${d.id} 的 homepage 不该是 API 端点（用户要的是能登上去看的官网）`);
        assert.doesNotMatch(d.homepage, /\/$/, `${d.id} 的 homepage 不该带尾斜杠（拼接会出 //）`);
    }
    /* 用户点名的几家必须在里面。 */
    for (const id of ['trae', 'loomy', 'raccoon', 'xlh', 'toter', 'qoder']) {
        const row = PROVIDER_REGISTRY.find((d) => d.id === id);
        assert.ok(row?.homepage, `用户常用渠道 ${id} 必须有官网`);
    }
}

// ── 2) 后端把它透出去 ───────────────────────────────────────────────────
{
    const idx = read('lib/index.js');
    assert.match(idx, /homepage: typeof d\.homepage === 'string'/,
        '/channels 必须把 homepage 下发（只加在注册表里没人读等于没做）');
    assert.match(idx, /d\.homepage\.length > 0 \? d\.homepage : undefined/,
        '没声明的渠道给 undefined，不要编');
}

// ── 3) 只在「添加账号」抽屉里渲染（其余两处已按用户要求删除） ─────────────
const html = read('lib/ui/zhishu.html');
assert.match(html, /rel="noopener noreferrer"/, '外链必须带 noopener（页面里有设备 Key）');

/* 用户 2026-12-09 原话：「把你之前错误加的，在那个总览页面，那个渠道卡片下面那个官网
   显示的给去掉。就保留那时候我想让你加的，在添加账号页面那里。」
   ⇒ 这两处必须**不在**。反向断言比「还存在」更重要：删干净了才算照办。 */
assert.doesNotMatch(html, /id="chSite"/, '总览渠道卡里的官网行必须已删除');
assert.doesNotMatch(html, /id="chSiteA"/, '总览渠道卡里的官网链接必须已删除');
{
    /* 渠道详情面板（`openChannelDetail` 渲染的那块）里也不许再有官网段。 */
    const detailStart = html.indexOf('window.openChannelDetail');
    const detailEnd = html.indexOf('chdBody', detailStart);
    const seg = html.slice(detailStart, detailEnd > detailStart ? detailEnd : detailStart + 6000);
    assert.doesNotMatch(seg, /c\.homepage/, '渠道详情面板里的官网段必须已删除');
}

/* 而「添加账号」抽屉那处必须**在**（这才是用户要的位置）。 */
{
    const addStart = html.indexOf('function addRender');
    const addSeg = html.slice(addStart, addStart + 9000);
    assert.match(addSeg, /c\.homepage|siteUrl/, '添加账号抽屉必须读取渠道 homepage');
    assert.match(addSeg, /siteBlock/, '添加账号抽屉必须把官网块拼进内容');
}

// ── 4) 运行时：抽屉里有、无地址时没有（真跑一遍 addRender） ───────────────
{
    /**
     * ⚠️ 这一节原本跑 `renderChannelCard` 验渠道卡那行 —— 那处已按用户要求删除，
     * 改为验**添加账号抽屉**：给渠道配 homepage 时链接要出现，不给时不许出现。
     */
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
    const sb = {
        console, Date, Math, JSON, Number, String, Array, Object, Map, Set, RegExp,
        parseInt, parseFloat, isFinite, isNaN,
        setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
        requestAnimationFrame: () => 0, performance: { now: () => 0 },
        document: {
            getElementById: (id) => { if (!byId.has(id)) byId.set(id, el()); return byId.get(id); },
            querySelector: () => null, querySelectorAll: () => [], createElement: () => el(),
            body: el(), documentElement: el(), hidden: false,
            addEventListener() {}, removeEventListener() {},
        },
    };
    sb.window = sb; sb.globalThis = sb;
    sb.addEventListener = () => {}; sb.removeEventListener = () => {};
    sb.location = { href: '', hostname: '127.0.0.1', origin: '', search: '' };
    sb.navigator = { userAgent: 'node' };
    vm.createContext(sb);
    const blk = blocks.find((b) => b.includes('function addRender'));
    assert.ok(blk, '找不到定义 addRender 的脚本块');
    vm.runInContext(blk, sb, { timeout: 5000 });

    /* 有官网 ⇒ 抽屉里出现链接 */
    sb.CHANNELS = [{ id: 'trae', name: 'TRAE', homepage: 'https://www.trae.cn' }];
    sb.ADD = { ch: 'trae', mode: 'browser' };
    sb.CH_MAP = { trae: sb.CHANNELS[0] };
    sb.chAuth = () => [{ type: 'browser', label: '浏览器授权' }];
    sb.AUTH_TYPES = { browser: { label: '浏览器授权' } };
    sb.addOut = () => el();
    sb.addRender();
    const out1 = String(sb.document.getElementById('addBody').innerHTML ?? '');
    assert.match(out1, /https:\/\/www\.trae\.cn/, '添加账号抽屉里必须出现官网地址');
    assert.match(out1, /target="_blank"/, '官网要能新开');
    assert.match(out1, /rel="noopener noreferrer"/, '官网外链必须带 noopener');

    /* 没官网 ⇒ 抽屉里不许出现空壳或假地址 */
    sb.CHANNELS = [{ id: 'notra', name: '没官网' }];
    sb.ADD = { ch: 'notra', mode: 'browser' };
    sb.CH_MAP = { notra: sb.CHANNELS[0] };
    sb.addRender();
    const out2 = String(sb.document.getElementById('addBody').innerHTML ?? '');
    /* ⚠️ 断言必须认准**我们这块**的特征串：抽屉里另有既有的
       「去 XX 官网注册」（有 `signupUrl` 时才出现），那不是这次加的东西，
       拿 `/官网/` 一刀切会假红（第一次实测就栽在这）。 */
    assert.doesNotMatch(out2, /登不上时先去官网看一眼/, '没有地址时不许渲染这次的官网段');
}

console.log('✓ 渠道官网：注册表有真 URL / 后端透出 / 只在添加账号抽屉里 / 无则不渲染 / 另两处已删');
