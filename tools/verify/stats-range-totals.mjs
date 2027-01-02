// 总览区间合计 & 详情合计（用户 2026-12-30 报障）。
// 运行：node tools/verify/stats-range-totals.mjs
//
// 用户原话：
//   「点近 7 日 / 近 30 日 / 本季度，只有底下柱状图变了，上面那个总的数量没变。
//     用量那里应该显示近 7 天总用量、近 30 天总用量、本季度总用量；领取和积分同理
//     （积分是净变化量）。调 30 天的话上面应该也显示几月几号到几月几号。
//     但单独点下面某一天的柱子时，它就要变回单天的，不能锁死是总的。
//     还有详情里面那个用量的合计不对，我不可能才用了 80M，点 7 天、30 天全是 80 多 M。」
//
// 两个真实缺陷：
//   1. `viewOf()` 恒返回今日值（POOL 三个字段），与柱状图选的区间无关。
//   2. 详情合计按 `/records` 的**500 条截断明细**求和；今天一天就 349 条，
//      500 条只覆盖今天+昨天 ⇒ 选 7 天 / 30 天全都加到同样两天（实测 87.3M，
//      而 90 天真实总量 5605M）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');
const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

/** 极简 DOM 桩：够让总览块与详情块跑起来。 */
function makeDocument() {
    const byId = new Map();
    const el = () => {
        let h = '';
        const o = {
            style: { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' },
            dataset: {}, textContent: '', className: '', children: [],
            classList: (() => {
            const set = new Set();
            return {
                add: (c) => set.add(c),
                remove: (c) => set.delete(c),
                toggle: (c, on) => (on === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (on ? set.add(c) : set.delete(c))),
                contains: (c) => set.has(c),
                _set: set,
            };
        })(),
            appendChild(c) { this.children.push(c); return c; },
            insertBefore() {}, remove() {},
            addEventListener(ev, fn) { (this.__l = this.__l || {})[ev] = fn; }, removeEventListener() {},
            querySelector: () => null, querySelectorAll: () => [],
            getAttribute: () => null, setAttribute() {},
            getBoundingClientRect: () => ({ left: 0, width: 0, top: 0, height: 0 }),
        };
        /* ⚠️ 必须让 innerHTML='' 真的清空 children：renderChart 靠它清旧柱子，
           不实现的话「切标签后柱子根数」会一直累加（量出来全是错的）。 */
        Object.defineProperty(o, 'innerHTML', {
            get: () => h,
            set: (v) => { h = v; if (v === '') o.children.length = 0; },
        });
        return o;
    };
    /* ⚠️ 区间 chip 必须能被 querySelectorAll('#rangeRow .rchip') 找到：
       setState 靠它同步按钮高亮，「三标签独立区间」的可见证据就是这颗高亮。
       以前这里是空实现 ⇒ 按钮同步那半条路径**从未被测到**。 */
    /* ⚠️ chips 必须从**页面 HTML** 里读（不是写死常量）：否则改了页面按钮、
       测试还在用旧列表，等于自说自话（本轮删掉「今日」档就是被这条坑的）。 */
    const chipKeys = [...html.matchAll(/data-range="([^"]+)"/g)].map((m) => m[1]);
    const chips = chipKeys.map((k) => {
        const c = el();
        c.__k = k;
        c.getAttribute = (n) => (n === 'data-range' ? k : null);
        c.__onclick = null;
        c.addEventListener = (ev, fn) => { if (ev === 'click') c.__onclick = fn; };
        return c;
    });
    return {
        getElementById: (id) => {
            if (!byId.has(id)) byId.set(id, el());
            return byId.get(id);
        },
        querySelector: () => null,
        querySelectorAll: (sel) => (String(sel).includes('rchip') ? chips : []),
        createElement: () => el(),
        body: el(),
        documentElement: el(),
        addEventListener() {}, removeEventListener() {},
    };
}

/** 跑载荷里含 needle 的那个 script 块。 */
function bootBlock(needle) {
    const block = blocks.find((b) => b.includes(needle));
    assert.ok(block, `找不到含「${needle}」的 script 块`);
    const sandbox = {
        console, Date, Math, JSON, Number, String, Array, Object, Map, Set, RegExp,
        parseInt, parseFloat, isFinite, isNaN, Promise,
        setTimeout: () => 0, clearTimeout: () => {},
        setInterval: () => 0, clearInterval: () => {},
        requestAnimationFrame: () => 0,
        performance: { now: () => 0 },
        document: makeDocument(),
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.addEventListener = () => {};
    sandbox.removeEventListener = () => {};
    sandbox.location = { href: '', hostname: '127.0.0.1', origin: 'http://127.0.0.1' };
    sandbox.navigator = { userAgent: 'node' };
    sandbox.DSH_API = { base: '', deviceKey: '' };
    sandbox.API_LIVE = () => false;
    sandbox.dshCall = () => Promise.resolve({});
    sandbox.toast = () => {};
    /* 这些格式化函数在真实页面里定义在别的 script 块（全局可见），
       沙箱里必须给等价实现，否则 render() 一进门就 ReferenceError。 */
    sandbox.fmtTok = (v) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return '—';
        const a = Math.abs(n);
        if (a >= 1e9) return (n / 1e9).toFixed(2) + 'G';
        if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
        if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'K';
        return String(Math.round(n));
    };
    sandbox.ks = (v) => {
        const n = Math.round(Number(v) || 0);
        if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M';
        if (Math.abs(n) >= 1e4) return (Math.round((n / 1e4) * 10) / 10) + '万';
        return n.toLocaleString('en-US');
    };
    sandbox.money = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    sandbox.short = sandbox.ks;
    sandbox.pad = (n) => (n < 10 ? '0' + n : '' + n);
    sandbox.channelNameOf = (id) => String(id || '');
    sandbox.modelNameOf = (id) => String(id || '');
    sandbox.paintBadge = () => {};
    sandbox.creditTierOf = () => 'mid';
    sandbox.pickBadge = () => ({ t: '', e: '' });
    sandbox.usageTierOf = () => 'idle';
    sandbox.POOL = {
        todayUsage: 0, localUsage: 0, lanUsage: 0, todayReqs: 0, localReqs: 0, lanReqs: 0,
        usageLimit: 0, accountCount: 0, remainCredits: 0, totalCredits: 0, todayClaimed: 0,
        streakDays: 0, autoClaimAt: '', lastUsageAt: 0,
    };
    vm.createContext(sandbox);
    vm.runInContext(block, sandbox, { timeout: 8000 });
    return sandbox;
}

/** 造一份 90 天、每天固定值的日聚合。 */
function series90(perDay) {
    const out = [];
    const d0 = new Date();
    d0.setHours(0, 0, 0, 0);
    for (let i = 89; i >= 0; i -= 1) {
        const d = new Date(d0);
        d.setDate(d.getDate() - i);
        const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        out.push({
            date: ymd,
            usage: perDay.usage, claim: perDay.claim, credits: perDay.credits,
            localTokens: perDay.usage, lanTokens: 0, req: perDay.req,
        });
    }
    return out;
}

// ══ 一、总览：主卡大数字跟着区间走 ══════════════════════════════════════
{
    const w = bootBlock('__feedSeries');
    assert.equal(typeof w.__viewOf, 'function', '要有 __viewOf 钩子（与 __setState 同款）');

    /* 每天固定：用量 1_000_000、领取 100、积分净 -50 ⇒ 区间值可直接算出来 */
    w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));

    // 默认 7 日：7 天合计，而不是「今日」
    w.__setRangeKey('7');
    assert.equal(w.__viewOf('usage'), 7_000_000, '近 7 日：主卡应显示 7 天合计');
    assert.equal(w.__viewOf('claim'), 700, '近 7 日：领取应显示 7 天合计');
    assert.equal(w.__viewOf('credits'), -350, '近 7 日：积分应显示 7 天净变化之和');

    // 30 日
    w.__setRangeKey('30');
    assert.equal(w.__viewOf('usage'), 30_000_000, '近 30 日：主卡应显示 30 天合计');
    assert.equal(w.__viewOf('claim'), 3_000);
    assert.equal(w.__viewOf('credits'), -1_500);

    // 本季度
    /* ⚠️ 本季度的天数随日历变化：1 月 1 日当天只有 1 天（季度刚开头）。
       所以断言不能写死「> 30 天」，只能验它等于 fromIdx 的区间合计。 */
    w.__setRangeKey('quarter');
    const q = w.__rangeTotal('usage');
    assert.ok(q.days >= 1 && q.days <= 92, `本季度天数应在 1..92 之间（实际 ${q.days}）`);
    assert.equal(w.__viewOf('usage'), q.sum, '本季度：主卡应显示该区间合计');

    // 7 日与 30 日必须不同（用户报障的核心：原先两者恒等）
    w.__setRangeKey('7');
    const v7 = w.__viewOf('usage');
    w.__setRangeKey('30');
    const v30 = w.__viewOf('usage');
    assert.notEqual(v7, v30, '7 日与 30 日的合计必须不同');
}

// ══ 二、点某一根柱子 ⇒ 变回单天（不能锁死为合计） ═══════════════════════
{
    const w = bootBlock('__feedSeries');
    w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));
    w.__setRangeKey('30');
    assert.equal(w.__viewOf('usage'), 30_000_000, '先确认区间合计');

    w.__pickDay(w.__rangeTotal('usage').b);      // 点最后一天
    assert.equal(w.__viewOf('usage'), 1_000_000, '选单天后必须回到那一天的数');

    w.__pickDay(null);                            // 取消选择
    assert.equal(w.__viewOf('usage'), 30_000_000, '取消选择后回到区间合计');
}

// ══ 三、单日（今日）时积分仍是「剩余」语义 ═══════════════════════════════
{
    const w = bootBlock('__feedSeries');
    w.POOL.remainCredits = 9_876_543;
    w.POOL.todayUsage = 64298939;
    w.POOL.todayClaimed = 2450;
    w.__feedSeries(series90({ usage: 1, claim: 0, credits: 0, req: 1 }));
    /* 「今日」这个区间在 RANGES 里只有 1 天？没有 1 天项；用 7 日之外的
       「今日」由点击柱子或初始态表达。这里直接验证 selDay 指向今天时的口径。 */
    w.__pickDay(w.__rangeTotal('usage').b);
    assert.equal(w.__viewOf('credits'), 0, '今天这一天的积分净变化取 S.credits，不是剩余');
}

// ══ 四、标题上要标出「几月几号到几月几号」 ═══════════════════════════════
{
    const w = bootBlock('__feedSeries');
    w.__feedSeries(series90({ usage: 1, claim: 0, credits: 0, req: 1 }));
    w.__setRangeKey('30');
    const rt = w.__rangeTotal('usage');
    assert.equal(rt.days, 30, '近 30 日应覆盖 30 天');
    const label = w.document.getElementById('heroLabel').innerHTML;
    assert.match(label, /\d+\/\d+–\d+\/\d+/, `主卡标题必须带日期跨度：${label}`);
    /* ⚠️ 不能只查「30」（日期跨度里也有 30）—— 要查标题**文字**里写的是区间名而不是「今 日」 */
    const labelText = label.replace(/<[^>]+>/g, '');
    assert.ok(labelText.includes('30 日'), `标题应写明是近 30 日：${labelText}`);
    assert.ok(!labelText.includes('今 日'), `多天区间时标题不该还写「今 日」：${labelText}`);

    /* 积分的多天标签必须写「净 变 化」——数字已经是净变化，写「剩余积分」就是撒谎 */
    w.__setRangeKey('30');
    w.document.querySelectorAll;   /* 只是让环境保持活跃 */
    const creditState = bootBlock('__feedSeries');
    creditState.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));
    creditState.__setRangeKey('30');
    creditState.__setState && creditState.__setState('credits');
    const clabel = creditState.document.getElementById('heroLabel').innerHTML.replace(/<[^>]+>/g, '');
    assert.ok(clabel.includes('净 变 化'), `积分多天区间要写「净 变 化」，不能写「剩余」：${clabel}`);
    assert.ok(!clabel.includes('剩 余'), `积分多天区间不该再写「剩余积分」：${clabel}`);

    /* 选单天时不显示区间跨度（改成那一天的日期） */
    w.__pickDay(rt.b);
    const label2 = w.document.getElementById('heroLabel').innerHTML;
    assert.ok(!/\d+\/\d+–\d+\/\d+/.test(label2), `选单天时不该再显示区间跨度：${label2}`);
}

// ══ 五、三小格也跟着区间走（否则「上面写 30 日、下面还是今日」） ════════
{
    const w = bootBlock('__feedSeries');
    w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));
    w.__setRangeKey('30');
    const stats = w.__rangeStats('usage', w.__rangeTotal('usage'));
    const flat = stats.map((p) => `${p[0]}|${p[1]}`).join(' ; ');
    assert.ok(/区间合计/.test(flat), `多天区间的第三格应写「区间合计」：${flat}`);
    /* 30 天 × 10 次 = 300 次，不能还是「今日合计」那点数字 */
    assert.ok(/300/.test(flat), `请求次数应累加 30 天：${flat}`);
}

// ══ 六、详情：合计必须取日聚合，不能取被截到 500 条的明细 ═══════════════
{
    const w = bootBlock('__feedAgg');
    assert.equal(typeof w.__feedAgg, 'function', '详情块要导出 __feedAgg 供闸门注入日聚合');

    /* 日聚合：每天用量 100_000_000（1 亿），连续 90 天 */
    w.__feedAgg(series90({ usage: 100_000_000, claim: 50, credits: -10, req: 5 }));

    /* 明细只给 2 天、共 3 条（模拟 /records 只有今天+昨天） */
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const y1 = new Date(today); y1.setDate(y1.getDate() - 1);
    w.__feedRecords('usage', [
        { date: ymd(today), records: [{ ts: today.getTime() + 3600_000, channel: 'a', model: 'm', tk: 1_000_000, req: 1 }] },
        { date: ymd(y1), records: [{ ts: y1.getTime() + 3600_000, channel: 'a', model: 'm', tk: 2_000_000, req: 1 }] },
    ]);

    /* 取详情每档的合计文本：7 日与 30 日必须不同，且远大于 3 条明细的 3M */
    const read = (dr) => {
        /* ⚠️ 第二个参数必须给 'usage'：详情块默认标签是 'credits'，
           不指定就会去渲染积分页（那里没有明细 ⇒ 显示「还没有明细数据」）。 */
        w.__setDetailRange(dr, 'usage');
        return w.document.getElementById('dtSum').innerHTML;
    };
    const t7 = read(7);
    const t30 = read(30);
    assert.notEqual(t7, t30, `7 日与 30 日的详情合计必须不同：7日=${t7} 30日=${t30}`);
    assert.ok(/合计/.test(t7), '合计行要有文字');

    /* 用「数值量级」判，不绑死单位写法（M / G 都可能，取决于格式化函数）：
       7 日 = 7 亿、30 日 = 30 亿 ⇒ 后者必须是前者的约 4.3 倍，且远大于明细那 3M。
       先把显示值换算回 token 数。 */
    const toTokens = (htmlText) => {
        const m = /<b>([\d.,]+)\s*([KMG]?)<\/b>/.exec(htmlText);
        assert.ok(m, `合计行里找不到数字：${htmlText}`);
        const n = parseFloat(m[1].replace(/,/g, ''));
        const unit = { K: 1e3, M: 1e6, G: 1e9, '': 1 }[m[2]];
        return n * unit;
    };
    const v7 = toTokens(t7);
    const v30 = toTokens(t30);
    assert.ok(Math.abs(v7 - 7e8) < 1e6, `7 日合计应当是 7 亿量级，实际 ${v7}`);
    assert.ok(Math.abs(v30 - 3e9) < 1e7, `30 日合计应当是 30 亿量级（不能是明细那 3M），实际 ${v30}`);
    assert.ok(v30 > v7 * 4, `30 日必须显著大于 7 日（原先两者恒等）：7日=${v7} 30日=${v30}`);
}

// ══ 六b、自查发现的三处「区间被静默改回今日」 ════════════════════════════
{
    const w = bootBlock('__feedSeries');
    w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));
    w.__setState('usage');
    w.__setRangeKey('30');

    /* ① 静默刷新（__refreshMainQuiet）后，主卡数字必须仍是区间合计、三小格仍是区间口径。
       原实现：repaintUsageSplit 写死今日值 ⇒ 刷新一次就把「近 30 日总用量」改回今日。 */
    const before = w.__viewOf('usage');
    /* ⚠️ 清掉 setState 留下的 DOM 再刷，才能证明「刷新这一次」真的重新写了三小格；
       否则断言看到的是上一步残留内容（变异「刷新改回今日」因此曾漏网）。 */
    const hsEl = w.document.getElementById('heroStats');
    hsEl.children.length = 0; hsEl.innerHTML = '';
    w.document.getElementById('quotaTxt').textContent = '';
    if (w.__refreshMainQuiet) w.__refreshMainQuiet();
    assert.equal(w.__viewOf('usage'), before, '静默刷新后主卡仍须是区间合计');
    /* DOM 桩把 appendChild 的子节点放在 children 里（innerHTML 不会自动同步），故拼起来看。
       ⚠️ 必须先在 **usage** 标签下验：原缺陷就出在 usage 的 repaintUsageSplit。 */
    const hs = w.document.getElementById('heroStats');
    const stText = hs.children.map((c) => c.innerHTML).join('|') || hs.innerHTML;
    assert.ok(/区间合计/.test(stText), `静默刷新后三小格仍要是区间口径：${stText}`);
    /* 更硬的证据：区间合计的数字必须**跟着变**，不是刚 setState 留下的旧 DOM。
       30 天 × 10 次请求 = 300 次；若被改回今日口径会是 10 次。 */
    assert.ok(/300/.test(stText), `静默刷新后三小格的请求数应是 30 天的 300 次：${stText}`);
    const quota = w.document.getElementById('quotaTxt').textContent;
    assert.ok(/30\.0M|30\.00M/.test(quota), `静默刷新后进度条那行也要是区间合计：${quota}`);
    assert.ok(/30 日/.test(quota), `进度条那行要写明区间：${quota}`);

    /* ② 多天区间下徽章不能再说「今日…」。
       ⚠️ 这里必须在 **credits** 标签下验：`multiNow` 的三态分支只在 credits/claim
       出现「今日档位」，usage 的徽章本来就是活跃度、不含「今日」二字。 */
    w.__setState('credits');
    w.__setRangeKey('30');
    const badge = w.document.getElementById('heroBadge').innerHTML;
    assert.ok(!/今日/.test(badge), `多天区间徽章不该出现「今日」：${badge}`);
    assert.ok(/30 日/.test(badge), `徽章应写明区间：${badge}`);
}

{
    /* ③ renderClaim 会覆盖 setState 刚设好的标签：领取页多天区间标题必须仍是区间口径 */
    const w = bootBlock('__feedSeries');
    w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));
    w.__setState('claim');
    w.__setRangeKey('30');
    const label = w.document.getElementById('heroLabel').innerHTML.replace(/<[^>]+>/g, '');
    assert.ok(label.includes('30 日'), `领取页多天区间标题要写 30 日：${label}`);
    assert.ok(!label.includes('今 日'), `领取页多天区间标题不该还写今日：${label}`);
}

// ══ 六c、按单台设备筛选时不得用日聚合（日聚合没这个粒度） ════════════
{
    const w = bootBlock('__feedAgg');
    /* 日聚合：每天 1 亿；明细只给今天 3 条，其中 1 条属于设备 dev-1（300 万） */
    w.__feedAgg(series90({ usage: 100_000_000, claim: 0, credits: 0, req: 5 }));
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    w.__feedRecords('usage', [{ date: ymd(today), records: [
        { ts: today.getTime() + 3600_000, channel: 'a', model: 'm', tk: 3_000_000, req: 1, net: 'gateway', dev: 'dev-1' },
        { ts: today.getTime() + 3600_000, channel: 'a', model: 'm', tk: 1_000_000, req: 1, net: 'gateway', dev: 'dev-2' },
    ] }]);

    /* 先切到「局域网」分栏、再按设备筛（dev-1） */
    /* ⚠️ 只能按「局域网」分栏 + 选 dev-1 才复现：日聚合只有 local/lan 两档，
       `aggVal` 在 DEV 非空时若仍返回 a.lan，合计就会是整个局域网的量。 */
    w.__setDetailLane('lan');
    w.__setDetailRange(7, 'usage');
    w.__setDetailDev('dev-1');
    const sumHtml = w.document.getElementById('dtSum').innerHTML;
    const v = /<b>([\d.,]+)\s*([KMG]?)<\/b>/.exec(sumHtml);
    const n = v ? parseFloat(v[1].replace(/,/g, '')) * ({ K: 1e3, M: 1e6, G: 1e9, '': 1 }[v[2]]) : NaN;
    /* 单设备应当只有 300 万（该设备明细），绝不能是「整个局域网 7 亿」 */
    assert.ok(Number.isFinite(n), `合计行里要能读出数字：${sumHtml}`);
    /* 必须是「该设备自己的 300 万」这个数，不能是 0、也不能是整台局域网的 7 亿。
       （写 `<= 5M` 会把 0 也放过 —— 变异「单设备仍走日聚合」经 aggVal 折算成 0 时曾漏网。） */
    assert.ok(Math.abs(n - 3e6) < 1e5, `按单台设备筛时合计应是该设备的 3M（不是 0、也不是整个局域网）：${n} / ${sumHtml}`);

    /* 对照组：不分设备时合计取日聚合。注意用「总用量」分栏（series90 造的数据
       lanTokens=0，走「局域网」分栏自然是 0 —— 那是夹具的锅，不是被测逻辑）。 */
    w.__setDetailDev && w.__setDetailDev('');
    w.__setDetailLane && w.__setDetailLane('all');
    w.__setDetailRange(7, 'usage');
    const allHtml = w.document.getElementById('dtSum').innerHTML;
    const v2 = /<b>([\d.,]+)\s*([KMG]?)<\/b>/.exec(allHtml);
    const n2 = v2 ? parseFloat(v2[1].replace(/,/g, '')) * ({ K: 1e3, M: 1e6, G: 1e9, '': 1 }[v2[2]]) : NaN;
    assert.ok(n2 > 1e8, `不按设备筛时应取日聚合 7 亿：${allHtml}`);
}

// ══ 七、接线：进详情时必须真的去拉日聚合（否则合计永远是明细的 500 条） ══
{
    const idx = html.indexOf('window.loadRecords = function');
    assert.ok(idx > 0, '找不到 loadRecords（锚点缺失必须报错）');
    const seg = html.slice(idx, idx + 1200);
    assert.ok(/\/stats\/series/.test(seg), 'loadRecords 必须拉 /stats/series 作为合计来源');
    /* ⚠️ 必须是**真正的调用**，不能只出现 `__feedAgg` 这个名字（`if(window.__feedAgg)` 里也有） */
    assert.ok(/__feedAgg\(\(d&&d\.days\)\|\|\[\]\)/.test(seg),
        'loadRecords 必须真的把 /stats/series 的结果灌进 __feedAgg');
    /* 明细仍需 500 条列表，但**不能**再拿它当合计的唯一来源 */
    assert.ok(/\/records\?type=/.test(seg), 'loadRecords 仍要拉逐笔明细供列表');
}

// ══ 八、feedSeries 不得无条件 setState（会清掉用户选中的那一天） ══
{
    const src = html.slice(html.indexOf('window.__feedSeries=function'),
        html.indexOf('window.__feedSeries=function') + 6000);
    assert.ok(!/setState\(state\);\s*\n\s*return true;/.test(src),
        'feedSeries 末尾不得无条件 setState(state)（会把 selDay 清掉、打断历史浏览）');
}

// ══ 九、2026-12-31 用户定案：默认近 7 日柱状图 + 主卡报今日 + 区间独立 + 回到今日按钮 ══
{
    const w = bootBlock('__feedSeries');
    w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));
    Object.assign(w.POOL, { todayUsage: 777, todayClaimed: 55, remainCredits: 1234, totalCredits: 9999 });

    const barsN = () => w.document.getElementById('bars').children.length;
    const title = () => w.document.getElementById('chartTitle').textContent;
    const activeNow = () => (w.document.querySelectorAll('#rangeRow .rchip')
        .filter((c) => c.classList.contains('active')).map((c) => c.__k).join(','));
    const backHidden = () => w.document.getElementById('backTodayRow').classList.contains('hidden');

    // 9a) 刚进页面：柱状图**默认近 7 日（7 根）**，「今日」不再是一个分组
    assert.equal(w.__rangeKey, '7', `默认区间必须是近 7 日，实际 ${w.__rangeKey}`);
    assert.equal(barsN(), 7, `默认柱状图应是近 7 日（7 根），实际 ${barsN()} 根`);
    assert.ok(/近 7 日/.test(title()), `默认标题应写近 7 日：${title()}`);
    assert.ok(!/今日/.test(title()), `默认标题不该写今日：${title()}`);
    const chips = w.document.querySelectorAll('#rangeRow .rchip').map((c) => c.__k).join(',');
    assert.ok(!/(^|,)1($|,)/.test(chips), `区间按钮里不该再有「今日」这一档（实际：${chips}）`);
    assert.ok(!backHidden() === false, '默认（主卡报今日）时「回到今日」按钮应隐藏');

    // 9b) 但主卡数字默认报**今日**（不含 30 日合计）
    assert.equal(w.__viewOf('credits'), 1234, '默认积分应报剩余积分（POOL.remainCredits）');
    assert.equal(w.__viewOf('usage'), 777, '默认用量应报 todayUsage（不是 7 天合计 7M）');
    assert.equal(w.__viewOf('claim'), 55, '默认领取应报 POOL.todayClaimed');
    assert.equal(w.__viewOf('usage'), 777, '默认用量应报 POOL.todayUsage');

    // 9c) 点近 30 日：主卡改报 30 天合计，柱状图 30 根，「回到今日」出现
    w.__clickRange('30');
    assert.equal(w.__rangeKey, '30', '点 30 天后区间应是 30 天');
    assert.equal(barsN(), 30, '30 天应有 30 根柱');
    assert.equal(w.__viewOf('credits'), -1500, '积分应报 30 天净变化');
    assert.equal(backHidden(), false, '区间模式下「回到今日」按钮要出现');
    /* ⚠️ 「三标签区间独立」的真破口要在**不切标签**时验：若区间是共享变量，
       点积分一下就把 claim/usage 也改成 30 了（切标签时会复位成 7，掩盖掉）。
       直接读另外两个标签的区间即可。 */
    assert.notEqual(w.__rangeKeyOf('claim'), '30', '点积分的区间不得把领取的区间也改成 30');
    assert.notEqual(w.__rangeKeyOf('usage'), '30', '点积分的区间不得把用量的区间也改成 30');

    // 9d) 切到领取：回到它自己的「主卡报今日 + 近 7 日柱」
    w.__setState('claim');
    assert.equal(w.__rangeKey, '7', `切到领取后它的区间应回到近 7 日（实际 ${w.__rangeKey}）`);
    assert.equal(activeNow(), '7', `被高亮的区间按钮必须是「近 7 日」，实际「${activeNow()}」`);
    assert.equal(w.__viewOf('claim'), 55, '切到领取应报今日领取，不能被积分的 30 天带走');
    assert.equal(barsN(), 7, '领取应画近 7 日（7 根）');
    assert.equal(backHidden(), true, '切到领取后「回到今日」应隐藏');

    // 9e) 切回积分：按用户要求「切到那三个量时都是今天」⇒ 回到默认（主卡今日 + 近 7 日柱）
    w.__setState('credits');
    assert.equal(w.__rangeKey, '7', '切回积分默认也应回到近 7 日');
    assert.equal(barsN(), 7, '切回积分应是近 7 日 7 根');
    assert.equal(w.__viewOf('credits'), 1234, '切回积分主卡报今日');

    // 9f) 点「回到今日」：主卡回今日，柱状图仍是近 7 日，「回到今日」隐藏
    w.__clickRange('30');
    assert.equal(backHidden(), false);
    w.__backToday();
    assert.equal(w.__rangeKey, '7', '回到今日后区间应是近 7 日');
    assert.equal(barsN(), 7, '回到今日后仍是近 7 日（不变成 1 根）');
    assert.equal(w.__viewOf('credits'), 1234, '回到今日后主卡报今日值');
    assert.equal(backHidden(), true, '回到今日后按钮应隐藏');
}

// ══ 十、领取详情按钮不再挤在标题行里（2026-12-31 报障「穿模」） ══
{
    const htmlSrc = html;
    /* 领取页的 heroLabel 里不得再拼 cl-detail（它会被 padding-right:112px 裁掉并和徽章叠） */
    /* 全文件里 cl-detail 只能出现在 #claimDetailRow 那一处（不能在 heroLabel 的 innerHTML 里） */
    const occurrences = [...htmlSrc.matchAll(/cl-detail/g)];
    assert.equal(occurrences.length, 4, `cl-detail 只应出现在 CSS 3 处 + 1 处按钮（实际 ${occurrences.length} 处）`);
    assert.ok(htmlSrc.includes('claimDetailRow'), '领取详情要放在独立的 claimDetailRow 行里');
    assert.ok(!/heroLabel[\s\S]{0,200}?cl-detail/.test(htmlSrc.slice(htmlSrc.indexOf('function renderClaim()'), htmlSrc.indexOf('function renderClaim()') + 2500)),
        '领取详情按钮不得再塞进 heroLabel（会被裁切/与徽章叠在一起）');
}

// ══ 十一、点「指定日期」chip 但没点「应用」时不得崩（2027-01-01 巡查发现）══
{
    const w = bootBlock('__feedSeries');
    w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));
    /* 模拟点 chip：rangeKey 变 custom 但 CUSTOM_OF 还是 null */
    w.__clickRange('custom');
    assert.equal(w.__rangeKey, 'custom', '点 chip 后区间应是 custom');
    assert.doesNotThrow(() => w.__refreshMainQuiet(), '未应用的 custom 不得抛错');
    const rt = w.__rangeTotal('usage');
    assert.ok(rt.days >= 1, `未应用 custom 时区间应兜底可用（实际 days=${rt.days}）`);
    assert.doesNotThrow(() => w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 })),
        '未应用 custom 时喂数据不得抛错');
}

// ══ 十二、自定义区间下三小格不得出现 undefined（2027-01-02 巡查发现）══
{
    const w = bootBlock('__feedSeries');
    w.__feedSeries(series90({ usage: 1_000_000, claim: 100, credits: -50, req: 10 }));
    w.__setState('credits');
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const fmt = (n) => `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
    const from = new Date(d0); from.setDate(from.getDate() - 6);
    const to = new Date(d0); to.setDate(to.getDate() - 1);
    const df = w.document.getElementById('dFrom'), dt = w.document.getElementById('dTo');
    df.value = fmt(from); dt.value = fmt(to);
    const btn = w.document.getElementById('dApply');
    assert.ok(btn && btn.__l && btn.__l.click, 'dApply 需要可点击');
    btn.__l.click();
    const cells = [...w.document.getElementById('heroStats').children]
        .map((c) => c.innerHTML).join(' ');
    assert.ok(!/undefined/.test(cells), `自定义区间三小格不得出现 undefined（实际：${cells}）`);
    assert.ok(/本区间消耗/.test(cells), `自定义区间消耗格应写「本区间消耗」（实际：${cells}）`);
}

console.log('stats-range-totals ✓ 默认近 7 日柱状图 + 主卡报今日，点区间才报合计，切标签回今日，三标签区间独立，回到今日按钮，领取详情不穿模，未应用 custom 不崩');
