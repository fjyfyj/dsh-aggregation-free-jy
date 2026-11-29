// 模型参数覆盖 → 聚合派生缓存联动的用例。
// 运行：node tools/verify/override-invalidation.mjs（需能解析 @deepseek-ai/dsh-llm，故在隔离根下跑）
//
// 守的是 2026-11-29 的真实报障：
//   用户在「模型参数」里把小力孩 / toter 的上下文窗口改成 1,000,000，
//   直连模型立刻生效，但**聚合链路仍报 200,000（兜底值）**。
// 根因：聚合的 capabilityCache / contextWindowCache **没有 TTL**，只在 refreshCatalog
//   时清空；用户改参数时没有任何东西通知它们 ⇒ 读到的是按旧参数算出的窗口。
//   后果：「我明明改了 1M，它却没用」，且完全静默。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import {
    createModelOverrides,
    setActiveModelOverrides,
    overridesRevision,
    activeModelOverride,
} from '../../lib/model-overrides.js';

// ---- 1) 修订号：只在真的写入 / 清除时 +1 ----
{
    const before = overridesRevision();
    const store = createModelOverrides(null); // 不落盘
    setActiveModelOverrides(store);

    store.set('toter', 'deepseek-v4.1-flash', { contextWindow: 1_000_000 });
    assert.equal(overridesRevision(), before + 1, 'set 应让修订号 +1');
    assert.equal(activeModelOverride('toter', 'deepseek-v4.1-flash')?.contextWindow, 1_000_000);

    store.set('toter', 'deepseek-v4.1-flash', { contextWindow: 2_000_000 });
    assert.equal(overridesRevision(), before + 2, '再次 set 也应 +1（值变了要能被看见）');

    store.clear('toter', 'deepseek-v4.1-flash');
    assert.equal(overridesRevision(), before + 3, 'clear 应让修订号 +1');
    assert.equal(activeModelOverride('toter', 'deepseek-v4.1-flash'), undefined);

    // 读操作绝不能改修订号（否则每轮都在清缓存，等于没有缓存）。
    const afterRead = overridesRevision();
    void activeModelOverride('toter', 'deepseek-v4.1-flash');
    void store.list();
    assert.equal(overridesRevision(), afterRead, '读操作不得改变修订号');
}

// ---- 2) 聚合：修订号一变，能力 / 窗口 / 候选序缓存全部作废 ----
{
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [] }, now: () => 1_700_000_000_000 },
    );

    // ⚠️ **先对齐修订号**：首次同步时 `overridesRevisionSeen` 是 -1，必然会清一次
    //    （真实场景里那时缓存本来就是空的）。要先对齐，才能单独验证「没变化不清」。
    adapter.syncOverridesRevision();

    // 伪造「按旧参数算出来的」缓存内容。
    adapter.capabilityCache.set('toter\u0000deepseek-v4.1-flash', {
        efforts: [], imageCapable: false, resolved: true,
    });
    adapter.capabilityFailureCache.set('xlh\u0000x', 1_700_000_000_000);
    adapter.contextWindowCache.set('combo:deepseek-4-1-flash', {
        window: 200_000, at: 1_700_000_000_000, degraded: true,
    });
    adapter.choiceCache.set('combo:x\u0000fp', { at: 1_700_000_000_000, targets: [] });

    // 修订号没变 ⇒ 缓存必须留着（否则「缓存」形同虚设）。
    adapter.syncOverridesRevision();
    assert.equal(adapter.capabilityCache.size, 1, '修订号未变时不得清缓存（否则缓存形同虚设）');
    assert.equal(adapter.contextWindowCache.size, 1, '修订号未变时窗口缓存也不得清');

    // 用户改了一个参数 ⇒ 缓存必须全部作废。
    const store = createModelOverrides(null);
    setActiveModelOverrides(store);
    adapter.syncOverridesRevision(); // 先对齐到当前号
    store.set('toter', 'deepseek-v4.1-flash', { contextWindow: 1_000_000 });
    adapter.syncOverridesRevision();

    assert.equal(adapter.capabilityCache.size, 0, '改参数后能力缓存必须清空（它是按旧参数算的）');
    assert.equal(adapter.capabilityFailureCache.size, 0, '失败短缓存也一并清（同一批推导）');
    assert.equal(adapter.contextWindowCache.size, 0, '窗口缓存必须清空（交集要重算）');
    assert.equal(adapter.choiceCache.size, 0, '候选序缓存必须清空（参与轮换的判定可能变）');

    // 重复同步不得反复清（幂等）。
    adapter.capabilityCache.set('k', { efforts: [], imageCapable: true, resolved: true });
    adapter.syncOverridesRevision();
    assert.equal(adapter.capabilityCache.size, 1, '同一修订号重复同步不得清缓存');
}

// ---- 3) 端到端：窗口交集必须吃进用户覆盖值 ----
// 用替身 ctx.llm.resolveModelInfo 模拟「目录不声明窗口，但用户覆盖成 1M」。
{
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [] }, now: () => 1_700_000_000_000 },
    );
    const store = createModelOverrides(null);
    setActiveModelOverrides(store);
    store.set('toter', 'deepseek-v4.1-flash', { contextWindow: 1_000_000 });

    adapter.ctx = {
        logger: { warn() {}, info() {}, error() {} },
        llm: {
            // 真实宿主这里会经 model-catalog 读到覆盖 ⇒ 返回 1M。
            async resolveModelInfo(provider, model) {
                const ov = activeModelOverride(provider, model);
                const win = ov?.contextWindow ?? (provider === 'qodercn' ? 1_000_000 : undefined);
                return win === undefined ? { provider, id: model, name: model } : {
                    provider, id: model, name: model, context: { contextWindow: win },
                };
            },
        },
    };

    const members = [
        { provider: 'qodercn', model: 'dfmodel' },
        { provider: 'toter', model: 'deepseek-v4.1-flash' },
    ];
    // ⚠️ **必须给一个真实形状的 catalog**：`contextWindowFor` 用
    //    `maxAttemptsFor(this.catalog)` 给候选封顶，而它取的是「所有链路里最长成员数」。
    //    catalog 为空 ⇒ `maxAttemptsFor` 返回 1 ⇒ 只解析第一个候选，
    //    后面那个（本例里正是 toter）**根本不会被解析** —— 那样测的就不是交集了。
    adapter.catalog = [{ id: 'combo:deepseek-4-1-flash', name: 'x', models: members }];
    const win = await adapter.contextWindowFor('combo:deepseek-4-1-flash', members);
    assert.equal(win, 1_000_000,
        `窗口应取交集（含用户覆盖值 1M），实际 ${win}；等于 200000 说明又落回兜底值了`);

    // 用户把其中一家改小 ⇒ 交集必须跟着变小（证明缓存确实被清、重新算过）。
    store.set('toter', 'deepseek-v4.1-flash', { contextWindow: 131_072 });
    const win2 = await adapter.contextWindowFor('combo:deepseek-4-1-flash', members);
    assert.equal(win2, 131_072,
        `改小覆盖值后交集应变成 131072，实际 ${win2}；说明改参数没有触发窗口重算`);
}

console.log('PASS 参数覆盖联动：修订号单调 / 缓存按需失效 / 窗口交集吃进用户覆盖值 / 改小后重算');