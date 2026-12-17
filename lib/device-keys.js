/**
 * 设备 Key 存储：每个外部设备一把独立 key，网关鉴权按「门 key 或任一设备 key」放行。
 *
 * ## 与 OFM 的关系
 *
 * OFM 的 `settings.devices` 里每设备一把 key（`ofm-…`），fjy 这边独立成文档
 * `$DSH_HOME/jet-hub/device-keys.json`（照 reasoning-preferences.js 落盘模式），
 * 迁移时从 OFM settings 把既有设备搬过来。
 *
 * ## key 形态
 *
 * 与网关门 key 同款：`fjy-` 前缀 + 32 字节随机 base64url（防猜、可机械判定损坏）。
 *
 * @module lib/device-keys.js
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveJetHubHome, stateDirOf } from './jet-hub-store.js';

export const DEVICE_KEYS_FILE = 'device-keys.json';
const SCHEMA = 'dsh-aggregation-free-jy/device-keys/v1';
/** 单设备数上限（与 OFM 对齐）。 */
export const MAX_DEVICES = 8;
/**
 * `touchDevice` 的落盘节流窗口（毫秒）。
 *
 * 见 `FileDeviceStore.touchDevice`：`lastAt` / `ip` 是纯展示字段，不值得为每次请求做一次
 * 同步原子写。取 30 秒：一次活跃会话（每轮一个请求）最多每 30 秒写一次盘。
 */
const TOUCH_PERSIST_MS = 30_000;

/** 生成一把设备 key。 */
export function generateDeviceKey() {
  return `fjy-${randomBytes(32).toString('base64url')}`;
}
/** 生成设备 id。 */
export function generateDeviceId() {
  return `dev-${randomBytes(6).toString('hex')}`;
}

/** 归一化设备表（每字段当不可信输入）。 */
export function normalizeDevices(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (row === null || typeof row !== 'object') continue;
    const id = String(row.id ?? '').trim();
    const name = String(row.name ?? '').trim();
    const key = String(row.key ?? '').trim();
    if (id === '' || key === '') continue;
    if (seen.has(id) || seen.has(key)) continue;
    seen.add(id);
    seen.add(key);
    out.push({
      id,
      name: name || id,
      key,
      /**
       * 这把 key 的**适用范围**（2026-11-25 用户要求「Key 也分本机和局域网」）。
       *
       * - `local`：只从**本机回环**（127.0.0.1 / ::1）可用 —— 给本机的软件用，
       *   例如另一个客户端进程。泄露出去也进不了局域网。
       * - `lan`：本机与局域网都可用的旧行为。**老记录一律按 `lan`**，
       *   保持升级前「哪台设备都能连」不变（已有那台手机的 key 不会被悄悄降权）。
       */
      scope: row.scope === 'local' ? 'local' : 'lan',
      enabled: row.enabled !== false,
      ip: String(row.ip ?? '').slice(0, 64),
      lastAt: Number.isFinite(Number(row.lastAt)) ? Number(row.lastAt) : 0,
      createdAt: Number.isFinite(Number(row.createdAt)) ? Number(row.createdAt) : Date.now(),
    });
    if (out.length >= MAX_DEVICES) break;
  }
  return out;
}

/** 内存后端。 */
class MemoryDeviceStore {
  kind = 'memory';
  rows = [];
  load() {
    return this.rows;
  }
  async save(rows) {
    this.rows = normalizeDevices(rows);
  }
  async touchDevice(deviceId, ip) {
    this.rows = this.rows.map((row) => row.id === deviceId ? { ...row, ip: String(ip ?? '').slice(0, 64), lastAt: Date.now() } : row);
  }
}

const parsedCache = new Map();
export function resetDeviceCache() {
  parsedCache.clear();
}

/** 文件后端：`$DSH_HOME/jet-hub/device-keys.json`（原子写）。 */
export class FileDeviceStore {
  path;
  logger;
  kind = 'file';
  /** 每个设备上一次真正落盘的时间戳（`touchDevice` 节流用，见下）。 */
  lastTouchPersistAt = new Map();
  constructor(path, logger) {
    this.path = path;
    this.logger = logger;
  }
  load() {
    const cached = parsedCache.get(this.path);
    if (cached !== undefined) return cached;
    const rows = this.readFromDisk();
    parsedCache.set(this.path, rows);
    return rows;
  }
  readFromDisk() {
    try {
      if (!existsSync(this.path)) return [];
      const parsed = JSON.parse(readFileSync(this.path, 'utf-8'));
      return normalizeDevices(Array.isArray(parsed) ? parsed : parsed?.devices);
    }
    catch (error) {
      this.logger?.warn(`[fjy] 读取 ${this.path} 失败，设备按空处理: ${String(error)}`);
      return [];
    }
  }
  async save(rows) {
    const normalized = normalizeDevices(rows);
    mkdirSync(join(this.path, '..'), { recursive: true });
    // 固定 tmp 名在多 profile 并发下会丢写（ENOENT/EPERM），参考 permanent-lock-store 的修法（2026-11-22）。
    const tmp = `${this.path}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify({ schema: SCHEMA, devices: normalized }, null, 2), 'utf-8');
    renameSync(tmp, this.path);
    parsedCache.set(this.path, normalized);
  }
  /**
   * 记录一次连接：只改该设备的 `ip`（覆盖写，同一 key 从新 IP 连来时旧 IP 自然被换掉）
   * 与 `lastAt`，**不碰 key 与其它记录数据**。找不到设备时静默返回。
   *
   * ⚠️ **落盘节流 30 秒**（`TOUCH_PERSIST_MS`）。此前每次命中都走一次
   * `save()` → `mkdirSync` + `writeFileSync` + `renameSync`（**同步 I/O**），
   * 而 `touchDevice` 是在网关的请求路径上用 `void ... .catch()` 调的 ⇒
   * 局域网设备每发一个 `/v1/chat/completions` 就在**流式响应中途**同步阻塞一次事件循环；
   * 并发下两个 `save` 还会各自写 tmp 再 rename，后到者覆盖先到者（`lastAt`/`ip` 丢更新）。
   *
   * 现在：`lastAt` 与 `ip` 仍**每次都更新内存**（`load()` 立刻可见），
   * 但同一设备 30 秒内只真正落盘一次。因此最坏情况是进程在 30 秒窗口内崩溃、
   * 丢掉这段时间的 `lastAt` —— 那是纯展示字段，不影响鉴权（key 本身不在这个路径上改）。
   * 设备「新增/删除/改权限」走的是 `save()`，不受节流影响。
   */
  async touchDevice(deviceId, ip) {
    if (typeof deviceId !== 'string' || deviceId === '') return;
    const rows = this.load();
    const next = rows.map((row) => row.id === deviceId ? { ...row, ip: String(ip ?? '').slice(0, 64), lastAt: Date.now() } : row);
    if (next.some((row, i) => row !== rows[i])) {
      // 先更新内存（`parsedCache` 由 `save` 写，这里手动镜像一份，保证 `load()` 立刻读到新 lastAt）。
      parsedCache.set(this.path, normalizeDevices(next));
      const last = this.lastTouchPersistAt.get(deviceId) ?? 0;
      if (Date.now() - last < TOUCH_PERSIST_MS) return;
      this.lastTouchPersistAt.set(deviceId, Date.now());
      await this.save(next);
    }
  }
}

/** 创建后端（home 解析与其它文档同一函数）。 */
export function createDeviceStore(ctx) {
  const home = resolveJetHubHome(ctx);
  if (home === undefined) {
    ctx.logger?.warn?.('[fjy] 无法定位 DSH home，设备 key 仅存在于内存中');
    return new MemoryDeviceStore();
  }
  return new FileDeviceStore(join(stateDirOf(home, ctx.logger), DEVICE_KEYS_FILE), ctx.logger);
}

/** 从设备表里匹配一把 key（恒定时间比较不可靠就用逐位异或；key 长 43+，简单 === 可接受）。 */
export function matchDeviceKey(devices, presented) {
  if (typeof presented !== 'string' || presented === '') return undefined;
  for (const row of devices) {
    if (row.enabled === false) continue;
    if (row.key === presented) return row;
  }
  return undefined;
}
