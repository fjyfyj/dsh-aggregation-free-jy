/**
 * 统计聚合层：把 token-ledger / points-ledger / 账号池聚合成「账号中枢」UI 要的形状。
 *
 * ## 用途
 *
 * 前端 UI（账号中枢）要主卡三态、90 天日序列、明细三表。本文件提供**纯函数**，
 * RPC 端点只做薄封装。
 *
 * ## 口径（用户 2026-11-20 定案）
 *
 * - 三态：积分（总/剩余/今日消耗）/ 领取（今日已领）/ 用量（今日 token + 本机/局域网）；
 * - 本机/局域网拆分：**近似** = direct（本机直连）/ gateway（网关，含局域网设备），
 *   精确到「设备 key 命中」的拆分后续在 lan.devices 里做；
 * - 积分：领取逐笔（points-ledger），消耗差值（points-scan）；
 * - 渠道 unit：pts / tok / money 三口径（money 预留）。
 *
 * @module lib/stats-aggregate.js
 */
import { readTokenLedgerDayMap, readTokenLedgerHistory } from './token-ledger.js';
import { readPointsAll, pointsDayKey } from './points-ledger.js';

/** 空渠道统计。 */
function emptyChannelStats() {
  return { tk: 0, req: 0, use: 0 };
}

/**
 * 从 token-ledger 日聚合算「各渠道今日用量（tk/token、req/次数）」。
 * channel 维度拆 direct/gateway。
 */
/**
 * **一次请求消耗的 token 总量**（唯一口径，2026-11-22）。
 *
 * ⚠️⚠️ 这里原先是三处各写一遍的
 * `output + input + reasoning`（**不含 cacheRead**），而 90 天明细账
 * （`token-ledger.recordDetail` 的 `tk`）是**含 cacheRead** 的四项和 ——
 * 于是同一个「今日用量」在总览页和详情页能差 3 倍（实测 2026-11-22：
 * 总览 2020 万 / 明细 5900 万，差的正是命中缓存的那部分）。
 * ⇒ 口径收进这一个函数：**输入 + 输出 + 缓存命中 + 思考**，
 * 与网关对外口径（OpenAI 的 prompt 含 cached）以及明细账一致。
 */
function tokenTotalOf(bucket) {
  return (bucket?.inputTokens ?? 0) + (bucket?.outputTokens ?? 0)
    + (bucket?.cacheReadTokens ?? 0) + (bucket?.reasoningTokens ?? 0);
}

function todayUsageByChannel(days) {
  const today = pointsDayKey(Date.now());
  const buckets = days.get(today) ?? new Map();
  const out = new Map();
  for (const [key, bucket] of buckets) {
    const parts = key.split('|');
    if (parts.length !== 4) continue;
    const [channel, provider] = parts;
    const lane = channel === 'gateway' ? 'lan' : 'local';
    const entry = out.get(provider) ?? emptyChannelStats();
    entry.tk += tokenTotalOf(bucket);
    entry.req += bucket.requests ?? 0;
    out.set(provider, entry);
  }
  return out;
}

/**
 * 聚合 overview：主卡三态 + 渠道列表最小集。
 *
 * 返回：
 * {
 *   credits: { total, remain, todaySpend },
 *   claim: { todayClaimed },
 *   usage: { todayTokens, localTokens, lanTokens, todayReqs, localReqs, lanReqs },
 *   accounts: { total },
 *   channels: [{ id, name, on, tk, req, unit, balance }],
 * }
 *
 * 各输入由 RPC 层提供（本函数纯计算）：
 * - creditsInput: { total, remain }（余额合计，RPC 层从各渠道读）
 * - channelsInput: [{ id, name, enabled, unit, balance }]
 * - days: token-ledger 日聚合
 */
export function aggregateOverview({ creditsInput, channelsInput, days }) {
  const byChannel = todayUsageByChannel(days);
  const points = readPointsAll();
  const today = pointsDayKey(Date.now());
  const todayPoints = points.get(today) ?? [];

  // 今日已领（+）与消耗（-，差值记账）
  let todayClaimed = 0;
  let todaySpend = 0;
  for (const rec of todayPoints) {
    if (rec.kind === 'claim') todayClaimed += rec.amount ?? 0;
    else if (rec.kind === 'spend') todaySpend += Math.abs(rec.amount ?? 0);
  }

  // 用量合计
  let localTokens = 0;
  let lanTokens = 0;
  let localReqs = 0;
  let lanReqs = 0;
  for (const [, entry] of byChannel) {
    // 本/局域网拆分只有渠道级合计，这里先按 channel 汇总（本/局域网拆分进 series 更准）
  }
  // 用日聚合直接算（带 channel 维度）
  const buckets = days.get(today) ?? new Map();
  let totalTokens = 0;
  let totalReqs = 0;
  for (const [key, bucket] of buckets) {
    const parts = key.split('|');
    if (parts.length !== 4) continue;
    const isLan = parts[0] === 'gateway';
    const tk = tokenTotalOf(bucket);
    const req = bucket.requests ?? 0;
    totalTokens += tk;
    totalReqs += req;
    if (isLan) {
      lanTokens += tk;
      lanReqs += req;
    }
    else {
      localTokens += tk;
      localReqs += req;
    }
  }

  // 连续签到天数 + 累计已领取（从 points-ledger 全量流水推算）。
  const claimDays = new Set();
  let claimedTotal = 0;
  for (const [, records] of points) {
    for (const rec of records) {
      if (rec.kind !== 'claim') continue;
      claimDays.add(pointsDayKey(rec.ts));
      claimedTotal += rec.amount ?? 0;
    }
  }
  let streakDays = 0;
  {
    let cursor = Date.now();
    for (let i = 0; i < 90; i += 1) {
      const day = pointsDayKey(cursor);
      if (claimDays.has(day)) { streakDays += 1; cursor -= 86400 * 1000; }
      else if (i === 0) { cursor -= 86400 * 1000; } // 今天没领也允许从昨天起算
      else break;
    }
  }
  // 按渠道汇总今日领取（points-ledger 的 claim 记录）。
  const todayClaimByChannel = new Map();
  for (const rec of todayPoints) {
    if (rec.kind !== 'claim') continue;
    const ch = String(rec.channel ?? '');
    todayClaimByChannel.set(ch, (todayClaimByChannel.get(ch) ?? 0) + (rec.amount ?? 0));
  }
  const channels = (channelsInput ?? []).map((c) => {
    const stats = byChannel.get(c.id) ?? emptyChannelStats();
    return {
      id: c.id,
      name: c.name ?? c.id,
      on: c.enabled !== false,
      unit: c.unit ?? 'pts',
      balance: c.balance ?? 0,
      tk: stats.tk,
      req: stats.req,
      todayClaim: todayClaimByChannel.get(c.id) ?? 0,
      accountCount: c.accountCount ?? 0,
    };
  });

  return {
    credits: {
      total: creditsInput?.total ?? 0,
      remain: creditsInput?.remain ?? 0,
      todaySpend,
    },
    claim: { todayClaimed, claimedTotal, streakDays },
    usage: {
      todayTokens: totalTokens,
      localTokens,
      lanTokens,
      todayReqs: totalReqs,
      localReqs,
      lanReqs,
    },
    accounts: { total: (channelsInput ?? []).reduce((n, c) => n + (c.accountCount ?? 0), 0) },
    channels,
  };
}

/**
 * 90 天日序列（柱状图用）。
 *
 * 返回：{ days: [{ date, credits, claim, usage }] }，按日期升序，最多 90 天。
 * - credits：当日积分净变化（领取 - 消耗）
 * - claim：当日领取（+）
 * - usage：当日 token 用量
 */
export function aggregateSeries({ days, sinceDays = 90, dailyTotals = null }) {
  const points = readPointsAll();
  const pointsByDay = new Map();
  for (const rec of points.values()) {
    for (const r of rec) {
      const day = pointsDayKey(r.ts);
      const row = pointsByDay.get(day) ?? { claim: 0, spend: 0 };
      if (r.kind === 'claim') row.claim += r.amount ?? 0;
      else if (r.kind === 'spend') row.spend += Math.abs(r.amount ?? 0);
      pointsByDay.set(day, row);
    }
  }
  const usageByDay = new Map();
  /**
   * 每日**真实请求次数**（用户 2026-12-06 报障「调用次数太少了，我一天能调 1000 多次」）。
   *
   * ## 为什么之前是错的
   *
   * `series` 原来**不返回请求数**，前端只能自己估：`Math.max(4, Math.round(usage/9000))`
   * —— 拿 Token 反推次数，模型越便宜/上下文越长，估出来就越离谱。实测用户一天
   * 上千次调用，界面只显示几十次。
   *
   * ## 数据源是真实的
   *
   * `token-ledger` 的每个桶自带 `requests` 计数（见其 `bucket.requests += 1`），
   * 只是没被汇总出来。这里按天求和，**不估算、不折算**。
   */
  const reqByDay = new Map();
  /**
   * 每日**本机 / 局域网拆分**（用户 2026-12-08 报障）。
   *
   * 用户原话：「总览页面看用量，它为什么显示有那个局域网用量，我明明局域网设备都没调用
   *   任何东西，但是我要点柱状图到今日的，它就显示没有局域网。」
   *
   * ## 根因（两个口径打架）
   *
   * - **总览主卡**走 `overview.usage`，那里**有**真实拆分（按桶键首段
   *   `gateway` / 其它判 `lan` / `local`）；
   * - **柱状图点某一天**走 `series`，而 `series` 每天**只返回 `usage` / `req`，
   *   不返回拆分** ⇒ 前端只能按 `hasSplit=false` 处理（本机=全部、局域网=0）。
   *
   * ⇒ 同一天在两处显示不同：主卡说「局域网有量」，点进去说「没有」。
   *
   * ## 修法
   *
   * 在这里**按同一个判据**把每天拆开（`channel === 'gateway'` ⇒ 局域网，
   * 与 `todayUsageByChannel` / `overview` 逐字同源 —— 不是另写一套）。
   */
  const localByDay = new Map();
  const lanByDay = new Map();
  const localReqByDay = new Map();
  const lanReqByDay = new Map();
  for (const [day, buckets] of days) {
    let tk = 0;
    let req = 0;
    let local = 0;
    let lan = 0;
    let localReq = 0;
    let lanReq = 0;
    for (const [key, bucket] of buckets) {
      const amount = tokenTotalOf(bucket);
      const count = Number(bucket?.requests ?? 0) || 0;
      tk += amount;
      req += count;
      /* ⚠️ 桶键是 `channel|provider|account|model` 四段；首段是网关 ⇒ 局域网。
         与 `todayUsageByChannel` 的 `lane` 判据**同一条**（别在这里另发明一个）。 */
      if (String(key).split('|')[0] === 'gateway') {
        lan += amount;
        lanReq += count;
      }
      else {
        local += amount;
        localReq += count;
      }
    }
    usageByDay.set(day, tk);
    reqByDay.set(day, req);
    localByDay.set(day, local);
    lanByDay.set(day, lan);
    localReqByDay.set(day, localReq);
    lanReqByDay.set(day, lanReq);
  }
  const out = [];
  const todayKey = pointsDayKey(Date.now());
  for (let i = sinceDays - 1; i >= 0; i -= 1) {
    const day = pointsDayKey(Date.now() - i * 86400 * 1000);
    const p = pointsByDay.get(day) ?? { claim: 0, spend: 0 };
    // **净变化的正解口径**（用户 2026-11-21 定案）：今日总积分 − 昨日总积分。
    // 只有两天都有余额快照才算得出来；没有基线（早期数据 / 刚接上）就回退到
    // 「领取 − 差值消耗」，并由 `creditsSource` 标明是哪一种，UI 据此措辞。
    const prevDay = pointsDayKey(Date.now() - (i + 1) * 86400 * 1000);
    const todayTotal = dailyTotals?.get?.(day);
    const prevTotal = dailyTotals?.get?.(prevDay);
    const byBalance = typeof todayTotal === 'number' && typeof prevTotal === 'number';
    out.push({
      date: day,
      credits: byBalance ? todayTotal - prevTotal : p.claim - p.spend,
      creditsSource: byBalance ? 'balance' : 'ledger',
      claim: p.claim,
      usage: usageByDay.get(day) ?? 0,
      /* 真实请求次数（不是估算）：面板的「调用 N 次」用它。 */
      req: reqByDay.get(day) ?? 0,
      /* ★ 本机 / 局域网拆分（用户 2026-12-08）：与 `overview.usage` 同一判据，
         否则「总览主卡」与「点某一天」会给出两个不同的答案。 */
      localTokens: localByDay.get(day) ?? 0,
      lanTokens: lanByDay.get(day) ?? 0,
      localReqs: localReqByDay.get(day) ?? 0,
      lanReqs: lanReqByDay.get(day) ?? 0,
    });
  }
  return { days: out, today: todayKey };
}
