import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { AggregateAdapter, ORDER_UNAVAILABLE_LABELS, EXPIRY_UNKNOWN_POLICY } from '../../lib/aggregate-adapter.js';
import { NEVER, UNUSABLE } from '../../lib/aggregate-core.js';

// 「余额查不到」不得把整条链路打掉（用户 2026-12-20 报障）。
//
// ## 用户原话
//
// > 「通常是在我关手机的时候，但是我关手机了，它应该还是可以正常运行才对，
// >   DSH 都在正常运行」
//
// 报错：`combo:1` 当前没有可用候选 —— 7 家全是「余额查不到（探针超时或上游未返回余额）」
//
// ## 根因
//
// 手机锁屏后 Android 限后台联网 ⇒ 8 秒探针预算（`EXPIRY_PROBE_BUDGET_MS`）内
// 没有任何渠道返回 ⇒ 全部折算成 `UNUSABLE` ⇒ 候选表空。更糟的是 `UNUSABLE` 会被
// `cacheAndReturn` 缓存 60 秒（`EXPIRY_CACHE_TTL_MS`）⇒ 解锁后重发仍撞上。
//
// ## 契约
//
// ① 「查不到」（`unknown` / 无归因）⇒ **降级成 `NEVER`**：可当选、排最后，不剔除；
// ② 「确认用尽」（`exhausted`）与「没账号」（`no-account`）**仍剔除** —— 那是确定事实；
// ③ 降级必须留痕（`rejectedWhy` 记 `balance-downgraded`），不能假装探针成功；
// ④ 探针正常时排序不变（临期升序在前，降级的那家垫底）。

const NOW = Date.now();

/** 造一个探针：同一轮里对每个渠道都返回 `UNUSABLE`，并上报指定原因。 */
function adapterWith(reason, accounts = {}) {
    const probe = async () => UNUSABLE;
    probe.lastReasonOf = (provider) => accounts[provider] ?? reason;
    const combo = {
        id: 'combo:t', name: 't', enabled: true,
        models: [
            { provider: 'trae', model: 'm1' },
            { provider: 'loomy', model: 'm2' },
        ],
        strategy: 'fallback', stickyLimit: 1, order: 'expiry', expiryOnly: false,
    };
    const adapter = new AggregateAdapter(
        { logger: { info() {}, warn() {}, debug() {}, error() {} } },
        {
            comboStore: { load: () => [combo] },
            now: () => NOW,
            expiryProbe: probe,
            providerClosedFor: () => false,
            accountPool: {
                getAvailableAccount: async () => ({ id: 'a1' }),
                disabledModelsFor: () => new Set(),
            },
        },
    );
    adapter.catalog = [combo];
    return adapter;
}

// ── ① 查不到 ⇒ 降级成 NEVER，候选表**不为空** ─────────────────────────────
{
    assert.equal(EXPIRY_UNKNOWN_POLICY, 'downgrade', '默认策略必须是「降级放行」');

    const adapter = adapterWith('unknown');
    const res = await adapter.candidatesFor('combo:t');
    assert.notEqual(res.targets.length, 0,
        '探针全查不到时**不得**清空候选表（用户原症状就是「当前没有可用候选」）');
    assert.equal(res.targets.length, 2, '两家都应该还在候选里（只是排最后）');
    for (const target of res.targets) {
        assert.equal(target.expiry, NEVER,
            `${target.provider} 查不到时应降级成 NEVER（可当选、无临期信息）`);
        assert.notEqual(target.expiry, UNUSABLE, '也不得保持 UNUSABLE（那会被排序剔除）');
    }
}

// ── ② 确认用尽 / 没账号 仍剔除 ─────────────────────────────────────────────
for (const [reason, kind, label] of [
    ['exhausted', 'no-balance', '确认用尽'],
    ['no-account', 'no-account', '没账号'],
]) {
    const adapter = adapterWith(reason);
    const res = await adapter.candidatesFor('combo:t');
    assert.equal(res.targets.length, 0, `${label}时必须剔除（那是确定事实，不能降级）`);
    const why = res.rejectedWhy.get('trae\u0000m1');
    assert.equal(why?.kind, kind, `${label}的原因应是 ${kind}`);
}

// ── ③ 降级必须留痕 ─────────────────────────────────────────────────────────
{
    const adapter = adapterWith('unknown');
    const res = await adapter.candidatesFor('combo:t');
    const why = res.rejectedWhy.get('trae\u0000m1');
    assert.equal(why?.kind, 'balance-downgraded', '降级那一轮要记 balance-downgraded（不是静默）');
    assert.equal(why?.reason, 'unknown', '要把探针上报的原始原因一起记下');
    assert.match(ORDER_UNAVAILABLE_LABELS['balance-downgraded'] ?? '', /查不到/,
        '标签必须说「查不到」');
    assert.match(ORDER_UNAVAILABLE_LABELS['balance-downgraded'] ?? '', /降级/,
        '标签必须说「已降级」（用户要看得出这轮是猜的）');
}

// ── ④ 归因缺失也降级（老探针不给 lastReasonOf） ────────────────────────────
{
    const probe = async () => UNUSABLE;
    const combo = {
        id: 'combo:t', name: 't', enabled: true,
        models: [{ provider: 'trae', model: 'm1' }],
        strategy: 'fallback', stickyLimit: 1, order: 'expiry', expiryOnly: false,
    };
    const adapter = new AggregateAdapter(
        { logger: { info() {}, warn() {}, debug() {}, error() {} } },
        {
            comboStore: { load: () => [combo] },
            now: () => NOW,
            expiryProbe: probe,
            providerClosedFor: () => false,
            accountPool: {
                getAvailableAccount: async () => ({ id: 'a1' }),
                disabledModelsFor: () => new Set(),
            },
        },
    );
    adapter.catalog = [combo];
    const res = await adapter.candidatesFor('combo:t');
    assert.equal(res.targets.length, 1,
        '老探针不给归因时也必须降级（不能把「不知道」说成「用尽」再剔除）');
}

// ── ⑤ 源码守卫：降级只对 balance-unknown 生效 ──────────────────────────────
{
    const src = readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8');
    assert.match(src, /const downgrade = kind === 'balance-unknown'/,
        '降级判据必须锁死在 balance-unknown（不能顺带放过 exhausted）');
    assert.match(src, /candidate\.expiry = NEVER/, '降级就是把 expiry 置成 NEVER');
    assert.match(src, /DSH_AGGREGATE_EXPIRY_UNKNOWN/, '要留环境变量对照开关（reject 可回退）');
}

console.log('aggregate-balance-unknown-downgrade ✓ 查不到降级排最后 / 用尽与没账号仍剔除 / 留痕 / 老探针也降级');
