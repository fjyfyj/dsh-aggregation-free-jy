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
  queueWaitTimeoutMs: 20000, // 上游排队最长等多久（默认 20 秒）；0 = 不等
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
import { resolveJetHubHome, stateDirOf } from './jet-hub-store.js';

/** combo id 前缀（DSH 校验 id 逐字相等，冒号合法；与 OFM 一致）。 */
export const COMBO_PREFIX = 'combo:';
/** 链路成员轮换策略白名单（只保留 fallback / round-robin，扩展点留好）。 */
export const COMBO_STRATEGIES = ['fallback', 'round-robin'];
/** 链路内排序档：manual = 手定顺序 / expiry = 临期优先。 */
export const COMBO_ORDERS = ['manual', 'expiry'];
/** 独立文档文件名。 */
export const COMBOS_FILE = 'combos.json';
/** 文档 schema 标记。 */
const SCHEMA = 'dsh-aggregation-free-jy/combos/v1';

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
 * 「临期排序缓存时长」归一化（毫秒）。默认 10 分钟，0 = 每轮重算。
 *
 * 语义：`order === 'expiry'` 时，候选序**不是**每轮重新折算余额，而是**缓存**
 * 这么久。理由（用户 2026-12-02 要求）：每轮重算会让两个到期时间接近的渠道
 * 在首选位置上**来回跳**（实测 00:10 的序列：toter→trae→toter→toter…），
 * 用户看到的就是「跳来跳去」，同一轮任务里连打字都卡。
 *
 * ⚠️ 缓存的是**排序结果**，不是余额本身：冷却（失败记忆）仍然**实时**生效，
 * 出错的候选立刻排后 —— 这是用户明确要求的两条并存语义。
 */
/**
 * 「**渠道级**首字超时」（毫秒）归一化。默认 **60 秒**（用户 2026-12-06 指定）。
 *
 * ## 两个层级各管什么（用户 2026-12-06 要求拆成两个可调项）
 *
 * | 层级 | 管的是 | 默认 |
 * |---|---|---|
 * | **账号级**（`firstTokenTimeoutMs`） | 该渠道里**单个账号**等多久没出字就换下一个账号 | 20 秒 |
 * | **渠道级**（本字段） | **整个候选（该渠道）**总共等多久，超了就换下一条候选 | 60 秒 |
 *
 * ## 为什么必须有渠道级（真实缺陷，2026-12-06 定位）
 *
 * 改前外层安全网是**写死的算法**：`账号级 × MAX_ACCOUNTS_ASSUMED(12) + 5 秒`
 * = `20 秒 × 12 + 5 秒` = **245 秒（4 分钟）**。而 12 是个假设上界，实际每个渠道
 * 只有 1–5 个账号 ⇒ 用户实测「卡 2 分钟、4 分钟、10 分钟」，全程零输出。
 * 更糟的是那 21 个**没接账号级预算**的适配器（buddy / cline / modelscope …）
 * 各自写死 120 秒，外层 245 秒永远轮不到它先触发 ⇒ 两头一夹就是干等。
 *
 * ⇒ 把「整个候选等多久」变成**用户可调的一个数**，默认 60 秒：
 * 无论适配器认不认账号级预算，到 60 秒一定切下一条。
 *
 * ## ⚠️ 硬约束：渠道级必须**严格大于**账号级
 *
 * 否则每个账号还没轮到就被渠道级掐断 ⇒ 账号级形同虚设（用户明确要求这条约束）。
 * 归一化时若违反，**抬到账号级之上**而不是报错丢弃 —— 丢掉会让用户的配置
 * 静默回到默认，那正是本仓库反复修的「静默失效」形态。
 *
 * ⚠️ `0` = 关闭渠道级（回退旧的「账号级 × 12 + 5 秒」算法，保留给需要长时间
 * 等待的单候选场景）。用户明确要的是「有上限」，故默认不是 0。
 *
 * @param value 原始值（毫秒）
 * @param accountMs 同一条链路的账号级预算（用于施加「必须更高」的约束）
 */
export function normalizeChannelTimeoutMs(value, accountMs = 20_000) {
  const floor = Math.max(0, Math.trunc(Number(accountMs) || 0)) + 1_000;
  // 未设置 ⇒ 默认 60 秒，但仍要满足「高于账号级」。
  if (value === null || value === undefined) return Math.max(60_000, floor);
  if (typeof value === 'string' && value.trim() === '') return Math.max(60_000, floor);
  const n = Number(value);
  if (!Number.isFinite(n)) return Math.max(60_000, floor);
  if (n === 0) return 0;
  if (n < 0) return Math.max(60_000, floor);
  const clamped = Math.min(600_000, Math.max(1_000, Math.trunc(n)));
  // 低于等于账号级 ⇒ 抬到账号级之上（见上方「静默失效」的理由）。
  return Math.max(clamped, floor);
}

export function normalizeRankCacheMs(value) {
  if (value === null || value === undefined) return 600_000;
  if (typeof value === 'string' && value.trim() === '') return 600_000;
  const n = Number(value);
  if (!Number.isFinite(n)) return 600_000;
  if (n === 0) return 0;
  if (n < 0) return 600_000;
  return Math.min(3_600_000, Math.max(10_000, Math.trunc(n)));
}

/**
 * 「成功后锁定几轮」归一化。默认 3 轮；0 = 不锁定（每轮按排序重新选）。
 *
 * 语义（用户 2026-12-02 要求）：某个候选**正常输出、没有报错**时，接下来的
 * N 轮请求**继续用它**，不再重新排序。理由：做任务时每轮换一个模型，
 * 上下文风格、延迟、能力都在变，非常难用。
 *
 * ⚠️ 锁定只在「该候选仍然可用」时生效：一旦它报错/被冷却/被关，锁定立即失效，
 * 走正常的跳过流程 —— 不能让一个刚刚坏掉的渠道因为锁着而继续被用。
 * ⚠️ 只在 `order === 'expiry'` 与 `order === 'manual'` 时生效；
 * `strategy === 'round-robin'` 有自己的一套轮转语义，两者不叠加
 *（用户 2026-12-02 明确说「按顺序来的那个就正常，不变」）。
 */
/** 账号级固定锁轮数（默认 3 轮，0 = 不锁）。锁轮内不因别的号临期更近而换号；报错/限流立即换。 */
export function normalizeAccountLockRounds(value) {
  if (value === null || value === undefined) return 3;
  if (typeof value === 'string' && value.trim() === '') return 3;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 3;
  if (n === 0) return 0;
  return Math.min(50, Math.trunc(n));
}

/** 账号级临期顺序缓存时长（默认 10 分钟，0 = 每轮重排）。 */
export function normalizeAccountRankCacheMs(value) {
  if (value === null || value === undefined) return 600_000;
  if (typeof value === 'string' && value.trim() === '') return 600_000;
  const n = Number(value);
  if (!Number.isFinite(n)) return 600_000;
  if (n <= 0) return 0;
  return Math.min(3_600_000, Math.trunc(n));
}

export function normalizeLockRounds(value) {
  if (value === null || value === undefined) return 3;
  if (typeof value === 'string' && value.trim() === '') return 3;
  const n = Number(value);
  if (!Number.isFinite(n)) return 3;
  if (n <= 0) return 0;
  return Math.min(50, Math.trunc(n));
}

/**
 * 「上游排队最长等待」归一化（毫秒）。**默认 20 秒**，0 = 不等待（立刻判超时）。
 *
 * ## 为什么要有这个开关（用户 2026-12-05 要求）
 *
 * > 「在那个路由，然后高级模式那里添加一个高级功能，就是调整那个排队等待时间。
 * >   30 分钟太久了。我要可以自己调，然后默认是 2 分钟。」
 *
 * Qoder 等渠道在上游排队（业务码 `10605`）时会**静默等待**，原默认上限是
 * **30 分钟**（`DSH_QODER_QUEUE_TIMEOUT_MS`）—— 一次排队能把请求锁死半小时，
 * 而界面上只显示「思考中」，与卡死完全同形。
 *
 * ⇒ 改成**每条链路可调**。默认值最初定 2 分钟；2026-12-19 用户要求再收紧到
 *   **20 秒** —— 排队就是排队，等 20 秒还排不上就该立刻换下一个候选，而不是让
 *   用户对着「思考中」发呆。
 *
 * ⚠️ 上界 30 分钟：与旧默认值一致，想等得住的人仍可调回去。
 * ⚠️ 下界 0：`0` 是**合法**语义「一点不等，立刻判超时」（与首字超时同一约定）。
 */
export function normalizeQueueWaitTimeoutMs(value) {
  const DEFAULT = 20_000;
  if (value === null || value === undefined) return DEFAULT;
  // 空白串按「未设置」处理：`Number('   ')` 也是 0，不拦就会变成「不等待」。
  if (typeof value === 'string' && value.trim() === '') return DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT;
  if (n <= 0) return 0;
  return Math.min(1_800_000, Math.max(1_000, Math.trunc(n)));
}

/**
 * 「锁定座位」的状态机（**纯函数式**，调用方持有 Map 并替换）。
 *
 * ## 为什么需要（用户 2026-12-02 报障）
 *
 * > 「老是跳来跳去的，做任务的时候老是不方便」
 *
 * `order = 'expiry'` 每轮按余额到期时间重排。两个到期时间接近的渠道（实测
 * toter 与 trae）会在首选位置上**来回交替**：一轮 toter、一轮 trae、又 toter。
 * 每轮换一个模型，风格与延迟都在变，长任务几乎不可用。
 *
 * ## 语义
 *
 * | 事件 | 效果 |
 * |---|---|
 * | 该候选正常完成（有内容、无错误） | 若它是当前锁定者，`remaining--`；否则**建立**锁定并置 `remaining = lockRounds` |
 * | 该候选失败（任何错误） | 立即清除锁定（`null`），下一轮重新排序 |
 * | `remaining <= 0` | 锁定期满，下一轮重新排序 |
 * | `lockRounds === 0` | 功能关闭，永远返回 `null` |
 *
 * ⚠️ 「正常完成」的判据由调用方给（那里才知道有没有产出内容、有没有报错）；
 * 本函数只维护计数，不猜。
 *
 * @param {{provider: string, realId: string, remaining: number}|null} lock 当前锁定
 * @param {{provider: string, realId: string}|null} succeeded 本轮成功的候选（失败传 null）
 * @param {number} lockRounds 锁轮数（0 = 关闭）
 * @param {{provider: string, realId: string}} failedCandidate 本轮失败的候选（可选）
 * @returns {{lock: {provider: string, realId: string, remaining: number}|null}}
 */
export function advanceLock(lock, succeeded, lockRounds, failedCandidate) {
  if (lockRounds <= 0) return { lock: null };
  // 失败优先：哪怕成功的是同一个候选（部分候选成功、部分失败），也不能留着锁。
  if (failedCandidate !== undefined) {
    if (lock === null) return { lock: null };
    const sameAsLock = lock.provider === failedCandidate.provider && lock.realId === failedCandidate.realId;
    // ⚠️ 失败的**不是**锁定者时，锁定照旧（用户要的是「稳定用它」，不是「一有失败就清」）。
    //    但失败者本身会走冷却/排后，候选序已把它挤下去。
    return { lock: sameAsLock ? null : lock };
  }
  if (succeeded === null) return { lock };
  if (lock !== null && lock.provider === succeeded.provider && lock.realId === succeeded.realId) {
    const remaining = lock.remaining - 1;
    return { lock: remaining > 0 ? { ...lock, remaining } : null };
  }
  return { lock: { provider: succeeded.provider, realId: succeeded.realId, remaining: lockRounds } };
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
      /* ⚠️ 渠道级必须在账号级**之后**归一化（它要读账号级来施加「更高」约束）。 */
      channelTimeoutMs: normalizeChannelTimeoutMs(
        row.channelTimeoutMs,
        normalizeFirstTokenTimeout(row.firstTokenTimeoutMs),
      ),
      /* ⚠️ 高级模式三字段（用户 2026-12-02 要求），默认值即「推荐模式」的行为：
         - `rankCacheMs` 10 分钟：临期排序缓存，避免两个到期接近的渠道来回跳；
         - `lockRounds` 3 轮：成功一次就锁定继续用，做任务时不被换模型打断；
         - `demoteOnError` true：报错的候选立即排后（用户明确要求「跟之前一样」）。 */
      rankCacheMs: normalizeRankCacheMs(row.rankCacheMs),
      lockRounds: normalizeLockRounds(row.lockRounds),
      accountLockRounds: normalizeAccountLockRounds(row.accountLockRounds),
      accountRankCacheMs: normalizeAccountRankCacheMs(row.accountRankCacheMs),
      /* ⚠️ 上游排队最长等待（用户 2026-12-05 要求）：默认 20 秒，可在此调。
         见 `normalizeQueueWaitTimeoutMs` 的注释（原默认 30 分钟太久，后收到 20 秒）。 */
      queueWaitTimeoutMs: normalizeQueueWaitTimeoutMs(row.queueWaitTimeoutMs),
      demoteOnError: row.demoteOnError !== false,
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
  return new FileComboStore(join(stateDirOf(home, ctx.logger), COMBOS_FILE), ctx.logger);
}
