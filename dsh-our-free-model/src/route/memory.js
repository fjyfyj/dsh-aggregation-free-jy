/**
 * Short-lived failure memory for chain candidates.
 *
 * A chain retries from its head on every turn. That is the right default — a
 * model that failed once may well answer the next time — but it is wrong for
 * failures that cannot heal within the hour: a drained daily allowance, a
 * revoked key, a provider that answered "overloaded" a minute ago. Those turns
 * spend their first seconds re-learning the same failure the previous turn
 * already learned, and with a fallback chain that cost is paid every time.
 *
 * So a candidate that fails for one of those reasons is remembered here, and
 * the chain skips it until the record expires. Everything is in memory on
 * purpose:
 *
 *  · a restart forgets, which is the safe direction — the worst outcome is
 *    that one turn pays the retry again;
 *  · a record never outlives the fact it represents, because the TTL is chosen
 *    from the failure kind rather than being one blanket number.
 *
 * The memory is advisory, never authoritative. If every candidate is being
 * skipped, the chain falls back to trying them all: a chain that refuses to
 * send anything is worse than a chain that retries a known-bad model.
 *
 * @module src/route/memory.js
 */

import { FAILURE_KIND } from './classify.js'

/**
 * How long each kind of failure keeps a candidate out of the rotation.
 *
 * The numbers answer one question: when could this failure plausibly be gone?
 *
 * · `billing` / quota — the allowance resets on a clock (midnight, Beijing),
 *   so an hour is a harmless floor; the record expires long before then
 *   matters, and the next turn that does try it will simply learn again.
 * · `auth` / `permission` — nothing changes until the user acts, so the
 *   record is long enough to stop the pointless retries and short enough that
 *   a fix takes effect without a restart.
 * · `rate_limit` / `overloaded` — these clear in minutes.
 * · `timeout` / `upstream` / `unavailable` — transient by definition.
 *
 * Kinds that are *not* listed are never remembered: a malformed request or a
 * context-window overflow is about the payload, not the model, and skipping
 * the model next turn would hide a real problem behind a silent reroute.
 */
export const MEMORY_TTL_MS = Object.freeze({
  // 额度/计费类：这是用户唯一明确要跳过的。额度按天重置，一小时是安全下限，
  // 而且这类失败**这个模型自己不会好**——反复试只是每轮多等一遍。
  [FAILURE_KIND.BILLING]: 60 * 60_000,
  [FAILURE_KIND.RATE_LIMIT]: 15 * 60_000,
  // 凭据问题：用户不改就不会好，但改完要能立刻生效。
  [FAILURE_KIND.AUTH]: 30 * 60_000,
  [FAILURE_KIND.PERMISSION]: 30 * 60_000,
})

/**
 * 只跳「不会自己好」的失败。
 *
 * 之前把 upstream / timeout / unavailable 也记了进去，结果是：一个模型网络
 * 抖了一下，接下来几分钟就被整个跳过——用户明明单独测它能用，链路却说不能。
 * 那类失败**下一轮就该重新试**，那是 fallback 的本意。
 *
 * 真正值得记的只有「这个模型自己恢复不了」的：额度没了、被限流、凭据失效。
 */

/** modelId -> { until: epoch ms, kind, reason, at: epoch ms } */
const records = new Map()

/** True when this failure kind is worth remembering. */
export function remembers(kind) {
  return Object.prototype.hasOwnProperty.call(MEMORY_TTL_MS, kind)
}

/**
 * Record a failure so the next turn skips this candidate.
 *
 * A longer live record is kept as-is: two failures of the same model should not
 * shorten each other's cooldown, or a flapping provider would be retried more
 * often the more often it failed.
 */
export function remember(modelId, verdict, now = Date.now()) {
  const id = String(modelId ?? '')
  if (id === '') return null
  const kind = verdict?.kind
  if (!remembers(kind)) return null
  const ttl = MEMORY_TTL_MS[kind]
  const until = now + ttl
  const previous = records.get(id)
  if (previous !== undefined && previous.until > until) return previous
  const record = { until, kind, reason: verdict?.text ?? '', at: now }
  records.set(id, record)
  return record
}

/** The live record for one candidate, or null. Expired records are dropped. */
export function rememberedFor(modelId, now = Date.now()) {
  const id = String(modelId ?? '')
  const record = records.get(id)
  if (record === undefined) return null
  if (record.until <= now) { records.delete(id); return null }
  return record
}

/**
 * Split candidates into "try these" and "still cooling down".
 *
 * Order is preserved on both sides. When everything is cooling down the live
 * list is returned whole rather than empty — see the module note: a chain that
 * sends nothing is worse than one that retries.
 */
export function partition(candidates, now = Date.now()) {
  const live = []
  const cooling = []
  for (const row of candidates) {
    const record = rememberedFor(row.id, now)
    if (record === null) live.push(row)
    else cooling.push({ row, record })
  }
  if (live.length === 0 && cooling.length > 0) return { live: candidates, cooling: [], overridden: true }
  return { live, cooling, overridden: false }
}

/** Every live record, for the settings page. */
export function snapshot(now = Date.now()) {
  const rows = []
  for (const [id, record] of records) {
    if (record.until <= now) { records.delete(id); continue }
    rows.push({ id, kind: record.kind, reason: record.reason, remainingMs: record.until - now })
  }
  return rows.sort((left, right) => left.remainingMs - right.remainingMs)
}

/** Test seam and a user-facing "forget it" action. */
export function forget(modelId) {
  if (modelId === undefined) { records.clear(); return 0 }
  const id = String(modelId)
  return records.delete(id) ? 1 : 0
}
