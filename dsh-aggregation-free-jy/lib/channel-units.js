/**
 * 渠道的**计量口径**与**每日免费额度**（静态声明，不靠余额包推断）。
 *
 * ## 为什么必须静态声明
 *
 * `points-scan.js` 会用余额包的 `unit` 猜口径，但那只在**已经扫到过余额**之后才有值，
 * 且能猜到的口径也会被包结构带偏。小力孩AI 的事实是固定的：**每天 5,000,000 Token、
 * 00:00（北京时间）重置、每个账号各算各的**（用户 2026-11-20 实测确认）——
 * 这种「上游写死的规则」就该写死在这里，不该靠猜。
 *
 * ## 字段
 *
 * - `unit`：`pts` 积分 / `tok` Token / `money` 余额；
 * - `dailyLimit`：单账号每周期免费额度（与 `unit` 同口径）；`null` = 没有每日额度；
 * - `resetHour`：重置时刻（UTC+8 的整点小时）；`null` = 不重置；
 * - `perAccount`：额度是**按账号各算**（true）还是渠道合计（false）。
 *
 * ## 没声明的渠道
 *
 * 一律回落到扫描器推断（`readChannelUnits`），再回落到 `pts` —— 与改造前行为一致，
 * **不给任何渠道编规则**。
 *
 * @module lib/channel-units.js
 */

/** 渠道口径声明表。 */
export const CHANNEL_UNITS = Object.freeze({
  // 小力孩AI：每账号每日 5,000,000 Token，00:00 重置（不是中午，不是积分）。
  xlh: Object.freeze({ unit: 'tok', dailyLimit: 5_000_000, resetHour: 0, perAccount: true }),
  // 肖恩AI：按积分口径，额度由上游按账号给，插件不声明固定上限。
  toter: Object.freeze({ unit: 'pts', dailyLimit: null, resetHour: 0, perAccount: true }),
});

/** 该渠道的静态声明（可能为空对象）。 */
export function unitSpecOf(channelId) {
  const row = CHANNEL_UNITS[channelId];
  return row !== null && typeof row === 'object' ? row : {};
}

/**
 * 解析渠道最终口径：静态声明 > 扫描器推断 > `pts`。
 *
 * @param channelId 渠道 id
 * @param inferred  扫描器推断出的口径 Map（`readChannelUnits()`）；可省略
 */
export function resolveUnit(channelId, inferred) {
  const spec = unitSpecOf(channelId);
  if (typeof spec.unit === 'string') return spec.unit;
  const fromScan = inferred?.get?.(channelId);
  if (typeof fromScan === 'string') return fromScan;
  return 'pts';
}

/**
 * 渠道的每日免费额度说明（给 UI 显示「每账号 500万 Token · 0 点重置」）。
 *
 * 没声明的渠道回 `null` —— 前端据此不显示这条，不编数字。
 */
export function dailyQuotaOf(channelId) {
  const spec = unitSpecOf(channelId);
  if (spec.dailyLimit === null || spec.dailyLimit === undefined) return null;
  return {
    limit: Number(spec.dailyLimit),
    unit: typeof spec.unit === 'string' ? spec.unit : 'pts',
    resetHour: Number.isFinite(Number(spec.resetHour)) ? Number(spec.resetHour) : null,
    perAccount: spec.perAccount !== false,
  };
}