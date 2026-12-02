// 「候选全空」时的报错必须说真话用例。
// 运行：node tools/verify/mixed-reject-reasons.mjs（需在隔离根下跑，要解析 @deepseek-ai/dsh-llm）
//
// 守的是 2026-12-02 实测故障（用户报障「链路自己停了」）：
//
//   7 个候选**同时**出局，但原因**是混的** ——
//   1 个首字超时冷却、1 个零输出冷却、4 个上游限流/额度冷却、1 个账号为空。
//
//   旧实现只在 `prepareCall` 里用 `isTargetCooldownEvery` **反推**，而它的判据是
//   「**全部**成员落在**同一张**冷却表」—— 混着的时候没有任何一张表覆盖全员，
//   于是全部落空，掉到最后那条通用文案：
//
//     「当前没有任何可用候选（渠道被关闭、模型被关、所有渠道都无可用账号，
//       或该模型的候选在聚合面板里未参与轮换）」
//
//   四种原因**一个都不对** ⇒ 用户被指去查账号、查开关，方向全错。
//
// 本用例锁两件事：
//   1) 全员临时冷却（混合来源）⇒ 必须说「临时冷却 + 最快多久恢复」，且**不得**
//      说成「渠道被关闭 / 无可用账号」；
//   2) 真的混了「账号为空」这种非临时原因 ⇒ 必须**逐条**列出来，不许只给一个清单。
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { LlmError } from '@deepseek-ai/dsh-llm';

const NOW = 1_700_000_000_000;
const MIN = 60_000;

/** 造一个 adapter。members 决定链路成员；probes 决定各候选被判成什么。 */
function makeAdapter(members) {
    const combo = {
        id: 'combo:test', name: 'test', enabled: true,
        models: members.map(([provider, model]) => ({ provider, model })),
        strategy: 'fallback', stickyLimit: 1, order: 'expiry',
        expiryOnly: false, firstTokenTimeoutMs: 20_000,
        rankCacheMs: 600_000, lockRounds: 3, demoteOnError: true,
    };
    const adapter = new AggregateAdapter(
        { logger: { warn() {}, info() {}, error() {} } },
        { comboStore: { load: () => [combo] }, now: () => NOW },
    );
    adapter.catalog = [combo];
    // 走真实 `candidatesFor`：只有这条路径会记账（测试直接注入 targets 会绕过它）。
    adapter.resolveModel = async () => ({ provider: 'aggregate', id: 'combo:test', name: 'test' });
    adapter.ensureCatalog = async () => {};
    adapter.syncOverridesRevision = () => {};
    return adapter;
}

/** 把所有成员都塞进「账号池说没有可用账号」那一档（最省事的「全空」造法）。 */
function denyAllAccounts(adapter) {
    adapter.options.accountPool = {
        providerClosedFor: () => false,
        getAvailableAccount: async () => null,
        disabledModelsFor: () => ({}),
    };
}

// ── 1) 全员临时冷却（混合来源）⇒ 必须说「临时冷却」，不许甩通用文案 ──────────
{
    const adapter = makeAdapter([['buddy', 'm1'], ['loomy', 'm2'], ['trae', 'm3']]);
    // 三家都「有可用账号」，各自的出局原因由下面三张表决定（互不相同）。
    adapter.options.accountPool = {
        providerClosedFor: () => false,
        getAvailableAccount: async () => ({ id: 'acc' }),
        disabledModelsFor: () => ({}),
    };
    // ⚠️ 必须让 `WIRED_EXPIRY_PROVIDERS` 里的渠道走探针并成功，否则它们会因
    //    `UNUSABLE`（无余额）出局，测不到冷却那条路。
    adapter.options.expiryProbe = async () => NOW + 10 * 24 * 3600 * 1000;
    // ① 首字超时冷却（3 分钟）
    adapter.firstTokenCooldowns.set('buddy\u0000m1', NOW + 2 * MIN);
    // ② 零输出冷却（10 分钟）
    adapter.zeroOutputCooldowns.set('loomy\u0000m2', NOW + 8 * MIN);
    // ③ 上一轮失败冷却（限流 15 分钟）
    adapter.failureMemory.set('trae\u0000m3', NOW + 14 * MIN);

    let caught;
    try {
        await adapter.prepareCall('aggregate', 'combo:test');
    }
    catch (e) {
        caught = e;
    }
    assert.ok(caught instanceof LlmError, '应抛 LlmError');
    const msg = String(caught.message);
    assert.match(msg, /临时冷却/, '必须点明「临时冷却」');
    assert.match(msg, /自动恢复|分钟后恢复/, '必须给出恢复时间');
    assert.ok(!/渠道被关闭|无可用账号/.test(msg),
        '不得把「临时冷却」说成「渠道被关闭 / 无可用账号」（那会把用户引去查账号和开关）');
    assert.equal(caught.code, 'RATE_LIMIT', '临时冷却应归到可重试的 RATE_LIMIT');
}

// ── 2) 原因混着（有临时、有真不可用）⇒ 必须逐条列出，不许只给四种可能 ────────
{
    const adapter = makeAdapter([['buddy', 'm1'], ['loomy', 'm2'], ['raccoon', 'm3']]);
    adapter.options.expiryProbe = async () => NOW + 10 * 24 * 3600 * 1000;
    // buddy：首字超时冷却（临时）
    adapter.firstTokenCooldowns.set('buddy\u0000m1', NOW + 2 * MIN);
    // loomy：上一轮限流冷却（临时）
    adapter.failureMemory.set('loomy\u0000m2', NOW + 14 * MIN);
    // raccoon：账号池说这个模型上没有任何可用账号（真不可用，非临时）。
    //   ⚠️ 只对它返回 null，另外两家必须返回真实账号 —— 否则测不到「混合」。
    adapter.options.accountPool = {
        providerClosedFor: () => false,
        getAvailableAccount: async (provider) => (provider === 'raccoon' ? null : { id: 'acc' }),
        disabledModelsFor: () => ({}),
    };

    let caught;
    try {
        await adapter.prepareCall('aggregate', 'combo:test');
    }
    catch (e) {
        caught = e;
    }
    assert.ok(caught instanceof LlmError);
    const msg = String(caught.message);
    assert.match(msg, /逐条原因/, '混合原因必须逐条列出');
    assert.match(msg, /临时冷却/, '应说出 buddy 的首字超时冷却');
    assert.match(msg, /冷却中/, '应说出 loomy 的限流冷却');
    assert.match(msg, /可用账号/, '应说出 raccoon 真的没有可用账号');
    // 混合时**不能**用「全员临时冷却」那句话（raccoon 不是临时问题）。
    assert.ok(!/全部处于临时冷却/.test(msg), '有真不可用时不得说成「全部临时冷却」');
}

// ── 3) 全员真不可用 ⇒ 保持原文案（不误报成冷却） ───────────────────────────
{
    const adapter = makeAdapter([['buddy', 'm1'], ['loomy', 'm2']]);
    denyAllAccounts(adapter);
    adapter.options.expiryProbe = async () => NOW + 10 * 24 * 3600 * 1000;

    let caught;
    try {
        await adapter.prepareCall('aggregate', 'combo:test');
    }
    catch (e) {
        caught = e;
    }
    assert.ok(caught instanceof LlmError);
    const msg = String(caught.message);
    assert.ok(!/临时冷却/.test(msg), '真没账号时不得说成「临时冷却」');
    assert.match(msg, /可用账号|逐条原因/, '应指向「没有可用账号」这个真原因');
}

console.log('mixed-reject-reasons ✓ 全员临时冷却说真话 / 混合逐条列 / 真不可用不误报');