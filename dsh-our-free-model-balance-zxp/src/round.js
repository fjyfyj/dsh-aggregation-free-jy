/**
 * One polling round: who is signed in, then how much each of them has left.
 *
 * Two calls, in this order, for a reason. `credits.balances` can only answer a
 * question you ask one channel at a time, so asking all ten costs ten round
 * trips — and for a channel with no account the answer is an empty list, which
 * is indistinguishable from "signed in but reading failed" unless you ask the
 * cheap question first. `provider.status` answers "which of these have an
 * account" for the whole catalogue in one call, so the balance fan-out only
 * covers channels that can actually report something.
 *
 * A single channel failing is normal (one vendor's endpoint down, or a quota
 * that needs a network route this machine does not have). It becomes one
 * `unavailable` row and never fails the round; only a broken discovery call or
 * an unreachable kernel fails the round as a whole.
 */
import { CHANNELS, OFM_CHANNELS } from './channels.js'
import { normalizeRow } from './balances.js'

/**
 * The channels that have at least one account, from a `provider.status` reply.
 * @param {Record<string, { accounts?: { total?: number } }> | undefined} statuses
 * @returns {string[]} Channel ids in the order the reply listed them.
 */
export function loggedInFromStatuses(statuses) {
  if (statuses === null || statuses === undefined || typeof statuses !== 'object') return []
  const out = []
  for (const [provider, status] of Object.entries(statuses)) {
    const total = status?.accounts?.total
    if (typeof total === 'number' && total > 0) out.push(provider)
  }
  return out
}

/**
 * Read one round of balances.
 * @param {object} options
 * @param {{ call: Function }} options.rpc Kernel RPC caller.
 * @param {readonly string[]} options.catalogue Channel ids to consider.
 * @param {number} options.timeoutMs Per-channel deadline.
 * @param {() => number} [options.now] Clock, for tests.
 * @returns {Promise<{ rows: any[] }>} One normalized row per catalogue channel,
 *   each carrying `loggedIn`.
 */
export async function fetchRound({ rpc, catalogue, timeoutMs, now = () => Date.now() }) {
  const ids = Array.isArray(catalogue) && catalogue.length > 0 ? catalogue : CHANNELS.map(channel => channel.id)

  // Split by source before anything is asked. The pack is not sent the two OFM
  // lane ids: it has never heard of them, and if `provider.status` were ever to
  // refuse an unknown provider the whole round would fail over two ids it was
  // never going to answer — taking ten correct rows down with them.
  const ofmIds = OFM_CHANNELS.map(channel => channel.id)
  const asked = ids.filter(id => !ofmIds.includes(id))

  // The discovery call needs its own deadline too. Without one a hang leaves the
  // poller's round in flight for ever: state stays `polling`, the client re-reads
  // every two seconds, and nothing ever backs off or reports a reason.
  const discovery = new AbortController()
  const discoveryTimer = setTimeout(() => discovery.abort(), timeoutMs)
  let status
  try {
    status = await rpc.call('provider.status', { providers: [...asked] }, discovery.signal)
  } finally {
    clearTimeout(discoveryTimer)
  }
  const loggedIn = new Set(loggedInFromStatuses(status?.value?.statuses))

  // The two sources are asked separately, and one OFM call serves both of its
  // lanes: the pack cannot answer for a lane it does not host, and asking it
  // would report those two as "not signed in" — a wrong answer that looks like
  // a fact. A failed OFM read degrades those two rows to unreadable; it must
  // never take the ten pack rows down with it, so the call is wrapped.
  let laneAnswer = null
  let laneError = ''
  if (ids.some(id => ofmIds.includes(id))) {
    // Its own deadline. Reusing the discovery signal would leave this call
    // unbounded, because that controller's timer is already cleared by the
    // time it gets here — and an unbounded call inside a round is how a poller
    // ends up stuck in `polling` forever while the client keeps re-reading.
    const laneController = new AbortController()
    const laneTimer = setTimeout(() => laneController.abort(), timeoutMs)
    try { laneAnswer = await rpc.callLanes(laneController.signal) }
    catch (error) { laneError = error instanceof Error ? error.message : String(error) }
    finally { clearTimeout(laneTimer) }
  }
  const laneById = new Map((Array.isArray(laneAnswer?.lanes) ? laneAnswer.lanes : []).map(lane => [lane.id, lane]))

  const ofmRows = ids.filter(id => ofmIds.includes(id)).map(id => {
    const lane = laneById.get(id)
    if (lane === undefined) {
      // 问过但没答：不可读，绝不当作 0。
      //
      // `loggedIn` 保持 true —— 这是一条我们**确实应该显示**的行。标成 false
      // 会让面板按「没登录」把它过滤掉，于是用户只看到少了两个渠道，
      // 却看不出是读失败。错误原因放进 note，行本身留着。
      return { ...normalizeRow(id, { ok: false, error: { message: laneError || '车道余额未返回' } }), loggedIn: true }
    }
    if (typeof lane.error === 'string' && lane.error !== '') {
      return { ...normalizeRow(id, { ok: false, error: { message: lane.error } }), loggedIn: true }
    }
    return { ...normalizeRow(id, { ok: true, value: lane.value }), loggedIn: true }
  })

  const rows = await Promise.all(asked.map(async id => {
    if (!loggedIn.has(id)) {
      // Normalizing an empty account list yields `state: 'empty'`, which the UI
      // treats as "not signed in" — the honest reading of a channel we never
      // queried.
      return { ...normalizeRow(id, { ok: true, value: { accounts: [] } }), loggedIn: false }
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const reply = await rpc.call('credits.balances', { provider: id }, controller.signal)
      return { ...normalizeRow(id, reply), loggedIn: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { ...normalizeRow(id, { ok: false, error: { message } }), loggedIn: true }
    } finally {
      clearTimeout(timer)
    }
  }))

  // Returned in catalogue order, not grouped by which source answered. The
  // panel renders this array as it arrives, so appending the OFM rows would
  // make their position a detail of the fetch implementation rather than
  // something the user can predict.
  const byId = new Map()
  for (const row of rows) byId.set(row.id, row)
  for (const row of ofmRows) byId.set(row.id, row)
  // `laneError` 一起返回：两条车道的余额读不到时，面板只能少两行，而少一行
  // 看起来和「这个渠道本来就没登录」一模一样。把原因带出来，页面上能说清楚。
  return { rows: ids.map(id => byId.get(id)).filter(row => row !== undefined), at: now(), laneError }
}
