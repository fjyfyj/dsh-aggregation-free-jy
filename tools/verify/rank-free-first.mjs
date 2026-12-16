// 候选排序：**免费优先 → 临期升序 → 不按倍率**（用户 2026-12-17 要求）。
//
// ## 用户原话
//
// > 「我发现你那个插件里面写的是，优先使用免费的模型，然后再到临期积分，
// >   然后再到久一点的积分，但是好像我在链路里面使用的时候，你好像不会优先使用免费模型，
// >   …我只需要它的那个按临期积分，然后免费的有优先就行，因为每个渠道商的那个积分倍率，
// >   它所消耗的积分，它的那个标准都是不一样的，所以说我不要求按积分升序。」
//
// ## 实测到的两个真实缺陷（这就是「免费不优先」的成因）
//
// 1. `rankCandidates` 的比较器是
//    `a.expiry !== b.expiry ? a.expiry - b.expiry : a.price - b.price`
//    —— 临期在前、**倍率只是同档临期内的兜底**，从来没有「免费优先」这一档。
//    而链路建池时 `price` 被**硬编码成 0** ⇒ 倍率兜底在链路上恒等，
//    「免费优先」从来就没有生效过。
// 2. `#applyRankCache` 在 `rankCandidates` 之后还会**再按天归并排一次**
//    （`withDayGrouping`），而免费模型通常 `expiry = NEVER` ⇒ 被
//    「跨天时 never 永远排最后」那条规则压回末尾。只改 `rankCandidates` 不够。
//
// ## 判据（三段，各自独立）
//
// 1. **纯函数行为**：`rankCandidates` 里免费候选必须排在任何付费候选之前，
//    即使付费候选今天到期、免费候选永不过期；且倍率**不再影响**顺序。
// 2. **端到端**：真正跑 `candidatesFor`，确认链路给出的 `targets` 里免费那个排第一
//    （这条才覆盖「按天归并」与「缓存序」两条后置排序）。
// 3. **不猜免费**：拿不到渠道目录时不得把付费模型当免费。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { NEVER, UNUSABLE, rankCandidates } from '../../lib/aggregate-core.js';

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;

// ── 判据 1：rankCandidates 纯函数行为 ──────────────────────────────────────
{
    // 付费候选今天到期，免费候选永不过期 ⇒ 免费仍必须排第一
    const pool = [
        { provider: 'paid1', realId: 'm', expiry: NOW + 1000, price: 1, free: false },
        { provider: 'paid2', realId: 'm', expiry: NOW + 2000, price: 0.5, free: false },
        { provider: 'freec', realId: 'fm', expiry: NEVER, price: 0, free: true },
    ];
    const ranked = rankCandidates(pool, undefined);
    assert.equal(ranked[0]?.provider, 'freec',
        '免费候选必须排第一 —— 即使它永不过期、而付费候选今天就要作废');

    // 倍率不得影响同档顺序（用完全相同的 expiry，只差 price）
    const sameExpiry = [
        { provider: 'a', realId: 'm', expiry: NOW + 1000, price: 9, free: false },
        { provider: 'b', realId: 'm', expiry: NOW + 1000, price: 0.1, free: false },
    ];
    const r2 = rankCandidates(sameExpiry, undefined);
    assert.equal(r2[0]?.provider, 'a',
        '倍率不得参与排序：同档临期时应保持声明顺序（a 在前），而不是把便宜的 b 提到前面');

    // 两个免费候选之间仍按临期升序
    const twoFree = [
        { provider: 'f2', realId: 'm', expiry: NOW + 5000, price: 0, free: true },
        { provider: 'f1', realId: 'm', expiry: NOW + 1000, price: 0, free: true },
    ];
    assert.equal(rankCandidates(twoFree, undefined)[0]?.provider, 'f1',
        '同为免费时仍要按临期升序（越早作废越先用）');

    // UNUSABLE 照旧被剔除
    const withDead = [
        { provider: 'dead', realId: 'm', expiry: UNUSABLE, price: 0, free: true },
        { provider: 'live', realId: 'm', expiry: NEVER, price: 0, free: false },
    ];
    const r3 = rankCandidates(withDead, undefined);
    assert.equal(r3.length, 1, 'UNUSABLE 候选必须照旧剔除（即使它被标成免费）');
}

// ── 判据 2：端到端跑 candidatesFor，免费那个必须排第一 ─────────────────────
//
// ⚠️⚠️ **provider id 必须用临期白名单里的真名**（`WIRED_EXPIRY_PROVIDERS`）。
//    第一版这里用的是假名 `paid1`/`freec`，它们不在白名单 ⇒ 全部被折算成
//    `expiry = NEVER` ⇒ 三个候选的 `dayKey` 都是 `'never'` ⇒ **压根不走跨天比较**，
//    于是「只改 `rankCandidates`、不改按天归并」也能过 —— 反向自检当场抓到这条假绿。
//    现在付费用 `buddy`/`workbuddy`（白名单内、有真实到期时刻 ⇒ 归到「今天」），
//    免费用 `raccoon`（白名单外 ⇒ `NEVER` ⇒ `'never'` 档）—— 正是用户的真实形态。
{
    const combo = {
        id: 'combo:t', name: 't', enabled: true,
        models: [
            { provider: 'buddy', model: 'm' },
            { provider: 'workbuddy', model: 'm' },
            { provider: 'raccoon', model: 'fm' },
        ],
        strategy: 'fallback', stickyLimit: 1, order: 'expiry', expiryOnly: false,
    };
    const adapter = new AggregateAdapter(
        {
            logger: { warn() {}, info() {}, error() {} },
            llm: {
                /** 只有 raccoon 的模型是免费的（展示名带「免费」，与真实上游同形）。 */
                listModels: async (provider) => (provider === 'raccoon'
                    ? [{ id: 'fm', name: 'SenseNova-6.9-Flash · 免费' }]
                    : [{ id: 'm', name: 'Some-Model · x1.0' }]),
                resolveModelInfo: async () => ({}),
            },
        },
        {
            comboStore: { load: () => [combo] },
            now: () => NOW,
            // 付费两家今天到期（白名单内 ⇒ 真的会探），免费那家永不过期（白名单外 ⇒ NEVER）
            expiryProbe: async (provider) => (provider === 'raccoon' ? NEVER : NOW + 3600_000),
            providerClosedFor: () => false,
            accountPool: {
                candidateAccounts: async () => [{ id: 'acc' }],
                disabledModelsFor: () => new Set(),
            },
        },
    );
    adapter.catalog = [combo];

    const result = await adapter.candidatesFor('combo:t');
    const order = (result?.targets ?? []).map((t) => t.provider);
    assert.ok(order.length >= 2, `候选序不应为空，实际 ${JSON.stringify(order)}`);
    assert.equal(order[0], 'raccoon',
        `免费渠道必须排第一 —— 按天归并与缓存序都不得把它压回末尾；实际顺序 ${JSON.stringify(order)}`);

    // ⚠️ **必须再跑一次**：第一次走「未命中 ⇒ 现算」分支，第二次才走
    //    `rankCache` 命中分支（`rankCacheMs` 默认 10 分钟）。
    //
    //    这条锁的是「缓存命中时仍然按缓存里那份**含免费优先**的顺序走」。
    //    诚实说明：`rankCache` 存的顺序本身已经带了免费优先，所以删掉命中分支里
    //    那三行**防御性**判据时这条**不会**变红（反向自检实测过）—— 那三行是为了
    //    「链路后来又加了一个免费成员」（新成员在缓存序里是 `Infinity` ⇒ 会被排到最后）
    //    而留的，这一轮没有可复现的构造手段，故不假装它被覆盖了。
    const second = await adapter.candidatesFor('combo:t');
    const order2 = (second?.targets ?? []).map((t) => t.provider);
    assert.equal(order2[0], 'raccoon',
        '缓存命中分支必须沿用含免费优先的顺序；实际顺序 ' + JSON.stringify(order2));
}

// ── 判据 3：拿不到渠道目录时不得猜成免费 ───────────────────────────────────
{
    const combo = {
        id: 'combo:u', name: 'u', enabled: true,
        models: [
            { provider: 'buddy', model: 'm' },
            { provider: 'raccoon', model: 'x' },
        ],
        strategy: 'fallback', stickyLimit: 1, order: 'expiry', expiryOnly: false,
    };
    const adapter = new AggregateAdapter(
        {
            logger: { warn() {}, info() {}, error() {} },
            llm: {
                listModels: async (provider) => {
                    if (provider === 'raccoon')
                        throw new Error('目录读取失败');
                    return [{ id: 'm', name: 'Some-Model · x1.0' }];
                },
                resolveModelInfo: async () => ({}),
            },
        },
        {
            comboStore: { load: () => [combo] },
            now: () => NOW,
            expiryProbe: async (provider) => (provider === 'raccoon' ? NEVER : NOW + 3600_000),
            providerClosedFor: () => false,
            accountPool: {
                candidateAccounts: async () => [{ id: 'acc' }],
                disabledModelsFor: () => new Set(),
            },
        },
    );
    adapter.catalog = [combo];

    const result = await adapter.candidatesFor('combo:u');
    const order = (result?.targets ?? []).map((t) => t.provider);
    assert.equal(order[0], 'buddy',
        `目录读不出来的渠道不得被当成免费而插到最前；实际顺序 ${JSON.stringify(order)}`);
}

// ── 判据 4：源码里不得再有「按倍率排序」的残留（防回归） ────────────────────
//
// ⚠️ **必须先剥注释再匹配**（本仓红线，曾因不剥注释造成约 6 次假绿）：
//    注释里解释「为什么删掉 `a.price - b.price`」时本身就带着那段文本，
//    不剥的话这条判据会对**正确的代码**报红，也会对「注释删了、代码还在」假绿。
function stripComments(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')   // 块注释
        .replace(/^\s*\/\/.*$/gm, '');        // 行注释
}
{
    const core = stripComments(readFileSync(new URL('../../lib/aggregate-core.js', import.meta.url), 'utf8'));
    assert.ok(!/a\.price - b\.price/.test(core),
        'aggregate-core.js 的比较器不得再按倍率排序（用户 2026-12-17 明确不要）');
    const adapterSrc = stripComments(readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8'));
    assert.ok(!/a\.price - b\.price/.test(adapterSrc),
        'aggregate-adapter.js 的比较器不得再按倍率排序');
}

console.log('rank-free-first: ok');
