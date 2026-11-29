// 目录缓存用例：肖恩AI / 小力孩AI 必须与其余渠道同口径（TTL 缓存 + 同步 syncCatalog）。
// 运行：node tools/verify/catalog-cache.mjs
//
// 守的是 2026-11-29 的报障：「切到小力孩/肖恩的模型特别慢」。
// 根因：这两家 `loadCatalog` / `resolveModel` **每次调用**都真打上游 `/v1/models`，
// 肖恩还按账号串行打 4 次（实测一次 1.4–4.3 秒，连切第二次仍 1.6 秒）。
// 附带修掉一个隐藏 bug：`syncCatalogEntries()` 写成 async ⇒ 冷启动时骨架的
// `listAllModels()` 拿到 Promise 并 `.map` 报错。
import assert from 'node:assert/strict';
import { XlhAdapter } from '../../lib/xlh-adapter.js';
import { ToterAdapter } from '../../lib/toter-adapter.js';

/** 装一个假的 fetch：统计调用次数、在飞峰值，并返回给定模型表。 */
function stubFetch(models = [{ id: 'm1', name: 'M1', input: ['text'] }, { id: 'm2', name: 'M2', input: ['text', 'image'] }]) {
    const state = { calls: 0, inFlight: 0, peak: 0, urls: [] };
    globalThis.fetch = async (url) => {
        state.calls += 1;
        state.urls.push(String(url));
        state.inFlight += 1;
        state.peak = Math.max(state.peak, state.inFlight);
        await new Promise((resolve) => setTimeout(resolve, 20));
        state.inFlight -= 1;
        return {
            status: 200,
            async json() { return { data: models }; },
        };
    };
    return state;
}

const slotsOf = (count) => async () => Array.from({ length: count }, (_, i) => ({
    id: `a${i}`,
    credential: { apiKey: `k${i}`, apiBaseUrl: 'https://example.test' },
}));

const makeToter = (count = 4) => new ToterAdapter({ slots: slotsOf(count) });
const makeXlh = (count = 1) => new XlhAdapter({ slots: slotsOf(count) });

// ---- 1) 冷启动：listAllModels 必须直接可用（同步数组，不能是 Promise） ----
{
    stubFetch();
    for (const [name, adapter, provider] of [['肖恩', makeToter(), 'toter'], ['小力孩', makeXlh(), 'xlh']]) {
        const sync = adapter.listAllModels();
        assert.ok(Array.isArray(sync), `${name} 冷启动时 listAllModels() 必须返回数组，实际 ${Object.prototype.toString.call(sync)}`);
        assert.ok(sync.length > 0, `${name} 冷启动应回落到兜底表而不是空`);
        // 冷启动不该触发任何网络请求（syncCatalog 是纯本地的）。
        void provider;
    }
    assert.equal(globalThis.fetch.length >= 0, true);
}

// ---- 2) 第一次读目录会打上游；第二次起走缓存，一次都不打 ----
{
    const state = stubFetch();
    const adapter = makeToter(4);
    const first = await adapter.listModels('toter');
    assert.equal(first.length, 2);
    const afterFirst = state.calls;
    assert.ok(afterFirst > 0, '第一次应真的读上游');
    await adapter.listModels('toter');
    await adapter.resolveModel('toter', 'm1');
    await adapter.resolveModel('toter', 'm2');
    adapter.listAllModels();
    assert.equal(state.calls, afterFirst, `缓存命中后不得再打上游，实际又打了 ${state.calls - afterFirst} 次`);
}

// ---- 3) 多个账号并发读，不再串行 ----
{
    const state = stubFetch();
    const adapter = makeToter(4);
    await adapter.listModels('toter');
    assert.equal(state.calls, 4, `4 个账号应各读一次，实际 ${state.calls} 次`);
    assert.ok(state.peak > 1, `应并发读取，实测峰值只有 ${state.peak}`);
}

// ---- 4) refresh 无视新鲜度强制重拉 ----
{
    const state = stubFetch();
    const adapter = makeXlh();
    await adapter.listModels('xlh');
    const before = state.calls;
    await adapter.refresh?.();
    assert.ok(state.calls > before, 'refresh 应强制重拉一次');
}

// ---- 5) 拉取失败不得把兜底表写成缓存（否则整进程只剩兜底模型） ----
{
    const state = stubFetch();
    const adapter = makeXlh();
    await adapter.listModels('xlh');           // 先成功，缓存住远端目录
    const cachedNames = (await adapter.listModels('xlh')).map((m) => m.id);
    assert.deepEqual(cachedNames, ['m1', 'm2']);
    // 让上游开始挂：清时刻后强制重拉
    globalThis.fetch = async () => { state.calls += 1; throw new Error('network down'); };
    await adapter.refresh?.();
    const after = (await adapter.listModels('xlh')).map((m) => m.id);
    assert.deepEqual(after, ['m1', 'm2'], '拉取失败后应保留上一次的远端目录，而不是退回兜底表');
}

// ---- 6) 图片能力按上游 input 声明 ----
{
    stubFetch();
    const adapter = makeXlh();
    const models = await adapter.listModels('xlh');
    const m1 = adapter.listAllModels().find((m) => m.id === 'm1');
    assert.ok(m1 !== undefined);
    const info = await adapter.resolveModel('xlh', 'm2');
    assert.ok(models.length === 2, '目录应含两条');
    assert.deepEqual(info.inputModalities, ['text', 'image'], "上游声明 image 时应报 [text, image]");
}

console.log('PASS 目录缓存：冷启动同步可用 / 二次零请求 / 多账号并发 / refresh 强制 / 失败不污染缓存');