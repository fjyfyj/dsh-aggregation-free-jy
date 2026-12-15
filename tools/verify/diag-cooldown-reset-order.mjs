// 用户 2026-12-13 要求（链路诊断面板三件事）：
//   ① 「加一个恢复按钮，点一下可以恢复所有渠道的冷却」；
//   ② 「在每个冷却的后面也加一个恢复按钮，就只恢复这个渠道的冷却」；
//   ③ 「加一个显示栏…显示正在排序的那个列表…跟随那个排序表变化，被冻结的排在最下面，
//      有冷却的话加上冻结的冷却时间，正常排在下面就没有」。
//
// 这里验的是**能不能真的跑对**，不是「有没有那行字」：
//   · 后端：`resetCooldowns` 清哪几张表、能不能只清一家、清完 `choiceCache` 必须作废；
//   · 顺序表：顺序来自实际派发、冻结的排最后并带剩余时间、正常的不带；
//   · 界面：三个按钮/分页真的接上了对应的接口字段（防「按钮点了没反应」）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AggregateAdapter, ORDER_UNAVAILABLE_LABELS } from '../../lib/aggregate-adapter.js';

const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const quiet = { warn() {}, info() {}, error() {} };

/** 剥掉注释再匹配：否则「注释里写了这个词」也算通过（本仓库踩过 6 次）。 */
const stripComments = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1 ');

const combo = {
    id: 'combo:x',
    name: '测试链路',
    enabled: true,
    strategy: 'fallback',
    order: 'manual',
    models: [
        { provider: 'aaa', model: 'm1' },
        { provider: 'bbb', model: 'm2' },
        { provider: 'ccc', model: 'm3' },
    ],
};

const NOW = 1_700_000_000_000;
function makeAdapter() {
    const adapter = new AggregateAdapter(
        { logger: quiet },
        { comboStore: { load: () => [combo] }, now: () => NOW },
    );
    adapter.catalog = [combo];
    /* 建三条冷却 + 一条软降级，且刻意让「后声明的成员」更早恢复 ——
       若顺序表按「剩余时间」而不是「派发顺序」排，这里就会露馅。 */
    adapter.failureMemory.set('aaa\u0000m1', NOW + 60_000);
    adapter.zeroOutputCooldowns.set('bbb\u0000m2', NOW + 7_200_000);
    adapter.transientDemotions.set('ccc\u0000m3', NOW + 180_000);
    // 别的链路 / 别的渠道的冷却：只清一家时**不能**被带走
    adapter.failureMemory.set('zzz\u0000m9', NOW + 600_000);
    return adapter;
}

// ── ① 只恢复一个渠道：只清它，别人原样 ─────────────────────────────────
{
    const adapter = makeAdapter();
    adapter.choiceCache.set('k', {});
    const res = adapter.resetCooldowns({ provider: 'aaa' });
    assert.equal(res.cleared, 1, '只恢复 aaa ⇒ 只清 1 条');
    assert.deepEqual(res.rows, [{ provider: 'aaa', model: 'm1', kind: 'failure' }]);
    assert.equal(adapter.failureMemory.has('aaa\u0000m1'), false, 'aaa 的失败冷却要清掉');
    assert.equal(adapter.zeroOutputCooldowns.has('bbb\u0000m2'), true, '别的渠道的冷却不能动');
    assert.equal(adapter.failureMemory.has('zzz\u0000m9'), true, '别的链路的冷却不能动');
    assert.equal(adapter.choiceCache.size, 0, '清过冷却 ⇒ choiceCache 必须作废（否则 60 秒内仍按旧候选发）');
}

// ── ② 恢复全部：四张表一起清（含软降级），一条不剩 ────────────────────
{
    const adapter = makeAdapter();
    const res = adapter.resetCooldowns(undefined);
    assert.equal(res.cleared, 4, '三条冷却 + 一条软降级 = 4 条');
    assert.equal(adapter.failureMemory.size, 0);
    assert.equal(adapter.zeroOutputCooldowns.size, 0);
    assert.equal(adapter.transientDemotions.size, 0);
}

// ── ③ 没有冷却时：清 0 条，且**不**乱清缓存 ────────────────────────────
{
    const adapter = makeAdapter();
    adapter.resetCooldowns(undefined);
    adapter.choiceCache.set('k', { a: 1 });
    const res = adapter.resetCooldowns(undefined);
    assert.equal(res.cleared, 0, '已经清空了就回 0，不能编条数');
    assert.equal(adapter.choiceCache.size, 1, '什么都没清时不该动缓存');
}

// ── ④ 空串等同于「没指定」—— 绝不能把「只恢复这一家」降级成「恢复全部」──
{
    const adapter = makeAdapter();
    const res = adapter.resetCooldowns({ provider: '' });
    assert.equal(res.cleared, 4, '空串这个参数本身当作没给（接口层已把空串折算成 undefined）');
}

// ── ⑤ 顺序表：跟随实际派发顺序，冻结的排最后并带剩余时间 ───────────────
{
    const adapter = makeAdapter();
    /* 模拟「上一轮真的按 ccc → aaa → bbb 发出去」（轮转/锁座导致的顺序变化）。 */
    adapter.lastOrder.set('combo:x', {
        at: NOW - 5_000,
        rows: [
            { provider: 'ccc', model: 'm3' },
            { provider: 'aaa', model: 'm1' },
            { provider: 'bbb', model: 'm2' },
        ],
    });
    const d = adapter.diagnostics('combo:x');
    const order = d.order;
    assert.ok(order, 'diagnostics 必须透出 order');
    assert.equal(order.source, 'dispatch', '有实际派发记录时用它');
    assert.equal(order.total, 3);
    assert.equal(order.frozenCount, 3, '三个都被冻结');
    /* 冻结的按「最快恢复」排：aaa(60s) → ccc(180s) → bbb(2h) */
    assert.deepEqual(order.rows.map((r) => r.provider), ['aaa', 'ccc', 'bbb'],
        '冻结的排在最后，并按最快恢复升序');
    for (const row of order.rows) {
        assert.equal(row.state, 'frozen');
        assert.ok(row.remainMs > 0, `${row.provider} 要带剩余时间`);
        assert.ok(row.untilMs > NOW, `${row.provider} 要带恢复时刻`);
        assert.ok(typeof row.label === 'string' && row.label.length > 0, '要带可读的冷却类型');
    }
}

// ── ⑥ 顺序表：正常候选**不带**冷却时间，且排在被冻结的前面 ─────────────
{
    const adapter = makeAdapter();
    adapter.failureMemory.delete('aaa\u0000m1');
    adapter.zeroOutputCooldowns.delete('bbb\u0000m2');
    adapter.transientDemotions.delete('ccc\u0000m3');
    adapter.failureMemory.set('bbb\u0000m2', NOW + 600_000);
    adapter.lastOrder.set('combo:x', {
        at: NOW,
        rows: [{ provider: 'bbb', model: 'm2' }, { provider: 'ccc', model: 'm3' }, { provider: 'aaa', model: 'm1' }],
    });
    const order = adapter.diagnostics('combo:x').order;
    assert.equal(order.rows.at(-1).provider, 'bbb', '被冻结的排到最后');
    assert.equal(order.rows.at(-1).state, 'frozen');
    const normal = order.rows.slice(0, 2);
    for (const row of normal) {
        assert.equal(row.state, 'ready');
        assert.equal('remainMs' in row, false, `${row.provider} 是正常候选，不能带冷却时间（用户明确要求）`);
        assert.equal('untilMs' in row, false);
    }
    assert.deepEqual(normal.map((r) => r.provider), ['ccc', 'aaa'], '正常的保持派发顺序');
}

// ── ⑦ 成员被删掉后，旧顺序里的孤儿不能出现在表里 ───────────────────────
{
    const adapter = makeAdapter();
    adapter.lastOrder.set('combo:x', {
        at: NOW,
        rows: [
            { provider: 'ghost', model: 'gone' },
            { provider: 'aaa', model: 'm1' },
        ],
    });
    const order = adapter.diagnostics('combo:x').order;
    assert.equal(order.total, 3, '仍然只列链路现有成员');
    assert.equal(order.rows.some((r) => r.provider === 'ghost'), false, '已经不在链路里的候选必须消失');
    assert.equal(order.rows.filter((r) => r.provider === 'aaa').length, 1, 'aaa 不能重复出现');
}

// ── ⑧ 没有 modelKey 时没有「正在排序」可言 ─────────────────────────────
{
    const adapter = makeAdapter();
    assert.equal(adapter.diagnostics(undefined).order, undefined, '不指定链路时不回 order');
}

// ── ⑨ 接口层：`resetCooldown` 走的是同一个后端方法，且空串不放大成「全部」──
{
    const src = stripComments(idx);
    assert.match(src, /body\?\.resetCooldown === true/, 'routeDiagnostics 要认 resetCooldown');
    assert.match(src, /adapter\.resetCooldowns\(/, '必须调适配器的 resetCooldowns');
    assert.match(src, /provider !== '' \? body\.provider : undefined/, '空串要折算成 undefined（不许当「没指定」以外的意思）');
}

// ── ⑩ 界面：三个入口都在，且都真的调接口 ───────────────────────────────
{
    const base = stripComments(html);
    assert.match(base, /id="rdTabOrder"/, '要有「正在排序」分页');
    assert.match(base, /onclick="window\.rdResetAll\(this\)"/, '要有「恢复所有冷却」按钮');
    /* 位置（用户 2026-12-13 要求）：恢复冷却属于「冷却状态」页，清空记录属于「派发时间线」页，
       刷新是通栏一行。按钮不许再固定摆在三页共用的顶栏上。 */
    assert.match(base, /function rdRenderActions\(/, '分页操作条要有自己的渲染函数');
    const actionsFn = base.slice(base.indexOf('function rdRenderActions('),
        base.indexOf('window.rdRender = function()'));
    assert.ok(actionsFn.length > 100, '要能找到 rdRenderActions');
    assert.match(actionsFn, /rdResetAll/, '「恢复所有冷却」要挂在冷却页');
    assert.match(actionsFn, /rdClear/, '「清空记录」要挂在时间线页');
    /* 冷却页只给恢复、时间线页只给清空：两个按钮不能同时出现。 */
    const coolBranch = actionsFn.slice(actionsFn.indexOf("tab === 'cool'"), actionsFn.indexOf("tab === 'trace'"));
    assert.equal(/rdClear/.test(coolBranch), false, '冷却页不该出现「清空记录」');
    const traceBranch = actionsFn.slice(actionsFn.indexOf("tab === 'trace'"), actionsFn.indexOf('} else {'));
    assert.equal(/rdResetAll/.test(traceBranch), false, '时间线页不该出现「恢复所有冷却」');
    /* 刷新：单独一整行（flex:1 的通栏），不再和别的按钮并排。 */
    const refreshRow = base.slice(base.indexOf('onclick="window.rdReload()"') - 300,
        base.indexOf('onclick="window.rdReload()"') + 60);
    assert.match(refreshRow, /flex:1;text-align:center/, '刷新要占满一整行');
    assert.equal(/rdClear|rdResetAll/.test(refreshRow), false, '刷新那一行不该夹着别的按钮');
    assert.match(base, /window\.rdResetCooldownAt\(/, '冷却每行要有各自的恢复按钮');
    assert.match(base, /window\.rdResetOrderAt\(/, '排序表每行要有各自的恢复按钮');
    /* 前端必须真的把 resetCooldown 发出去（不是只弹 toast）。 */
    assert.match(base, /resetCooldown: true/, '前端要发 resetCooldown');
    assert.match(base, /window\.askConfirm\(/, '恢复是不可逆地放回轮换，必须先确认');
    /* 排序表必须直接用后端的 rows，不许在前端再排序一次（否则又和实际派发不一致）。 */
    const orderFn = base.slice(base.indexOf('function rdOrderHtml'), base.indexOf('window.rdResetOrderAt'));
    assert.ok(orderFn.length > 100, '要能找到 rdOrderHtml');
    assert.equal(/\.sort\(/.test(orderFn), false, '排序表不许在前端再排一次');
    assert.match(orderFn, /o\.rows\.forEach/, '排序表要照后端顺序逐行画');
}

// ── ⑪ 没开始用链路时，也要列出「这条链路里用不了的」成员（用户 2026-12-14 要求）──
//
// 原状：`#orderSnapshotOf` 只看四张冷却表 ⇒ 「渠道关了 / 没账号 / 额度没了」这些成员
// **第一次用之前完全不出现**，用户要等一条消息发出去、候选构成记账写下来才看得到。
// 而它们本来就是「派发时要跳过」的，面板对它们哑着等于误导。
{
    const adapter = makeAdapter();
    adapter.resetCooldowns(undefined);
    assert.equal(adapter.diagnostics('combo:x').order.frozenCount, 0, '前提：四张冷却表全空');
    /* 模拟「用户没发过消息，但候选构成已经算过一次」（`candidatesFor` 的记账）。
       ⚠️ 这里**直接写 candidateAudit**，因为本闸门验的是 `#orderSnapshotOf` 怎么读它，
       不是 `candidatesFor` 怎么算出来（那有另外的闸门）。 */
    adapter.candidateAudit.set('combo:x', {
        at: NOW,
        members: 3,
        entered: 1,
        excluded: [
            { provider: 'aaa', model: 'm1', kind: 'channel-closed' },
            { provider: 'bbb', model: 'm2', kind: 'no-account' },
        ],
    });
    const order = adapter.diagnostics('combo:x').order;
    assert.equal(order.frozenCount, 2, '没派发过也要把用不了的成员列出来');
    assert.deepEqual(order.rows.map((r) => r.provider), ['ccc', 'aaa', 'bbb'], '能用的在前，用不了的堆到底下');
    for (const row of order.rows.slice(1)) {
        assert.equal(row.state, 'frozen', `${row.provider} 要标成用不了`);
        assert.ok(typeof row.label === 'string' && row.label.length > 0, `${row.provider} 要说清原因`);
        assert.equal('remainMs' in row, false, '渠道关闭 / 没账号不会自己恢复，不能编倒计时');
    }
    /* 冷却表优先：同一个成员两边都有时，用冷却那份（它有准确的到期时刻）。 */
    adapter.failureMemory.set('aaa\u0000m1', NOW + 60_000);
    const order2 = adapter.diagnostics('combo:x').order;
    const aaa = order2.rows.find((r) => r.provider === 'aaa');
    assert.equal(aaa.label, '失败冷却', '冷却表优先于候选构成的归类');
    assert.equal(aaa.remainMs, 60_000, '冷却那份有准确的剩余时间');
}

// ── ⑪' 连一次都没算过候选时，本地判据也要能说出「渠道关了 / 没账号」 ──────
//
// 用户原话是「**还没开始使用模型的时候**就列出来」。`candidateAudit` 只在
// `candidatesFor` 跑过之后才有值 —— 只靠它等于把「没开始用」这个前提又说回原样。
// 这两条判据纯本地（账号池内存表 + 关闭表），零网络，所以面板一开就能答。
{
    const comboLocal = {
        id: 'combo:y', name: '本地判据', enabled: true, strategy: 'fallback', order: 'manual',
        models: [
            { provider: 'open1', model: 'a' },
            { provider: 'closed1', model: 'b' },
            { provider: 'noacc1', model: 'c' },
        ],
    };
    /* ⚠️ `accountPool` 在**第二个参数**（options）里 —— 第一个是 cordis ctx。
       写错位置不会报错，只会让所有判据静默失效（第一版就踩了，frozenCount 恒为 0）。 */
    const adapter = new AggregateAdapter(
        { logger: quiet },
        {
            comboStore: { load: () => [comboLocal] },
            now: () => NOW,
            accountPool: {
                providerClosedFor: (provider) => provider === 'closed1',
                listAccountsByProvider: (provider) => (provider === 'noacc1' ? [] : [{ id: 'x' }]),
            },
        },
    );
    adapter.catalog = [comboLocal];
    /* 故意**不**写 candidateAudit：模拟「用户刚打开面板，还没发过消息」。 */
    assert.equal(adapter.candidateAudit.size, 0, '前提：没有任何派发记账');
    const order = adapter.diagnostics('combo:y').order;
    assert.equal(order.frozenCount, 2, '没派发过也要靠本地判据认出这 2 个用不了');
    const byProvider = Object.fromEntries(order.rows.map((r) => [r.provider, r]));
    assert.equal(byProvider.closed1.label, '渠道已关闭', '关闭的渠道要说「渠道已关闭」');
    assert.equal(byProvider.noacc1.label, '没有可用账号', '没账号的渠道要说「没有可用账号」');
    assert.equal(byProvider.open1.state, 'ready', '正常的渠道不能被误标');
    assert.deepEqual(order.rows.map((r) => r.provider), ['open1', 'closed1', 'noacc1'], '用不了的堆到底下');
    /* 账号池查询抛错 ⇒ 不猜（当作可用），与 availableByModel 同一取舍。 */
    const broken = new AggregateAdapter(
        { logger: quiet },
        {
            comboStore: { load: () => [comboLocal] },
            now: () => NOW,
            accountPool: { providerClosedFor() { throw new Error('boom'); }, listAccountsByProvider() { throw new Error('boom'); } },
        },
    );
    broken.catalog = [comboLocal];
    assert.equal(broken.diagnostics('combo:y').order.frozenCount, 0, '账号池查不了时不能凭空标成用不了');
}

// ── ⑫ 标签表必须覆盖 `candidatesFor` 真的会写进 `rejectedWhy` 的每一个 kind ──
//
// 反过来的坑：表里多写一个不存在的 kind 不会报错（面板永远少一行也不会红）；
// 而 `candidatesFor` 里新加一个 kind 却忘了加标签，就会**静默**从顺序表里消失。
// ⇒ 这里按源码普查 `rejectedWhy.set(..., { kind: 'X' })`，一个都不许漏。
{
    const src = stripComments(readFileSync(new URL('../../lib/aggregate-adapter.js', import.meta.url), 'utf8'));
    const kinds = new Set();
    for (const m of src.matchAll(/rejectedWhy\.set\([^;]*?kind:\s*'([a-z-]+)'/g)) kinds.add(m[1]);
    /* `let kind = 'no-balance'` 这种先赋值再 set 的写法（额度折算那一支）单独抓。 */
    for (const m of src.matchAll(/let kind = '([a-z-]+)'/g)) kinds.add(m[1]);
    for (const m of src.matchAll(/kind = '([a-z-]+)';/g)) kinds.add(m[1]);
    assert.ok(kinds.size >= 5, `普查到的 kind 太少（${[...kinds].join(',')}），正则可能没写对`);
    const labels = ORDER_UNAVAILABLE_LABELS;
    for (const kind of kinds) {
        assert.ok(labels[kind] !== undefined, `rejectedWhy 会写 kind「${kind}」，但 ORDER_UNAVAILABLE_LABELS 里没有它 ⇒ 面板会静默漏掉这种原因`);
    }
}

// ── ⑬ 界面：两页都要把「用不了的」画出来，且不许给它们「恢复」按钮 ──────────
{
    const base = stripComments(html);
    /* 顺序表：不可用行要变灰 + 划线（用户原话「画一条横线变灰」）。 */
    const orderFn = base.slice(base.indexOf('function rdOrderHtml('), base.indexOf('window.rdResetOrderAt'));
    assert.match(orderFn, /text-decoration:line-through/, '顺序表里用不了的行要划线');
    assert.match(orderFn, /opacity:\.55/, '顺序表里用不了的行要变灰');
    /* 没有倒计时的行不许显示「还要等」和「恢复」—— 那两类不会自己恢复。 */
    assert.match(orderFn, /timed/, '要用 timed 区分「有到期时刻」与「不会自己恢复」');
    assert.match(orderFn, /不会自己恢复/, '要如实说明这一类不会自己恢复');
    /* 冷却状态页：另外一段列出「这条链路里现在用不了的」。 */
    assert.match(base, /这条链路里现在用不了的/, '冷却状态页要有这一段');
    const coolFn = base.slice(base.indexOf("if(window.RD.tab === 'cool')"), base.indexOf("} else if(window.RD.tab === 'order')"));
    assert.match(coolFn, /unavail/, '冷却页要用 order 里用不了的成员补一段');
    assert.match(coolFn, /这类不吃冷却/, '要说清为什么这一类没有「恢复」按钮');
    assert.equal(/rdResetCooldownAt\([^)]*\)[^]{0,200}unavail/.test(coolFn), false, '不能给不可用成员挂「恢复」');
}

console.log('✓ 恢复冷却（全部/单渠道）+「正在排序」顺序表 + 界面入口');
