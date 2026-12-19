/**
 * 账号中枢的「设置 + 操作日志」持久化。
 *
 * ## 存的是什么
 *
 * ```js
 * {
 *   signAt: ['09:00', '21:00'],  // 自动签到时刻（HH:mm）
 *   jitMin: 10,                  // 随机浮动分钟数
 *   creditPerToken: 0.8,         // 混合口径折算系数（token → 积分）
 *   theme: 'auto',               // auto | dark | light
 * }
 * ```
 *
 * ## 为什么独立文档
 *
 * 与 `reasoning-preferences.js` / `combo-store.js` 同因：`state.json` 是 DSH home
 * 级、多 profile 共享、**整体替换**语义的文档，塞进去会被同机旧代码整体抹掉。
 *
 * ## 操作日志
 *
 * 面板上的写操作（领取/重测/加号/删号/改设置…）各记一条，供前端「日志」页读。
 * 只放**最近 500 条**，进程内环形缓冲 + 落盘一份（重启后还能看到上次那批）。
 * 日志里**不写凭据、不写 key**，只写渠道名与结论。
 *
 * @module lib/ui-settings.js
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { CALL_LOG_FILE, CallLog } from './call-log.js';
import { resolveJetHubHome, stateDirOf } from './jet-hub-store.js';

export const UI_SETTINGS_FILE = 'ui-settings.json';
const SCHEMA = 'dsh-aggregation-free-jy/ui-settings/v1';
const LOG_FILE = 'op-log.json';
const LOG_SCHEMA = 'dsh-aggregation-free-jy/op-log/v1';
/** 日志保留条数。 */
export const MAX_LOGS = 500;

/**
 * 日志保留天数（2026-11-22 定案：**500 条 + 30 天，先到者为准**）。
 *
 * 取 30 天的理由：
 * - 与「请求明细账 30 天」同口径，用户看「日志」和「明细」能对得上同一个时间窗；
 * - 操作日志里最有用的是「最近几天我把什么改坏了」，更早的只在查旧事故时才要，
 *   而那种事有 `修改记录.md`，不该靠这张表；
 * - 每天几十条的量级下，30 天 ≈ 1000+ 条，已被 500 条上限先裁掉，两条线互为兜底。
 */
export const LOG_MAX_AGE_DAYS = 30;

/** 日志条目是否已超期（ts 非法的条目按**未超期**处理，不静默删数据）。 */
export function isLogExpired(row, now = Date.now()) {
    const ts = Number(row?.ts);
    if (!Number.isFinite(ts)) return false;
    return now - ts > LOG_MAX_AGE_DAYS * 24 * 3600 * 1000;
}

/** 设置默认值（前端拿不到就不显示，不会报错）。 */
export const DEFAULT_UI_SETTINGS = Object.freeze({
  signAt: ['09:00', '21:00'],
  jitMin: 10,
  creditPerToken: 0.8,
  theme: 'auto',
  /**
   * 输入框胶囊展开面板的尺寸（2026-11-22）。
   *
   * ⚠️ 存在**后端**而不是 `localStorage['dsh.capUI']`：网页端（网关 8326）与
   * 聊天界面（DSH Web Client）是**两个不同的源**，localStorage 不共享 ——
   * 这正是「在插件里调了尺寸、胶囊却毫无变化」的原因。
   *
   * - `preset`：small | mid | big | custom（只用于界面回显）；
   * - `scale`：整体缩放 0.8–1.25；
   * - `width`：面板宽 236–380px；
   * - `maxvw`：最多占屏宽 60–96%；
   * - `bodyH`：列表可视高 56–200px（决定面板总高）。
   * - `dockH`：**占位胶囊的缩放档** 7–10（= 字号 px；历史字段名，勿改）。
   *
   * ## 为什么单独一个 `dockH`（用户 2026-12-13 两轮报障）
   *
   * > 「我在这个手机它不会把输入框顶起来，但在另一个手机它又会把它顶起来。」
   * > 「点它显示那个尺寸变化大，好像没多大变化…应该把它弄得短一点，
   * >   它就不会顶到左边的东西，导致输入框往上顶了。」
   *
   * 占位胶囊（`.dim-jh-badgePending`，就是「聚合 · 待发」那颗）不能写死尺寸：
   * 同一份 CSS 在不同屏幕密度 / 系统字号缩放下算出来不一样。
   *
   * ## ⚠️⚠️ 第一版调错了维度（已废，别改回去）
   *
   * 初版把 `height` 调成 14 / 18 / 22px。两个错：
   * 1. 22 比原来的 18 更大 —— 用户看到「变成肥肥一个大球」；
   * 2. 顶框的成因不是高度，是宽度。那颗球在输入框左边一列，一宽就把输入框
   *    挤到下一行；改高度在那里看不出任何变化（用户：「怎么改变尺寸大小都不变」）。
   *
   * => 现在 `dockH` 表示字号（7–10），缩字号同时缩内边距与色点，整体变小、只小不大。
   *    CSS 不再给 height，由内容撑开。
   * ⚠️ 默认 7（最小档）：顶框是明确的故障，默认就该偏向不顶。
   *
   * ## `pillFz`：**真胶囊**（显示积分/余额的那颗）的字号档（2026-12-17）
   *
   * 用户报障：
   * > 「那个显示分积分的胶囊，它不仅是那个占位胶囊比较大…现在连那个积分显示的胶囊
   * >   好像也是挺大的，把它也改成可以改大小的那种吧…在我另个手机，那个显示积分的
   * >   那个胶囊，它还是一样把那个输入框顶上去了。」
   *
   * ⇒ 占位小球已可调（`dockH`），但**真胶囊**仍写死 `.dim-jh-cap { height:22px; font-size:10px }`，
   *   同一台机器上于是「小的可调、大的依旧顶框」。
   * ⇒ 真胶囊另开 `pillFz`（7–11，= 字号 px；CSS 里的 22px 高度随之删掉、由内容撑开）。
   *   默认 **7**（最小档）：用户 2026-12-18 反馈「最小的好像跟原来那个一样，我怕它把输入框
   *   顶上去，应该能往小的弄」⇒ 再往下扩两档（8 / 7），并默认落在最小档。
   *   10 号 = 原来的大小，11 号比原来大一号。
   * ⚠️ 不复用 `dockH`：那颗球与真胶囊是**同时可能出现**的两件东西
   *   （占位球在发第一条消息前、真胶囊之后），共用一档会把用户调好的球连动改掉。
   */
  capsule: Object.freeze({ preset: 'mid', scale: 1, width: 292, maxvw: 86, bodyH: 96, dockH: 7, pillFz: 7 }),
  /**
   * 账号列表的排序口径（2026-11-23）。
   *
   * ⚠️⚠️ **必须与 `orderMode` 分开存**：`orderMode` 是**聚合选号**的口径
   * （`manual` / `expiry`，被「幸运儿」开关占用），而这里只是「账号区怎么排」
   * 的**展示偏好**。两者原先共用同一个字段，于是：
   * - 前端发 `default/pts/logins` → `setAggregateOrderMode` 一律压成 `expiry`
   *   ⇒ 三态存不回来，重进插件 label 就乱；
   * - 还反过来把「幸运儿」的开关状态覆盖掉。
   * ⇒ 展示偏好单独一个键，从此互不干涉。
   */
  accountSortMode: 'default',
});

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 归一化设置（每字段当不可信输入，非法回落默认值）。 */
export function normalizeUiSettings(raw) {
  const row = raw !== null && typeof raw === 'object' ? raw : {};
  const times = Array.isArray(row.signAt)
    ? row.signAt.map((t) => String(t ?? '').trim()).filter((t) => HHMM.test(t)).slice(0, 8)
    : [];
  const jit = Number(row.jitMin);
  const credit = Number(row.creditPerToken);
  const theme = typeof row.theme === 'string' && ['auto', 'dark', 'light'].includes(row.theme) ? row.theme : 'auto';
  return {
    signAt: times.length > 0 ? times : [...DEFAULT_UI_SETTINGS.signAt],
    jitMin: Number.isFinite(jit) && jit >= 0 && jit <= 120 ? Math.round(jit) : DEFAULT_UI_SETTINGS.jitMin,
    creditPerToken: Number.isFinite(credit) && credit > 0 ? credit : DEFAULT_UI_SETTINGS.creditPerToken,
    theme,
    capsule: normalizeCapsule(row.capsule),
    accountSortMode: ['default', 'pts', 'logins'].includes(row.accountSortMode) ? row.accountSortMode : DEFAULT_UI_SETTINGS.accountSortMode,
  };
}

/** 胶囊尺寸的合法范围（越界一律夹回，字段非法则回落默认）。 */
const CAPSULE_RANGE = Object.freeze({
  scale: [0.8, 1.25],
  width: [236, 380],
  maxvw: [60, 96],
  bodyH: [56, 200],
  dockH: [7, 10],
  /* 真胶囊（显示积分那颗）的字号档：7 / 8 / 9 / 10 / 11（10 = 原来的大小）。 */
  pillFz: [7, 11],
});
const CAPSULE_PRESETS = Object.freeze({
  small: { scale: 0.95, width: 266, maxvw: 92, bodyH: 76 },
  mid: { scale: 1, width: 292, maxvw: 86, bodyH: 96 },
  big: { scale: 1.08, width: 338, maxvw: 88, bodyH: 132 },
});

/**
 * 归一化胶囊尺寸。
 *
 * ⚠️ 每个字段都当**不可信输入**处理：网页端可能写进任意字符串/NaN，越界一律夹回，
 * 不做「静默接受」——面板尺寸失控会直接吃掉半块屏幕（用户 2026-11-22 报障）。
 */
export function normalizeCapsule(raw) {
  const def = DEFAULT_UI_SETTINGS.capsule;
  const row = raw !== null && typeof raw === 'object' ? raw : {};
  const clamp = (value, [lo, hi], fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, n));
  };
  const preset = typeof row.preset === 'string' && ['small', 'mid', 'big', 'custom'].includes(row.preset)
    ? row.preset
    : def.preset;
  return {
    preset,
    scale: clamp(row.scale, CAPSULE_RANGE.scale, def.scale),
    width: clamp(row.width, CAPSULE_RANGE.width, def.width),
    maxvw: clamp(row.maxvw, CAPSULE_RANGE.maxvw, def.maxvw),
    bodyH: clamp(row.bodyH, CAPSULE_RANGE.bodyH, def.bodyH),
    /* 取整：客户端把它拼进 fontSize: Npx，小数会让不同机型出现半像素抖动。 */
    dockH: Math.round(clamp(row.dockH, CAPSULE_RANGE.dockH, def.dockH)),
    pillFz: Math.round(clamp(row.pillFz, CAPSULE_RANGE.pillFz, def.pillFz)),
  };
}

/**
 * 把「HH:mm + 随机浮动」算成**真实触发时刻**（返回当天的分钟数）。
 *
 * ## ⚠️ 0 点只能往后浮动，不能往前
 *
 * 绝大多数渠道的免费额度在**每日 00:00** 重置。若把 00:00 的签到往前浮动，
 * 实际会在**前一天 23:5x** 跑 —— 那时额度还没刷新，领到的是前一天已用光的额度，
 * 表现为「准时签到却一直领取失败」。故：
 *
 * - 目标时刻的分钟数为 0（00:00）⇒ 浮动**只加**，落在 00:00~00:jit；
 * - 其它时刻 ⇒ 双向浮动（−jit ~ +jit），并夹在当天 00:00 之后。
 *
 * @param hhmm  `'HH:mm'`
 * @param jitMin 浮动分钟数（0 = 不浮动）
 * @param random 0..1 的随机源（测试可注入）
 */
export function jitteredMinuteOfDay(hhmm, jitMin, random = Math.random) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm ?? ''));
  if (m === null) return null;
  const base = Number(m[1]) * 60 + Number(m[2]);
  const jit = Number.isFinite(Number(jitMin)) ? Math.max(0, Math.min(120, Math.round(Number(jitMin)))) : 0;
  if (jit === 0) return base;
  const roll = typeof random === 'function' ? random() : 0.5;
  /**
   * ⚠️ **浮动只往后加，绝不提前**（用户 2026-11-22 定案，与
   * `auto-checkin.checkinJitterOffsetMs` 同一口径）。
   *
   * 提前的风险不对称：上游的「每日额度 / 活动刷新」可能还没发生
   * （Qoder 每天 10:00 才刷），提前去领只会拿到 `inactive`。
   * ⇒ 恒为 `base + [0, jit]`，并夹在当天 23:59 以内（不跨天）。
   */
  const offset = Math.floor(roll * (jit + 1));
  return Math.min(23 * 60 + 59, base + offset);
}

const parsedCache = new Map();
export function resetUiSettingsCache() {
  parsedCache.clear();
}

/** 设置存储：`$DSH_HOME/jet-hub/ui-settings.json`（原子写 + 进程内缓存）。 */
export class UiSettingsStore {
  path;
  logger;
  constructor(path, logger) {
    this.path = path;
    this.logger = logger;
  }
  load() {
    const cached = parsedCache.get(this.path);
    if (cached !== undefined) return cached;
    let value;
    try {
      if (!existsSync(this.path)) value = { ...DEFAULT_UI_SETTINGS };
      else value = normalizeUiSettings(JSON.parse(readFileSync(this.path, 'utf-8')));
    }
    catch (error) {
      this.logger?.warn?.(`[fjy] 读取 ${this.path} 失败，设置按默认处理: ${String(error)}`);
      value = { ...DEFAULT_UI_SETTINGS };
    }
    parsedCache.set(this.path, value);
    return value;
  }
  async save(patch) {
    const next = normalizeUiSettings({ ...this.load(), ...(patch ?? {}) });
    mkdirSync(join(this.path, '..'), { recursive: true });
    // 固定 tmp 名在多 profile 并发下会被抢走 ⇒ rename 抛 ENOENT 丢写（2026-11-22，参考 permanent-lock-store）
    const tmp = `${this.path}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify({ schema: SCHEMA, ...next }, null, 2), 'utf-8');
    renameSync(tmp, this.path);
    parsedCache.set(this.path, next);
    return next;
  }
}

/**
 * 操作日志：环形缓冲 + 落盘。
 *
 * `push({level,msg,channel})` 由装配层在各写操作后调用；`list({limit,cursor})`
 * 给前端「日志」页按时间倒序分页（cursor 就是索引偏移，够用且无需维护 id）。
 */
export class OpLog {
  path = '';
  logger;
  rows = [];
  loaded = false;
  constructor(path, logger) {
    this.path = path;
    this.logger = logger;
  }
  hydrate() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      if (!existsSync(this.path)) return;
      const parsed = JSON.parse(readFileSync(this.path, 'utf-8'));
      const rows = Array.isArray(parsed) ? parsed : parsed?.items;
      const keep = Array.isArray(rows) ? rows.filter((r) => r !== null && typeof r === 'object') : [];
      // 读盘时先按「30 天」裁一遍再取尾部 500 条：两条保留线互为兜底。
      this.rows = keep.filter((row) => !isLogExpired(row)).slice(-MAX_LOGS);
    }
    catch (error) {
      this.logger?.warn?.(`[fjy] 读取 ${this.path} 失败，日志按空处理: ${String(error)}`);
      this.rows = [];
    }
  }
  push(entry) {
    this.hydrate();
    const row = {
      ts: Date.now(),
      level: ['info', 'warn', 'error'].includes(entry?.level) ? entry.level : 'info',
      msg: String(entry?.msg ?? '').slice(0, 400),
      channel: String(entry?.channel ?? '').slice(0, 80),
    };
    if (row.msg === '') return;
    this.rows.push(row);
    // 先按天数裁（30 天），再按条数裁（500 条）
    if (this.rows.some((item) => isLogExpired(item))) {
      this.rows = this.rows.filter((item) => !isLogExpired(item));
    }
    if (this.rows.length > MAX_LOGS) this.rows = this.rows.slice(-MAX_LOGS);
    // 落盘失败只影响「重启后还能看日志」，不影响主流程。
    try {
      mkdirSync(join(this.path, '..'), { recursive: true });
      // 固定 tmp 名在多 profile 并发下会被抢走 ⇒ rename 抛 ENOENT 丢写（2026-11-22，参考 permanent-lock-store）
    const tmp = `${this.path}.${process.pid}.${randomUUID()}.tmp`;
      writeFileSync(tmp, JSON.stringify({ schema: LOG_SCHEMA, items: this.rows }, null, 2), 'utf-8');
      renameSync(tmp, this.path);
    }
    catch (error) {
      this.logger?.warn?.(`[fjy] 写 ${this.path} 失败: ${String(error)}`);
    }
  }
  /** 倒序分页：limit 默认 100，cursor = 已跳过的条数。 */
  list({ limit = 100, cursor = 0 } = {}) {
    this.hydrate();
    const size = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), MAX_LOGS) : 100;
    const skip = Number.isFinite(Number(cursor)) && Number(cursor) > 0 ? Math.floor(Number(cursor)) : 0;
    const desc = [...this.rows].reverse();
    const items = desc.slice(skip, skip + size);
    const next = skip + items.length < desc.length ? skip + items.length : null;
    // 把保留口径一起下发，前端直接显示「只保留 500 条 / 30 天」，不必再写死数字。
    return { items, nextCursor: next, total: desc.length, maxItems: MAX_LOGS, maxAgeDays: LOG_MAX_AGE_DAYS };
  }
}

/**
 * 创建「设置 + 操作日志 + 调用记录」三个后端。home 解析不到时退化为内存（不阻断面板）。
 *
 * ⚠️ 操作日志与调用记录是**两个容器**（用户 2026-12-08 明确要求）：
 * `op-log.json` 记人的动作，`call-log.json` 记模型调用。两者各自 500 条、各自裁剪。
 */
export function createUiSettings(ctx) {
  const home = resolveJetHubHome(ctx);
  if (home === undefined) {
    ctx.logger?.warn?.('[fjy] 无法定位 DSH home，账号中枢设置与日志仅存在于内存中');
    const store = new UiSettingsStore('', ctx.logger);
    store.load = () => ({ ...DEFAULT_UI_SETTINGS });
    store.save = async (patch) => normalizeUiSettings({ ...DEFAULT_UI_SETTINGS, ...(patch ?? {}) });
    return { store, log: new OpLog('', ctx.logger), calls: new CallLog('', ctx.logger), dataDir: '' };
  }
  const base = stateDirOf(home, ctx.logger);
  return {
    store: new UiSettingsStore(join(base, UI_SETTINGS_FILE), ctx.logger),
    log: new OpLog(join(base, LOG_FILE), ctx.logger),
    calls: new CallLog(join(base, CALL_LOG_FILE), ctx.logger),
    dataDir: home,
  };
}
