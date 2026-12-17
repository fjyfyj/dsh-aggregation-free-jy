/**
 * 渠道策略开关里**唯一没有现成落点**的那一个：`skip`（单号限流跳过）。
 *
 * ## 三个开关分别住在哪（别再各写一份）
 *
 * | 开关 | 真实含义 | 落点 |
 * |---|---|---|
 * | `hdr`（界面叫「永久积分」） | **锁定永久积分**：选号时优先烧临期桶，不碰永久余额 | `permanent-locks.json`（`pool.setPermanentLocked`） |
 * | `strict`（严格手动顺序） | 选号顺序 = 账号卡片的拖拽序，不吃临期优先 | `state.json`（`pool.setStrictManualOrder`） |
 * | `skip`（单号限流跳过） | 某号命中限流时**本轮跳过它**、用别的号顶上 | 本文件 |
 *
 * 前两个在账号池里早有持久化，只有 `skip` 一直没有 —— 前端把它当页面内存变量，
 * 一刷新就回到默认值（用户 2026-11-20 报障）。故这里补一份独立文档。
 *
 * ## 默认值（用户 2026-11-20 定案）
 *
 * - `skip` = **开**（限流跳过默认开）
 * - `strict` = **关**
 * - `hdr` = **关**
 *
 * 文档里**只存与默认不同的值**：没写过的渠道拿默认，不产生垃圾键。
 *
 * @module lib/channel-opts.js
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveJetHubHome, stateDirOf } from './jet-hub-store.js';

export const CHANNEL_OPTS_FILE = 'channel-opts.json';
const SCHEMA = 'dsh-aggregation-free-jy/channel-opts/v1';

/** 三个开关的默认值。 */
export const OPT_DEFAULTS = Object.freeze({ hdr: false, skip: true, strict: false });
/**
 * `frozen`（冻结）与三个策略开关同一份文档，但**默认值不同**（默认不冻结）。
 * 冻结 = 不连接、不领取、界面隐藏；与「卡片上关掉模型」是两件事。
 */
export const FROZEN_DEFAULT = false;

const parsedCache = new Map();
export function resetChannelOptsCache() {
  parsedCache.clear();
}

function normalize(raw) {
  const row = raw !== null && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const key of Object.keys(OPT_DEFAULTS)) {
    if (typeof row[key] === 'boolean') out[key] = row[key];
  }
  // 非策略开关的附加键（冻结与「冻结前模型开关」）也要留在归一化结果里，
  // 否则保存时会被静默抹掉（实测：prevOpen 存不进去）。
  for (const key of ['frozen', 'prevOpen']) {
    if (typeof row[key] === 'boolean') out[key] = row[key];
  }
  return out;
}

/** 存储：`$DSH_HOME/jet-hub/channel-opts.json`（原子写 + 进程内缓存）。 */
export class ChannelOptsStore {
  path;
  logger;
  constructor(path, logger) {
    this.path = path;
    this.logger = logger;
  }
  loadAll() {
    const cached = parsedCache.get(this.path);
    if (cached !== undefined) return cached;
    let value = {};
    try {
      if (existsSync(this.path)) {
        const parsed = JSON.parse(readFileSync(this.path, 'utf-8'));
        const raw = parsed?.opts ?? parsed ?? {};
        for (const [id, row] of Object.entries(raw)) {
          const norm = normalize(row);
          if (Object.keys(norm).length > 0) value[id] = norm;
        }
      }
    }
    catch (error) {
      this.logger?.warn?.(`[fjy] 读取 ${this.path} 失败，策略开关按默认处理: ${String(error)}`);
      value = {};
    }
    parsedCache.set(this.path, value);
    return value;
  }
  /** 单渠道的完整开关（默认值补齐）。 */
  load(channelId) {
    const row = this.loadAll()[channelId] ?? {};
    return { ...OPT_DEFAULTS, ...row };
  }
  /** 是否冻结（单独的读方法，语义与三个策略开关不同）。 */
  isFrozen(channelId) {
    return this.loadAll()[channelId]?.frozen === true;
  }
  /** 写一个渠道的部分开关（只覆盖传进来的键）。 */
  async save(channelId, patch) {
    const all = { ...this.loadAll() };
    const merged = normalize({ ...(all[channelId] ?? {}), ...(patch ?? {}) });
    // frozen 是布尔但**默认不是 false**（默认「未冻结」= 不写键），故单独归一。
    if (typeof patch?.frozen === 'boolean') merged.frozen = patch.frozen;
    // prevOpen：冻结前的「模型是否启用」，解冻时据此恢复（不偷改用户的开关）。
    if (typeof patch?.prevOpen === 'boolean') merged.prevOpen = patch.prevOpen;
    // 与默认相同的值不落盘，文件不随点开关膨胀。
    const diff = {};
    for (const [k, v] of Object.entries(merged)) {
      if (k === 'frozen') { if (v === true) diff.frozen = true; continue; }
      // ⚠️ `prevOpen:false`（冻结前模型本来是关的）**必须落盘**：只存 true 会让
      // 解冻时读不到「原本是关的」，于是把用户特意关掉的模型偷偷打开。
      if (k === 'prevOpen') { diff.prevOpen = v; continue; }
      if (v !== OPT_DEFAULTS[k]) diff[k] = v;
    }
    if (Object.keys(diff).length === 0) delete all[channelId];
    else all[channelId] = diff;
    mkdirSync(join(this.path, '..'), { recursive: true });
    // 固定 tmp 名在多 profile 并发下会丢写（ENOENT/EPERM），参考 permanent-lock-store 的修法（2026-11-22）。
    const tmp = `${this.path}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify({ schema: SCHEMA, opts: all }, null, 2), 'utf-8');
    renameSync(tmp, this.path);
    parsedCache.set(this.path, all);
    return this.load(channelId);
  }
}

/** 创建后端；home 解析不到时退化为内存（不阻断面板）。 */
export function createChannelOpts(ctx) {
  const home = resolveJetHubHome(ctx);
  if (home === undefined) {
    ctx.logger?.warn?.('[fjy] 无法定位 DSH home，策略开关仅存在于内存中');
    const mem = new Map();
    const store = new ChannelOptsStore('', ctx.logger);
    store.loadAll = () => Object.fromEntries(mem);
    store.save = async (id, patch) => {
      const next = normalize({ ...(mem.get(id) ?? {}), ...(patch ?? {}) });
      mem.set(id, next);
      return { ...OPT_DEFAULTS, ...next };
    };
    return store;
  }
  return new ChannelOptsStore(join(stateDirOf(home, ctx.logger), CHANNEL_OPTS_FILE), ctx.logger);
}