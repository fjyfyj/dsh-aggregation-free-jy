// 渠道数据缓存（用户 2026-12-29 要求：重进插件不要刷新半天）。
// 运行：node tools/verify/ch-cache.mjs
//
// 背景：`GET /channels` 实测 3.4 秒（31 个渠道 + 账号 + 余额 + 目录），重进页面整页空等。
// 做法：把上一份**完整响应**存进 localStorage，下次进页面先用它画出来，网络回来再覆盖。
//
// ⚠️⚠️ 这份测试第一版被审查打穿：常量（12 小时 / 缓存键）是**测试自己复制的一份**，
//   改源码里的常量测试照样绿；`bootWithCache` 一行都没执行过。
//   现在：常量与身份函数一律从源码抓，`bootWithCache` 用 vm 真跑。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

/** 抠 `window.name = function(...) {...}` 定义（花括号配对，找不到就报错）。 */
function grabAssign(name) {
    const start = html.indexOf(`window.${name} = function`);
    assert.ok(start >= 0, `页面里找不到 window.${name}（锚点缺失必须报错）`);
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
/** 抠 `window.NAME = <字面量>;`，返回**求值后的值**（不是字符串）。 */
function grabConstValue(decl) {
    const m = new RegExp(`^${decl}\\s*=\\s*([^;]+);`, 'm').exec(html);
    assert.ok(m, `页面里找不到 ${decl} 的赋值（锚点缺失必须报错）`);
    return vm.runInNewContext(`(${m[1]})`, {});
}

// ── 0) 常量必须与源码同源：改源码里的时效 / 键名，本测试必须跟着变 ──
const SOURCE_KEY = grabConstValue('window.CH_CACHE_KEY');
const SOURCE_MAX_AGE = grabConstValue('window.CH_CACHE_MAX_AGE_MS');
assert.equal(SOURCE_MAX_AGE, 12 * 60 * 60 * 1000, '缓存有效期应为 12 小时');
assert.equal(typeof SOURCE_KEY, 'string');
/* 键名固定：改了等于全量缓存失效（用户会突然变慢一次）。
   真要改时这里会响，提醒同步 CHANGELOG，而不是悄悄失效。 */
assert.equal(SOURCE_KEY, 'dsh.chCache.v1', '缓存键改动属于发布级变更，必须显式更新本断言并写进 CHANGELOG');

const helperSrc = ['chCacheHash', 'chCacheId', 'chCacheSave', 'chCacheSaveRoutes', 'chCacheLoad', 'chCacheClear']
    .map(grabAssign).join('\n');
const constSrc = [
    `window.CH_CACHE_KEY = ${JSON.stringify(SOURCE_KEY)};`,
    `window.CH_CACHE_MAX_AGE_MS = ${SOURCE_MAX_AGE};`,
].join('\n');

/** 造一个页面环境：localStorage 用 Map 实现，DSH_API 可注入。 */
function makeEnv({ base = 'http://127.0.0.1:8326/dsh', key = 'key-A' } = {}) {
    const store = new Map();
    const window = { DSH_API: { base, deviceKey: key } };
    const ctx = {
        window,
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
        },
        Date, JSON,
    };
    vm.createContext(ctx);
    vm.runInContext(constSrc + '\n' + helperSrc, ctx);
    return {
        window, store, ctx,
        /** 换一个设备 Key / 网关地址（模拟换引擎）。 */
        rebind(nextBase, nextKey) {
            window.DSH_API = { base: nextBase, deviceKey: nextKey };
        },
        /** 换一个 localStorage 实现（模拟配额满）。 */
        breakStorage() {
            ctx.localStorage = {
                getItem: () => { throw new Error('SecurityError'); },
                setItem: () => { throw new Error('QuotaExceededError'); },
                removeItem: () => {},
            };
        },
    };
}

const CH = [{ id: 'workbuddy', name: 'WorkBuddy', models: ['kimi-k3.2-flash'], accounts: [{ id: 'a1', pts: 123 }] }];
const CH2 = [{ id: 'buddy', name: 'Buddy', models: [], accounts: [] }];

// ── 1) 存进去能读出来 ──
{
    const e = makeEnv();
    e.window.chCacheSave(CH);
    const hit = e.window.chCacheLoad(e.window.CH_CACHE_MAX_AGE_MS);
    assert.ok(hit, '刚存进去应该能读出来');
    assert.equal(hit.channels.length, 1);
    assert.equal(hit.channels[0].id, 'workbuddy');
}

// ── 2) 链路**不落盘**（旧 steps 回放会被 PUT 全量写回服务端） ──
{
    const e = makeEnv();
    e.window.chCacheSaveRoutes([{ id: 'combo:x', name: 'X', steps: [{ ch: 'a', m: 'b' }] }], { on: true });
    e.window.chCacheSave(CH);
    const raw = JSON.parse(e.store.get(SOURCE_KEY));
    assert.equal(raw.routes, undefined, '链路绝不能写进 localStorage');
    assert.equal(raw.builtin, undefined, '内置链路标记也不落盘');
    assert.ok(Array.isArray(e.window.__memRoutes), '链路只留在内存里，供同一页面生命周期复用');
}

// ── 3) 换网关地址 ⇒ 不命中 ──
{
    const a = makeEnv({ base: 'http://192.168.1.9:8326/dsh', key: 'K1' });
    a.window.chCacheSave(CH);
    const raw = a.store.get(SOURCE_KEY);
    const b = makeEnv({ base: 'http://127.0.0.1:8326/dsh', key: 'K1' });
    b.store.set(SOURCE_KEY, raw);
    assert.equal(b.window.chCacheLoad(b.window.CH_CACHE_MAX_AGE_MS), null, '换网关地址后不得回放别处的数据');
}

// ── 4) **同地址但换设备 Key ⇒ 也不许命中**（审查发现的串数据口子） ──
{
    const a = makeEnv({ base: 'http://127.0.0.1:8326/dsh', key: 'key-A' });
    a.window.chCacheSave(CH);
    const raw = a.store.get(SOURCE_KEY);
    const b = makeEnv({ base: 'http://127.0.0.1:8326/dsh', key: 'key-B' });
    b.store.set(SOURCE_KEY, raw);
    assert.equal(b.window.chCacheLoad(b.window.CH_CACHE_MAX_AGE_MS), null,
        '手机端 base 恒为 127.0.0.1，只有设备 Key 能区分「换引擎」—— 必须纳入身份');
    // 且不命中时要顺手清掉，免得每次进页面都白解析一份 87KB
    assert.equal(b.store.has(SOURCE_KEY), false, '身份不符应清掉旧缓存');
}

// ── 5) 设备 Key 不得明文落盘（它同时是 /v1/* 的 Bearer） ──
{
    const e = makeEnv({ key: 'fjy-SUPER-SECRET-KEY' });
    e.window.chCacheSave(CH);
    const raw = e.store.get(SOURCE_KEY);
    assert.ok(!raw.includes('SUPER-SECRET'), '设备 Key 必须只存哈希，不能明文落盘');
    assert.ok(raw.includes('"id"'), '仍要记身份（哈希后的）');
}

// ── 6) 超过 12 小时 ⇒ 不命中 ──
{
    const e = makeEnv();
    e.window.chCacheSave(CH);
    assert.ok(e.window.chCacheLoad(e.window.CH_CACHE_MAX_AGE_MS), '刚存完应命中');
    /* maxAge=0 ⇒ 显式不看时间（先把这条测掉，因为过期那次会顺手清掉整条缓存） */
    assert.equal(e.window.chCacheLoad(0)?.channels?.length, 1, 'maxAge=0 时不看时间');
    const v = JSON.parse(e.store.get(SOURCE_KEY));
    v.at -= 13 * 60 * 60 * 1000;
    e.store.set(SOURCE_KEY, JSON.stringify(v));
    assert.equal(e.window.chCacheLoad(e.window.CH_CACHE_MAX_AGE_MS), null, '超过 12 小时的旧数据不得回放');
    assert.equal(e.store.has(SOURCE_KEY), false, '过期缓存要顺手删掉，别每次进页面都白解析一份');
}

// ── 7) 坏数据 / 空数组 / 旧格式（没有 id）都返回 null，不抛 ──
{
    const e = makeEnv();
    e.store.set(SOURCE_KEY, '{ not json');
    assert.equal(e.window.chCacheLoad(1000), null, '坏 JSON 返回 null，不抛');

    e.store.set(SOURCE_KEY, JSON.stringify({ at: Date.now(), id: e.window.chCacheId(), channels: [] }));
    assert.equal(e.window.chCacheLoad(1000), null, '空渠道列表不当作有效缓存');

    /* 旧版缓存没有 id 字段 ⇒ 必须拒绝（否则升级后会拿旧格式数据） */
    e.store.set(SOURCE_KEY, JSON.stringify({ at: Date.now(), base: 'http://127.0.0.1:8326/dsh', channels: CH }));
    assert.equal(e.window.chCacheLoad(1000), null, '没有身份字段的旧缓存必须作废');
}

// ── 8) 写失败（配额满 / 隐私模式）静默，不影响功能 ──
{
    const e = makeEnv();
    e.window.chCacheSave(CH);           // 先存一份正常的
    e.breakStorage();
    assert.doesNotThrow(() => e.window.chCacheSave(CH), '写缓存失败必须静默');
    assert.doesNotThrow(() => e.window.chCacheLoad(), '读缓存异常也必须静默');
}

// ── 9) 清缓存 ──
{
    const e = makeEnv();
    e.window.chCacheSave(CH);
    assert.ok(e.window.chCacheLoad(1000));
    e.window.chCacheClear();
    assert.equal(e.window.chCacheLoad(1000), null, 'chCacheClear 之后不再命中');
    assert.equal(e.window.__memChannels, null, '清缓存也要清内存快照');
}

// ── 10) **真跑 bootWithCache**：命中不回加载态、传 fromCache、置 __cacheShown ──
{
    /** 抠出 bootWithCache 并跑，记录它对外的调用。 */
    function runBoot(opts = {}) {
        const calls = [];
        const window = {
            DSH_API: { base: 'http://127.0.0.1:8326/dsh', deviceKey: 'k' },
            CH_CACHE_MAX_AGE_MS: SOURCE_MAX_AGE,
            chCacheLoad: () => opts.cached ?? null,
            applyChannels: (arr, o) => { calls.push(['applyChannels', o?.fromCache === true]); return opts.applied !== false; },
            uiLoading: () => calls.push(['uiLoading']),
            bootLive: () => { calls.push(['bootLive']); return Promise.resolve([]); },
        };
        const ctx = { window, Date, Promise, console };
        vm.createContext(ctx);
        vm.runInContext(`${grabAssign('bootWithCache')}`, ctx);
        window.bootWithCache();
        return { calls, window };
    }

    // 命中：不调 uiLoading，applyChannels 带 fromCache:true，__cacheShown = true
    const hit = runBoot({ cached: { at: Date.now() - 3600_000, channels: CH } });
    assert.deepEqual(hit.calls[0], ['applyChannels', true], '命中缓存要用 fromCache 回放');
    assert.ok(!hit.calls.some((c) => c[0] === 'uiLoading'), '命中缓存时不得再进加载态');
    assert.equal(hit.window.__cacheShown, true, '命中后要标记「正在显示缓存」');
    assert.ok(hit.window.__cacheAgeMs >= 3600_000 - 5000, '要记下这份缓存有多旧');

    // 未命中：进加载态
    const miss = runBoot({ cached: null });
    assert.ok(miss.calls.some((c) => c[0] === 'uiLoading'), '没有缓存要走加载态');
    assert.equal(miss.window.__cacheShown, false);

    // 回放失败（applyChannels 返回 false）：也要进加载态，不能白屏
    const fail = runBoot({ cached: { at: Date.now(), channels: CH }, applied: false });
    assert.ok(fail.calls.some((c) => c[0] === 'uiLoading'), '回放失败要退加载态');
    assert.equal(fail.window.__cacheShown, false);
}

// ── 11) 接线：手动刷新绝不回放；骨架/回放都不写缓存；定时用源码常量 ──
{
    const raIdx = html.indexOf('window.refreshAll = function');
    assert.ok(raIdx > 0, '找不到 refreshAll（锚点缺失必须报错）');
    const raSeg = html.slice(raIdx, raIdx + 500);
    assert.ok(/bootLive\(\)/.test(raSeg), '手动刷新必须走 bootLive');
    assert.ok(!/bootWithCache/.test(raSeg), '手动刷新不得回放缓存');
    assert.ok(/__cacheShown\s*=\s*false/.test(raSeg), '手动刷新要复位缓存标志，否则状态条误报');

    const applyIdx = html.indexOf('window.applyChannels = function');
    const applySeg = html.slice(applyIdx, applyIdx + 7000);
    assert.ok(/options\.skeleton\)\s*&&\s*!\(options\s*&&\s*options\.fromCache\)/.test(applySeg),
        '骨架与缓存回放都不得写缓存（否则时间戳被刷新，旧数据永远像新的）');

    /* 入口必须走 bootWithCache（否则缓存形同不存在） */
    assert.ok(/window\.bootWithCache\(\);/.test(html), '首次进入页面要走 bootWithCache');

    /* 真实数据落地后必须复位 __cacheShown（审查发现的「只置不复位」） */
    /* 复位必须发生在「真实渠道落地」那条路径上：抓 cacheSettled 的函数体。 */
    const settledIdx = html.indexOf('function cacheSettled()');
    assert.ok(settledIdx > 0, '找不到 cacheSettled（锚点缺失必须报错）');
    const settledBody = html.slice(settledIdx, html.indexOf('}', settledIdx) + 1);
    assert.ok(/__cacheShown\s*=\s*false/.test(settledBody), '真实数据到达后要复位 __cacheShown');
    assert.ok(/__cacheAgeMs\s*=\s*0/.test(settledBody), '真实数据到达后要清零龄期');
    /* 且它必须真的被调用（只定义不调用等于没复位）。 */
    const afterSettled = html.slice(settledIdx + settledBody.length);
    assert.ok(/cacheSettled\(\);/.test(afterSettled.split('var t5')[0]),
        'cacheSettled 必须被真实渠道落地路径调用');

    /* 失败时状态条要写清「这是几小时前的缓存」 */
    assert.ok(/前缓存/.test(html), '渠道失败且仍在显示缓存时，状态条必须标出龄期');
}

console.log('ch-cache ✓ 渠道数据缓存：身份(网关+设备Key哈希)、12h 时效、链路不落盘、bootWithCache 真跑、失败标龄期');
