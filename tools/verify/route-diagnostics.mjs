// 链路诊断：派发时间线 + 四类冷却汇总（用户 2026-12-06 要求）。
//
// 用户原话：
//   「可以再加一个报错面板，让他在使用这个路由链路的时候，各种切换报错什么的都写上去。
//     选择哪个？等了多少，然后切换到哪个，又等了多少」
//
// 要证的不是「有个面板」，而是**时间线真的记下了每一次尝试**：
// 试了谁、等了多久、什么错、切给了谁；以及**脱敏真的生效**（面板会被截图外发）。
import assert from 'node:assert/strict';
import { DispatchTracer, scrubErrorText, traceLabelOf, TRACE_MAX_ROUNDS } from '../../lib/dispatch-trace.js';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';

const NOW = 1_700_000_000_000;
const target = (provider, realId) => ({ provider, realId, efforts: [] });
const drain = async (it) => { const out = []; for await (const c of it) out.push(c); return out; };

// ── 1) 脱敏：凭据绝不能进面板 ─────────────────────────────────────────────
{
  assert.ok(!scrubErrorText('Authorization: Bearer abc.def-123_XYZ').includes('abc.def-123_XYZ'),
    'Bearer token 必须打掉');
  assert.ok(!scrubErrorText('key is sk-1234567890abcdefghij').includes('1234567890abcdefghij'),
    'sk- 形态的 key 必须打掉');
  assert.ok(!scrubErrorText('https://x/y?api_key=SECRETVALUE&z=1').includes('SECRETVALUE'),
    '查询串里的 api_key 必须打掉');
  assert.ok(!scrubErrorText('token=abcdefghijklmnop').includes('abcdefghijklmnop'),
    '查询串里的 token 必须打掉');
  // 长串（32+）一律打掉：可能是裸 key
  assert.ok(!scrubErrorText('raw AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA end').includes('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
    '32 位以上长串按凭据处理');
  // 截断
  const long = 'x'.repeat(1000);
  assert.ok(scrubErrorText(long).length <= 241, '错误文案必须截断到 240 字符以内');
  // 正常文案不受影响
  assert.equal(scrubErrorText('upstream 503'), 'upstream 503');
}

// ── 2) 错误码 → 中文短语 ──────────────────────────────────────────────────
{
  assert.equal(traceLabelOf('TIMEOUT'), '超时');
  assert.equal(traceLabelOf('RATE_LIMIT'), '限流');
  assert.equal(traceLabelOf('EMPTY_RESPONSE'), '空回答');
  assert.equal(traceLabelOf('SOMETHING_NEW'), 'SOMETHING_NEW', '未知码原样显示，不吞');
  assert.equal(traceLabelOf(undefined), '失败');
}

// ── 3) 记录器：一轮里的多次尝试、耗时、切换目标 ────────────────────────────
{
  let clock = NOW;
  const tracer = new DispatchTracer({ now: () => clock });
  const round = tracer.beginRound('combo:x');

  const a1 = round.beginAttempt(target('a', 'm1'), 0, 2);
  clock += 1200;                        // 等了 1.2 秒后失败
  a1.settleFail({ code: 'TIMEOUT', message: 'upstream timeout' }, target('b', 'm2'));

  const a2 = round.beginAttempt(target('b', 'm2'), 1, 2);
  clock += 800;
  a2.settleOk();
  round.end('completed');

  const [row] = tracer.snapshot('combo:x');
  assert.equal(row.outcome, 'completed');
  assert.equal(row.attempts.length, 2, '两次尝试都要记下');

  assert.equal(row.attempts[0].provider, 'a');
  assert.equal(row.attempts[0].result, 'fail');
  assert.equal(row.attempts[0].waitedMs, 1200, '第一次等了 1.2 秒');
  assert.equal(row.attempts[0].code, 'TIMEOUT');
  assert.equal(row.attempts[0].switchedTo, 'b（m2）', '要记下切给了谁');

  assert.equal(row.attempts[1].provider, 'b');
  assert.equal(row.attempts[1].result, 'ok');
  assert.equal(row.attempts[1].waitedMs, 800, '第二次等了 0.8 秒');
  assert.equal(row.attempts[1].error, null, '成功不该带错误');

  assert.equal(row.durationMs, 2000, '总耗时 = 1200 + 800');
}

// ── 4) 环形缓冲：超上限丢最旧的 ───────────────────────────────────────────
{
  const tracer = new DispatchTracer({ now: () => NOW, maxRounds: 3 });
  for (let i = 0; i < 5; i += 1) {
    const r = tracer.beginRound('combo:' + i);
    r.end('completed');
  }
  const rows = tracer.snapshot();
  assert.equal(rows.length, 3, '只保留最近 3 轮');
  assert.equal(rows[0].model, 'combo:4', '最新的在最前面');
  assert.ok(TRACE_MAX_ROUNDS >= 10, '默认上限不该太小（否则用户看不全）');
}

// ── 5) 按链路过滤 ─────────────────────────────────────────────────────────
{
  const tracer = new DispatchTracer({ now: () => NOW });
  tracer.beginRound('combo:a').end('completed');
  tracer.beginRound('combo:b').end('exhausted');
  assert.equal(tracer.snapshot('combo:a').length, 1);
  assert.equal(tracer.snapshot('combo:b')[0].outcome, 'exhausted');
  assert.equal(tracer.snapshot().length, 2, '不传则全部');
}

// ── 6) 真派发：时间线必须真的被填上（端到端）──────────────────────────────
/* ⚠️ 时间线现在**落盘**（用户 2026-12-08 要求）。默认状态目录里可能已有上一轮跑出来的
   记录，会把它算进 `trace.length`。⇒ 本节把状态目录指到临时目录，断言才确定；
   顺带在这里验「重建适配器后记录还在」（这正是那次报障的修复点）。 */
{
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const prevDir = process.env.DSH_JET_HUB_STATE_DIR;
  const liveDir = mkdtempSync(join(tmpdir(), 'route-diag-'));
  process.env.DSH_JET_HUB_STATE_DIR = liveDir;
  try {
  const calls = [];
  /* ⚠️ **必须显式传 `traceFile`**：构造器默认**纯内存**（落盘路径只由装配层注入，
     否则每个闸门都会往用户 home 写假数据 —— 2026-12-08 自查发现 9/12 轮是 combo:x）。
     本节要验的正是「写盘 + 重建后读回」，所以自己给一个临时文件。 */
  const traceFile = join(liveDir, 'dsh-aggregation-free-jy', 'dispatch-trace.json');
  /**
   * ⚠️ **不能再用 `NOW`（= 哨兵时刻 `1_700_000_000_000`）当这一节的时间**。
   *
   * 时间线读盘时会丢掉 `startedAt === SYNTHETIC_ROUND_AT_MS` 的轮次（那是闸门造数据的
   * 标记）。本节要验的正是「写盘 + 重建后读回」，用哨兵时刻写下去会被**正当**滤掉
   * ⇒ 断言恒红。用一个真实时刻，本节才在测它想测的东西。
   */
  const LIVE = NOW + 1;
  const adapter = new AggregateAdapter({ logger: { warn() {}, info() {}, error() {} } },
    { comboStore: { load: () => [] }, now: () => LIVE, traceFile });
  adapter.catalog = [{ id: 'combo:route-diag-fixture', strategy: 'fallback', lockRounds: 0 }];
  adapter.ctx = {
    logger: { warn() {}, info() {}, error() {} },
    llm: { stream(request) {
      const key = `${request.provider}/${request.model}`;
      calls.push(key);
      if (key === 'a/m1') {
        return (async function* () {
          yield { type: 'finish', reason: { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'too many' } } };
        })();
      }
      return (async function* () {
        yield { type: 'text-delta', index: 0, text: 'ok' };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    } },
  };

  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:route-diag-fixture'));

  const diag = adapter.diagnostics('combo:route-diag-fixture');
  assert.ok(Array.isArray(diag.trace), 'diagnostics 要返回 trace');
  assert.equal(diag.trace.length, 1, '一轮派发 = 一条记录');
  const row = diag.trace[0];
  assert.equal(row.outcome, 'completed', '最终成功');
  assert.deepEqual(row.attempts.map((x) => x.provider), ['a', 'b'], '两次尝试按顺序记录');
  assert.equal(row.attempts[0].result, 'fail');
  assert.equal(row.attempts[1].result, 'ok');
  assert.ok(typeof row.attempts[0].waitedMs === 'number', '耗时要被记下');
  assert.equal(row.attempts[0].switchedTo, 'b（m2）');
  assert.ok(row.attempts[0].error.includes('too many'), '上游原文要留下（已脱敏）');

  // 冷却汇总也要有结构（哪怕此刻为空）
  assert.ok(Array.isArray(diag.cooldowns), 'cooldowns 必须是数组');
  assert.ok(typeof diag.now === 'number');

  /* 落盘 + 重建：宿主重新 apply 插件 fiber（不重启引擎）时，记录不能丢。
     ⚠️ 不调任何 flush —— `end()` 已经同步落盘，这正是要证的性质。 */
  const rebuilt = new AggregateAdapter({ logger: { warn() {}, info() {}, error() {} } },
    { comboStore: { load: () => [] }, now: () => LIVE, traceFile });
  const rebuiltTrace = rebuilt.diagnostics('combo:route-diag-fixture').trace;
  assert.equal(rebuiltTrace.length, 1, '重建适配器后，落盘的这一轮仍要能读到（不能被清空）');
  assert.equal(rebuiltTrace[0].outcome, 'completed', '读回来的轮也要是同一条');
  assert.equal(rebuiltTrace[0].attempts.length, 2, '读回来的轮，尝试明细不能丢');
  }
  finally {
    if (prevDir === undefined) delete process.env.DSH_JET_HUB_STATE_DIR;
    else process.env.DSH_JET_HUB_STATE_DIR = prevDir;
  }
}

// ── 7) 接口与界面契约 ─────────────────────────────────────────────────────
{
  const idx = (await import('node:fs')).readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
  const srv = (await import('node:fs')).readFileSync(new URL('../../lib/openai-gateway/server.js', import.meta.url), 'utf8');
  const html = (await import('node:fs')).readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

  assert.match(idx, /async routeDiagnostics\(body\)/, '桥接层要有 routeDiagnostics');
  assert.match(idx, /adapter\.dispatchTracer\?\.clear\?\.\(\)/, '清空只清时间线');
  assert.ok(!/清空.*failureMemory|failureMemory.*clear/i.test(idx), '清空**不得**碰冷却表（那会让坏渠道立刻回轮换）');
  assert.match(srv, /\/routes\/diagnostics/, '要注册诊断路由');

  assert.match(html, /openRouteDiag/, '要有诊断按钮');
  assert.match(html, /id="routeDiagSheet"/, '要有诊断抽屉');
  assert.match(html, /冷却状态/, '要有冷却分区');
  assert.match(html, /派发时间线/, '要有时间线分区');
  assert.match(html, /切换到 /, '时间线要写明切换目标');
  assert.match(html, /等了 <b>/, '时间线要写明等了多久');
}

console.log('route-diagnostics ✓');