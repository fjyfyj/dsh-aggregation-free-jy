/**
 * 自定义命名链路（combo）的持久化后端。
 *
 * ## 存的是什么
 *
 * 用户手搭的降级链：一条链路 = 一个有序的「渠道/模型」序列，按序依次尝试。
 * 这是本插件（dsh-providers-fjy）取代旧虚拟模型聚合后的**唯一**路由形态：
 * 用户选模型只能选自己搭的链路，链路成员是单渠道模型。
 *
 * 每条链路（归一化后）：
 * ```js
 * {
 *   id: 'combo:xxx',            // 稳定标识，combo: 前缀（DSH 校验 id 逐字相等，冒号合法）
 *   name: '链路名',
 *   models: [{ provider, model }], // 有序成员；结构化对象，不拼字符串（realId 可能含 /）
 *   strategy: 'fallback',       // fallback | round-robin
 *   stickyLimit: 1,             // round-robin 粘住次数
 *   expiryOnly: false,          // true = 只烧临期额度，永久的不用（用完弹提醒）
 *   firstTokenTimeoutMs: 20000, // 候选多久没出首字就换下一家；0 = 关闭
 *   order: 'manual',            // manual = 手定顺序 | expiry = 临期优先（快过期先烧）
 *   enabled: true,
 * }
 * ```
 *
 * ## 为什么独立文档，而不是塞进 state.json
 *
 * 与 `reasoning-preferences.js` / `badge-preferences.js` 同因：`state.json` 是
 * **dsh home 级、多 profile 共享、整体替换**语义的文档。同机另一工作区里的旧代码
 * 做一次整体写入就会把 combo 字段静默抹掉。链路是用户精心搭的、丢了无法归因，
 * 必须独立成文档、读写者只有本文件。
 *
 * ## 落盘模式
 *
 * 照抄 `reasoning-preferences.js`：原子写（tmp + rename）+ schema 标记 +
 * 进程内 `parsedCache`（按路径索引，两个后端实例共享一份缓存）。
 *
 * @module lib/combo-store.js
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveJetHubHome } from './jet-hub-store.js';

/** combo id 前缀（DSH 校验 id 逐字相等，冒号合法；与 OFM 一致）。 */
export const COMBO_PREFIX = 'combo:';
/** 链路成员轮换策略白名单（只保留 fallback / round-robin，扩展点留好）。 */
export const COMBO_STRATEGIES = ['fallback', 'round-robin'];
/** 链路内排序档：manual = 手定顺序 / expiry = 临期优先。 */
export const COMBO_ORDERS = ['manual', 'expiry'];
/** 独立文档文件名。 */
export const COMBOS_FILE = 'combos.json';
/** 文档 schema 标记。 */
const SCHEMA = 'dsh-providers-fjy/combos/v1';

/**
 * `My Fast Chain` -> `combo:my-fast-chain`。
 *
 * 与 OFM 同款：纯 ASCII 名取 slug，非 ASCII（中文等）加 sha256 后缀保证稳定且 URL 安全。
 */
export function comboId(name) {
  const normalized = String(name ?? '').trim().toLowerCase();
  if (normalized === '') return '';
  const slug = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const identity = slug && !/[^\x20-\x7e]/.test(normalized) ? slug
    : `${slug || 'u'}-${createHash('sha256').update(normalized).digest('hex').slice(0, 16)}`;
  return `${COMBO_PREFIX}${identity}`;
}

/**
 * 一条链路的「首字超时」归一化 —— **唯一口径**。
 *
 * 语义 | 取值 | 结果
 * --- | --- | ---
 * 关闭 | 数字 `0` / 字符串 `"0"` | `0`（不启用首字超时）
 * 未设置 | `null` / `undefined` / 空串 / 非数字 | 默认 `20_000`
 * 非法 | 负数 | 默认 `20_000`（负秒没有意义，不猜用户意图）
 * 正常 | 正数 | 夹到 `1_000..600_000`（1 秒–10 分钟）
 *
 * ⚠️⚠️ **`null` 不得走「转成数字」那条路**（真实缺陷，2026-12-01 实测）：
 * 旧实现写的是 `value === 0 ? 0 : Math.max(1_000, Number(value))`，而
 * `Number(null) === 0`、`Number("0") === 0` ⇒ `null` / `"0"` / `-5` 全被夹成
 * **1000ms**。后果不是「关不掉」而是**整条链路被 1 秒超时抽风**：每个候选都
 * 来不及开口就被换走，用户看到的是莫名其妙的连环切换与失败。故先判「未设置」，
 * 再判 0，最后才夹取。
 *
 * ⚠️ 本函数是**唯一**实现：`combo-store.js`（落盘读取）与 `index.js`（HTTP 写入）
 * 都 import 它 —— 不在这里之外再写一份判据（本仓库红线：同一语义两套实现必有一处错）。
 */
export function normalizeFirstTokenTimeout(value) {
  if (value === null || value === undefined) return 20_000;
  // 空白串按「未设置」处理：`Number('   ')` 也是 0，不拦就会变成关闭。
  if (typeof value === 'string' && value.trim() === '') return 20_000;
  const n = Number(value);
  if (!Number.isFinite(n)) return 20_000;
  if (n === 0) return 0;
  if (n < 0) return 20_000;
  return Math.min(600_000, Math.max(1_000, Math.trunc(n)));
}

/**
 * 把存下来的原始值归一化成良构链路列表。
 *
 * 每字段都当不可信输入：models 非数组→空、成员非结构化→丢弃、id 非 combo: 前缀→
 * 从 name 推导、strategy/order 不在白名单→回落、stickyLimit 非法→1。
 */
export function normalizeCombos(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (row === null || typeof row !== 'object') continue;
    const id = typeof row.id === 'string' && row.id.startsWith(COMBO_PREFIX)
      ? row.id
      : comboId(row.name ?? row.id);
    if (id === '' || seen.has(id)) continue;
    // 成员：结构化 { provider, model }，两个字段都非空串才要。
    const rawModels = Array.isArray(row.models) ? row.models : [];
    const models = [];
    const seenMember = new Set();
    for (const m of rawModels) {
      if (m === null || typeof m !== 'object') continue;
      const provider = String(m.provider ?? '').trim();
      const model = String(m.model ?? '').trim();
      if (provider === '' || model === '') continue;
      const key = `${provider}\u0000${model}`;
      if (seenMember.has(key)) continue;
      seenMember.add(key);
      models.push({ provider, model });
    }
    if (models.length === 0) continue;
    seen.add(id);
    out.push({
      id,
      name: String(row.name ?? '').trim() || id.slice(COMBO_PREFIX.length),
      models,
      strategy: COMBO_STRATEGIES.includes(row.strategy) ? row.strategy : 'fallback',
      stickyLimit: Number.isFinite(Number(row.stickyLimit)) && Number(row.stickyLimit) > 0
        ? Math.trunc(Number(row.stickyLimit))
        : 1,
      order: COMBO_ORDERS.includes(row.order) ? row.order : 'manual',
      enabled: row.enabled !== false,
      /* ⚠️ 「**只用临期额度**」开关（用户 2026-11-30 要求）：
         true ⇒ 没有临期额度（`expiry === NEVER`）的候选被剔除，临期全烧完之后
         明确报错而不是偷偷用永久额度。默认 false（= 现有行为：临期优先，用完回落永久）。 */
      expiryOnly: row.expiryOnly === true,
      firstTokenTimeoutMs: normalizeFirstTokenTimeout(row.firstTokenTimeoutMs),
    });
  }
  return out;
}

/** 仅内存后端：无法定位 dsh home 时的显式降级。 */
class MemoryComboStore {
  kind = 'memory';
  rows = [];
  load() {
    return this.rows;
  }
  async save(rows) {
    this.rows = rows;
  }
}

/** 进程内已解析缓存（按路径索引，两后端实例共享）。 */
const parsedCache = new Map();

/** 清空进程内缓存（供单测模拟「重启后重读」与「外部改文件」）。 */
export function resetComboCache() {
  parsedCache.clear();
}

/** 文件后端：`$DSH_HOME/jet-hub/combos.json`（原子写 tmp+rename）。 */
export class FileComboStore {
  path;
  logger;
  kind = 'file';
  constructor(path, logger) {
    this.path = path;
    this.logger = logger;
  }
  load() {
    const cached = parsedCache.get(this.path);
    if (cached !== undefined)
      return cached;
    const rows = this.readFromDisk();
    parsedCache.set(this.path, rows);
    return rows;
  }
  readFromDisk() {
    try {
      if (!existsSync(this.path))
        return [];
      const parsed = JSON.parse(readFileSync(this.path, 'utf-8'));
      return normalizeCombos(Array.isArray(parsed) ? parsed : parsed?.combos);
    }
    catch (error) {
      this.logger?.warn(`[jet-hub] 读取 ${this.path} 失败，链路按空处理: ${String(error)}`);
      return [];
    }
  }
  async save(rows) {
    const normalized = normalizeCombos(rows);
    mkdirSync(join(this.path, '..'), { recursive: true });
    // 固定 tmp 名在多 profile 并发下会丢写（ENOENT/EPERM），参考 permanent-lock-store 的修法（2026-11-22）。
    const tmp = `${this.path}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify({ schema: SCHEMA, combos: normalized }, null, 2), 'utf-8');
    renameSync(tmp, this.path);
    parsedCache.set(this.path, normalized);
  }
}

/**
 * 创建链路后端。
 *
 * home 解析与账号池 / 偏好 / 锁定表同一函数（`resolveJetHubHome`），保证几份文档
 * 落在同一目录。
 */
export function createComboStore(ctx) {
  const home = resolveJetHubHome(ctx);
  if (home === undefined) {
    ctx.logger?.warn?.('[jet-hub] 无法定位 DSH home，链路仅存在于内存中');
    return new MemoryComboStore();
  }
  return new FileComboStore(join(home, 'jet-hub', COMBOS_FILE), ctx.logger);
}
