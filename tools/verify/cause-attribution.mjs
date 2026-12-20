// 「额度确认用尽」vs「查不到」的归因链必须真的通到所有渠道，且文案一致。
//
// ## 2026-12-17 实测到的三个真问题
//
// ① `aggregate-adapter.js` 的 `rejectedWhy` 映射只认 `unknown` / `no-account`，
//    **把 `lastReasonOf` 明确上报的 `exhausted` 丢掉了**（落到默认值）。
// ② 同一个 `no-balance` 两处文案**相反**：拒绝原因说「额度已确认用尽（余额为 0）」，
//    诊断标签说「查不到额度（可能已用尽）」。且拿不到归因时默认落 `no-balance`
//    ⇒ 把「不知道」说成「确认用尽」。
// ③ `reportCause` 只接到了 buddy 系 / lobsterai / trae / qoder 四家，其余 8 家
//    （accio、loomy、xlh、raccoon、codearts、zcode、officeace、modelscope）
//    的折算原语在查询失败时直接 `catch` 返回 `UNUSABLE` ⇒ 探针一律判成
//    `exhausted`。实测 accio 的 token 已过期（`NOT_LOGIN`），却被标成「确认用尽」。
//
// ## 判据
//
// 1. 探针真跑：查询失败（抛错/余额 null）⇒ `lastReasonOf` 是 `unknown`，
//    确认无可用包 ⇒ `exhausted`；**没上报成因** ⇒ 按 `unknown` 处理（不谎称用尽）。
// 2. adapter 映射：`exhausted → no-balance`、`unknown → balance-unknown`、
//    `undefined → balance-unknown`（不默认成用尽）。
// 3. 标签表与面板文案必须**一致**：`no-balance` 是「确认用尽」，`balance-unknown`
//    是「查不到」。
// 4. 所有接进 `WIRED_EXPIRY_PROVIDERS` 的渠道，其 `provider-expiry` 接线都必须
//    把 `reportCause` 透传下去（源码普查，防漏接）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createExpiryProbe, WIRED_EXPIRY_PROVIDERS } from '../../lib/aggregate-expiry.js';
import { AggregateAdapter, ORDER_UNAVAILABLE_LABELS } from '../../lib/aggregate-adapter.js';
import { UNUSABLE } from '../../lib/aggregate-core.js';
import { registerProviderRuntime, clearProviderRuntimes } from '../../lib/provider-runtime.js';

const quiet = { warn() {}, info() {}, error() {} };
const NOW = 1_700_000_000_000;

/**
 * 注册一个临时的测试 provider 到全局 registry（`credentialExpiry` 走的是
 * `runtimeOf(provider)`，不是 options 注入）。
 *
 * ⚠️ 必须用**在 `WIRED_EXPIRY_PROVIDERS` 白名单里**的真 provider id：
 * 探针对未接入的 id 会直接短路返回 `UNUSABLE`（且不写归因）。
 * ⚠️ `registerProviderRuntime` 对已存在的 id 会跳过（保留先注册者），
 * 所以每次用不同 id，跑完 `clearProviderRuntimes()` 复原。
 */
function registerDemo(id, credentialExpiry) {
    registerProviderRuntime({
        descriptor: { id, name: id },
        expiry: { credentialExpiry },
    });
}

// ── 判据 1：探针归因 ───────────────────────────────────────────────────────
{
    const pool = {
        async listAvailableCredentials() {
            return [{ entry: { id: 'a1' }, credential: {} }];
        },
    };
    const modelIdOf = async () => 'm1';

    // (a) 原语抛错 ⇒ unknown
    {
        registerDemo('loomy', async () => { throw new Error('network down'); });
        const probe = createExpiryProbe(pool, modelIdOf, { budgetMs: 0 });
        assert.equal(await probe('loomy'), UNUSABLE);
        assert.equal(probe.lastReasonOf('loomy'), 'unknown', '查询抛错必须归因为 unknown（查不到）');
    }

    // (b) 原语返回 UNUSABLE 但**没有上报 cause** ⇒ 按 unknown（不谎称用尽）
    {
        registerDemo('xlh', async () => UNUSABLE);
        const probe = createExpiryProbe(pool, modelIdOf, { budgetMs: 0 });
        assert.equal(await probe('xlh'), UNUSABLE);
        assert.equal(probe.lastReasonOf('xlh'), 'unknown',
            '没上报成因 ⇒ 保守按「查不到」，不得默认成 exhausted');
    }

    // (c) 原语明确上报 exhausted ⇒ exhausted
    {
        registerDemo('toter', async (_c, context) => { context.reportCause('exhausted'); return UNUSABLE; });
        const probe = createExpiryProbe(pool, modelIdOf, { budgetMs: 0 });
        assert.equal(await probe('toter'), UNUSABLE);
        assert.equal(probe.lastReasonOf('toter'), 'exhausted', '明确上报 exhausted ⇒ 归因为确认用尽');
    }

    // (d) 原语明确上报 unknown ⇒ unknown
    {
        registerDemo('raccoon', async (_c, context) => { context.reportCause('unknown'); return UNUSABLE; });
        const probe = createExpiryProbe(pool, modelIdOf, { budgetMs: 0 });
        assert.equal(await probe('raccoon'), UNUSABLE);
        assert.equal(probe.lastReasonOf('raccoon'), 'unknown', '明确上报 unknown ⇒ 归因为查不到');
    }
    clearProviderRuntimes();
}

// ── 判据 2：adapter 映射（真跑 candidatesFor，看 rejectedWhy）──────────────
{
    async function rejectedKindFor(reason) {
        /* ⚠️ provider 必须在 `WIRED_EXPIRY_PROVIDERS` 白名单里：未接入的渠道
           折算直接返回 `NEVER`（可用），根本不会进 `rejectedWhy`。 */
        const combo = {
            id: 'combo:t', name: 't', enabled: true,
            models: [{ provider: 'loomy', model: 'm1' }],
            strategy: 'fallback', stickyLimit: 1, order: 'expiry', expiryOnly: false,
        };
        const adapter = new AggregateAdapter(
            { logger: quiet },
            {
                comboStore: { load: () => [combo] },
                now: () => NOW,
                expiryProbe: async () => UNUSABLE,
                providerClosedFor: () => false,
                accountPool: {
                    getAvailableAccount: async () => ({ id: 'a1' }),
                    disabledModelsFor: () => new Set(),
                },
            },
        );
        adapter.catalog = [combo];
        // 探针对象要带 lastReasonOf（与真实探针同形）
        adapter.options.expiryProbe = Object.assign(async () => UNUSABLE, {
            lastReasonOf: () => reason,
        });
        const res = await adapter.candidatesFor('combo:t');
        const why = res.rejectedWhy.get('loomy\u0000m1');
        return why?.kind;
    }
    assert.equal(await rejectedKindFor('exhausted'), 'no-balance',
        'exhausted 必须映射成 no-balance（确认用尽）—— 旧实现把它丢掉了');
    /* ⚠️ 2026-12-20 起「查不到」改为**降级放行**（不再剔除），故 kind 变成
       `balance-downgraded`（仍是「查不到」语义，只是处置从剔除改成排最后）。
       见 `aggregate-adapter.js` 的 `EXPIRY_UNKNOWN_POLICY`。 */
    assert.equal(await rejectedKindFor('unknown'), 'balance-downgraded',
        'unknown 必须映射成 balance-downgraded（查不到 ⇒ 降级排最后）');
    assert.equal(await rejectedKindFor('no-account'), 'no-account',
        'no-account 必须映射成 no-account');
    assert.equal(await rejectedKindFor(undefined), 'balance-downgraded',
        '拿不到归因时必须落 balance-downgraded（查不到），不得默认成确认用尽');
}

// ── 判据 3：标签表与面板文案一致 ────────────────────────────────────────────
{
    assert.ok(ORDER_UNAVAILABLE_LABELS['no-balance']?.includes('用尽'),
        `no-balance 标签必须是「确认用尽」语义，实际：${ORDER_UNAVAILABLE_LABELS['no-balance']}`);
    assert.ok(!/可能已用尽/.test(ORDER_UNAVAILABLE_LABELS['no-balance'] ?? ''),
        'no-balance 标签不得再写「可能已用尽」（那是「查不到」的含糊说法）');
    assert.ok(ORDER_UNAVAILABLE_LABELS['balance-unknown']?.includes('查不到'),
        `balance-unknown 标签必须说「查不到」，实际：${ORDER_UNAVAILABLE_LABELS['balance-unknown']}`);
    assert.ok(ORDER_UNAVAILABLE_LABELS['balance-downgraded']?.includes('查不到'),
        `balance-downgraded 标签也必须说「查不到」，实际：${ORDER_UNAVAILABLE_LABELS['balance-downgraded']}`);
    assert.ok(ORDER_UNAVAILABLE_LABELS['balance-downgraded']?.includes('降级'),
        'balance-downgraded 必须说明「已降级」（用户得知道这轮是按猜的排的）');
    assert.ok(!ORDER_UNAVAILABLE_LABELS['balance-downgraded']?.includes('用尽'),
        'balance-downgraded 不得出现「用尽」（那是 no-balance 的语义）');

    const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
    const noBal = /case 'no-balance': return '([^']+)'/.exec(html)?.[1] ?? '';
    const unknown = /case 'balance-unknown': return '([^']+)'/.exec(html)?.[1] ?? '';
    assert.ok(noBal.includes('用尽'), `面板 no-balance 文案必须是「确认用尽」，实际：${noBal}`);
    assert.ok(unknown.includes('查不到'), `面板 balance-unknown 文案必须说「查不到」，实际：${unknown}`);
    assert.equal(noBal, ORDER_UNAVAILABLE_LABELS['no-balance'],
        '面板与后端标签表的 no-balance 文案必须逐字一致');
    assert.equal(unknown, ORDER_UNAVAILABLE_LABELS['balance-unknown'],
        '面板与后端标签表的 balance-unknown 文案必须逐字一致');
}

// ── 判据 4：provider-expiry 接线普查 —— 每家都必须能上报 cause ─────────────
{
    const src = readFileSync(new URL('../../lib/provider-expiry.js', import.meta.url), 'utf8');
    // 剥注释，避免注释里提到 reportCause 造成假绿
    const code = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
    // 找出所有 credentialExpiry 条目，逐一确认它们调用的原语接受 reportCause
    // （简单可靠的做法：接线里出现 reportCause 的条目数 ≥ 白名单里的渠道数）
    const count = (code.match(/reportCause/g) ?? []).length;
    assert.ok(count >= WIRED_EXPIRY_PROVIDERS.length,
        `provider-expiry 里透传 reportCause 的次数（${count}）少于白名单渠道数（${WIRED_EXPIRY_PROVIDERS.length}）`
        + ' —— 有渠道的折算原语接不到成因上报，会把「查不到」误判成「确认用尽」');

    // 每个折算原语的签名必须能接 reportCause（否则接线传了也被忽略）
    const expirySrc = readFileSync(new URL('../../lib/aggregate-expiry.js', import.meta.url), 'utf8');
    const primitiveNames = [
        'loomyExpiry', 'xlhExpiry', 'toterExpiry', 'raccoonExpiry', 'codeArtsExpiry',
        'zcodeExpiry', 'accioExpiry', 'officeaceExpiry', 'modelscopeExpiry',
        'marvisExpiry', 'autoclawExpiry', 'monkeycodeExpiry', 'baizhiExpiry',
        'astudioExpiry', 'minimaxExpiry', 'buddyExpiry', 'lobsteraiExpiry', 'traeExpiry', 'qoderExpiry',
    ];
    for (const name of primitiveNames) {
        const re = new RegExp(`export async function ${name}\\(([\\s\\S]*?)\\)\\s*\\{`);
        const m = re.exec(expirySrc);
        assert.ok(m !== null, `找不到原语 ${name}`);
        const params = m[1];
        assert.ok(/reportCause|causeReporter/.test(params) || /context\b/.test(params),
            `${name} 的签名必须接受 reportCause（或 context.reportCause）`);
    }
}

console.log('cause-attribution: ok');
