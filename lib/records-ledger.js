/**
 * 90 天明细账（detail records）：用量 / 领取 / 积分消耗三张明细表。
 *
 * ## 为什么独立于 token-ledger
 *
 * token-ledger 的明细是**内存里最近 500 条**（重启清空），那是「实时视图」；
 * 而 UI 详情页要「90 天可翻的逐笔明细」。两者语义不同，硬塞会让 token-ledger
 * 的落盘格式变复杂（它有兼容约束）。故独立成一份文档，记账时**双写**。
 *
 * ## 记录形态（三类共用一套结构）
 *
 * - `usage`：每次请求一笔——{ ts, kind:'usage', channel, account?, model, req, tk, error? }
 * - `claim`：每次签到领取一笔——{ ts, kind:'claim', channel, account?, amount, status }
 * - `spend`：30 分钟差值一笔——{ ts, kind:'spend', channel, amount(负), note? }
 *
 * ## 落盘
 *
 * `$DSH_HOME/jet-hub/records-ledger.json`：{ days: { 'YYYY-MM-DD': [record…] } }，
 * 滚动 90 天。写入节流（内存累积，定时/达量才落盘），读时按天过滤。
 *
 * ⚠️ 2026-11-22（M0b）：旧实现只在「攒够 20 笔」时落盘 —— 低用量日 dirty 永远
 * 到不了阈值，进程重启/崩溃后当天的 usage/claim 明细全丢；高用量时尾部最多
 * 丢 19 笔。现在改为「≥3 笔且距上次落盘 ≥30 秒」才写，另有 30 秒定时兜底，
 * 并在插件卸载前 `flushDetails()`。落盘仍**绝不反噬调用方**（失败只 warn）。
 *
 * @module lib/records-ledger.js
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveJetHubHome, stateDirOf } from './jet-hub-store.js';

export const RECORDS_LEDGER_FILE = 'records-ledger.json';
const SCHEMA = 'dsh-aggregation-free-jy/records-ledger/v1';
/** 90 天窗口（一个季度）。 */
export const RECORDS_LEDGER_DAYS = 90;
/** 单日记录上限（防异常刷屏撑爆文件）。 */
const MAX_RECORDS_PER_DAY = 2000;
/** 落盘节流：攒够 N 笔才写一次盘（2026-11-22：20 → 3，低用量日也要落盘）。 */
const FLUSH_EVERY = 3;
/**
 * 两次落盘的最小间隔（ms）。
 *
 * ⚠️ 2026-11-22（M0b）：只降门槛会让高用量时「每 3 笔一次写盘」把磁盘打满，
 * 故再加时间闸：即便 dirty 已达标，30 秒内也只落一次（高频 IO 由闸门挡掉）。
 */
const FLUSH_MIN_INTERVAL_MS = 30_000;

const days = new Map(); // dayKey -> records[]
let filePath = null;
let logger = null;
let dirty = 0;
/** 上次**成功**落盘时刻（ms）；失败不更新，定时器会重试。 */
let lastFlushAt = 0;
/** 定时兜底落盘句柄（unref，不阻止进程退出）。 */
let flushTimer = null;

/** UTC+8 日键。 */
function dayKeyOf(ts) {
  const shifted = new Date(ts + 8 * 3600 * 1000);
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${month}-${day}`;
}

/** 装配。 */
export function attachRecordsLedgerStore(ctx) {
  const home = resolveJetHubHome(ctx);
  if (home === undefined) {
    ctx.logger?.warn?.('[fjy] 无法定位 DSH home，明细账仅存在于内存中');
    return;
  }
  filePath = join(stateDirOf(home, ctx.logger), RECORDS_LEDGER_FILE);
  logger = ctx.logger;
  try {
    if (existsSync(filePath)) {
      const parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
      const raw = parsed?.days ?? {};
      for (const [day, rows] of Object.entries(raw)) {
        if (Array.isArray(rows)) days.set(day, rows);
      }
    }
  }
  catch (error) {
    logger?.warn?.(`[fjy] 读取明细账失败: ${String(error)}`);
  }
  prune();
  startFlushTimer();
}

/**
 * ⚠️ 2026-11-22（M0b）：定时兜底落盘。
 *
 * 没有它，「不足 3 笔的那半天」和「刚攒到 2 笔就重启」仍然会丢：
 * dirty 停在阈值之下，只能等下一次写入或退出。30 秒一轮、只在 dirty>0 时
 * 真正写盘 —— 与 `FLUSH_MIN_INTERVAL_MS` 同一节奏，不会叠加高频 IO。
 * 重复 `attach`（fiber 重启）时先清旧表，避免多个定时器叠着写同一份文件。
 */
function startFlushTimer() {
  if (flushTimer !== null) clearInterval(flushTimer);
  flushTimer = setInterval(() => {
    if (dirty > 0) saveToDisk();
  }, FLUSH_MIN_INTERVAL_MS);
  flushTimer.unref?.();
}

/** 裁掉 90 天前。 */
function prune() {
  const cutoff = dayKeyOf(Date.now() - (RECORDS_LEDGER_DAYS - 1) * 86400 * 1000);
  for (const day of [...days.keys()]) {
    if (day < cutoff) days.delete(day);
  }
}

/** 落盘（原子写）。 */
function saveToDisk() {
  if (filePath === null || dirty === 0) return;
  try {
    prune();
    mkdirSync(join(filePath, '..'), { recursive: true });
    // ⚠️ 2026-11-22：临时名必须**本进程唯一**。固定 `${path}.tmp` 时，若同一
    // home 上有别的进程/实例（或上一个进程没退干净）同时在写，会互相覆盖/抢
    // rename，落盘结果可能是别人的半截数据。只在本文件改，别处保持原样。
    const tmp = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify({ schema: SCHEMA, days: Object.fromEntries(days) }, null, 2), 'utf-8');
    renameSync(tmp, filePath);
    dirty = 0;
    lastFlushAt = Date.now();
  }
  catch (error) {
    logger?.warn?.(`[fjy] 写入明细账失败: ${String(error)}`);
  }
}

/**
 * 记一笔明细（绝不抛错：调用点在请求/签到路径上）。
 */
export function recordDetail(record) {
  try {
    const ts = Number.isFinite(Number(record?.ts)) ? Number(record.ts) : Date.now();
    const day = dayKeyOf(ts);
    const rows = days.get(day) ?? [];
    const kind = record?.kind;
    if (kind !== 'usage' && kind !== 'claim' && kind !== 'spend') return;
    const row = {
      ts,
      kind,
      channel: String(record.channel ?? '').slice(0, 64),
      ...(typeof record.account === 'string' && record.account !== '' ? { account: record.account.slice(0, 64) } : {}),
      ...(typeof record.model === 'string' && record.model !== '' ? { model: record.model.slice(0, 160) } : {}),
      ...(Number.isFinite(Number(record.req)) ? { req: Math.trunc(Number(record.req)) } : {}),
      ...(Number.isFinite(Number(record.tk)) ? { tk: Math.trunc(Number(record.tk)) } : {}),
      ...(Number.isFinite(Number(record.amount)) ? { amount: Math.round(Number(record.amount)) } : {}),
      ...(typeof record.status === 'string' && record.status !== '' ? { status: record.status.slice(0, 32) } : {}),
      ...(typeof record.net === 'string' && record.net !== '' ? { net: record.net.slice(0, 16) } : {}),
      // 设备 id（只有经网关来的请求才有）。**删掉设备 Key 也不清这里有过的记录**：
      // 设备真用过 Token，那天就有它的账，跟着真实记录走（用户 2026-11-20 定案）。
      ...(typeof record.dev === 'string' && record.dev !== '' ? { dev: record.dev.slice(0, 64) } : {}),
      ...(typeof record.error === 'string' && record.error !== '' ? { error: record.error.slice(0, 200) } : {}),
      ...(typeof record.note === 'string' && record.note !== '' ? { note: record.note.slice(0, 200) } : {}),
      /* ★ **调用来源**（用户 2026-12-08：「哪个是在链路中使用的，哪个是在单独使用的」）。
         `route` = 链路里用的（聚合派发内），`direct` = 单独用的。
         ⚠️ 命名**故意**与 `net`（`gateway` / `direct`，指网络入口）不同 ——
            若这里也叫 `direct` 会被 `net` 的语义污染；`via` 只回答「从哪条路径来的」。
         ⚠️ 不进桶键、不影响聚合口径，只是明细的展示与筛选维度。 */
      ...(record.via === 'route' || record.via === 'direct' ? { via: record.via } : {}),
    };
    // 「无金额事件」去重（2026-11-24）：签到重试会让同一条 inactive/failed 反复成立，
    // 每轮各写一条 ⇒ 明细里同一账号出现 N 条「+0」，且 `claims.detail` 的
    // inactive/failed 计数按条累加 ⇒ 2 个账号被显示成 10 次未开启。
    // 调用方用一个去重键声明「这是可覆盖的状态」，同键只留最新一条；
    // 真到账（claimed/already）不传该键，每笔都保留。
    if (typeof record.dedupeBy === 'string' && record.dedupeBy !== '') {
      const key = record.dedupeBy.slice(0, 200);
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const prev = rows[i];
        const prevKey = `${prev.kind}|${prev.channel ?? ''}|${prev.account ?? ''}|${prev.status ?? ''}`;
        if (prevKey === key) rows.splice(i, 1);
      }
    }
    rows.push(row);
    // 单日上限：超出丢最旧（保留最新，避免刷屏撑爆）。
    if (rows.length > MAX_RECORDS_PER_DAY) rows.splice(0, rows.length - MAX_RECORDS_PER_DAY);
    days.set(day, rows);
    dirty += 1;
    // ⚠️ 2026-11-22（M0b）：达量就落，但受 30 秒闸门限制；未到闸门时由
    // `startFlushTimer` 的定时器补落 —— 两条一起才能既不丢尾部、也不打满磁盘。
    if (dirty >= FLUSH_EVERY && Date.now() - lastFlushAt >= FLUSH_MIN_INTERVAL_MS) saveToDisk();
  }
  catch {
    // 记账绝不反噬。
  }
}

/**
 * 查询明细。
 *
 * @param {object} options
 * @param {'credits'|'claim'|'usage'} [options.type] 表类型（credits = claim + spend）
 * @param {string} [options.fromDay] 起始日（含）
 * @param {string} [options.toDay] 结束日（含）
 * @param {number} [options.limit] 最多返回条数（默认 500）
 * @returns {{ days: Array<{ date: string, records: Array }>, total: number }}
 */
export function readDetails(options = {}) {
  const type = options.type === 'claim' || options.type === 'usage' || options.type === 'credits' ? options.type : 'usage';
  const limit = Number.isFinite(Number(options.limit)) && Number(options.limit) > 0 ? Math.floor(Number(options.limit)) : 500;
  const fromDay = typeof options.fromDay === 'string' ? options.fromDay : undefined;
  const toDay = typeof options.toDay === 'string' ? options.toDay : undefined;
  const keep = (rec) => {
    if (type === 'usage') return rec.kind === 'usage';
    if (type === 'claim') return rec.kind === 'claim';
    return rec.kind === 'claim' || rec.kind === 'spend';
  };
  const out = [];
  let total = 0;
  const dayKeys = [...days.keys()].sort((a, b) => b.localeCompare(a));
  for (const day of dayKeys) {
    if (fromDay !== undefined && day < fromDay) continue;
    if (toDay !== undefined && day > toDay) continue;
    const rows = (days.get(day) ?? []).filter(keep).sort((a, b) => b.ts - a.ts);
    if (rows.length === 0) continue;
    total += rows.length;
    if (out.reduce((n, g) => n + g.records.length, 0) >= limit) break;
    const room = limit - out.reduce((n, g) => n + g.records.length, 0);
    out.push({ date: day, records: rows.slice(0, room) });
  }
  return { days: out, total };
}

/**
 * 强制落盘（退出/定时）。
 *
 * ⚠️ 2026-11-22（M0b）：插件 dispose 路径必须调用它 —— 否则最后不足 3 笔的
 * 尾部、以及「当天一直没攒够阈值」的整日明细会随进程一起消失。
 */
export function flushDetails() {
  saveToDisk();
}
