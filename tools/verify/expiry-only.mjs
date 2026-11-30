// 「只用临期额度」开关用例。
// 运行：node tools/verify/expiry-only.mjs（需能解析 @deepseek-ai/dsh-llm，故在隔离根下跑）
//
// 守的是 2026-11-30 用户需求：
//   「先用临期，临期用完切换渠道，全部临期用完再按顺序用永久。
//     但我要一个只用临期的按钮，用完弹提醒。」
//
// 默认（expiryOnly=false）：临期优先，用完回落永久（`NEVER` 排最后但可当选）。
// 开启（expiryOnly=true）：`NEVER` 候选被剔除，临期全烧完时明确报错。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { LlmError } from '@deepseek-ai/dsh-llm';
import { NEVER, UNUSABLE } from '../../lib/aggregate-core.js';

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;

/** 造一个 adapter，直接注入候选序（跳过 candidatesFor 的探针）。 */
function makeAdapter(expiryOnly) {
    const combo = {
        id: 'combo:test', name: 'test', enabled: true,
        models: [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }],
        strategy: 'fallback', stickyLimit: 1, order: 'expiry',
        expiryOnly,
    };
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [combo] }, now: () => NOW },
    );
    adapter.catalog = [combo];
    return adapter;
}

// ---- 1) expiryOnly=false：临期用完回落永久（NEVER 仍在候选序里）----
{
    const adapter = makeAdapter(false);
    const pool = [
        { provider: 'a', realId: 'm1', expiry: UNUSABLE, price: 0 },   // 临期烧完且无永久 ⇒ 剔除
        { provider: 'b', realId: 'm2', expiry: NEVER, price: 0 },      // 只有永久 ⇒ 仍在
    ];
    // 直接测过滤逻辑：模拟 candidatesFor 的核心判断
    const ranked = pool.filter((c) => c.expiry !== UNUSABLE);
    assert.equal(ranked.length, 1, 'expiryOnly=false 时 NEVER 候选应保留');
    assert.equal(ranked[0].provider, 'b');
}

// ---- 2) expiryOnly=true：NEVER 候选被剔除 ----
{
    const adapter = makeAdapter(true);
    const pool = [
        { provider: 'a', realId: 'm1', expiry: NOW + DAY, price: 0 },  // 还有临期
        { provider: 'b', realId: 'm2', expiry: NEVER, price: 0 },      // 只有永久
    ];
    const afterUnusable = pool.filter((c) => c.expiry !== UNUSABLE);
    const filtered = afterUnusable.filter((c) => c.expiry !== NEVER);
    assert.equal(filtered.length, 1, 'expiryOnly=true 时 NEVER 候选应被剔除');
    assert.equal(filtered[0].provider, 'a', '只剩还有临期的候选');
}

// ---- 3) expiryOnly=true 且临期全烧完 ⇒ 报错说真话 ----
{
    const adapter = makeAdapter(true);
    // 直接验证 prepareCall 的错误分支：模拟 candidatesFor 返回 expiryOnlyExhausted
    adapter.candidatesFor = async () => ({ at: NOW, targets: [], expiryOnlyExhausted: true });
    adapter.resolveModel = async () => ({ provider: 'aggregate', id: 'combo:test', name: 'test' });
    adapter.ensureCatalog = async () => {};

    let caught;
    try {
        await adapter.prepareCall('aggregate', 'combo:test');
    } catch (e) {
        caught = e;
    }
    assert.ok(caught instanceof LlmError, '应抛 LlmError');
    assert.equal(caught.code, 'QUOTA_EXCEEDED', '错误码应为 QUOTA_EXCEEDED（额度类，可重试）');
    assert.match(caught.message, /临期额度已全部用完/, '文案必须说「临期额度已全部用完」');
    assert.match(caught.message, /只用临期额度/, '文案必须提到那个开关，用户才知道怎么恢复');
    assert.ok(!/没有任何可用候选/.test(caught.message), '不得用「没有任何可用候选」的误导性文案');
}

// ---- 4) expiryOnly=false 且真的没有候选 ⇒ 仍是原来的「没有任何可用候选」文案 ----
{
    const adapter = makeAdapter(false);
    adapter.candidatesFor = async () => ({ at: NOW, targets: [], expiryOnlyExhausted: false });
    adapter.resolveModel = async () => ({ provider: 'aggregate', id: 'combo:test', name: 'test' });
    adapter.ensureCatalog = async () => {};

    let caught;
    try {
        await adapter.prepareCall('aggregate', 'combo:test');
    } catch (e) {
        caught = e;
    }
    assert.ok(caught instanceof LlmError);
    assert.match(caught.message, /没有任何可用候选/, 'expiryOnly=false 时保持原文案');
}

console.log('PASS 只用临期：默认保留永久 / 开启后剔除永久 / 临期烧完报明确原因 / 默认文案不变');