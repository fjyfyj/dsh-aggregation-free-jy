// 目录内容没变就不广播（用户 2026-12-08 要求「改 B」）。
//
// 用户报障原话：
//   「切模型有时候卡十几秒，重启就秒切……它会不会再慢回去？会。等菜单再次过期。
//     方案 B：现在 JY 多数渠道是『拉到目录就喊一声变了』，哪怕内容和上次一模一样。
//     改成 aggregate 已有的做法：只有内容真变了才喊。」
//
// 根因链条（本闸门守的就是第 3 环）：
//   ① 后台目录刷新器每 20 分钟**逐家串行**刷一遍；
//   ② 每家刷完都广播 `llm/adapters-updated` ⇒ 客户端整份重抄模型目录；
//   ③ 而实测这些刷新绝大多数拿到的是**同一份目录** —— 内容一个字没变却照样广播。
//
// 本闸门盯六件事：
//   1. 内容没变 ⇒ **不**再广播；
//   2. 内容变了 ⇒ 必须广播；
//   3. **首次落地无条件广播**（哪怕签名算出来是空串）—— 冷启动时客户端可能已把兜底表
//      缓存成 ready，漏播就永久分叉（IKJVTF 形态）；
//   4. 没接线 `signatureOf` 的 ⇒ 行为逐字不变（恒广播），不许静默少播；
//   5. `reset()` 要连签名一起清（用户点刷新必须看到一次广播）；
//   6. 14 家目录型适配器**全部**真的接上了，别只接一半（只接一半 = 卡顿只修好一半）。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { RemoteCatalogGate } from '../../lib/remote-catalog-gate.js';
import { CatalogBackedAdapter } from '../../lib/catalog-adapter.js';

const root = new URL('../../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), 'utf8');

/** 造一个「多轮拉取」的 gate 测试台：每轮给一份目录，跑完数广播次数。 */
function bench(rounds, { signatureOf } = {}) {
    let broadcasts = 0;
    let current = [];
    const gate = new RemoteCatalogGate({
        onLoaded: () => { broadcasts += 1; },
        ...signatureOf === undefined ? {} : { signatureOf: () => signatureOf(current) },
    });
    const results = [];
    return {
        get broadcasts() { return broadcasts; },
        /**
         * 跑一轮加载。
         *
         * @param models 这一轮「拿到的目录」（同时喂给签名函数）。
         * @param got 本轮的 `got`（`false` = 空结果，闸门本就不该广播）。
         */
        async load(models, got = true) {
            current = models;
            await gate.run(async () => {
                results.push(models);
                return got;
            });
            return { broadcasts, results };
        },
        gate,
    };
}

const dirA = [
    { id: 'm1', name: 'DeepSeek V4.1 Flash', contextWindow: 200000 },
    { id: 'm2', name: 'GLM 5.2', contextWindow: 128000 },
];
const sigOf = (models) => models.map((m) => `${m.id}|${m.name}|${m.contextWindow ?? ''}`).join('\n');

// ── 1) 内容没变 ⇒ 不广播；变了 ⇒ 广播 ───────────────────────────────────────
{
    const b = bench([], { signatureOf: sigOf });
    await b.load(dirA);
    assert.equal(b.broadcasts, 1, '首次落地必须广播（见下面第 3 条，这里先确认基线）');

    await b.load(dirA.map((m) => ({ ...m })));
    assert.equal(b.broadcasts, 1, '内容一模一样的第二轮**不得**再广播（这就是用户要修的卡顿源）');

    await b.load([...dirA.map((m) => ({ ...m })), { id: 'm3', name: '新模型', contextWindow: 32000 }]);
    assert.equal(b.broadcasts, 2, '多了一个模型 ⇒ 必须广播');

    await b.load([...dirA.map((m) => ({ ...m })), { id: 'm3', name: '新模型', contextWindow: 32000 }]);
    assert.equal(b.broadcasts, 2, '再拉一次同样的 ⇒ 仍然不广播');
}

// ── 2) 只改名 / 只改窗口，也必须算「变了」 ──────────────────────────────────
{
    const b = bench([], { signatureOf: sigOf });
    await b.load(dirA);
    assert.equal(b.broadcasts, 1);
    await b.load([{ ...dirA[0], name: 'DeepSeek V4.1 Flash（改名）' }, dirA[1]]);
    assert.equal(b.broadcasts, 2, '只改名也要广播 —— 用户在选择器里看得见');

    await b.load([{ ...dirA[0], name: 'DeepSeek V4.1 Flash（改名）', contextWindow: 100000 }, dirA[1]]);
    assert.equal(b.broadcasts, 3, '只改上下文窗口也要广播');
}

// ── 3) 首次落地无条件广播（哪怕签名是空串） ────────────────────────────────
{
    const b = bench([], { signatureOf: () => '' });
    await b.load([], false);
    /* 空目录 + got=false ⇒ 本来就不广播（与本改动无关，是既有语义）。 */
    assert.equal(b.broadcasts, 0, 'got=false 时不该广播');

    const b2 = bench([], { signatureOf: () => '' });
    await b2.load(dirA);
    assert.equal(b2.broadcasts, 1, '签名算出来是空串，首次也必须广播（漏播会让客户端永久分叉）');
    await b2.load(dirA);
    assert.equal(b2.broadcasts, 1, '空串签名稳定 ⇒ 后续不广播');
}

// ── 4) 没接线 ⇒ 恒广播（旧行为，不许静默少播） ──────────────────────────────
{
    const b = bench([]);
    await b.load(dirA);
    await b.load(dirA.map((m) => ({ ...m })));
    await b.load(dirA.map((m) => ({ ...m })));
    assert.equal(b.broadcasts, 3, '没有 signatureOf 时行为必须逐字不变：每次都广播');
}

// ── 5) 签名函数抛错 ⇒ 退回恒广播（不反噬目录加载） ──────────────────────────
{
    let throws = true;
    const b = bench([], { signatureOf: (models) => { if (throws) throw new Error('boom'); return sigOf(models); } });
    await b.load(dirA);
    assert.equal(b.broadcasts, 1, '签名抛错时不能吞掉广播，更不能让加载失败');
    throws = false;
    await b.load(dirA);
    /* 上一轮没留下有效签名（抛错时不算），这一轮仍是「首次」⇒ 还要广播一次。 */
    assert.equal(b.broadcasts, 2, '签名恢复后第一次仍按「首次落地」广播');
    await b.load(dirA);
    assert.equal(b.broadcasts, 2, '此后内容不变 ⇒ 不再广播');
}

// ── 6) reset() 要连签名一起清 ───────────────────────────────────────────────
{
    const b = bench([], { signatureOf: sigOf });
    await b.load(dirA);
    await b.load(dirA);
    assert.equal(b.broadcasts, 1, '基线：一次广播');
    b.gate.reset();
    await b.load(dirA);
    assert.equal(b.broadcasts, 2,
        '用户点了刷新就必须看到一次广播 —— 内容一样也要播，否则「点刷新没反应」');
}

// ── 7) 基类签名本身：稳定、且对用户可见的变化敏感 ───────────────────────────
{
    class Fake extends CatalogBackedAdapter {
        constructor(models) {
            super();
            this.product = { id: 'fake', displayName: 'Fake' };
            this.remoteModels = models;
        }
        toCatalogEntry(model) {
            return {
                id: model.id,
                name: model.name,
                bareName: model.name,
                inputModalities: model.image === true ? ['text', 'image'] : ['text'],
                ...model.contextWindow === undefined ? {} : { contextWindow: model.contextWindow },
            };
        }
    }
    const a = new Fake(dirA);
    const sigA = a.catalogSignatureOf();
    assert.equal(typeof sigA, 'string', '有目录时必须给出签名');
    assert.equal(new Fake(dirA.map((m) => ({ ...m }))).catalogSignatureOf(), sigA, '同样的目录必须给出同样的签名');

    /* 每次拉取的「噪音」字段不该影响签名（否则等于没改）。 */
    const noisy = dirA.map((m) => ({ ...m, fetchedAt: Math.random(), etag: String(Math.random()) }));
    assert.equal(new Fake(noisy).catalogSignatureOf(), sigA,
        '抓取时刻 / etag 这类每次都变的字段不得进签名（进了等于恒变、等于没改）');

    assert.notEqual(new Fake([{ ...dirA[0], name: '改名了' }, dirA[1]]).catalogSignatureOf(), sigA, '改名要改签名');

    /**
     * ⚠️ **只改 `name`、`bareName` 不变**也必须检出。
     *
     * 这不是假想：`loomy` / `raccoon` 的 `name` 带倍率后缀（`Spark X2.5 · x0.1`），
     * 而 `bareName` 刻意剥掉后缀（`Spark X2.5`）。**倍率变了 ⇒ 只有 `name` 变**，
     * 而倍率是用户在选择器里能直接看到的（显示名的一部分）。
     * 签名若只看 `bareName`，这类变化就被静默吞掉 ⇒ 界面停在旧倍率上。
     */
    class FakeRate extends CatalogBackedAdapter {
        constructor(rate) {
            super();
            this.product = { id: 'fake', displayName: 'Fake' };
            this.remoteModels = [{ id: 's1', rate }];
        }
        toCatalogEntry(model) {
            return {
                id: model.id,
                name: `Spark X2.5 · x${model.rate}`,
                bareName: 'Spark X2.5',
                inputModalities: ['text'],
            };
        }
    }
    const rateA = new FakeRate(0.1).catalogSignatureOf();
    assert.notEqual(new FakeRate(0.2).catalogSignatureOf(), rateA,
        '只改带后缀的展示名（倍率）也必须改签名 —— bareName 相同也要检出');
    assert.notEqual(new Fake([{ ...dirA[0], image: true }, dirA[1]]).catalogSignatureOf(), sigA, '模态变化要改签名');
    assert.notEqual(new Fake([dirA[1], dirA[0]]).catalogSignatureOf(), sigA, '顺序变化也算变（选择器顺序用户看得见）');

    /* 目录还没落地 ⇒ undefined（闸门据此恒广播）。 */
    assert.equal(new Fake(undefined).catalogSignatureOf(), undefined, '无目录时给 undefined ⇒ 退回恒广播');
    assert.equal(new Fake([]).catalogSignatureOf(), undefined, '空目录时给 undefined');
}

// ── 8) 14 家目录型适配器全部接线（不许只修一半） ────────────────────────────
{
    const adapterFiles = readdirSync(new URL('../../lib/', import.meta.url))
        .filter((name) => name.endsWith('-adapter.js'))
        /* ⚠️ 基类自己**不该**被要求接线：它就是提供签名实现的那一层，
           「接线」指的是子类把 `signatureOf` 传进自己的闸门。 */
        .filter((name) => name !== 'catalog-adapter.js');
    const withGate = adapterFiles.filter((name) => read(`lib/${name}`).includes('new RemoteCatalogGate'));
    assert.ok(withGate.length >= 14, `应当有 ≥14 家目录型适配器用闸门（实测 ${withGate.length}）`);
    const missing = withGate.filter((name) => !read(`lib/${name}`).includes('signatureOf: () => this.catalogSignatureOf()'));
    assert.deepEqual(missing, [],
        `这些家没接内容去重（只接一半 ⇒ 卡顿只修好一半）：${missing.join(', ')}`);

    /* 基类必须真的有这个实现，且各家继承的是同一个基类。 */
    assert.match(read('lib/catalog-adapter.js'), /catalogSignatureOf\(\)/, '基类要有签名实现');
    const notExtending = withGate.filter((name) => !read(`lib/${name}`).includes('extends CatalogBackedAdapter'));
    assert.deepEqual(notExtending, [],
        `这些家没继承 CatalogBackedAdapter，签名实现拿不到：${notExtending.join(', ')}`);
}

// ── 9) 真实适配器上再验一遍（替身测不出「窗口从别的索引取」这类形态） ──────────
{
    /**
     * ⚠️ 这一节是**实测缺陷的回归点**（2026-12-08）：
     * `trae.toCatalogEntry` 的 `contextWindow` 不是从入参 model 取，而是回查
     * `this.remoteMeta`。签名若只信视图，改窗口时视图给出 `undefined`
     * ⇒ 签名不变 ⇒ 改窗口被判成「没变」。实测当场抓到（`改窗口是否影响签名：否（错误）`）。
     * ⇒ 修法是视图 ∪ 原始条目两处取。这条断言就是防它回来的。
     */
    const { TraeAdapter } = await import('../../lib/trae-adapter.js');
    const mk = (models) => {
        const a = new TraeAdapter({ product: { id: 'trae', displayName: 'TRAE' }, accountPool: null });
        a.remoteModels = models;
        return a;
    };
    const base = [
        { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', contextWindow: 200000 },
        { id: 'glm-5.2', name: 'GLM 5.2', contextWindow: 128000 },
    ];
    assert.equal(mk(undefined).catalogSignatureOf(), undefined, '真实适配器：目录未落地时给 undefined');
    const s1 = mk(base).catalogSignatureOf();
    assert.equal(typeof s1, 'string', '真实适配器：有目录时必须给出签名');
    assert.equal(mk(base.map((m) => ({ ...m, fetchedAt: Date.now(), etag: `${Math.random()}` }))).catalogSignatureOf(), s1,
        '真实适配器：抓取时刻 / etag 不得影响签名');
    assert.notEqual(mk([{ ...base[0], contextWindow: 100000 }, base[1]]).catalogSignatureOf(), s1,
        '真实适配器：改上下文窗口必须改签名（窗口是从 remoteMeta 取的，签名要两处都看）');
    assert.notEqual(mk([{ ...base[0], name: '改名' }, base[1]]).catalogSignatureOf(), s1,
        '真实适配器：改名必须改签名');
    assert.notEqual(mk([base[1], base[0]]).catalogSignatureOf(), s1,
        '真实适配器：顺序变化必须改签名');
}

// ── 10) 12 家**真实适配器**逐个构造，验接线真的生效（不只源码里 grep 得到） ──────
{
    /**
     * ⚠️ 这一节是**实测缺陷的回归点**（2026-12-08）：源码里 `signatureOf: () => ...`
     * grep 得到，但**运行时**可能没用上（闸门对象被覆盖、构造早退……）。
     * 只有真的 `new` 出来、真的算一次签名，才算接上。
     *
     * ⚠️ 必须**不传 `product`**（用各家自己的默认定义）：传占位对象会缺
     * `fallbackModels`，`loomy` / `raccoon` / `zcode` 的构造函数当场抛
     * `Cannot read properties of undefined (reading 'map')` —— 那是测试造错，
     * 不是插件缺陷（实测踩过一次）。
     */
    const cases = {
        accio: 'AccioAdapter', baizhi: 'BaizhiAdapter', buddy: 'BuddyAdapter', cline: 'ClineAdapter',
        codely: 'CodelyAdapter', lobsterai: 'LobsteraiAdapter', loomy: 'LoomyAdapter',
        minimax: 'MinimaxAdapter', qoder: 'QoderAdapter', raccoon: 'RaccoonAdapter',
        trae: 'TraeAdapter', zcode: 'ZcodeAdapter',
    };
    for (const [name, className] of Object.entries(cases)) {
        const mod = await import(`../../lib/${name}-adapter.js`);
        const Klass = mod[className];
        assert.equal(typeof Klass, 'function', `${name}: 找不到导出类 ${className}`);
        const inst = new Klass({ accountPool: null });
        assert.equal(typeof inst.catalogGate?.signatureOf, 'function',
            `${name}: 闸门没拿到 signatureOf（源码有、运行时没接上）`);
        assert.equal(inst.catalogSignatureOf(), undefined, `${name}: 目录未落地时必须是 undefined`);

        inst.remoteModels = [
            { id: 'm1', name: 'N1', contextWindow: 1000 },
            { id: 'm2', name: 'N2' },
        ];
        const s1 = inst.catalogSignatureOf();
        assert.equal(typeof s1, 'string', `${name}: 有目录时必须给出签名`);

        inst.remoteModels = [
            { id: 'm1', name: 'N1', contextWindow: 4000 },
            { id: 'm2', name: 'N2' },
        ];
        const s2 = inst.catalogSignatureOf();
        assert.notEqual(s2, s1, `${name}: 改上下文窗口必须改签名`);

        /* 每次抓取都变的噪音字段不该进签名（进了等于恒变、等于没改）。 */
        inst.remoteModels = [
            { id: 'm1', name: 'N1', contextWindow: 4000, etag: 'zz', fetchedAt: Date.now() },
            { id: 'm2', name: 'N2' },
        ];
        assert.equal(inst.catalogSignatureOf(), s2, `${name}: 抓取时刻 / etag 不得影响签名`);
    }
}

console.log('✓ 目录去重：内容没变不广播 / 变了必广播 / 首次必播 / 未接线恒播 / reset 清签名 / 14 家全接 / 真实适配器实测 / 12 家运行时逐个验');
