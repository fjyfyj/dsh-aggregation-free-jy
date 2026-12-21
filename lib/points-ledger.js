/**
 * 积分流水（points ledger）：领取逐笔 + 消耗差值，90 天滚动。
 *
 * ## 记账口径（用户 2026-11-20 定案）
 *
 * - **领取**：每次签到成功逐笔记一笔（+分值、渠道、账号、时间）。失败/跳过也记，
 *   供领取回执与明细页展示。
 * - **消耗**：每 30 分钟扫一次各渠道余额，**差值变了才写**一笔（带说明「差值记账」）。
 *   差值班已扣除本窗口的领取额（领取单独逐笔记，两条账不打架）。
 * - **不分设备**：积分与设备无关，只按渠道（channel）记。
 * - 粒度：渠道级（该渠道所有账号余额之和）。
 *
 * ## 落盘
 *
 * `$DSH_HOME/jet-hub/points-ledger.json`（独立文档，照 reasoning-preferences 模式）。
 * 结构：{ days: { 'YYYY-MM-DD': [记录…] } }，滚动 90 天。
 *
 * 记录形态：
 * ```
 * { ts, kind: 'claim'|'spend'|'claim-fail', channel, amount, note, account? }
 * ```
 * amount：claim 为正（到账分），spend 为负（消耗分）。
 *
 * ⚠️ 2026-11-22（M0a）：本形态**没有 unit 字段**，即整个账本只装「积分」口径。
 * Token 口径渠道（如 zcode，`credit` 是 5 亿级 token）的领取**不进这里**，
 * 只写 90 天明细账供回执显示；判定在 `jet-hub-rpc.js` 的 `recordClaimOutcomes`
 * （`resolveUnit` 非 `pts` 即跳过）。**不要**为了记 token 而给本文件加 unit：
 * 所有消费方都按积分汇总，加字段等于把口径问题推给下游。
 *
 * @module lib/points-ledger.js
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveJetHubHome, stateDirOf } from './jet-hub-store.js';
import { recordDetail } from './records-ledger.js';

export const POINTS_LEDGER_FILE = 'points-ledger.json';
const SCHEMA = 'dsh-aggregation-free-jy/points-ledger/v1';
/** 90 天窗口（一个季度）。 */
export const POINTS_LEDGER_DAYS = 90;
/** 内存日聚合（dayKey -> records[]），启动时从盘读。 */
const days = new Map();
/** 文件路径（装配后非空）。 */
let filePath = null;
let logger = null;

/** UTC+8 日键。 */
export function pointsDayKey(ts) {
  const shifted = new Date(ts + 8 * 3600 * 1000);
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${month}-${day}`;
}

/** 装配文件后端。 */
export function attachPointsLedgerStore(ctx) {
  const home = resolveJetHubHome(ctx);
  if (home === undefined) {
    ctx.logger?.warn?.('[fjy] 无法定位 DSH home，积分流水仅存在于内存中');
    return;
  }
  filePath = join(stateDirOf(home, ctx.logger), POINTS_LEDGER_FILE);
  logger = ctx.logger;
  loadFromDisk();
}

/** 从盘读（含 90 天滚动裁剪）。 */
function loadFromDisk() {
  if (filePath === null) return;
  try {
    if (!existsSync(filePath)) return;
    const parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
    const raw = parsed?.days ?? {};
    days.clear();
    for (const [day, rows] of Object.entries(raw)) {
      if (Array.isArray(rows)) days.set(day, rows);
    }
    pruneDays();
  }
  catch (error) {
    logger?.warn?.(`[fjy] 读取积分流水失败: ${String(error)}`);
  }
}

/** 裁掉 90 天前的日键。 */
function pruneDays() {
  const cutoff = pointsDayKey(Date.now() - (POINTS_LEDGER_DAYS - 1) * 86400 * 1000);
  for (const day of [...days.keys()]) {
    if (day < cutoff) days.delete(day);
  }
}

/** 落盘。 */
function saveToDisk() {
  if (filePath === null) return;
  try {
    pruneDays();
    mkdirSync(join(filePath, '..'), { recursive: true });
    // ⚠️ 临时名必须**本进程唯一**（2026-12-21 排查修正）：固定 `${filePath}.tmp` 时，
    //   同 home 上两个 profile/进程并发写会互相覆盖，落盘可能是别人的半截数据。
    //   与 records-ledger / jet-hub-store 的既有写法对齐。
    const tmp = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify({ schema: SCHEMA, days: Object.fromEntries(days) }, null, 2), 'utf-8');
    renameSync(tmp, filePath);
  }
  catch (error) {
    logger?.warn?.(`[fjy] 写入积分流水失败: ${String(error)}`);
  }
}

/**
 * 记一笔（绝不抛错：调用点在签到/扫描路径上）。
 *
 * record: { kind: 'claim'|'spend'|'claim-fail', channel, amount, note?, account? }
 */
export function recordPointsEntry(record) {
  try {
    const ts = Date.now();
    const day = pointsDayKey(ts);
    const rows = days.get(day) ?? [];
    rows.push({
      ts,
      kind: record.kind === 'claim' || record.kind === 'spend' || record.kind === 'claim-fail' ? record.kind : 'spend',
      channel: String(record.channel ?? '').slice(0, 64),
      amount: Number.isFinite(Number(record.amount)) ? Math.round(Number(record.amount)) : 0,
      ...(typeof record.note === 'string' && record.note !== '' ? { note: record.note.slice(0, 200) } : {}),
      ...(typeof record.account === 'string' && record.account !== '' ? { account: record.account.slice(0, 64) } : {}),
    });
    days.set(day, rows);
    // ⚠️ **领取不要在这里双写明细账**：`recordClaimOutcomes` 已经把同一条 outcome
    // 写进 90 天明细（还带 status / 失败原因）。两边都写 ⇒ 每一笔领取在明细账里
    // 出现两次 ⇒ 领取报告金额翻倍、账号的「今日已领」也跟着翻倍
    // （2026-11-21 实测：MiniMax 领了 400，卡片显示 800；报告合计 1600，实为 800）。
    /**
     * 消耗（spend）没有别的写入方，仍在这里镜像。
     *
     * ⚠️ 判据必须写成 **`=== 'spend'`**，不能写成 `!== 'claim'`：
     * `claim-fail` 也在 kind 白名单里，用「不等于 claim」会把它镜像成
     * `kind:'spend'` **正数**消耗 ⇒ 失败的领取被记成一笔真实花费，
     * 污染明细合计（2026-11-22 审查 L7；当前无调用方传 claim-fail，属潜伏缺陷）。
     */
    if (record.kind === 'spend') {
      recordDetail({
        ts,
        kind: 'spend',
        channel: String(record.channel ?? ''),
        ...(typeof record.account === 'string' && record.account !== '' ? { account: record.account } : {}),
        amount: Number.isFinite(Number(record.amount)) ? Math.round(Number(record.amount)) : 0,
        ...(typeof record.note === 'string' && record.note !== '' ? { note: record.note } : {}),
      });
    }
    // 落盘节流：不每笔写盘，交给定时 flush 或进程退出。
  }
  catch {
    // 记账绝不反噬。
  }
}

/** 读某日流水（面板/明细用）。 */
export function readPointsDay(day) {
  return days.get(day) ?? [];
}

/** 读全部流水（Map 副本）。 */
export function readPointsAll() {
  return new Map(days);
}

/** 强制落盘（定时器/退出前调）。 */
export function flushPointsLedger() {
  saveToDisk();
}
