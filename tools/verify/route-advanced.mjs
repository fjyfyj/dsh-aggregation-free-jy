// 高级模式：排序缓存、成功后锁定、报错排后。
// 运行：node tools/verify/route-advanced.mjs
//
// 守的是 2026-12-02 用户要求：
//   「默认按临期排序的也加一个排序时间，10 分钟刷新一次排序」
//   「选到一个正常可用的模型时先一直用它，默认 3 轮，除非它有情况不可以用了」
//   「报错的模型跟之前一样，直接排到后面」
//   「按顺序来的那个就正常，不变」（round-robin 不受影响）
import assert from 'node:assert/strict';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';
import { advanceLock, normalizeLockRounds, normalizeRankCacheMs, normalizeCombos } from '../../lib/combo-store.js';

const target = (p, m) => ({ provider: p, realId: m, efforts: [] });
const drain = async (it) => { for await (const _ of it) void _; };

// ── 1) 归一化边界 ────────────────────────────────────────────────────────
{
  assert.equal(normalizeRankCacheMs(undefined), 600_000, '默认 10 分钟');
  assert.equal(normalizeRankCacheMs(null), 600_000);
  assert.equal(normalizeRankCacheMs(''), 600_000);
  assert.equal(normalizeRankCacheMs(0), 0, '0 = 每轮重算');
  assert.equal(normalizeRankCacheMs(-5), 600_000, '负数回默认');
  assert.equal(normalizeRankCacheMs(500), 10_000, '下限 10 秒');
  assert.equal(normalizeRankCacheMs(9_999_999), 3_600_000, '上限 1 小时');

  assert.equal(normalizeLockRounds(undefined), 3, '默认锁 3 轮');
  assert.equal(normalizeLockRounds(null), 3);
  assert.equal(normalizeLockRounds(0), 0, '0 = 不锁定');
  assert.equal(normalizeLockRounds(-1), 0);
  assert.equal(normalizeLockRounds(999), 50, '上限 50 轮');

  const [c] = normalizeCombos([{ id: 'combo:x', name: 'x', models: [{ provider: 'a', model: 'm' }] }]);
  assert.equal(c.rankCacheMs, 600_000, '旧配置自动补默认值');
  assert.equal(c.lockRounds, 3);
  assert.equal(c.demoteOnError, true);
}

// ── 2) 锁定状态机 ────────────────────────────────────────────────────────
{
  let lock = advanceLock(null, { provider: 'a', realId: 'm1' }, 3).lock;
  assert.deepEqual(lock, { provider: 'a', realId: 'm1', remaining: 3 }, '成功一次建立锁定');
  lock = advanceLock(lock, { provider: 'a', realId: 'm1' }, 3).lock;
  assert.equal(lock.remaining, 2, '再成功递减');
  // 别的候选失败不该打断锁定
  const kept = advanceLock(lock, null, 3, { provider: 'b', realId: 'm2' }).lock;
  assert.deepEqual(kept, lock, '非锁定者失败不清锁');
  // 锁定者自己失败 ⇒ 清锁
  assert.equal(advanceLock(lock, null, 3, { provider: 'a', realId: 'm1' }).lock, null, '锁定者失败立即解锁');
  // 轮数 0 ⇒ 永不锁定
  assert.equal(advanceLock({ provider: 'a', realId: 'm1', remaining: 3 }, { provider: 'a', realId: 'm1' }, 0).lock, null);
  // 期满
  let tail = { provider: 'a', realId: 'm1', remaining: 1 };
  assert.equal(advanceLock(tail, { provider: 'a', realId: 'm1' }, 3).lock, null, '期满清锁');
}

// ── 3) 集成：成功后锁定，后续轮次不换模型 ──────────────────────────────
function makeAdapter(comboOverrides, streamFactory, options = {}) {
  const calls = [];
  const adapter = new AggregateAdapter({ logger: { warn() {} } }, {
    comboStore: { load: () => [] },
    now: () => Date.now(),
    accountPool: { async getAvailableAccount() { return { id: 'acc' }; } },
  });
  adapter.catalog = [{
    id: 'combo:x', strategy: 'fallback', order: 'manual',
    models: comboOverrides.models ?? [{ provider: 'a', model: 'm1' }, { provider: 'b', model: 'm2' }],
    ...comboOverrides,
  }];
  adapter.ctx = {
    logger: { warn() {}, info() {}, error() {} },
    llm: {
      stream(request) {
        calls.push(request.provider);
        return (async function* () { yield* streamFactory(request); })();
      },
    },
  };
  return { adapter, calls };
}

const okStream = async function* () {
  yield { type: 'text-delta', index: 0, text: 'ok' };
  yield { type: 'finish', reason: { kind: 'stop' } };
};

{
  const { adapter } = makeAdapter(
    { lockRounds: 2, rankCacheMs: 0 },
    okStream,
  );
  const run = async () => {
    await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  };
  await run();
  assert.deepEqual(adapter.candidateLocks.get('combo:x'), { provider: 'a', realId: 'm1', remaining: 2 }, '成功即锁定');
  await run();
  assert.equal(adapter.candidateLocks.get('combo:x')?.remaining, 1, '第二轮递减');
  await run();
  assert.equal(adapter.candidateLocks.get('combo:x'), undefined, '期满解锁');
}

// ── 4) 锁定者失败 ⇒ 下一轮改用别的候选 ─────────────────────────────────
{
  let failA = true;
  const { adapter, calls } = makeAdapter(
    { lockRounds: 3, rankCacheMs: 0 },
    async function* (req) {
      if (req.provider === 'a' && failA) {
        yield { type: 'finish', reason: { kind: 'error', failure: { message: 'x', code: 'SERVER' } } };
        return;
      }
      yield { type: 'text-delta', index: 0, text: 'ok' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  );
  // 先让 a 成功一次并锁定
  failA = false;
  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.equal(adapter.candidateLocks.get('combo:x')?.provider, 'a');
  // 现在 a 挂了
  failA = true;
  calls.length = 0;
  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.deepEqual(calls, ['a', 'b'], '锁定者失败必须切换到下一候选');
  // a 已被冷却排除，锁定应落在真正跑完的 b 上
  assert.equal(adapter.candidateLocks.get('combo:x')?.provider, 'b', '改由成功者接管锁定');
}

// ── 5) round-robin 不参与锁定（用户：「按顺序来的那个就正常，不变」） ──
{
  const { adapter } = makeAdapter({ strategy: 'round-robin', lockRounds: 3 }, okStream);
  await drain(adapter.dispatch([target('a', 'm1'), target('b', 'm2')], { messages: [] }, 'combo:x'));
  assert.equal(adapter.candidateLocks.get('combo:x'), undefined, 'round-robin 不写锁定表');
  assert.ok(adapter.rotationState.get('combo:x') !== undefined, 'round-robin 仍走自己的轮转');
}

// ── 6) 排序缓存在期内稳定，但冷却实时生效 ──────────────────────────────
{
  let aExpiry = 1_000;
  let bExpiry = 2_000;
  // ⚠️ 必须用**已接入临期折算**的渠道名：未接入的渠道走的是「直接 NEVER、不探针」分支，
  //    用 a/b 这种假名会让本用例永远测不到排序（实测踩过）。
  const { adapter, calls } = makeAdapter({
    order: 'expiry', lockRounds: 0, rankCacheMs: 600_000,
    models: [{ provider: 'buddy', model: 'm1' }, { provider: 'loomy', model: 'm2' }],
  }, okStream);
  adapter.options.expiryProbe = async (provider) => (provider === 'buddy' ? aExpiry : bExpiry);
  const T = [target('buddy', 'm1'), target('loomy', 'm2')];
  // ⚠️ 排序发生在 `candidatesFor`，不是 `dispatch`（后者收的是已排好的 targets）。
  //    直接调 `candidatesFor` 才能测到排序本身。
  const run = async () => {
    adapter.choiceCache.clear(); // 只测排序缓存，排除 60 秒选型缓存干扰
    const r = await adapter.candidatesFor('combo:x');
    return r.targets[0].provider;
  };
  assert.equal(await run(), 'buddy', '初始 buddy 临期更早');
  aExpiry = 5_000;
  bExpiry = 1_000;
  assert.equal(await run(), 'buddy', '缓存期内顺序不变（否则会来回跳）');
}

// ── 7) rankCacheMs = 0 ⇒ 每轮重排 ──────────────────────────────────────
{
  let aExpiry = 1_000;
  let bExpiry = 2_000;
  const { adapter, calls } = makeAdapter({
    order: 'expiry', lockRounds: 0, rankCacheMs: 0,
    models: [{ provider: 'buddy', model: 'm1' }, { provider: 'loomy', model: 'm2' }],
  }, okStream);
  adapter.options.expiryProbe = async (provider) => (provider === 'buddy' ? aExpiry : bExpiry);
  const T = [target('buddy', 'm1'), target('loomy', 'm2')];
  const run = async () => {
    adapter.choiceCache.clear();
    const r = await adapter.candidatesFor('combo:x');
    return r.targets[0].provider;
  };
  assert.equal(await run(), 'buddy');
  aExpiry = 5_000;
  bExpiry = 1_000;
  assert.equal(await run(), 'loomy', '关闭缓存后立刻按新临期重排');
}

// ── 8) 命中排序缓存时，冷却中的候选仍必须被剔除 ─────────────────────────
//   守的是 2026-12-02 实测抓到的缺陷：命中缓存的分支直接 sort 返回、不过滤
//   `UNUSABLE` ⇒ 冷却中的渠道照样被派发（「报错排后」在这条路上失效）。
{
  let aExpiry = 1_000;
  let bExpiry = 2_000;
  const { adapter } = makeAdapter({
    order: 'expiry', lockRounds: 0, rankCacheMs: 600_000,
    models: [{ provider: 'buddy', model: 'm1' }, { provider: 'loomy', model: 'm2' }],
  }, okStream);
  adapter.options.expiryProbe = async (provider) => (provider === 'buddy' ? aExpiry : bExpiry);
  const first = await adapter.candidatesFor('combo:x');
  assert.deepEqual(first.targets.map((t) => t.provider), ['buddy', 'loomy'], '初始两家人都在');

  // 给 loomy 记一条 15 分钟冷却，然后让它「排序更早」——若缓存命中路径不过滤，它会回到首位。
  adapter.failureMemory.set('loomy\u0000m2', Date.now() + 900_000);
  aExpiry = 5_000;
  bExpiry = 1_000;
  adapter.choiceCache.clear();
  const second = await adapter.candidatesFor('combo:x');
  assert.deepEqual(second.targets.map((t) => t.provider), ['buddy'],
    '冷却中的候选必须被剔除，哪怕排序缓存命中');
}

// ── 9) demoteOnError 必须**真的**控制冷却写入（不能是假开关） ──────────
//   守的是 2026-12-02 实测抓到的形态：字段与 UI 都有，dispatch 却从不读它
//   ⇒ 开关开不动，面板与行为分叉。
{
  const runTwice = async (demote) => {
    const calls = [];
    const adapter = new AggregateAdapter({ logger: { warn() {} } }, {
      comboStore: { load: () => [] }, now: () => Date.now(),
      accountPool: { async getAvailableAccount() { return null; } }, // 所有账号都坏
    });
    adapter.catalog = [{ id: 'combo:x', strategy: 'fallback', order: 'manual',
      demoteOnError: demote, lockRounds: 0, rankCacheMs: 0,
      models: [{ provider: 'bad', model: 'm1' }, { provider: 'ok', model: 'm2' }] }];
    adapter.ctx = { logger: { warn() {}, info() {}, error() {} }, llm: { stream(r) {
      calls.push(r.provider);
      return (async function* () {
        if (r.provider === 'bad') {
          yield { type: 'finish', reason: { kind: 'error', failure: { message: '所有账号均不可用', code: 'QUOTA_EXCEEDED' } } };
          return;
        }
        yield { type: 'text-delta', index: 0, text: 'ok' };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    } } };
    const T = [target('bad', 'm1'), target('ok', 'm2')];
    await drain(adapter.dispatch(T, { messages: [] }, 'combo:x'));
    calls.length = 0;
    await drain(adapter.dispatch(T, { messages: [] }, 'combo:x'));
    return { calls, memory: adapter.failureMemory.size };
  };
  const on = await runTwice(true);
  assert.deepEqual(on.calls, ['ok'], '开启时应记冷却，第二轮直接跳过坏渠道');
  assert.equal(on.memory, 1);
  const off = await runTwice(false);
  assert.deepEqual(off.calls, ['bad', 'ok'], '关闭时不记冷却，坏渠道每轮都会被重撞（用户自己选的）');
  assert.equal(off.memory, 0);
}

console.log('route-advanced ✓');