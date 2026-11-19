/**
 * Calling the official Our Free Model plugin from inside the kernel.
 *
 * OFM deliberately locks its management surface behind browser authentication:
 * `/api/channel-pack` is registered as an exact Fetch route on the kernel's
 * `connection` service, and an HTTP request from outside the app is answered
 * 401. A plugin running in the same process may call it — by handing that route
 * a copy of the shared owner Peer and posting the kernel's own RPC envelope.
 *
 * Two shapes differ across kernel versions and must not be confused:
 *
 * - The owner Peer is `connection.browserPeer` from DSH 0.2.1 on, and
 *   `connection.operator` before that. They are the same identity under two
 *   names; each version only ever understands its own.
 * - The route answers with the handler result wrapped in an `rpcId`-keyed
 *   envelope, so the payload is `body.result ?? body`.
 *
 * Reading only one of the two Peer names is what made a sibling plugin report
 * "no owner peer" on every 0.2.0 install, so both are accepted here.
 */

/** The Fetch-route path OFM registers. */
export const CHANNEL_PACK_PATH = '/api/channel-pack'

/** The RPC endpoint name carried in the envelope's `method`. */
export const CHANNEL_PACK_METHOD = 'channel-pack'

/**
 * The Peer allowed to call an exact Fetch route, across kernel versions.
 * @param {{ browserPeer?: unknown, operator?: unknown } | null | undefined} connection
 * @returns {unknown} The owner Peer, or undefined when this kernel exposes none.
 */
export function ownerPeer(connection) {
  if (connection === null || connection === undefined) return undefined
  const peer = connection.browserPeer ?? connection.operator
  return peer === undefined || peer === null ? undefined : peer
}

/** A cheap unique id; the kernel only echoes it back. */
function rpcId() {
  return `ofm-balance-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Build the RPC caller.
 *
 * The connection service can be published after this plugin loads (the kernel
 * mounts it together with the web server), so it is read on every call rather
 * than once at apply time.
 *
 * @param {() => any} readConnection Returns the live `connection` service.
 * @returns {{ call: (method: string, payload: unknown, signal?: AbortSignal) => Promise<any> }}
 */
/** OFM's own settings API prefix, for the lanes the pack cannot answer for. */
export const OFM_PATH = '/api/our-free-model'

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import os from 'node:os'

export function makeKernelRpc(readConnection, home) {
  const homeDir = typeof home === 'string' && home !== '' ? home : (process.env.DSH_HOME ?? join(os.homedir(), '.dsh'))
  /**
   * Resolve the in-process fetch handler and the owner peer, or throw saying
   * which half is missing. Both are read per call: the kernel may publish
   * `connection` long after this plugin loaded.
   */
  function transport() {
    const connection = readConnection()
    if (connection === null || connection === undefined) {
      throw new Error('connection service unavailable')
    }
    const handler = typeof connection.createSharedFetchHandler === 'function'
      ? connection.createSharedFetchHandler('/api')
      : undefined
    if (handler === undefined || typeof handler.fetch !== 'function') {
      throw new Error('connection service has no shared fetch handler')
    }
    const peer = ownerPeer(connection)
    if (peer === undefined) {
      throw new Error('connection service has no owner peer (browserPeer/operator)')
    }
    return { handler, peer }
  }

  /**
   * Fetch one in-process URL and parse JSON, refusing on any non-2xx.
   *
   * Checking only 401/403 was not enough: an unregistered route can answer 404
   * with a JSON body, which used to flow on as a "successful" empty answer —
   * the exact failure mode of showing ten rows as "not signed in" when nothing
   * was ever asked.
   */
  async function fetchJson(path, { method = 'POST', body, signal }) {
    const { handler, peer } = transport()
    const response = await handler.fetch(new Request(`http://127.0.0.1${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body }),
      signal,
    }), peer)
    if (!response.ok) throw new Error(`${path} refused (HTTP ${response.status})`)
    const text = await response.text()
    try { return JSON.parse(text) }
    catch { throw new Error(`${path} answered non-JSON (HTTP ${response.status})`) }
  }

  return {
    /**
     * Invoke one `channel-pack` method through its RPC envelope.
     * @param {string} method Method name, e.g. `credits.balances`.
     * @param {unknown} payload Method payload.
     * @param {AbortSignal} [signal] Caller cancellation.
     */
    async call(method, payload, signal) {
      const envelope = {
        type: 'client-request',
        rpcId: rpcId(),
        method: CHANNEL_PACK_METHOD,
        payload: { method, payload },
      }
      const body = await fetchJson(CHANNEL_PACK_PATH, { body: JSON.stringify(envelope), signal })
      const result = body?.result ?? body
      if (result?.ok === false) {
        throw new Error(result?.error?.message ?? result?.error?.code ?? 'channel-pack refused')
      }
      // The pack always answers `{ ok, value }`. Anything else (an error page,
      // a bare object) is not an answer, and treating it as one is how "no
      // channels" gets invented.
      if (result?.ok !== true) throw new Error('channel-pack answered an unexpected envelope')
      return result
    },

    /**
     * Read OFM's own lane balances over its HTTP API.
     *
     * Same transport, different contract: 肖恩AI and 小力孩AI are lanes OFM hosts
     * itself rather than channel-pack providers, so the pack's RPC cannot answer
     * for them. OFM serves them behind the same browser-auth fence, which is
     * exactly what handing it the owner Peer satisfies, and the route speaks
     * plain JSON rather than an RPC envelope — so this returns what it said and
     * lets the caller decide what a missing field means, instead of inventing a
     * `ok` check the route never promised.
     */
    /**
     * 两条车道的余额，从 Our Free Model 写出来的文件里读。
     *
     * 之前这里走的是内部 HTTP（`/api/our-free-model/lanes/balances`），一直
     * 返回 404 —— 插件之间的内部 fetch 只转发 `registerFetchRoute` 注册过的
     * 端点，普通的 `webServer.register` 路由在那里根本到不了，而且还要过鉴权。
     * OFM 每次刷新车道就写一次这个文件，读文件既没有这些问题，也不必联网。
     */
    async callLanes() {
      {
        try {
          const raw = JSON.parse(readFileSync(join(homeDir, 'our-free-model', 'lane-balances.json'), 'utf8'))
          const lanes = raw?.lanes ?? {}
          const out = []
          for (const [id, lane] of Object.entries(lanes)) {
            if (lane === null || typeof lane !== 'object') continue
            // 换成 `fetchRound` 期待的 `{ id, value: { accounts } }` 形状，
            // 这样 round.js 不用知道数据是文件来的还是接口来的。
            out.push({
              id,
              name: id === 'xlh' ? '小力孩AI' : '肖恩AI',
              unit: id === 'xlh' ? 'tokens' : 'credits',
              value: {
                accounts: [{
                  accountId: id,
                  nickname: id === 'xlh' ? '小力孩AI' : '肖恩AI',
                  balance: typeof lane.balance === 'number' ? lane.balance : null,
                  error: lane.unreadable > 0 ? `另有 ${lane.unreadable} 个账号未读到` : '',
                }],
              },
            })
          }
          if (out.length > 0) return { ok: true, lanes: out, at: raw.at }
        } catch { /* 文件还没有或者坏了：当成「还读不到」，不是 0 */ }
      }
      return { ok: false, lanes: [], error: '还没有车道余额快照（OFM 刷新一次后就有了）' }
    },
  }
}
