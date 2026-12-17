/**
 * 积分消耗差值扫描器：每 30 分钟读一次各渠道余额，差值为负才记「消耗」。
 *
 * ## 口径（用户 2026-11-20 定案）
 *
 * - 每 30 分钟扫一次，**差值变了才写**，不变不写；
 * - 差值 = 本次余额 − 上次余额 − 本窗口领取额（领取已单独逐笔记，这里扣除避免重复）；
 * - 只记**消耗**（负值）；差值为正且扣除领取后仍为正 = 数据异常，跳过不记；
 * - 渠道级（该渠道所有账号余额之和），**不分设备**。
 *
 * ## 装配
 *
 * `attachPointsScanner({ readChannelBalance, intervalMs })`：`readChannelBalance(channelId)`
 * 返回该渠道当前余额数字（null = 读不到，跳过本轮）；由装配层注入 `fetchBalanceReading`
 * 的包装。
 *
 * @module lib/points-scan.js
 */
import { unitSpecOf } from './channel-units.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { recordPointsEntry, flushPointsLedger } from './points-ledger.js';

export const POINTS_SCAN_INTERVAL_MS = 30 * 60 * 1000;

/** 上次余额快照：channelId -> number。 */
const lastBalances = new Map();
/** 渠道口径：channelId -> 'pts'|'tok'|'money'（从余额包推断，缺省 pts）。 */
const channelUnits = new Map();
/** 本窗口累计领取：channelId -> number（30 分钟内领取了多少分）。 */
const windowClaims = new Map();
/** 定时器句柄。 */
let timer = null;
let logger = null;
/** 快照落盘路径（装配层知道数据目录后调 setPointsScanFile 补上）。 */
let stateFile = null;

/** 杀掉进程再起来不许丢基准值：否则每重启一次，「差值」都要重新等一轮基准。 */
function loadState() {
  if (typeof stateFile !== 'string' || stateFile === '') return;
  try {
    const raw = JSON.parse(readFileSync(stateFile, 'utf8'));
    for (const [k, v] of Object.entries(raw?.balances ?? {})) {
      if (Number.isFinite(Number(v))) lastBalances.set(k, Number(v));
    }
    for (const [k, v] of Object.entries(raw?.units ?? {})) {
      if (typeof v === 'string') channelUnits.set(k, v);
    }
    for (const [k, v] of Object.entries(raw?.dailyTotals ?? {})) {
      if (Number.isFinite(Number(v))) dailyTotals.set(k, Number(v));
    }
  }
  catch { /* 没有/坏了就从空开始 */ }
}
function saveState() {
  if (typeof stateFile !== 'string' || stateFile === '') return;
  try {
    writeFileSync(stateFile, JSON.stringify({
      schema: 'dsh-aggregation-free-jy/points-scan/v1',
      balances: Object.fromEntries(lastBalances),
      units: Object.fromEntries(channelUnits),
      dailyTotals: Object.fromEntries(dailyTotals),
    }, null, 2));
  }
  catch { /* 落盘失败不影响内存口径 */ }
}

/**
 * **每日总积分快照**（`YYYY-MM-DD` → 当日积分口径渠道的余额合计）。
 *
 * 这是「当日净变化」的正解口径（用户 2026-11-21 定案）：
 * 净变化 = 今日总积分 − 昨日总积分。旧实现用「领取 − 差值消耗」，
 * 差值记不到的时候就是纯领取额，看着像「今天一分没花」。
 *
 * ⚠️ 只能从**有这个快照的那天起**算，更早的日子没有基线，故仍回退旧口径。
 */
const dailyTotals = new Map();

/** 读每日总积分快照（缺日就是没有基线，调用方自行回退）。 */
export function readDailyTotals() {
  return new Map(dailyTotals);
}
/** 装配层在知道数据目录后补上快照路径（在此之前扫到的是空基准，也照样可用）。 */
export function setPointsScanFile(path) {
  if (typeof path !== 'string' || path === '') return;
  stateFile = path;
  loadState();
}

/**
 * 装配扫描器。readChannelBalance 返回数字或 null。
 * 30 分钟一轮；每轮末尾把窗口领取清零（领取逐笔记在 points-ledger 里）。
 */
export function attachPointsScanner(ctx, readChannelBalance, intervalMs = POINTS_SCAN_INTERVAL_MS, opts = {}) {
  logger = ctx.logger;
  const listChannels = typeof opts.listChannels === 'function' ? opts.listChannels : () => [];
  if (typeof opts.file === 'string' && opts.file !== '') { stateFile = opts.file; loadState(); }
  const scan = async () => {
    try {
      // ⚠️ 这里必须**遍历全部渠道**：只拿「已有快照 + 本窗口领取」的键，
      // 冷启动时两张表都是空的 ⇒ 一轮也不会扫 ⇒ 快照恒空 ⇒
      // 总览的总积分/剩余永远是 0（用户 2026-11-21 报障）。
      const channelIds = Array.from(new Set([
        ...listChannels(),
        ...lastBalances.keys(),
        ...windowClaims.keys(),
      ]));
      for (const channel of channelIds) {
        let balance;
        try {
          balance = await readChannelBalance(channel);
        }
        catch {
          balance = null;
        }
        // readChannelBalance 可返回 number（旧形态）或 { total, unit }（带口径）。
        const value = typeof balance === 'object' && balance !== null ? balance.total : balance;
        const unit = typeof balance === 'object' && balance !== null && typeof balance.unit === 'string'
            ? balance.unit
            : 'pts';
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        // ⚠️ **静态声明优先**（xlh = Token）：包结构推断曾把 xlh 判成 pts，
        //    于是 500 万 Token 被当成积分参与消耗记账（2026-11-21 实测）。
        //    ⚠️ 原实现只写了推断值，根本没查静态表 —— 与这句注释相反
        //    （2026-11-22 审查 L8）。当前靠 index.js 的 `resolveUnit(...)!=='pts'`
        //    门禁兜着，一旦有调用方绕过那道门禁，这处缺陷会原样复活。
        const declared = unitSpecOf(channel).unit;
        channelUnits.set(channel, typeof declared === 'string' ? declared : unit);
        balance = value;
        const previous = lastBalances.get(channel);
        if (previous === undefined) {
          // 首次读数：只记基准，不记消耗。
          lastBalances.set(channel, balance);
          continue;
        }
        // 非积分口径一律不记消耗（Token 的波动不是积分）；只更新基准。
        if (unit !== 'pts') {
          lastBalances.set(channel, balance);
          continue;
        }
        const claimed = windowClaims.get(channel) ?? 0;
        const delta = balance - previous - claimed;
        if (delta < 0) {
          recordPointsEntry({
            kind: 'spend',
            channel,
            amount: delta,
            note: '差值记账（30 分钟窗口，已扣除领取额）',
          });
          lastBalances.set(channel, balance);
        }
        else {
          // 没消耗或读高了：更新基准（余额可能因领取或其它原因上涨）。
          lastBalances.set(channel, balance);
        }
      }
      // 当日总积分快照：只累加**积分口径**渠道（Token/money 混进来数字就失真）。
      try {
        let sum = 0;
        let any = false;
        for (const [channel, value] of lastBalances) {
          if (channelUnits.get(channel) !== 'pts') continue;
          if (!Number.isFinite(value)) continue;
          sum += value;
          any = true;
        }
        if (any) {
          const shifted = new Date(Date.now() + 8 * 3600 * 1000);
          const day = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
          dailyTotals.set(day, sum);   // 同一天反复扫就覆盖成最新值
        }
      }
      catch { /* 快照失败不影响记账 */ }
      // 窗口领取清零：下一轮重新累计。
      windowClaims.clear();
      flushPointsLedger();
      saveState();
    }
    catch (error) {
      logger?.warn?.(`[fjy] 积分差值扫描失败: ${String(error)}`);
    }
  };
  // 启动即扫一轮：让余额快照/总积分在页面第一次打开时就有真数。
  void scan();
  timer = setInterval(() => {
    void scan();
  }, intervalMs);
  timer.unref?.();
}

/** 记录本窗口一笔领取（供扫描时扣除）。 */
export function noteWindowClaim(channel, amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return;
  windowClaims.set(channel, (windowClaims.get(channel) ?? 0) + n);
}

/**
 * 读当前余额快照（overview 聚合用）。返回 Map<channelId, balance>。
 * 冷启动还没扫过一轮时为 null —— 调用方自行决定给 0 还是显示「暂无」。
 */
export function readBalanceSnapshot() {
  if (lastBalances.size === 0) return null;
  return new Map(lastBalances);
}
/** 读渠道口径表（channelId -> unit）。 */
export function readChannelUnits() {
  return new Map(channelUnits);
}
/** 停止扫描器（dispose 用）。 */
export function stopPointsScanner() {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
  flushPointsLedger();
}
