/**
 * Plugin-owned durable state: user settings, usage history, probe results, and
 * the forward proxy's key ring.
 *
 * Storage is a plain JSON file under the harness home rather than a harness
 * service on purpose. The settings seam changed shape between the two kernel
 * lines this plugin has to run on (the older one exposes a registrable
 * namespace, the newer one projects volatile plugin config), and the storage
 * domain needs composition rows a bare profile may not mount. A file the plugin
 * owns behaves identically on both, and usage history is high-cardinality
 * telemetry that does not belong in a configuration document anyway.
 *
 * Writes are coalesced and land through a temp file + rename, so a crash mid
 * write cannot leave a truncated store.
 *
 * @module src/store.js
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { restrictPermissions } from './open-external.js'

/** Same resolution the harness home-paths helper uses: `$DSH_HOME` else `~/.dsh`. */
export function resolveDshHome() {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv.trim()
  return path.join(os.homedir(), '.dsh')
}

export const DATA_DIR_NAME = 'our-free-model'

/** Bumped when the shape or the meaning of a stored field changes. */
export const STATS_VERSION = 5

export class JsonStore {
  /**
   * @param {string} file - absolute path
   * @param {object} initial - value used when the file does not exist yet
   * @param {{log?: (message: string) => void}} [options] - write-failure channel;
   *   without it a flush that cannot write (disk full, permissions) stays silent
   */
  constructor(file, initial, { log } = {}) {
    this.file = file
    this.value = initial
    this.dirty = false
    this.timer = undefined
    this.disposed = false
    this.log = log
    this.writeFailed = false
    this.load()
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        this.value = { ...this.value, ...parsed }
      }
    } catch {
      // Absent is normal; unreadable is not. Keep the damaged file: without this
      // the next scheduled flush renames a fresh default over it and the user's
      // settings — the forward key, the acknowledged announcements — are gone with
      // nothing on disk to recover and nothing in the log to explain.
      try {
        if (fs.existsSync(this.file)) {
          const backup = `${this.file}.corrupt-${Date.now()}`
          fs.copyFileSync(this.file, backup)
          restrictPermissions(backup)
        }
      } catch { /* a home we cannot write to is not this file's problem */ }
    }
  }

  get() {
    return this.value
  }

  /** Merge a patch in and schedule the write. Returns the new value. */
  update(patch) {
    if (this.disposed) return this.value
    this.value = { ...this.value, ...patch }
    this.schedule()
    return this.value
  }

  /** Mutate through a callback; used for read-modify-write on nested state. */
  edit(mutate) {
    if (this.disposed) return this.value
    const next = mutate(structuredClone(this.value))
    if (next !== undefined) this.value = next
    this.schedule()
    return this.value
  }

  schedule(delayMs = 800) {
    if (this.disposed) return
    this.dirty = true
    if (this.timer !== undefined) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.flush()
    }, delayMs)
    // Telemetry must never hold the process open.
    this.timer.unref?.()
  }

  flush() {
    if (!this.dirty || this.disposed) return
    this.dirty = false
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const temp = `${this.file}.${process.pid}.tmp`
      fs.writeFileSync(temp, JSON.stringify(this.value, undefined, 2), { mode: 0o600 })
      restrictPermissions(temp)
      fs.renameSync(temp, this.file)
      this.writeFailed = false
    } catch (error) {
      // fail-soft: the next mutation retries, and nothing downstream depends on
      // it — but a home that cannot be written to loses every statistic and
      // every acknowledged setting, so the first failure gets said out loud
      // instead of rotting silently (repeat failures stay quiet: one line per
      // incident, not one per scheduled flush).
      // Re-arm `dirty`: it was cleared before the attempt, so dispose()'s
      // final flush would otherwise skip a write that never landed and drop
      // the session's last changes silently.
      this.dirty = true
      if (!this.writeFailed) {
        this.writeFailed = true
        this.log?.(`our-free-model: could not persist ${path.basename(this.file)} (${error?.message ?? error}); changes are kept in memory only`)
      }
    }
  }

  dispose() {
    if (this.timer !== undefined) { clearTimeout(this.timer); this.timer = undefined }
    // Persist what this generation changed, THEN lock the store: late callbacks
    // from a hot-reloaded-away generation (an in-flight feed poll, a pending
    // update check) must never write over the successor generation's state.
    // The disposal order makes this safe — the successor's stores are created
    // only after the previous generation's disposers have run.
    this.flush()
    this.disposed = true
    this.dirty = false
  }
}

/** `YYYY-MM-DD` in the machine's own calendar, which is what a heatmap needs. */
export function dayKey(at = Date.now()) {
  const date = new Date(at)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export const SETTINGS_INITIAL = {
  version: 1,
  /** Master switch: when off the routes stay registered but serve nothing. */
  enabled: true,
  /** Show region-limited models in the picker as soon as they answer. */
  exposeRegionModels: true,
  /** Advertisement only: retain catalog entries and historical model resolution. */
  hiddenModelIds: [],
  hideFreeModels: false,
  hideToterModels: false,
  hideXlhModels: false,
  hideEacModels: false,
  /** Minutes between background catalog refreshes. Automatic availability
   *  probing is disabled by owner policy; only the manual reprobe button sends
   *  probe requests. */
  probeIntervalMinutes: 15,
  /** Serve the OpenAI-compatible forward listener for other local harnesses. */
  forward: {
    enabled: false,
    host: '127.0.0.1',
    port: 18899,
    /** Reach that listener from other machines on the network; off by default,
     *  binds a routable address, and demands a key of its own (`forwardLanKey`). */
    lan: { enabled: false, port: 0 },
  },
  /**
   * Registered devices: the identity behind the forward and LAN doors.
   *
   * A device is a key, not an address. The address is only a convenience the
   * page shows ("last seen here") — a phone keeps its row across DHCP renewals,
   * and revoking one device does not lock out the others. That is the whole
   * reason this list exists rather than deriving callers from `remoteAddress`:
   * an IP-keyed table either merges every device behind one NAT into a single
   * blob, or splits one device every time it reconnects.
   */
  devices: [],
  /** Route inference/probe traffic through an outlet. `mode: 'subscription'`
   *  spawns a local mihomo that load-balances a Clash subscription; `mode:
   *  'client'` dials one http/https/socks5/socks5h URL directly. Off by
   *  default — requests go straight out until this is turned on. */
  egress: { enabled: false, mode: 'subscription', url: '', mihomoPath: '' },
  /** Expose the absorbed channels' OpenAI gateway (the pack's loopback
   *  listener) to other machines under this plugin's own key. Off by default:
   *  a LAN listener is a door, and doors stay shut until asked for. */
  chanGateway: {
    relay: { enabled: false, host: '127.0.0.1', port: 18326, key: '' },
  },
  /** Cap a turn's output so a slow lane cannot run away. */
  // 总开关：一次回复最多输出多少。默认给到 512K —— 模型自己声明的能力
  // （entry.maxOutput）优先，这个值只用来往下压，不再把高能力模型砍到 32K。
  defaultMaxTokens: 524288,
  /** 没有自己窗口大小的模型（聚合/两条车道/部分免费）用的全局默认上下文。
   *  模型自己声明了就用它自己的；这个值只兜底，不影响真实能力。 */
  defaultContextWindow: 1048576,
  /** 所有模型默认允许一次纯推理检查点续写，false 可关闭。 */
  streamRecovery: true,
  /** Token savers. Tool-output compaction is on by default — it is invisible to
   *  the model's reasoning (the compacted text is what the model reads) and the
   *  result is auditable in the transcript. Prompt-level shaping changes the
   *  assistant's voice, so every level starts `off`. */
  tokenSaver: {
    enabled: true,
    rtk: true,
    prompts: { caveman: 'off', ponytail: 'off' },
  },
  /** The aggregate lane: third-party providers reached with the user's own key.
   *  Keys live in this 0600 file, never in a shared settings document, and the
   *  API masks them on the way out. */
  aggregate: {
    enabled: true,
    providers: {},
  },
  /** 肖恩AI lane. `enabled` is the lane's master switch; accounts and their
   *  passwords live in `toter-accounts.json` (0600), never here. */
  toter: {
    enabled: true,
    autoClaim: true,
    // Midnight, not noon: the site resets allowances at 00:00 Beijing time, so
    // claiming right after the reset is when a fresh daily allowance is
    // actually available. A noon default left the morning with yesterday's
    // leftovers.
    atHour: 0,
    atMinute: 1,
    lastDate: '',
  },
  /** 小力孩AI lane. No schedule: the site refreshes its own allowance at
   *  midnight Beijing time, so there is nothing for this plugin to run. */
  xlh: {
    enabled: true,
  },
  /** Named fallback chains. A combo is a virtual model whose answer comes from
   *  the first link that produces output; see src/combos.js.
   *  Ships one sensible default so a fresh install shows a single "推荐免费组"
   *  entry instead of a dozen free models; users can edit/disable it in settings. */
  combos: [
    {
      id: 'combo:recommended-free',
      name: '推荐免费组',
      models: ['deepseek-v4.1-flash-free', 'glm-5.3-flash-free', 'space-bunny-free'],
      strategy: 'fallback',
      stickyLimit: 1,
      enabled: true,
    },
  ],
  /** The five local answers that avoid a provider call entirely: a quota probe,
   *  a shell command prefix, a session title, a suggestion, a filepath list.
   *  They are pure request-shape matches, so a false positive would answer a real
   *  question with a canned string — each is individually switchable, and the
   *  detector is conservative enough to be off for anything else. */
  localOptimize: { enabled: true, quota: true, prefix: true, title: true, suggestion: true, filepath: true },
  /** Acknowledged announcement copy version. */
  announcementAck: '',
  /** Acknowledged disclaimer copy version (src/disclaimer.js); 0 = not yet read. */
  disclaimerAck: 0,
  /** Last full catalog refresh timestamp. */
  catalogSyncedAt: 0,
  /** Owner override for the announcement/update feed location. `{repo}` expands
   *  to the plugin repository slug; empty means the shipped GitHub sources. */
  feedUrl: '',
  /** Minutes between announcement-feed polls; floored at 5. */
  feedPollMinutes: 30,
  /** Raise OS-level notifications for new announcements and updates (the
   *  browser asks for permission on the user's click). */
  notifyOs: false,
  /** Announcement ids the user has acknowledged. */
  announcementsAcked: [],
  /** Hours between automatic update checks; 0 disables them entirely. */
  updateCheckHours: 6,
  /** Version whose update availability has already been pushed. */
  updateNotifiedFor: '',
  /** Watch the installed package and hot-reload on change (development aid). */
  autoReloadWatch: false,
  /** Who owns the installed bytes: `self` updates in-app from the repository;
   *  `managed` — written by a distribution pack's installer, or passed as the
   *  bundle config `distribution` — stands the self-updater, the announcement
   *  feed and the hot reload down. The settings API never accepts this field,
   *  so an install that shipped managed stays managed. */
  distribution: 'self',
  /** When the running code was hot-reloaded into place, and how many times. */
  reloadedAt: 0,
  reloadCount: 0,
  /** Version installed by the in-app upgrader, for the settings page. */
  installedVersion: '',
}

const validHiddenModelId = value => typeof value === 'string' && value.length > 0
  && value.length <= 300 && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value)

export function publicModelVisibility(settings) {
  return {
    hiddenModelIds: [...new Set((Array.isArray(settings?.hiddenModelIds) ? settings.hiddenModelIds : [])
      .filter(validHiddenModelId))].slice(0, 1000),
    hideFreeModels: settings?.hideFreeModels === true,
    hideEacModels: settings?.hideEacModels === true,
    hideToterModels: settings?.hideToterModels === true,
    hideXlhModels: settings?.hideXlhModels === true,
  }
}

/** Reject the entire API patch before any setting is written. */
export function validateModelVisibility(patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw Object.assign(new TypeError('settings must be a JSON object'), { statusCode: 400 })
  }
  const result = {}
  for (const key of ['hideFreeModels', 'hideEacModels', 'hideToterModels', 'hideXlhModels', 'hiddenModelIds']) {
    if (!Object.hasOwn(patch, key)) continue
    const value = patch[key]
    if (key === 'hiddenModelIds'
      ? !Array.isArray(value) || value.length > 1000 || value.some(id => !validHiddenModelId(id))
      : typeof value !== 'boolean') {
      throw Object.assign(new TypeError(`${key} must be ${key === 'hiddenModelIds' ? 'an array of at most 1000 nonempty model ids (up to 300 characters each)' : 'a boolean'}`), { statusCode: 400 })
    }
    result[key] = Array.isArray(value) ? [...new Set(value)] : value
  }
  return result
}

export function isModelHidden(entry, settings) {
  return (Array.isArray(settings?.hiddenModelIds) && settings.hiddenModelIds.includes(entry.id))
    || (settings?.hideFreeModels === true && (!entry.channel || entry.channel === 'anonymous' || entry.channel === 'kilo'
      || (entry.channel === 'combo' && Array.isArray(entry.lanes) && entry.lanes.length > 0 && entry.lanes.every(lane => lane === 'free'))))
    || (settings?.hideEacModels === true && entry.channel === 'eac')
    || (settings?.hideToterModels === true && entry.channel === 'toter')
    || (settings?.hideXlhModels === true && entry.channel === 'xlh')
}


export const STATS_INITIAL = {
  version: STATS_VERSION,
  days: {},
  models: {},
  requests: 0,
  failedRequests: 0,
  samples: [],
  logical: { turns: 0, failed: 0, recovered: 0, models: {} },
  /** Lifetime token-saver totals; `calls` counts every request the pipeline ran
   *  on, including the ones where nothing was compressible. */
  savings: { bytesBefore: 0, bytesAfter: 0, saved: 0, blocks: 0, calls: 0, promptCalls: 0 },
  /** 「用量来源」三张终身表：请求从哪儿来（对话/转发/局域网/测速/探测），
   *  设备是谁，以及某台设备上的某个模型。分天表挂在 days[day] 的同名键下。
   *  为什么另开三张表而不是塞进 models：面板要按来源和设备汇总，而 model 行
   *  只有模型 id 一个维度，聚合时拆不开，只能拿原始样本重算。 */
  origins: {},
  peers: {},
  peerModels: {},
  /** 面板上被用户隐藏的设备 id；只影响展示，行本身继续记账，
   *  否则一次误隐藏就把那段历史永久抹掉了。 */
  hiddenPeers: [],
}

/** 「来源」的合法取值。面板按这张表出分组，多出来的值一律并进 legacy，
 *  免得上游哪天改了 origin 字段，面板上就多出一堆没人认得的行。 */
export const ORIGIN_IDS = ['chat', 'forward', 'lan', 'bench', 'probe']

/**
 * 一条请求的来源。
 * 缺省当成 chat：本插件最早的调用方（harness 对话）从不写 origin，
 * 但它恰恰是最主要的来源，缺省成别的值会让绝大多数历史落到 legacy 里。
 */
export function originOf(record) {
  const value = record?.origin
  if (value === undefined || value === null) return 'chat'
  return typeof value === 'string' && ORIGIN_IDS.includes(value) ? value : 'legacy'
}

/** 一台设备的 id：局域网对端是 IP 字符串，本机是 'local'。 */
export function peerOf(record) {
  const value = record?.peer
  if (typeof value !== 'string') return 'local'
  const trimmed = value.trim()
  return trimmed === '' ? 'local' : trimmed
}

/** 设备在面板上显示的名字；没有别名时就用 id，别让一行没有标题。 */
export function peerNameOf(record) {
  const value = record?.peerName
  if (typeof value !== 'string') return peerOf(record)
  const trimmed = value.trim()
  return trimmed === '' ? peerOf(record) : trimmed
}

/** `peerModelKey` 的分隔符。设备 id 可能是 IPv6（带 `:`），所以用竖线。 */
const PEER_MODEL_SEPARATOR = '|'

/** 内部行的键。设备排序和模型排序都靠拆这个键，格式不能随手改。 */
export function peerModelKey(peer, model) {
  return `${peer}${PEER_MODEL_SEPARATOR}${model}`
}

/**
 * 拆回 `{peer, model}`。
 * 用第一个分隔符切：模型 id 里出现 `|` 的概率远低于设备 id，从左边切能保证
 * 哪怕模型名被写坏，设备那一栏（排序依据）仍然是对的。
 */
export function splitPeerModelKey(key) {
  const text = typeof key === 'string' ? key : String(key ?? '')
  const index = text.indexOf(PEER_MODEL_SEPARATOR)
  if (index < 0) return { peer: text, model: '' }
  return { peer: text.slice(0, index), model: text.slice(index + 1) }
}

export function emptyOriginRow() {
  return {
    calls: 0, failed: 0,
    inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0,
    ttftMs: 0, ttftSamples: 0, lastAt: 0, name: '',
  }
}

/**
 * 把一个请求累加进来源/设备/设备模型的一行。
 *
 * 为什么单独抽出来：同一次请求要折叠进三张表（当天的 origins/peers/peerModels
 * 和终身的同名三张），六处字段必须逐字一致，任何一处手写展开都会在下一轮
 * 加字段时漏掉。`name` 只在有新值时覆盖，老的别名不会因为一次缺名字的请求
 * 被清成空串。
 */
function foldOriginRow(previous, record, measured, ttftMs, name) {
  const row = previous ?? emptyOriginRow()
  const number = value => (Number.isFinite(value) ? value : 0)
  return {
    ...row,
    calls: (row.calls ?? 0) + 1,
    failed: (row.failed ?? 0) + (record.ok === true ? 0 : 1),
    inputTokens: (row.inputTokens ?? 0) + number(record.input),
    outputTokens: (row.outputTokens ?? 0) + number(record.output),
    cacheReadTokens: (row.cacheReadTokens ?? 0) + number(record.cacheRead),
    cacheWriteTokens: (row.cacheWriteTokens ?? 0) + number(record.cacheWrite),
    reasoningTokens: (row.reasoningTokens ?? 0) + number(record.reasoning),
    ttftMs: (row.ttftMs ?? 0) + (ttftMs ?? 0),
    ttftSamples: (row.ttftSamples ?? 0) + (ttftMs === undefined ? 0 : 1),
    // 记最后一次出现的时刻，面板据此显示「最后活跃」，跨天也不会退回旧值。
    lastAt: Math.max(row.lastAt ?? 0, number(record.at)),
    ...typeof name === 'string' && name !== '' ? { name } : {},
  }
}

/** 把一行折进一张表并返回新表（不改入参：state 可能正被别处并发读）。 */
function foldInto(table, key, record, measured, ttftMs, name) {
  const rows = { ...(table ?? {}) }
  rows[key] = foldOriginRow(rows[key], record, measured, ttftMs, name)
  return rows
}

/**
 * 用户隐藏的设备 id。
 * 去重并保留原顺序：面板按这个顺序优先排列，重复项会让同一台设备
 * 在数组里出现两次，排出来的位置就不确定了。
 */
export function hiddenPeers(settings) {
  const source = Array.isArray(settings?.hiddenPeers) ? settings.hiddenPeers : []
  return [...new Set(source.filter(id => typeof id === 'string' && id !== ''))]
}

/**
 * Two bounds on what counts as a measurable decode window.
 *
 * A real recorded sample published 63 000 tok/s: 63 output tokens inside a 1 ms
 * window that opened after a 2 977 ms first-token wait. `windowTokens` in
 * src/stream.js removes the unstreamed-reasoning inflation, and these two catch
 * the rest — a window too short to time at all, and one so fast that the frames
 * must have been coalesced rather than decoded. Measured sustained output on
 * this lane runs at tens of tok/s, so both bounds sit far outside anything
 * genuine, and a call tripping either is not a slow measurement: it is no
 * measurement, and it is dropped instead of averaged in.
 */
export const MIN_DECODE_MS = 250
export const MAX_CREDIBLE_TPS = 250

/**
 * Classify one completed call's decode window.
 * @param {number} decodeMs - first observed frame to finish
 * @param {number} tokens - output tokens attributable to that window
 * @param {boolean} ok
 * @returns {{measurable: boolean, decodeMs: number, tps: number|null}}
 */
export function decodeWindow(decodeMs, tokens, ok) {
  const ms = Number.isFinite(decodeMs) && decodeMs > 0 ? decodeMs : 0
  const count = Number.isFinite(tokens) ? tokens : 0
  if (ok !== true || count <= 0 || ms < MIN_DECODE_MS) return { measurable: false, decodeMs: 0, tps: null }
  const tps = (count / ms) * 1000
  if (!Number.isFinite(tps) || tps > MAX_CREDIBLE_TPS) return { measurable: false, decodeMs: 0, tps: null }
  return { measurable: true, decodeMs: ms, tps: Math.round(tps) }
}

/**
 * Accumulate one completed call into the store's day/model buckets and keep a
 * bounded ring of per-call latency samples for the speed charts.
 */
export function recordUsage(stats, record) {
  return stats.edit(state => {
    const day = dayKey(record.at)
    const days = { ...(state.days ?? {}) }
    const bucket = days[day] ?? { total: 0, models: {} }
    const perModel = { ...(bucket.models ?? {}) }
    const previous = perModel[record.model] ?? {
      input: 0, output: 0, reasoning: 0, cacheRead: 0, calls: 0, failed: 0,
      ttftMs: 0, ttftSamples: 0, decodeMs: 0, decodeTokens: 0,
    }
    const measured = decodeWindow(record.decodeMs, record.decodeTokens, record.ok)
    const ttftMs = Number.isFinite(record.ttftMs) && record.ok === true ? record.ttftMs : undefined
    perModel[record.model] = {
      input: previous.input + record.input,
      output: previous.output + record.output,
      reasoning: previous.reasoning + record.reasoning,
      cacheRead: previous.cacheRead + record.cacheRead,
      calls: previous.calls + 1,
      failed: previous.failed + (record.ok ? 0 : 1),
      ttftMs: previous.ttftMs + (ttftMs ?? 0),
      ttftSamples: previous.ttftSamples + (ttftMs === undefined ? 0 : 1),
      decodeMs: previous.decodeMs + measured.decodeMs,
      decodeTokens: previous.decodeTokens + (measured.measurable ? record.decodeTokens : 0),
    }
    days[day] = { ...bucket, models: perModel, total: bucket.total + record.input + record.output }
    // 来源/设备维度各自再记一遍：模型行和来源行口径不同（来源行要缓存写、
    // 首次延迟、最后活跃），合在一行里会让两边都算不清。
    const origin = originOf(record)
    const peer = peerOf(record)
    const peerName = peerNameOf(record)
    const perModelKey = peerModelKey(peer, record.model)
    days[day] = {
      ...days[day],
      origins: foldInto(bucket.origins, origin, record, measured, ttftMs),
      peers: foldInto(bucket.peers, peer, record, measured, ttftMs, peerName),
      peerModels: foldInto(bucket.peerModels, perModelKey, record, measured, ttftMs),
    }
    const models = { ...(state.models ?? {}) }
    const lifetime = models[record.model] ?? {
      input: 0, output: 0, reasoning: 0, cacheRead: 0, calls: 0, failed: 0,
    }
    models[record.model] = {
      input: (lifetime.input ?? 0) + record.input,
      output: (lifetime.output ?? 0) + record.output,
      reasoning: (lifetime.reasoning ?? 0) + record.reasoning,
      cacheRead: (lifetime.cacheRead ?? 0) + record.cacheRead,
      calls: (lifetime.calls ?? 0) + 1,
      failed: (lifetime.failed ?? 0) + (record.ok === true ? 0 : 1),
    }
    const samples = [...(state.samples ?? []), {
      at: record.at, model: record.model, ok: record.ok === true,
      input: record.input, output: record.output,
      ttftMs: ttftMs === undefined ? null : Math.round(ttftMs),
      tps: measured.tps,
      decodeMs: measured.decodeMs,
      decodeTokens: measured.measurable ? record.decodeTokens : 0,
      effort: record.effort ?? '',
      origin: record.origin ?? 'chat',
      // A call the gateway cut mid-stream, and a call that reached its finish
      // token but never sent a usage frame, both land as 0/0. With no marker on
      // the row they are indistinguishable from a genuinely empty completion, and
      // there is then nothing to audit a "that turn vanished" report against
      // (issue #10).
      ...record.truncated === true ? { truncated: true } : {},
      ...record.noUsage === true ? { noUsage: true } : {},
      ...typeof record.recoveryId === 'string' ? { recoveryId: record.recoveryId } : {},
      ...Number.isSafeInteger(record.attempt) ? { attempt: record.attempt } : {},
      ...Number.isFinite(record.elapsedMs) ? { elapsedMs: record.elapsedMs } : {},
      ...record.recoveryAttempt === true ? { recoveryAttempt: true } : {},
      ...record.recoveryScheduled === true ? { recoveryScheduled: true } : {},
      ...record.recovered === true ? { recovered: true } : {},
      ...record.aborted === true ? { aborted: true } : {},
      ...savingsSample(record.savings),
    }].slice(-400)
    return {
      ...state,
      days,
      models,
      // 终身表：`pruneDays` 只砍分天表，所以这两张表才是「这台设备总共用掉多少」
      // 的唯一来源；只靠 days 累加的话 120 天前的账会随裁剪一起消失。
      origins: foldInto(state.origins, origin, record, measured, ttftMs),
      peers: foldInto(state.peers, peer, record, measured, ttftMs, peerName),
      peerModels: foldInto(state.peerModels, perModelKey, record, measured, ttftMs),
      requests: (state.requests ?? 0) + 1,
      failedRequests: (state.failedRequests ?? 0) + (record.ok === true ? 0 : 1),
      samples,
      savings: accumulateSavings(state.savings, record.savings),
    }
  })
}

/**
 * Fold one call's token-saver report into the lifetime accumulator.
 *
 * Counted here rather than at the pipeline's exit so the number the panel shows
 * is derived from the same rows the usage charts are: a saved-byte total that
 * included requests the store never recorded would drift away from the call
 * count beside it, and the first question anyone asks of a savings figure is
 * "out of how many calls".
 *
 * The shape is written even when a record carries no savings, so a stats file
 * from before this feature gains the field on its next call instead of the panel
 * having to guess between `undefined` and zero.
 */
export function accumulateSavings(total, savings) {
  const base = total ?? { bytesBefore: 0, bytesAfter: 0, saved: 0, blocks: 0, calls: 0, promptCalls: 0 }
  const saved = Number(savings?.saved) || 0
  return {
    bytesBefore: (Number(base.bytesBefore) || 0) + (Number(savings?.bytesBefore) || 0),
    bytesAfter: (Number(base.bytesAfter) || 0) + (Number(savings?.bytesAfter) || 0),
    saved: (Number(base.saved) || 0) + saved,
    blocks: (Number(base.blocks) || 0) + (Number(savings?.blocks) || 0),
    calls: (Number(base.calls) || 0) + 1,
    promptCalls: (Number(base.promptCalls) || 0) + (Array.isArray(savings?.prompt) && savings.prompt.length > 0 ? 1 : 0),
  }
}

/** The per-sample marker, present only when a call actually saved something. */
function savingsSample(savings) {
  const saved = Number(savings?.saved) || 0
  if (saved <= 0) return {}
  return { saved, ...Array.isArray(savings?.prompt) && savings.prompt.length > 0 ? { savedPrompt: true } : {} }
}

/** Record one user-visible turn, separately from its physical upstream attempts. */
export function recordTurn(stats, record) {
  return stats.edit(state => {
    const previous = state.logical ?? {}
    const models = { ...(previous.models ?? {}) }
    const row = models[record.model] ?? { turns: 0, failed: 0, recovered: 0 }
    const failed = record.ok === true ? 0 : 1
    const recovered = record.recovered === true ? 1 : 0
    models[record.model] = {
      turns: row.turns + 1,
      failed: row.failed + failed,
      recovered: row.recovered + recovered,
      // 最近一次这个模型是被谁真正服务掉的。链路会失败降级，所以「用户选了什么」
      // 和「实际用了什么」是两件事；对话里要显示的是后者。
      ...(typeof record.servedBy === 'string' && record.servedBy !== ''
        ? { servedBy: record.servedBy, servedAt: record.at ?? Date.now() }
        : {}),
    }
    return {
      ...state,
      logical: {
        ...previous,
        // 每个对话最近一次实际命中的成员。
        //
        // 链路会降级：额度用完、限流、上游抖动都会把请求交给下一个成员。
        // 「用户选了哪条链」是确定的，「这次谁答的」只有这里知道，而且必须
        // 按对话分开——共用一张表的话，换个对话就显示成上一个对话的答案。
        sessions: (typeof record.sessionId === 'string' && record.sessionId !== ''
          && typeof record.servedBy === 'string' && record.servedBy !== '')
          ? {
            ...(previous.sessions ?? {}),
            [record.sessionId]: { servedBy: record.servedBy, model: record.model, at: record.at ?? Date.now() },
          }
          : (previous.sessions ?? {}),
        turns: (previous.turns ?? 0) + 1,
        failed: (previous.failed ?? 0) + failed,
        recovered: (previous.recovered ?? 0) + recovered,
        models,
      },
    }
  })
}

/**
 * v1 added every decode window it was handed to the same accumulator, so its
 * speed totals are garbage rather than history and cannot be un-polluted row by
 * row. Token totals and the heatmap survive; the derived speed totals reset and
 * repopulate from fresh calls. Per-sample first-token latency is real for
 * completed calls, so those samples keep it — v1 stored a failed call's whole
 * latency there, which is not a time-to-first-token.
 */
export function migrateStats(value) {
  if (value?.version === STATS_VERSION) return value
  const version = Number.isSafeInteger(value?.version) ? value.version : 0
  const resetSpeedTotals = version < 2
  const days = {}
  for (const [day, bucket] of Object.entries(value?.days ?? {})) {
    const models = {}
    for (const [model, row] of Object.entries(bucket.models ?? {})) {
      models[model] = resetSpeedTotals
        ? { ...row, decodeMs: 0, decodeTokens: 0, ttftMs: 0, ttftSamples: 0 }
        : { ...row }
    }
    days[day] = { ...bucket, models }
  }
  const logicalModels = {}
  const modelFailures = {}
  let logicalTurns = 0
  let logicalFailed = 0
  let failedRequests = 0
  for (const bucket of Object.values(days)) for (const [model, row] of Object.entries(bucket.models ?? {})) {
    const current = logicalModels[model] ?? { turns: 0, failed: 0, recovered: 0 }
    logicalModels[model] = { turns: current.turns + (row.calls ?? 0), failed: current.failed + (row.failed ?? 0), recovered: current.recovered }
    logicalTurns += row.calls ?? 0
    logicalFailed += row.failed ?? 0
    failedRequests += row.failed ?? 0
    modelFailures[model] = (modelFailures[model] ?? 0) + (row.failed ?? 0)
  }
  const lifetimeModels = {}
  for (const [model, row] of Object.entries(value?.models ?? {})) {
    lifetimeModels[model] = { ...row, failed: Number.isSafeInteger(row.failed) ? row.failed : modelFailures[model] ?? 0 }
  }
  const samples = (value?.samples ?? []).map(sample => resetSpeedTotals
    ? {
        ...sample,
        tps: null,
        decodeMs: 0,
        decodeTokens: 0,
        ttftMs: sample.ok === true && Number.isFinite(sample.ttftMs) ? sample.ttftMs : null,
      }
    : sample)
  const backfill = version < 5 ? backfillOriginRows(value, days, lifetimeModels) : undefined
  return {
    ...value,
    version: STATS_VERSION,
    days,
    models: lifetimeModels,
    // v5 之前根本没有来源维度，老账只能整体推断成一条 legacy / local：这些请求
    // 确实发生过，但当时没记是从哪儿来的，硬猜 chat 会把历史洗成假数据。
    origins: backfill ? backfill.origins : value?.origins ?? {},
    peers: backfill ? backfill.peers : value?.peers ?? {},
    peerModels: backfill ? backfill.peerModels : value?.peerModels ?? {},
    // A stats file written before the token savers existed carries no savings
    // history at all. Zeroes are the honest reading: those calls really did ship
    // uncompressed bodies, so back-filling a number would invent a saving that
    // never happened.
    savings: value?.savings ?? { bytesBefore: 0, bytesAfter: 0, saved: 0, blocks: 0, calls: 0, promptCalls: 0 },
    failedRequests: version >= 3 && Number.isSafeInteger(value?.failedRequests) ? value.failedRequests : failedRequests,
    failedRequestsEstimated: version >= 3 && Number.isSafeInteger(value?.failedRequests) ? value.failedRequestsEstimated === true : true,
    logical: version >= 3 && value?.logical !== undefined ? value.logical : {
      turns: logicalTurns,
      failed: logicalFailed,
      recovered: 0,
      models: logicalModels,
      estimated: true,
    },
    samples,
  }
}

/**
 * v5 迁移：把老账推断成来源/设备行。
 *
 * 老文件里只有 models 维度，没有来源也没有设备，所以只能整体推断成一条
 * `legacy` 来源、一条 `local` 设备。推断的依据是「各维度的历史行加起来」：
 * 分天表的行是逐次累加的，终身表的行可能被裁剪过或在老版本里丢过，两边取
 * 有数据的那一侧（优先终身表，它是面板真正展示的终身数字）。
 *
 * 只在确实有历史数据时才建行：一个空 stats 文件迁移完不该冒出一条 0 次
 * 调用的 legacy 行，否则面板会把「从没用过」画成「用过一次但没记来源」。
 */
function backfillOriginRows(value, days, lifetimeModels) {
  const sum = rows => {
    let calls = 0, failed = 0, inputTokens = 0, outputTokens = 0
    let cacheReadTokens = 0, cacheWriteTokens = 0, reasoningTokens = 0
    for (const row of Object.values(rows ?? {})) {
      calls += Number(row?.calls) || 0
      failed += Number(row?.failed) || 0
      inputTokens += Number(row?.input) || 0
      outputTokens += Number(row?.output) || 0
      cacheReadTokens += Number(row?.cacheRead) || 0
      cacheWriteTokens += Number(row?.cacheWrite) || 0
      reasoningTokens += Number(row?.reasoning) || 0
    }
    return { calls, failed, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens }
  }
  const lifetime = sum(lifetimeModels)
  // 终身表是权威口径；只有在它整张空着（更老的版本没写过 models）时才退回分天表。
  const total = lifetime.calls > 0
    ? lifetime
    : sum(Object.values(days ?? {}).flatMap(bucket => Object.values(bucket?.models ?? {})))
  if (total.calls <= 0) return { origins: {}, peers: {}, peerModels: {} }
  // 分天表知道是哪天记的，用最晚的那天当「最后活跃」，比 0 有意义；没有分天
  // 数据时留 0，由面板显示成「时间未知」。
  const dayKeys = Object.keys(days ?? {}).sort()
  const lastAt = Date.parse(`${dayKeys[dayKeys.length - 1] ?? ''}T00:00:00`)
  const stamp = Number.isFinite(lastAt) ? lastAt : 0
  const legacyRow = {
    ...total, ttftMs: 0, ttftSamples: 0, lastAt: stamp, name: 'legacy',
  }
  return {
    origins: { legacy: { ...legacyRow } },
    peers: { local: { ...legacyRow, name: 'local' } },
    // 设备模型行以设备 id 打头，这里没有模型可归属，所以不建行：硬造一条
    // `local|` 会把「不知道是哪个模型」画成一个空名字的模型。
    peerModels: {},
  }
}

/** Trim day buckets older than `keepDays`, keeping the payload chart-sized. */
export function pruneDays(state, keepDays = 120) {
  const keys = Object.keys(state.days ?? {}).sort()
  if (keys.length <= keepDays) return state
  const drop = new Set(keys.slice(0, keys.length - keepDays))
  const days = {}
  for (const key of keys) if (!drop.has(key)) days[key] = state.days[key]
  return { ...state, days }
}

// ── devices ──────────────────────────────────────────────────────────────────
// The forward and LAN doors accept a per-device key. `forwardKey` / `lanKey`
// remain the *door* keys (the machine's own credential); a device key is a
// second, narrower credential that identifies who is calling. Keeping them
// apart is what stops "this machine" from being recorded as one of the devices.

/** A device id: `dev-` + lowercase hex, fixed shape so a malformed row is dropped. */
const DEVICE_ID = /^dev-[a-z0-9]{4,32}$/
/** A ceiling on devices. Past this a settings document stops being readable. */
export const MAX_DEVICES = 32

/** Device rows, filtered to the ones that could still authenticate. */
export function publicDevices(settings) {
  const rows = Array.isArray(settings?.devices) ? settings.devices : []
  return rows.filter(row => row !== null && typeof row === 'object'
    && typeof row.id === 'string' && DEVICE_ID.test(row.id)
    && typeof row.key === 'string' && row.key !== '')
    .slice(0, MAX_DEVICES)
}

/**
 * Device rows as the page renders them — **never with the key**.
 *
 * A key shown once is a key; a key shown on every poll is a key leaked into
 * every log and screenshot the page ever appears in. The full value exists at
 * mint time and in the settings file, and nowhere else.
 */
export function publicDeviceRows(settings) {
  return publicDevices(settings).map(row => ({
    id: row.id,
    name: typeof row.name === 'string' && row.name !== '' ? row.name.slice(0, 40) : '未命名设备',
    enabled: row.enabled !== false,
    keyHint: typeof row.key === 'string' && row.key.length > 8
      ? `${row.key.slice(0, 7)}…${row.key.slice(-4)}`
      : '…',
    ip: typeof row.ip === 'string' ? row.ip.slice(0, 45) : '',
    lastAt: Number.isFinite(row.lastAt) ? row.lastAt : 0,
    createdAt: Number.isFinite(row.createdAt) ? row.createdAt : 0,
  }))
}

/** A display name for one device id, or the id itself when unknown. */
export function deviceName(settings, id) {
  const row = publicDevices(settings).find(item => item.id === id)
  return row !== undefined && typeof row.name === 'string' && row.name !== ''
    ? row.name
    : String(id ?? '')
}

/**
 * Which device presented this key, or `undefined`.
 *
 * `keyMatches` is supplied by the caller rather than imported so that the
 * constant-time comparison lives next to the key format (forward.js) while the
 * decision lives here. Every stored row is compared — no early exit on the
 * first mismatch — because stopping at the first candidate would leak, through
 * timing, both how many devices exist and which prefix was wrong.
 */
export function matchDevice(settings, presented, keyMatches) {
  if (typeof presented !== 'string' || presented === '') return undefined
  if (typeof keyMatches !== 'function') return undefined
  const rows = publicDevices(settings)
  let found
  for (const row of rows) {
    if (row.enabled === false) continue
    if (keyMatches(presented, row.key) === true) found = row
  }
  return found === undefined ? undefined : { id: found.id, name: found.name ?? '' }
}

/** The ids the user chose to forget from the usage tables (never from the budget). */
export function hiddenPeerIds(settings) {
  const rows = Array.isArray(settings?.hiddenPeers) ? settings.hiddenPeers : []
  return [...new Set(rows.filter(id => typeof id === 'string' && id !== ''))].slice(0, MAX_DEVICES * 4)
}
