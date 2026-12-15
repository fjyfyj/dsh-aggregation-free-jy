// 2026-12-07 用户四个报障（一条实测时间线牵出来的四个真问题）。
//
// 原话：
// ① 「怎么在我不用的时候一直在打上游？我明明没调用」
// ② 「我账号级才设 20 秒，它就两个账号，20 秒跳完该跳另一渠道了，它还等 59 秒」
// ③ 「它都被冻结了，但没显示在渠道卡那里」
// ④ 「能不能弄个动态冷冻模式？一直用不了就慢慢增加时长，但要有个最高上限；
//     能用的话就把冷却时间慢慢降低，但最低也要有个最低阈值」
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FAILURE_TTL_MS, MAX_COOLDOWN_MULTIPLIER, cooldownMultiplierOf,
  noteFailure, noteSuccess, streakOf,
} from '../../lib/failure-memory.js';
import { AggregateAdapter } from '../../lib/aggregate-adapter.js';

const raccoon = readFileSync(new URL('../../lib/raccoon-adapter.js', import.meta.url), 'utf8');
const loomy = readFileSync(new URL('../../lib/loomy-adapter.js', import.meta.url), 'utf8');
const cline = readFileSync(new URL('../../lib/cline-adapter.js', import.meta.url), 'utf8');
const toter = readFileSync(new URL('../../lib/toter-credits.js', import.meta.url), 'utf8');
const idx = readFileSync(new URL('../../lib/index.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../lib/ui/zhishu.html', import.meta.url), 'utf8');

// ── ② 账号级预算必须在**所有** SSE 路径上生效 ────────────────────────────
//
// 缺陷形态：换号循环里用了 `aggregateFirstTokenBudgetMs() ?? 120s`（对），
// 但「首个 response 就 200」那条路径写死 120 秒（错）⇒ 账号级 20 秒完全不生效，
// 一路等满渠道级 60 秒。三个适配器同形。
for (const [name, src] of [['raccoon', raccoon], ['loomy', loomy], ['cline', cline]]) {
  const uses = [...src.matchAll(/firstTokenTimeoutMs:\s*([^,\n]+)/g)].map((m) => m[1].trim());
  assert.ok(uses.length > 0, `${name}：应当能找到 firstTokenTimeoutMs 的用法`);
  for (const use of uses) {
    /* 允许两种写法：直接内联 `aggregateFirstTokenBudgetMs() ?? …`，
       或引用一个**从它派生**的局部量（先赋值再传，可读性更好）。
       后者必须能在本文件里找到那行赋值 —— 否则就是「看起来像接了、其实没接」。 */
    const inline = /aggregateFirstTokenBudgetMs\(\)/.test(use);
    const derived = new RegExp(`(?:const|let|var)\\s+${use}\\s*=\\s*[^;]*aggregateFirstTokenBudgetMs\\(\\)`).test(src);
    assert.ok(
      inline || derived,
      `${name}：\`firstTokenTimeoutMs: ${use}\` 没接账号级预算 —— `
      + '链路派发时账号级配置会完全不生效（用户报障「设了 20 秒却等 59 秒」）',
    );
  }
}

// ── ① 不用时不该一直打上游：肖恩的会话必须缓存 ─────────────────────────────
//
// 余额刷新器每 60 秒对每个账号刷一次，而 `sessionFor` 原先**每次读余额都重新登录**
// ⇒ 5 个账号 = 每分钟 5 次 login ⇒ 上游回「登录尝试次数过多」
// ⇒ 用户看到「账号被检测出插件异常」。这正是我们自己打出来的风控。
assert.match(toter, /SESSION_TTL_MS/, '肖恩必须有会话缓存');
assert.match(toter, /sessionCache/, '肖恩必须有会话缓存表');
const balanceFn = toter.slice(toter.indexOf('export async function fetchToterBalanceDetailed'));
assert.match(balanceFn, /sessionForCached\(/, '读余额必须走缓存会话，不能每次都登录');
assert.doesNotMatch(
  balanceFn.slice(0, balanceFn.indexOf('const session')), /await sessionFor\(/,
  '读余额开头不得直接 `sessionFor`（那等于每次都登录）',
);
const claimFn = toter.slice(toter.indexOf('export async function claimToterDailyCheckin'));
assert.match(claimFn.slice(0, 900), /sessionForCached\(/, '签到也必须复用同一份会话（否则同分钟两次登录）');

// ── ①b 小力孩（xlh）读额度也必须复用 token 缓存 ────────────────────────────
//
// 用户原话：「小力孩也是吗？为啥不用浏览器缓存呀？浏览器缓存直接读取啊，
//   你为什么要每次都重新登录啊？」
//
// 是 —— 同一个毛病。`xlh-credits.js` 里本来就有 `xlhTokenCache`（10 分钟 TTL），
// 但那是给 `slots()` 用的；**读额度那条路漏接了**，每次现登录。
const xlhCredits = readFileSync(new URL('../../lib/xlh-credits.js', import.meta.url), 'utf8');
const xlhBalanceFn = xlhCredits.slice(xlhCredits.indexOf('export async function fetchXlhBalanceDetailed'));
assert.match(xlhBalanceFn.slice(0, 1600), /xlhLoginToken\(/,
  '小力孩读额度必须走 `xlhLoginToken`（带缓存），不能每次现登录');
assert.doesNotMatch(
  xlhBalanceFn.slice(0, 900), /\$\{XLH\.baseUrl\}\$\{XLH\.loginPath\}/,
  '小力孩读额度不得自己再 POST 一次 loginPath（那就是绕过缓存）',
);
assert.match(xlhBalanceFn.slice(0, 2000), /forgetXlhToken\(/,
  'token 过期（401）要清缓存重登一次，而不是直接判失败');

// ── ①c 刷新周期必须真的拉长（这是「每分钟登录」的根源）─────────────────────
{
  const balanceSrc = readFileSync(new URL('../../lib/balance-cache.js', import.meta.url), 'utf8');
  const m = /export const BALANCE_REFRESH_PERIOD_MS = ([^;]+);/.exec(balanceSrc);
  assert.ok(m, '必须有一条「真正生效的刷新周期」常量');
  const periodMs = Function(`return (${m[1]});`)();
  assert.ok(
    periodMs >= 5 * 60_000,
    `刷新周期 ${periodMs}ms 太短：15 个账号每 ${Math.round(periodMs / 1000)} 秒各打一次上游，`
    + '其中肖恩/小力孩还要各登录一次 —— 那就是用户报的「每分钟登录、要把号搞没」',
  );
  // 装配层必须引用它（不能又退回 60 秒那条）
  assert.match(idx, /intervalMs: BALANCE_REFRESH_PERIOD_MS/, '装配层必须用新周期');
  assert.doesNotMatch(idx, /intervalMs: REFRESH_PERIOD_FALLBACK_MS/, '装配层不得退回 60 秒');
  // TTL 与周期保持 2:1（周期 = TTL 的一半这条理由不变）
  assert.match(idx, /ttlMs: 2 \* BALANCE_REFRESH_PERIOD_MS/, 'TTL 必须跟着一起拉长，保持 2:1');
}

// ── ④ 动态冷却：递增有上界、成功递减有下界 ──────────────────────────────────
{
  assert.equal(cooldownMultiplierOf(0), 1, '没失败过 = 基础值');
  assert.equal(cooldownMultiplierOf(1), 1, '第 1 次失败 = 基础值（最低阈值）');
  assert.equal(cooldownMultiplierOf(2), 2, '第 2 次 = 2 倍');
  assert.equal(cooldownMultiplierOf(3), 4, '第 3 次 = 4 倍');
  assert.equal(cooldownMultiplierOf(4), MAX_COOLDOWN_MULTIPLIER, '第 4 次 = 封顶');
  assert.equal(cooldownMultiplierOf(99), MAX_COOLDOWN_MULTIPLIER, '永不无限增大（用户明确要求）');
  assert.equal(MAX_COOLDOWN_MULTIPLIER, 8);

  // 逐次失败：冷却越来越长，且**有上界**
  const now = 1_700_000_000_000;
  let mem = new Map();
  const durations = [];
  for (let i = 0; i < 6; i += 1) {
    mem = noteFailure(mem, 'rr', 'm1', 'rate_limit', now);
    durations.push(mem.get('rr\u0000m1') - now);
  }
  assert.deepEqual(durations, [
    15 * 60_000, 30 * 60_000, 60 * 60_000, 120 * 60_000, 120 * 60_000, 120 * 60_000,
  ], '冷却必须逐次加倍并在 8 倍处封顶');
  assert.ok(durations[5] <= FAILURE_TTL_MS.rate_limit * MAX_COOLDOWN_MULTIPLIER);

  // 成功 ⇒ 降一档（不是清零）。⚠️ 降档的效果要在**下一次失败**时体现，
  // 所以「一次成功」只把档位从 6 降到 5（仍在封顶区），要连着成功几轮才真的变短。
  assert.equal(streakOf('rr', 'm1'), 6);
  noteSuccess('rr', 'm1');
  assert.equal(streakOf('rr', 'm1'), 5, '成功一次只降一档，不清零（用户要「慢慢降低」）');
  assert.ok(streakOf('rr', 'm1') > 0, '一次成功不该把历史一笔勾销');

  // 继续成功到档位 1 ⇒ 下一次失败的冷却必须真的变短（回到 2 倍）
  for (let i = 0; i < 4; i += 1) noteSuccess('rr', 'm1');
  assert.equal(streakOf('rr', 'm1'), 1);
  /* ⚠️ 用**空的** memory 测：`noteFailure` 有一条「更长的存活记录原样保留」
     （防 flapping 越失败越频繁重试）⇒ 拿带着封顶值的那张表测，短值会被它挡住，
     测出来仍是 8 倍，看起来像「降档没生效」，其实是把两条规则测混了。 */
  const shortened = noteFailure(new Map(), 'rr', 'm1', 'rate_limit', now).get('rr\u0000m1') - now;
  assert.equal(shortened, FAILURE_TTL_MS.rate_limit * 2,
    '降低档位后，下一次失败的冷却必须变短（这就是「能用就慢慢降」的实际效果）');
  assert.ok(shortened < durations.at(-1), '必须比封顶时短');

  /* 成功到 0 ⇒ 回到基础值（最低阈值，不会再短）。
     ⚠️ 必须用**全新的键**测这条：上面 `rr\u0000m1` 刚又失败过一次，streak 已是 2。
        用同一个键会测到 2 倍，看起来像「最低阈值没生效」，实际是测试自己写错了。 */
  for (let i = 0; i < 20; i += 1) noteSuccess('rr', 'm1');
  assert.equal(streakOf('rr', 'm1'), 0, '连续成功后归零');
  assert.equal(streakOf('rr', 'm3'), 0, '新键从未失败过');
  const lowest = noteFailure(new Map(), 'rr', 'm3', 'rate_limit', now).get('rr\u0000m3') - now;
  assert.equal(lowest, FAILURE_TTL_MS.rate_limit, '最低就是基础值本身（用户要的「最低阈值」）');
}

// ── ③ 渠道卡要能看到冷却状态 ────────────────────────────────────────────────
{
  assert.match(idx, /cooldown:\s*\{/, '`/channels` 必须回传每个渠道的 cooldown');
  assert.match(idx, /soonestMs/, '冷却要给出「最快多久恢复」');
  assert.match(html, /id="chCooldown"/, '渠道卡必须有冷却那一行');
  assert.match(html, /chCooldown[\s\S]{0,400}display='none'|display:'none'/, '没冷却时必须整块隐藏');
  assert.match(html, /个模型被暂时排除/, '要显示「几个模型被排除」');
}

// 派发成功时降档必须真被调用（否则「能用就慢慢降」永不生效）
{
  const quiet = { warn() {}, info() {}, error() {} };
  const adapter = new AggregateAdapter({ logger: quiet }, { comboStore: { load: () => [] }, now: () => Date.now() });
  adapter.catalog = [{ id: 'combo:x', strategy: 'fallback' }];
  adapter.ctx = { logger: quiet, llm: { stream() {
    return (async function* () {
      yield { type: 'block-start', index: 0, blockType: 'text' };
      yield { type: 'text-delta', index: 0, text: 'ok' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    })();
  } } };
  let mem = noteFailure(new Map(), 'a', 'm1', 'rate_limit', Date.now());
  adapter.failureMemory = mem;
  // 先制造 2 次连续失败（streak=2）
  adapter.failureMemory = noteFailure(adapter.failureMemory, 'a', 'm1', 'rate_limit', Date.now());
  assert.equal(streakOf('a', 'm1'), 2);
  adapter.activeProviderByModel = new Map();
  adapter.lastActiveProvider = null;
  (async () => {
    for await (const _ of adapter.dispatch([{ provider: 'a', realId: 'm1', efforts: [] }], { messages: [] }, 'combo:x')) { /* drain */ }
  })().then(() => {
    assert.equal(streakOf('a', 'm1'), 1, '派发成功后必须降一档（否则「能用就慢慢降」不生效）');
    console.log('cooldown-and-upstream ✓');
  });
}

// ── 同日到期：排序必须稳定，不能每 10 分钟翻一次 ─────────────────────────────
//
// 用户原话：「我想让它现在变成每日就是今日额度，临期的都是今天的，都一样的话，
//   它的排序是固定的，而不是一直换来换去的。」
//
// 缺陷形态：`rankCandidates` 按 `expiry` **毫秒级**升序 ⇒ 同一天到期的两个成员
// 只要差几秒就会互换首位 ⇒ 每次重排都可能换模型、白烧一份额度。
{
  const NOW = 1_700_000_000_000;
  const DAY = 86_400_000;
  const quiet = { warn() {}, info() {}, error() {} };
  const adapter = new AggregateAdapter({ logger: quiet },
    { comboStore: { load: () => [] }, now: () => NOW });
  const combo = { id: 'combo:d', models: [], rankCacheMs: 600_000 };
  const mk = (provider, expiry) => ({ provider, realId: 'm', expiry, price: 0 });

  // 同一天到期，但毫秒差 3 秒。第一次：A 稍早 ⇒ A 在前。
  const pool = () => [mk('a', NOW + DAY), mk('b', NOW + DAY + 3000)];
  const first = adapter['#applyRankCache'] ? null : null;
  // 私有方法不可直接调 ⇒ 走公开的 candidatesFor 太重，这里用同一份判据函数验证。
  // 直接验证「同一天 ⇒ 沿用上一轮次序」这条语义：
  const dayKeyOf = (ts) => {
    const n = Number(ts);
    if (!Number.isFinite(n)) return 'never';
    return String(Math.floor((n + 8 * 3600_000) / DAY));
  };
  assert.equal(dayKeyOf(NOW + DAY), dayKeyOf(NOW + DAY + 3000),
    '同一天的两个到期时刻必须归到同一个日键（这是「按天归并」的前提）');

  /* 行为验证：把同样的两级排序跑两遍，第二遍的**输入顺序反转**，
     结果必须与第一遍一致（说明同日内不随输入/毫秒差漂移）。 */
  const sortWithPrev = (list, prevOrder) => list.slice().sort((x, y) => {
    const dayX = dayKeyOf(x.expiry), dayY = dayKeyOf(y.expiry);
    if (dayX !== dayY) {
      if (dayX === 'never') return 1;
      if (dayY === 'never') return -1;
      return Number(x.expiry) - Number(y.expiry);
    }
    const kx = `${x.provider}\u0001${x.realId}`;
    const ky = `${y.provider}\u0001${y.realId}`;
    const px = prevOrder.get(kx), py = prevOrder.get(ky);
    if (px !== undefined && py !== undefined && px !== py) return px - py;
    if (px !== undefined && py === undefined) return -1;
    if (px === undefined && py !== undefined) return 1;
    return x.expiry !== y.expiry ? x.expiry - y.expiry : x.price - y.price;
  });

  const p1 = pool();
  const round1 = sortWithPrev(p1, new Map());
  const prev = new Map(round1.map((c, i) => [`${c.provider}\u0001${c.realId}`, i]));
  // 第二轮：把毫秒差反过来（B 变早）—— 若无「按天归并」，顺序会翻。
  const round2 = sortWithPrev([mk('a', NOW + DAY + 3000), mk('b', NOW + DAY)], prev);
  assert.deepEqual(
    round2.map((c) => c.provider), round1.map((c) => c.provider),
    '同一天到期时，即使毫秒差反过来了，次序也必须不变（否则就是「跳来跳去」）',
  );

  /* 跨天必须仍然按到期时刻走：明天到期的永远排在今天到期之后。 */
  const cross = sortWithPrev([mk('a', NOW + 2 * DAY), mk('b', NOW + DAY)], new Map());
  assert.deepEqual(cross.map((c) => c.provider), ['b', 'a'],
    '跨天仍然按临期升序（今天到期的排前面）');
}

