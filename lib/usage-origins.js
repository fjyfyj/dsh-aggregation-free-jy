/**
 * 「用量来源」三维记账：origins（来源）/ peers（设备）/ peerModels（设备×模型）。
 *
 * ## 与 token-ledger 的关系
 *
 * token-ledger 的日聚合桶是 `channel|provider|accountId|model` 四维，**不动它**
 *（落盘格式有兼容约束，见 dayBucketKeyOf 的转义注释）。本模块另开三张终身表，
 * 与 OFM 的 stats 口径对齐：请求从哪来、设备是谁、某设备上的某模型。
 *
 * ## 落盘
 *
 * `$DSH_HOME/jet-hub/usage-origins.json`，独立文档（照 reasoning-preferences 模式），
 * 结构：{ origins: {}, peers: {}, peerModels: {} }，键值行结构见 emptyRow()。
 *
 * @module lib/usage-origins.js
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveJetHubHome, stateDirOf } from './jet-hub-store.js';

export const USAGE_ORIGINS_FILE = 'usage-origins.json';
const SCHEMA = 'dsh-aggregation-free-jy/usage-origins/v1';
/** 行数上限（防文件无限膨胀）。 */
const MAX_ROWS = 500;

/** 空行。 */
function emptyRow() {
  return {
    calls: 0,
    failed: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    name: '',
  };
}

const num = (value) => (Number.isFinite(value) ? value : 0);

/** 折叠一笔记录进一行。 */
function foldRow(previous, record, name) {
  const row = previous ?? emptyRow();
  return {
    ...row,
    calls: (row.calls ?? 0) + 1,
    failed: (row.failed ?? 0) + (record.ok === true ? 0 : 1),
    inputTokens: (row.inputTokens ?? 0) + num(record.inputTokens),
    outputTokens: (row.outputTokens ?? 0) + num(record.outputTokens),
    cacheReadTokens: (row.cacheReadTokens ?? 0) + num(record.cacheReadTokens),
    cacheWriteTokens: (row.cacheWriteTokens ?? 0) + num(record.cacheWriteTokens),
    reasoningTokens: (row.reasoningTokens ?? 0) + num(record.reasoningTokens),
    name: typeof name === 'string' && name !== '' ? name : (row.name ?? ''),
  };
}

/** 折叠进一张表（Map 形式，内存中）。 */
function foldInto(table, key, record, name) {
  if (key === '' || key === undefined) return table;
  const next = new Map(table);
  next.set(key, foldRow(next.get(key), record, name));
  return next;
}

/** 内存中的三张表。 */
let state = {
  origins: new Map(),
  peers: new Map(),
  peerModels: new Map(),
};

/** 空后端（无 home 时）。 */
let filePath = null;
let logger = null;

/** 装配：初始化文件后端（同 reasoning-preferences 模式）。 */
export function attachUsageOriginsStore(ctx) {
  const home = resolveJetHubHome(ctx);
  if (home === undefined) {
    ctx.logger?.warn?.('[fjy] 无法定位 DSH home，用量来源表仅存在于内存中');
    return;
  }
  filePath = join(stateDirOf(home, ctx.logger), USAGE_ORIGINS_FILE);
  logger = ctx.logger;
  loadFromDisk();
}

/** 从盘上读三张表。 */
function loadFromDisk() {
  if (filePath === null) return;
  try {
    if (!existsSync(filePath)) return;
    const parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
    state = {
      origins: new Map(Object.entries(parsed?.origins ?? {})),
      peers: new Map(Object.entries(parsed?.peers ?? {})),
      peerModels: new Map(Object.entries(parsed?.peerModels ?? {})),
    };
  }
  catch (error) {
    logger?.warn?.(`[fjy] 读取用量来源表失败: ${String(error)}`);
  }
}

/** 落盘（限行数）。 */
function saveToDisk() {
  if (filePath === null) return;
  try {
    const cap = (map) => {
      const entries = [...map.entries()];
      // 按 calls 降序裁到 MAX_ROWS
      entries.sort((a, b) => (b[1]?.calls ?? 0) - (a[1]?.calls ?? 0));
      return Object.fromEntries(entries.slice(0, MAX_ROWS));
    };
    mkdirSync(join(filePath, '..'), { recursive: true });
    // 固定 tmp 名在多 profile 并发下会丢写（ENOENT/EPERM），参考 permanent-lock-store 的修法（2026-11-22）。
    const tmp = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify({
      schema: SCHEMA,
      origins: cap(state.origins),
      peers: cap(state.peers),
      peerModels: cap(state.peerModels),
    }, null, 2), 'utf-8');
    renameSync(tmp, filePath);
  }
  catch (error) {
    logger?.warn?.(`[fjy] 写入用量来源表失败: ${String(error)}`);
  }
}

/**
 * 记一笔（绝不抛错：调用点在推理关键路径上）。
 *
 * record 字段：{ ok, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens,
 * reasoningTokens, origin, peerId, peerName, model }。
 */
export function recordUsageOrigin(record) {
  try {
    const origin = typeof record.origin === 'string' && record.origin !== '' ? record.origin : 'legacy';
    const peerId = typeof record.peerId === 'string' ? record.peerId : '';
    const model = typeof record.model === 'string' ? record.model : '';
    const peerName = typeof record.peerName === 'string' ? record.peerName : '';
    state.origins = foldInto(state.origins, origin, record, '');
    if (peerId !== '') {
      state.peers = foldInto(state.peers, peerId, record, peerName);
      if (model !== '') {
        state.peerModels = foldInto(state.peerModels, `${peerId}\u0000${model}`, record, '');
      }
    }
  }
  catch {
    // 记账绝不反噬推理。
  }
}

/** 读取三张表（面板用）。 */
export function readUsageOrigins() {
  return {
    origins: Object.fromEntries(state.origins),
    peers: Object.fromEntries(state.peers),
    peerModels: Object.fromEntries(state.peerModels),
  };
}

/** 落盘（定时或退出前调）。 */
export function flushUsageOrigins() {
  saveToDisk();
}
