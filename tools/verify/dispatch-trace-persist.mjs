// 派发时间线**必须落盘**（用户 2026-12-08 报障：「记录莫名其妙就没了，也没重启」）。
//
// 用户原话：
// > 「我发现你那个诊断那里的记录，它怎么会被清除啊？就是很莫名其妙就没了。之前就是
// >   有偶然情况，就是点开插件的时候，它还是好的，然后下一次点开插件的时候，它就没了，
// >   也没有重启……不是里面是 100 个吗？没有入缓存吗？……你把它也储存进去啊，然后满了
// >   就自动顶出去删除那种。不是说，就是真的就缓存，然后重启插件就没了。」
//
// 根因：`DispatchTracer` 此前是**纯内存环形缓冲**，而插件的 fiber 会被宿主重新 apply
// （改配置 / 热加载 / 重启进程）⇒ 每次重建都拿到一个**空环** ⇒ 「没重启，记录却没了」。
//
// 本闸门盯五件事：
// ① 能写盘、重启/重建后能读回；
// ② 100 轮上限，满了自动顶掉最旧的（文件里也是同一份截断结果）；
// ③ 清空要立刻落盘（否则重启后又冒出来）；
// ④ 记录的形状（每轮含若干尝试）在读写之间不丢；
// ⑤ 装配层真的把路径接上了（不是只在测试里成立）。
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), 'utf8');

const { DispatchTracer, TRACE_FILE, TRACE_MAX_ROUNDS } = await import('../../lib/dispatch-trace.js');

assert.equal(TRACE_MAX_ROUNDS, 100, '用户要的 100 轮上限不能动');

const dir = mkdtempSync(join(tmpdir(), 'trace-persist-'));
const file = join(dir, TRACE_FILE);

/**
 * 造一轮：一个成功尝试 + 一个失败尝试（覆盖读写前后形状完整）。
 *
 * ⚠️ `end()` 自己就会落盘 —— 本闸门**不调用任何 flush**，正是要证「一轮跑完就已 durable」：
 * 若把落盘挪到下一轮或去抖定时器，进程/重建落在窗口内就会丢最后一轮。
 */
function makeRound(tracer, modelKey, ts) {
    const round = tracer.beginRound(modelKey);
    const ok = round.beginAttempt({ provider: 'xlh', realId: 'm-a' }, 0, 2);
    ok.settleOk({ cached: false });
    const bad = round.beginAttempt({ provider: 'raccoon', realId: 'm-b' }, 1, 2);
    bad.settleFail(new Error('Bearer sk-abcdefghijklmnop 超时'), null);
    round.end('completed');
    return round.record;
}

// ── ① 写盘 ───────────────────────────────────────────────────────────────
{
    const tracer = new DispatchTracer({ path: file, now: () => Date.now(), logger: { warn() {} } });
    for (let i = 0; i < 3; i += 1) makeRound(tracer, `combo:m${i}`, Date.now() - i * 1000);

    assert.ok(existsSync(file), `一轮跑完就必须落盘到 ${file}（否则 fiber 重建就丢了）`);
    const parsed = JSON.parse(readFileSync(file, 'utf-8'));
    assert.equal(parsed.schema, 'dsh-aggregation-free-jy/dispatch-trace/v1');
    assert.equal(parsed.items.length, 3, '三轮都要写进去');
    assert.equal(parsed.items[0].model, 'combo:m2', '最新的排最前');
    /* 每轮的尝试也要完整（否则面板上只剩空壳轮） */
    assert.equal(parsed.items[0].attempts.length, 2, '每轮的两个尝试都要落盘');
    assert.equal(parsed.items[0].attempts[1].result, 'fail');
    assert.doesNotMatch(parsed.items[0].attempts[1].error, /sk-abcdefghijklmnop/,
        '落盘的错误文案也必须是脱敏后的（写盘不是绕过脱敏的出口）');
}

// ── ② 重建后记录还在（用户报障的那条路径） ────────────────────────────────
{
    /* 模拟宿主「重新 apply 插件 fiber」：**不重启引擎**，只新建一个 tracer。 */
    const rebuild = new DispatchTracer({ path: file, now: () => Date.now(), logger: { warn() {} } });
    assert.equal(rebuild.rounds.length, 3, 'fiber 重建后必须读回上次那 3 轮（这才是「没重启记录也没了」的修复）');
    assert.equal(rebuild.snapshot('combo:m1').length, 1, '按链路过滤也要能命中读回的轮');
    /* 再写一轮，不能把读回来的丢掉 */
    makeRound(rebuild, 'combo:m3', Date.now());
    assert.equal(JSON.parse(readFileSync(file, 'utf-8')).items.length, 4, '重建后继续追加，不能覆盖回空');
}

// ── ③ 满了自动顶掉最旧的 ─────────────────────────────────────────────────
{
    const tracer = new DispatchTracer({ path: file, now: () => Date.now(), logger: { warn() {} } });
    /* 已经在 4 条之上再写 100 条 ⇒ 应当只剩最近 100 条 */
    for (let i = 0; i < 100; i += 1) makeRound(tracer, `combo:fill-${i}`, Date.now());

    assert.equal(tracer.rounds.length, TRACE_MAX_ROUNDS, '内存里要裁到上限');
    const rows = JSON.parse(readFileSync(file, 'utf-8')).items;
    assert.equal(rows.length, TRACE_MAX_ROUNDS, '落盘的也必须是同一份截断结果（不能内存裁了、文件里还留着）');
    assert.equal(rows[0].model, 'combo:fill-99', '最新一条在最前');
    /* 之前已有 4 轮（combo:m*），新写 100 条后它们是最旧的 ⇒ 应当被顶掉。 */
    assert.doesNotMatch(rows.map((r) => r.model).join(','), /combo:m0/, '最旧的那条要被顶掉');
    assert.match(rows.map((r) => r.model).join(','), /combo:fill-99/, '最新的要留在里面');
}

// ── ④ 清空要立刻落盘 ─────────────────────────────────────────────────────
{
    const tracer = new DispatchTracer({ path: file, now: () => Date.now(), logger: { warn() {} } });
    assert.ok(tracer.rounds.length > 0, '先确认有记录可清');
    tracer.clear();
    assert.equal(tracer.rounds.length, 0);
    assert.equal(JSON.parse(readFileSync(file, 'utf-8')).items.length, 0,
        '清空必须立刻落盘 —— 否则重启后又冒出来，等于没清');

    /* 清空后重建，仍然应该是空（不是把文件里的旧记录又读回来） */
    const after = new DispatchTracer({ path: file, now: () => Date.now(), logger: { warn() {} } });
    assert.equal(after.rounds.length, 0, '清空后重建不能又读回旧记录');
}

// ── ⑤ 装配层真的接上了 ───────────────────────────────────────────────────
{
    const adapter = read('lib/aggregate-adapter.js');
    assert.match(adapter, /import \{ DispatchTracer, TRACE_FILE \} from '\.\/dispatch-trace\.js'/,
        '聚合适配器要拿到落盘文件名');
    /* ⚠️⚠️ 落盘**只能**在装配层发生（`registerAggregateLlm`），
       构造器本身必须默认纯内存 —— 否则每个闸门都会往用户 home 写假数据
       （实测：诊断面板里 9/12 轮是测试用的 combo:x）。 */
    assert.match(adapter, /path: options\.traceFile,/,
        '构造器只认显式传入的 traceFile（默认纯内存）');
    assert.doesNotMatch(adapter, /path: options\.traceFile \?\? defaultTraceFile/,
        '构造器**不得**回落到默认路径（那会让测试污染真实 home）');
    assert.match(adapter, /traceFile: options\.traceFile \?\? defaultTraceFile\(ctx\)/,
        '装配层（registerAggregateLlm）才注入真实路径');
    assert.match(adapter, /export function defaultTraceFile\(ctx\)/, '需要默认路径解析');
    assert.match(adapter, /join\(stateDirOf\(home\), TRACE_FILE\)/, '路径要落在数据目录（与操作日志/调用记录同目录）');

    const uiSettings = read('lib/ui-settings.js');
    assert.match(uiSettings, /resolveJetHubHome\(ctx\)/, '路径解析必须与操作日志同源，否则两个文件会分家');

    /* 接口侧不能因为落盘改了读法 */
    const index = read('lib/index.js');
    assert.match(index, /adapter\.dispatchTracer\?\.clear\?\.\(\)/, '「清空记录」按钮仍要能清');
    assert.match(adapter, /trace: this\.dispatchTracer\.snapshot\(modelKey\)/, '面板仍按原样读快照');
}

// ── ⑥ 走真实装配路径：建适配器 → 落盘 → 重建（用户报障的那条） ────────────
{
  /* 把状态目录指到临时目录：不要往真实 home 里写（本闸门要构造真实适配器）。 */
  const prev = process.env.DSH_JET_HUB_STATE_DIR;
  const prevHome = process.env.DSH_HOME;
  const liveDir = mkdtempSync(join(tmpdir(), 'trace-live-'));
  process.env.DSH_JET_HUB_STATE_DIR = liveDir;
  process.env.DSH_HOME = liveDir;
  try {
    const { AggregateAdapter, defaultTraceFile } = await import('../../lib/aggregate-adapter.js');
    const stubCtx = { logger: { info() {}, warn() {}, error() {} }, get: () => undefined };
    assert.equal(defaultTraceFile(stubCtx), join(liveDir, 'dsh-aggregation-free-jy', TRACE_FILE),
        '默认路径要落在数据目录（与 op-log / call-log 同目录）');

    /* ⚠️ 生产装配（`registerAggregateLlm`）会显式传 `traceFile`；这里直接构造
       必须**自己传**，因为构造器默认纯内存（见 `defaultTraceFile` 的注释）。 */
    const first = new AggregateAdapter(stubCtx, { traceFile: join(liveDir, 'dsh-aggregation-free-jy', TRACE_FILE) });
    /* ⚠️ 类字段的初始化器看不到构造函数形参，`dispatchTracer` 必须在构造体里建 ——
       这条路径就是那次 `ReferenceError: options is not defined` 的回归点。 */
    assert.ok(first.dispatchTracer, '适配器必须持有时间线实例');
    const round = first.dispatchTracer.beginRound('combo:live');
    round.beginAttempt({ provider: 'xlh', realId: 'm' }, 0, 1).settleOk();
    round.end('completed');
    const liveFile = join(liveDir, 'dsh-aggregation-free-jy', TRACE_FILE);
    assert.ok(existsSync(liveFile), '真实装配路径也要落盘');
    assert.equal(JSON.parse(readFileSync(liveFile, 'utf-8')).items.length, 1);

    /* 模拟宿主重新 apply 插件 fiber（不重启引擎）：记录必须还在。 */
    const rebuilt = new AggregateAdapter(stubCtx, { traceFile: join(liveDir, 'dsh-aggregation-free-jy', TRACE_FILE) });
    assert.equal(rebuilt.dispatchTracer.rounds.length, 1, '重建适配器后记录不能丢（用户报障的根因）');
    assert.equal(rebuilt.diagnostics('combo:live').trace.length, 1, '面板要能读到读回的轮');
  }
  finally {
    if (prev === undefined) delete process.env.DSH_JET_HUB_STATE_DIR; else process.env.DSH_JET_HUB_STATE_DIR = prev;
    if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome;
  }
}

// ── 7) 旧代码写进来的**合成轮次**：读盘时必须丢掉（2026-12-08 自查发现） ──────
{
    /**
     * 真实症状：改完「构造器默认不落盘」之后，用户那边 `combo:x` 假轮次**清不掉** ——
     * 清理完 90 秒又冒出来。因为新进程把磁盘上的旧脏数据 `hydrate()` 进了内存，
     * 之后每轮 `end()` 都把整份内存快照写盘 ⇒ 怎么清都清不掉。
     *
     * ⇒ 读盘时丢掉**确定是造出来**的轮。判据收得很窄：只认那个写死的哨兵时刻与
     *   测试专用链路名，不按「时间太早」这类模糊条件删用户的真实历史。
     */
    const { isSyntheticRound, SYNTHETIC_ROUND_AT_MS } = await import('../../lib/dispatch-trace.js');
    assert.equal(isSyntheticRound({ model: 'combo:real', startedAt: Date.now() }), false,
        '真实轮次不许被误判');
    assert.equal(isSyntheticRound({ model: 'combo:real', startedAt: SYNTHETIC_ROUND_AT_MS }), true,
        '哨兵时刻的轮次必须判成合成');
    /* ⚠️ **链路名不参与判据**（实测教训）：`combo:x` 只是一个字符串，
       闸门自己也拿它当假链路，而用户在 `combos.json` 里建一条叫 `x` 的链路同样合法。
       判据只认时间轴上的哨兵点。 */
    assert.equal(isSyntheticRound({ model: 'combo:x', startedAt: Date.now() }), false,
        '链路名不参与判据：正常时刻的 combo:x 是真数据（闸门自己也用它）');
    /* ⚠️ 边界：不多删。时间早但模型名正常的，是用户的真实历史，必须留。 */
    assert.equal(isSyntheticRound({ model: 'combo:deepseek-4-1-flash', startedAt: 1_500_000_000_000 }), false,
        '时间早但模型名正常 ⇒ 是真实历史，不得删除');
    assert.equal(isSyntheticRound({ startedAt: SYNTHETIC_ROUND_AT_MS, model: 'combo:anything' }), true,
        '哨兵时刻与链路名无关：任何模型在那一刻都是合成');

    /* 端到端：文件里混着真假两类，读回来只剩真的。 */
    const dir2 = mkdtempSync(join(tmpdir(), 'trace-synth-'));
    const file2 = join(dir2, TRACE_FILE);
    const real = { model: 'combo:deepseek-4-1-flash', startedAt: Date.now(), endedAt: Date.now(), outcome: 'completed', attempts: [] };
    const fakeA = { model: 'combo:x', startedAt: SYNTHETIC_ROUND_AT_MS, endedAt: SYNTHETIC_ROUND_AT_MS, outcome: 'completed', attempts: [] };
    const fakeB = { model: 'combo:whatever', startedAt: SYNTHETIC_ROUND_AT_MS, endedAt: SYNTHETIC_ROUND_AT_MS, outcome: 'exhausted', attempts: [] };
    writeFileSync(file2, JSON.stringify({ schema: 'dsh-aggregation-free-jy/dispatch-trace/v1', items: [real, fakeA, fakeB] }));
    const tracer = new DispatchTracer({ path: file2, logger: { warn() {} } });
    assert.equal(tracer.rounds.length, 1, '读盘时合成轮次要被丢掉（只剩那 1 条真实的）');
    assert.equal(tracer.rounds[0].model, 'combo:deepseek-4-1-flash', '留下的必须是真实那条');
}

console.log('✓ 派发时间线落盘：重建不丢 / 100 轮自动顶 / 清空即落盘 / 装配层已接 / 真实装配路径 / 合成轮次读盘即丢');
