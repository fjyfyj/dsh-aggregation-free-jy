/**
 * 肖恩AI (go.toter.me) lane: accounts, daily sign-in, quota.
 *
 * This is NOT a channel-pack provider. The pack registers its providers as
 * compiled-in adapters with a hardcoded dispatch (`if (req.provider === X.id)`)
 * and exports no registration hook, so a new channel cannot be added to it
 * without editing the bundled artifact — which the next plugin upgrade would
 * overwrite. The lane therefore lives here instead, and the channels page
 * renders it as a card of its own that behaves like the pack's: several
 * accounts, one claim-all button, a quota readout.
 *
 * What the site actually offers (all verified against the live service):
 *
 *   POST /api/auth/login      {username,password} → `auth_token` cookie
 *   GET  /api/auth/me         quota, permanentQuota, dailyQuota, apiKey, apiBaseUrl
 *   POST /api/user/signin     the daily claim; HTTP 400 + "今天已经签到过了" means
 *                             already claimed, NOT a failure
 *   GET  /api/activity/xiaoen-go/status · POST …/claim
 *   plus opus46 / gemini35flash / grok45 / rumeng status+claim pairs
 *
 * Credentials: passwords are kept in a 0600 file under the plugin's data
 * directory, never in `settings.json` — that file is echoed to the settings
 * page on every poll, and a password there would be readable by anything that
 * can read the page's JSON. The store hands out masked views only.
 *
 * @module src/toter.js
 */

import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR_NAME } from './store.js'
import { readHead, readSse, replayStream, sniffBody } from './http.js'

const BASE = 'https://go.toter.me'
const UA = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36'
const MAX_ACCOUNTS = 12
const REQUEST_TIMEOUT_MS = 20_000

/**
 * The one claim that is actually daily.
 *
 * The site also exposes five `claim` endpoints for its activities, but those
 * are invite-threshold unlocks ("还差 6 人就能解锁"), not daily grants: they
 * refuse every single day. Firing them from a claim-all would manufacture a
 * stack of failures on a day when the daily quota arrived perfectly well.
 */
const DAILY_CLAIMS = [
  { id: 'signin', label: '每日签到', claim: '/api/user/signin' },
]



/**
 * Accounts live in their own file, not in settings.
 *
 * `JsonStore` would have worked, but its whole purpose is a settings-shaped
 * object that the page reads; this file holds passwords, and the two must not
 * share a code path. So it is read and written directly, with the mode set on
 * every write rather than trusted to an earlier umask.
 */
export function createToterStore({ dataDir }) {
  const file = path.join(dataDir ?? path.join(process.env.DSH_HOME ?? path.join(process.env.HOME ?? '', '.dsh'), DATA_DIR_NAME), 'toter-accounts.json')

  function readRaw() {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      return Array.isArray(parsed?.accounts) ? parsed.accounts : []
    } catch { return [] }
  }

  function writeRaw(accounts) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, accounts }, null, 2), { mode: 0o600 })
    fs.renameSync(tmp, file)
    try { fs.chmodSync(file, 0o600) } catch { /* best effort on a foreign fs */ }
  }

  return { file, readRaw, writeRaw }
}

/**
 * Model-listing and dial settings.
 *
 * The site publishes no context window or output ceiling on `/v1/models`, so
 * the rows carry the plugin's own defaults — the same treatment the aggregate
 * lane gives a live roster. `LISTING_TTL_MS` is short because the listing is
 * what tells you which models your invite count has unlocked: it changes
 * without any action on this side.
 */
/** Bytes held back while the body's shape is decided, matching the aggregate lane. */
const SNIFF_BYTES = 4096
const LISTING_TTL_MS = 60_000
// 站点接口不披露真实窗口大小。兜底放开到 1M/512K（与聚合车道一致），
// 让高能力模型发挥全部实力；全局默认上下文开关可以在设置页再调。
const DEFAULT_CONTEXT_WINDOW = 1048576
const DEFAULT_MAX_OUTPUT = 524288

/**
 * The lane's context window: the global default when the host provides one,
 * the module's own fallback otherwise. A getter, not a value — the setting can
 * change while this lane lives, and a restart should not be the only way a
 * changed default reaches the next refresh.
 */
const laneDefaultContext = defaults => {
  const value = Number(defaults?.contextWindow?.())
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : DEFAULT_CONTEXT_WINDOW
}
/** The catalog id prefix. `toter/<model>` is namespaced so no provider id can collide. */
export const TOTER_CHANNEL = 'toter'

/**
 * Does this error mean "this account cannot pay for the turn"?
 *
 * The site has no documented quota-exhaustion status, so this is a union of the
 * signals it does emit: the money states (402, and 429 with a quota-shaped
 * message), an unauthenticated session (401), and the Chinese wording its
 * gateway uses for a spent account. Anything else — a timeout, a 5xx, a
 * malformed answer — is *not* a reason to burn the next account's quota,
 * because rotating on a transport fault would spend every account on one
 * broken network.
 */
function isAccountSpent(status, message) {
  if (status === 401 || status === 402) return true
  const text = String(message ?? '')
  if (/额度|配额|余额|用尽|不足|耗尽|没有|未开通|无权|限制|quota|insufficient|exhausted|balance/i.test(text)) return true
  if (status === 429 && /额度|quota|daily|limit/i.test(text)) return true
  return false
}

/** Is this catalog row a 肖恩AI model? The adapter dispatches on it. */
export function isToterEntry(entry) {
  return entry !== null && typeof entry === 'object' && entry.channel === TOTER_CHANNEL
}

/**
 * Dial a 肖恩AI turn as the adapter needs it: an answer, or a thrown
 * `UpstreamError` whose code the chain understands.
 *
 * The codes matter: a spent account must reach the chain as QUOTA_EXHAUSTED so
 * the turn moves on, while a gateway hiccup must stay SERVER so it is retried
 * rather than failing a whole chain. A lane that flattens a spent account into
 * a generic error is a lane whose chains never fail over.
 */
export async function postToterStreamed({ lane, modelId, body, signal, onData }) {
  const { UpstreamError, CODE } = await import('./http.js')
  const answer = await lane.stream({ modelId, body, onData, signal })
  if (answer.ok === true) return { status: 200, account: answer.account, tried: answer.tried }
  if (signal?.aborted === true) throw new UpstreamError('肖恩AI 请求已取消', CODE.aborted)
  // QUOTA_EXHAUSTED is the code a chain already understands as "this one is
  // spent, move on"; CLIENT_ERROR means the model was never offered here, and
  // SERVER keeps the turn retryable rather than burning the whole chain on one
  // bad gateway reply.
  if (answer.code === 'no_quota') throw new UpstreamError(answer.message, CODE.exhausted)
  if (answer.code === 'unknown_model') throw new UpstreamError(answer.message, CODE.client)
  throw new UpstreamError(String(answer.message ?? '肖恩AI 上游异常').slice(0, 300), CODE.server)
}

/** A masked row for the page: enough to recognise the account, no secret. */
function publicAccount(row, live) {
  const name = String(row?.username ?? '')
  return {
    id: row.id,
    username: name.length <= 4 ? name : `${name.slice(0, 2)}***@${name.split('@').pop() ?? ''}`.slice(0, 40),
    hasPassword: true,
    // A disabled account keeps its credential and its place in the list; it
    // just contributes no models, no dial and no claim. The field has to reach
    // the page or the switch there cannot render its own state.
    enabled: row?.enabled !== false,
    // Lower runs first; equal values fall back to "largest allowance first".
    priority: Number.isFinite(row?.priority) ? row.priority : 0,
    note: String(row?.note ?? '').slice(0, 60),
    addedAt: row?.addedAt ?? 0,
    // A session that has not been exercised is not a working account, so the
    // page shows the last real reading rather than an optimistic "logged in".
    ...(live ?? {}),
  }
}

/**
 * One HTTP round against the site.
 *
 * Returns `{status, json, cookie}` and never throws on a non-2xx: this site
 * answers "already claimed today" with HTTP 400 and a perfectly normal JSON
 * body, and treating that as an exception would lose the message that tells
 * the user why nothing happened.
 */
async function request(pathname, { method = 'GET', cookie, body, timeoutMs = REQUEST_TIMEOUT_MS, fetchImpl } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  timer.unref?.()
  try {
    const response = await (fetchImpl ?? globalThis.fetch)(`${BASE}${pathname}`, {
      method,
      headers: {
        'user-agent': UA,
        'content-type': 'application/json',
        origin: BASE,
        referer: `${BASE}/dashboard`,
        ...(cookie ? { cookie } : {}),
      },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
      redirect: 'error',
      signal: controller.signal,
    })
    const text = await response.text().catch(() => '')
    let json = null
    try { json = JSON.parse(text) } catch { /* HTML error pages parse to null */ }
    const setCookie = response.headers?.get?.('set-cookie') ?? ''
    return { status: response.status, json, text, setCookie }
  } finally {
    clearTimeout(timer)
  }
}

/** Collapse one or more Set-Cookie headers into a request Cookie value. */
function cookieFrom(setCookie) {
  const list = Array.isArray(setCookie) ? setCookie : [setCookie]
  return list.flatMap(entry => String(entry ?? '').split(','))
    .map(part => part.split(';')[0].trim())
    .filter(part => /^[A-Za-z0-9_\-]+=/.test(part))
    .join('; ')
}

/**
 * Log one account in and return its session cookie.
 *
 * The site has no token endpoint for this flow — the daily claim is bound to
 * the login session — so a session is the only credential available, and it
 * expires. Keeping it in memory and re-logging on a 401 is what makes the
 * lane survive the site's own "长期未使用可能需要重新登录".
 */
async function login(account, { fetchImpl } = {}) {
  const result = await request('/api/auth/login', {
    method: 'POST',
    body: { username: account.username, password: account.password },
    fetchImpl,
  })
  if (result.status === 401) return { ok: false, reason: 'wrong_credentials', message: '用户名或密码不对' }
  if (result.status !== 200 || result.json?.success !== true) {
    return { ok: false, reason: 'login_failed', message: String(result.json?.message ?? `HTTP ${result.status}`).slice(0, 160) }
  }
  const cookie = cookieFrom(result.setCookie)
  if (cookie === '') return { ok: false, reason: 'no_session', message: '登录成功但没有发会话' }
  return { ok: true, cookie }
}

/**
 * The account's own reading of itself: quota, invite count, and the key and
 * host its turns must be dialed against.
 *
 * This returns the credential, so it is used *only* inside the lane. The page
 * never sees it: `readMe` below strips it and reports `hasApiKey` instead.
 * Splitting the two is the point — one function that sometimes returns a key
 * is a function that will eventually return one to the wrong caller.
 */
async function readMeFull(cookie, { fetchImpl } = {}) {
  const result = await request('/api/auth/me', { cookie, fetchImpl })
  if (result.status !== 200 || result.json?.success !== true) return null
  const data = result.json.data ?? {}
  return {
    quota: Number(data.quota ?? 0),
    permanentQuota: Number(data.permanentQuota ?? 0),
    dailyQuota: Number(data.dailyQuota ?? 0),
    inviteCount: Number(data.inviteCount ?? 0),
    isVip: data.isVip === true,
    apiKey: typeof data.apiKey === 'string' ? data.apiKey : '',
    apiBaseUrl: typeof data.apiBaseUrl === 'string' ? data.apiBaseUrl.slice(0, 120) : '',
  }
}

/** The same reading with the credential removed and reduced to a boolean. */
async function readMe(cookie, options) {
  const full = await readMeFull(cookie, options)
  if (full === null) return null
  const { apiKey, ...rest } = full
  return { ...rest, hasApiKey: apiKey !== '' }
}

/**
 * Run one daily claim.
 *
 * Classification is by the message first and the status code second. This
 * site answers "already claimed today" with HTTP 400 and a friendly sentence,
 * and answers "this account is not in the GO plan" with a 401 and a sentence
 * too — reading the code alone would call the first a failure and the second
 * a broken login, and both readings would send the user off to fix something
 * that is not broken.
 */
async function runClaim(item, cookie, { fetchImpl } = {}) {
  const result = await request(item.claim, { method: 'POST', cookie, fetchImpl })
  const message = String(result.json?.message ?? '').slice(0, 160)
  const errorCode = String(result.json?.errorCode ?? '')
  const okShape = result.status === 200 && result.json?.success === true && errorCode === ''

  if (okShape) return { id: item.id, label: item.label, outcome: 'claimed', message }
  // "Already" in any of the site's spellings: the day is done, nothing is wrong.
  if (errorCode === 'already_claimed' || /已经?签到|已领|已经领|明天再来|已试用|试用过|already/i.test(message)) {
    return { id: item.id, label: item.label, outcome: 'already', message }
  }
  // A refusal about eligibility, entitlement or progress is an answer, not a
  // transport fault — and it is emphatically not a credential problem, even
  // when the site chose a 401/403 to carry it.
  if (/不在|未开始|已结束|还差|未达到|不符合|无权|禁止|limit/i.test(message)) {
    return { id: item.id, label: item.label, outcome: 'not_eligible', message }
  }
  if (result.status === 401 || result.status === 403) return { id: item.id, label: item.label, outcome: 'login_required', message }
  if (result.json?.success === true) return { id: item.id, label: item.label, outcome: 'claimed', message }
  return { id: item.id, label: item.label, outcome: 'failed', message: message || `HTTP ${result.status}` }
}


/**
 * The lane: account CRUD, quota reads, claim-all.
 *
 * Sessions are cached per account id and dropped on a 401 so the next call
 * re-logs in. Nothing here is persisted beyond the account list — a cached
 * cookie in a file would outlive its usefulness and read as a stored secret.
 */
export function createToterLane({ dataDir, fetchImpl, logger, defaults } = {}) {
  const store = createToterStore({ dataDir })
  const sessions = new Map()
  /**
   * Per-account live state, refreshed on a short TTL.
   *
   * `apiKey` and `baseUrl` are held here and never leave the lane: they are the
   * credential for dialing, and the page sees only `hasApiKey`. The listing is
   * cached per account because the two accounts serve different model sets —
   * one has unlocked 入梦 Pro with its invite, the other has not — so the
   * catalog is a union and a dial must be routed to an account that actually
   * serves the model.
   */
  const live = new Map()

  const accounts = () => store.readRaw()
  /**
   * Accounts the lane may use.
   *
   * Disabled accounts are still listed by `list()` (the page has to be able to
   * switch them back on), but they contribute no models, no dial and no claim.
   */
  const activeAccounts = () => accounts().filter(row => row.enabled !== false)
  const find = id => accounts().find(row => row.id === id) ?? null

  async function sessionFor(account) {
    const cached = sessions.get(account.id)
    if (typeof cached === 'string' && cached !== '') return cached
    const answer = await login(account, { fetchImpl })
    if (!answer.ok) return null
    sessions.set(account.id, answer.cookie)
    return answer.cookie
  }

  /** Read one account: session, quota, key, and the models it may serve. */
  async function refresh(row, { force = false } = {}) {
    const cached = live.get(row.id)
    if (!force && cached !== undefined && Date.now() - cached.at < LISTING_TTL_MS) return cached
    const cookie = await sessionFor(row)
    if (cookie === null) {
      const stale = cached ?? { at: Date.now(), state: 'login_failed', quota: 0, models: [], inviteCount: 0 }
      if (cached === undefined) live.set(row.id, stale)
      return { ...stale, state: 'login_failed' }
    }
    let me = null
    try { me = await readMeFull(cookie, { fetchImpl }) } catch { me = null }
    if (me === null) {
      sessions.delete(row.id)
      live.set(row.id, { at: Date.now(), state: 'login_required', quota: cached?.quota ?? 0, models: cached?.models ?? [], inviteCount: cached?.inviteCount ?? 0, apiKey: cached?.apiKey ?? '', baseUrl: cached?.baseUrl ?? '' })
      return live.get(row.id)
    }
    // The call key is per account and per host, so the models must be read with
    // it rather than from the panel's session.
    // The model list lives on the account's *call host* (speed21 for one
    // account, speed14 for the other), not on go.toter.me, so it is fetched
    // with a plain request rather than the panel helper — and with the account
    // key, which is what makes the list account-specific.
    let models = cached?.models ?? []
    if (me.apiKey !== '' && me.apiBaseUrl !== '') {
      try {
        const response = await (fetchImpl ?? globalThis.fetch)(`${me.apiBaseUrl.replace(/\/+$/, '')}/v1/models`, {
          headers: { authorization: `Bearer ${me.apiKey}`, accept: 'application/json', 'user-agent': UA },
          redirect: 'error',
        })
        if (response.status === 200) {
          const payload = await response.json().catch(() => null)
          if (Array.isArray(payload?.data)) {
            models = payload.data.map(item => ({
              id: String(item.id ?? '').slice(0, 200),
              name: String(item.name ?? item.id ?? '').slice(0, 120),
              vision: Array.isArray(item.input) ? item.input.includes('image') : false,
              reasoning: item.reasoning !== null && typeof item.reasoning === 'object',
            })).filter(item => item.id !== '')
          }
        }
      } catch { /* a failed round keeps the previous listing, never empties it */ }
    }
    const next = {
      at: Date.now(),
      state: 'ok',
      quota: me.quota ?? 0,
      dailyQuota: me.dailyQuota ?? 0,
      permanentQuota: me.permanentQuota ?? 0,
      inviteCount: me.inviteCount ?? 0,
      isVip: me.isVip === true,
      apiKey: me.apiKey ?? '',
      baseUrl: me.apiBaseUrl ?? '',
      models,
    }
    live.set(row.id, next)
    return next
  }

  /** Every usable account's live state, refreshed in sequence. */
  async function refreshAll(options) {
    const out = []
    for (const row of activeAccounts()) out.push({ row, state: await refresh(row, options) })
    return out
  }

  /**
   * The catalog: one row per model, unioned across accounts.
   *
   * The model id is the site's own (`claude-opus-4-5`), namespaced `toter/` so
   * it cannot be mistaken for an aggregate composite. Which account serves it
   * is decided at dial time, not here — that is what makes an account that runs
   * out of quota hand the turn to the next one instead of failing it.
   */
  function catalogOf(states) {
    const byModel = new Map()
    for (const { state } of states) {
      if (state.state !== 'ok') continue
      for (const model of state.models) {
        const seen = byModel.get(model.id) ?? { vision: false, reasoning: false, accounts: 0 }
        byModel.set(model.id, {
          vision: seen.vision || model.vision === true,
          reasoning: seen.reasoning || model.reasoning === true,
          accounts: seen.accounts + 1,
        })
      }
    }
    return [...byModel.entries()].map(([modelId, info]) => ({
      id: `${TOTER_CHANNEL}/${modelId}`,
      name: `肖恩AI ${modelId}`,
      channel: TOTER_CHANNEL,
      modelId,
      wire: 'chat',
      vision: info.vision,
      reasoning: info.reasoning,
      contextWindow: laneDefaultContext(defaults),
      maxOutput: Math.min(DEFAULT_MAX_OUTPUT, laneDefaultContext(defaults)),
      // How many accounts can serve it: shown nowhere, but it is what tells a
      // dial whether a failure can be rotated at all.
      accounts: info.accounts,
      canDisableThinking: true,
      regionSensitive: false,
    }))
  }

  /**
   * Accounts that can pay for this model, richest first.
   *
   * Ordering by remaining quota is the failover: the account about to run out
   * is tried last, so a day of turns drains the deep one slowly instead of
   * killing the shallow one on the first request and then failing over anyway.
   */
  function candidatesFor(modelId, states) {
    return states
      .filter(({ state }) => state.state === 'ok' && state.quota > 0 && state.apiKey !== '' && state.baseUrl !== ''
        && state.models.some(model => model.id === modelId))
      // Priority first, quota only as the tie-break.
      //
      // Those are two different questions and the user answers the first one:
      // "spend this account's allowance before that one's" is a billing
      // decision, not an optimisation. Sorting purely by remaining quota — which
      // is what this did — silently overrode it, so an account the user pinned
      // first was skipped whenever another happened to hold more credits.
      //
      // Equal priorities keep the old behaviour, so an untouched install still
      // drains the largest allowance first.
      .sort((a, b) => {
        const pa = Number.isFinite(a.row?.priority) ? a.row.priority : 0
        const pb = Number.isFinite(b.row?.priority) ? b.row.priority : 0
        if (pa !== pb) return pa - pb
        return b.state.quota - a.state.quota
      })
  }

  /**
   * One dial against one account, returning an answer rather than throwing.
   *
   * The caller decides what a refusal means — another account, or the user —
   * so this reports `{ok}` and leaves the error classes to `stream`. The body
   * handling mirrors the aggregate lane exactly: sniff the head, replay it into
   * the SSE reader so raw payloads reach the wire's decoder untouched, and fold
   * a one-shot JSON answer into the frame sequence its decoder expects.
   */
  async function dialWith(state, modelId, body, { onData, signal, timeoutMs = 300_000 } = {}) {
    const url = `${String(state.baseUrl).replace(/\/+$/, '')}/v1/chat/completions`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    timer.unref?.()
    const relay = () => { if (!controller.signal.aborted) controller.abort(new Error('caller aborted')) }
    signal?.addEventListener?.('abort', relay, { once: true })
    try {
      const response = await (fetchImpl ?? globalThis.fetch)(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${state.apiKey}`,
          'content-type': 'application/json',
          accept: 'text/event-stream',
          'user-agent': UA,
        },
        body: JSON.stringify({ ...body, model: modelId, stream: true }),
        redirect: 'error',
        signal: controller.signal,
      })
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        let message = text.slice(0, 300)
        try {
          const parsed = JSON.parse(text)
          message = String(parsed?.error?.message ?? parsed?.message ?? message)
        } catch { /* an HTML or plain-text error body stays as it is */ }
        // The key must not ride along in a message the chain will log.
        if (state.apiKey !== '') message = message.split(state.apiKey).join('***')
        return { ok: false, status: response.status, message }
      }
      if (response.body === null) return { ok: false, status: 0, message: '上游没有返回正文' }

      const head = await readHead(response.body, SNIFF_BYTES, { signal: controller.signal, timeoutMs })
      const shape = sniffBody(head.text)
      if (shape === 'sse') {
        await readSse(replayStream(head), onData, controller.signal, timeoutMs)
        return { ok: true }
      }
      let rawText = head.text
      if (!head.done) {
        for (;;) {
          const row = await head.reader.read()
          if (row.done === true) break
          if (row.value !== undefined) rawText += head.decoder.decode(row.value, { stream: true })
        }
      }
      rawText += head.decoder.decode()
      if (shape === 'empty' || rawText.trim() === '') return { ok: false, status: 0, message: '上游返回空正文' }
      let payload
      try { payload = JSON.parse(state.apiKey === '' ? rawText : rawText.split(state.apiKey).join('***')) }
      catch { return { ok: false, status: 0, message: `上游返回的不是 JSON：${rawText.slice(0, 120)}` } }
      const message = String(payload?.error?.message ?? payload?.message ?? '')
      if (message !== '') return { ok: false, status: 200, message }
      // A JSON document that is a complete answer: hand it to the caller as one
      // SSE-shaped frame so the same decoder path produces the same chunks.
      onData(`data: ${JSON.stringify(payload)}\n\n`)
      return { ok: true }
    } catch (error) {
      if (signal?.aborted === true) throw error
      return { ok: false, status: 0, message: String(error?.message ?? error).slice(0, 300) }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener?.('abort', relay)
    }
  }

  return {
    // The adapter and the catalog merge dispatch on this, so it is part of the
    // lane's contract rather than a detail of its rows.
    channel: TOTER_CHANNEL,

    /** Masked list for the page, with the last live reading merged in. */
    async list() {
      const rows = accounts()
      const out = []
      for (const row of rows) {
        let live = null
        // A switched-off account is not contacted at all: the point of turning
        // it off is often that the site is rate-limiting or locking it.
        if (row.enabled === false) {
          out.push(publicAccount(row))
          continue
        }
        try {
          const cookie = await sessionFor(row)
          if (cookie !== null) {
            const me = await readMe(cookie, { fetchImpl })
            if (me === null) live = { state: 'login_required' }
            else {
              const state = await refresh(row)
              // No activity progress here: the site's dashboard has no such
              // list, and the models an invite unlocks are already visible as
              // a difference in what each account can serve. The invite count
              // is what the user can actually act on, so that is what shows.
              live = {
                state: state.state,
                quota: state.quota,
                dailyQuota: state.dailyQuota,
                permanentQuota: state.permanentQuota,
                inviteCount: state.inviteCount,
                isVip: state.isVip,
                modelCount: state.models.length,
                hasApiKey: state.apiKey !== '',
              }
            }
          } else live = { state: 'login_failed' }
        } catch (error) {
          live = { state: 'error', detail: String(error?.message ?? error).slice(0, 120) }
          sessions.delete(row.id)
        }
        out.push(publicAccount(row, live))
      }
      // Sorted by the order calls actually try them, so the page's list *is*
      // the call order and the user can reason about it without a second column.
      // Same comparator the dial uses. A list sorted one way and dialled another
      // is worse than no order at all: the user arranges rows, the rotation
      // ignores the arrangement, and nothing on the page says so.
      out.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0)
        || (b.quota ?? 0) - (a.quota ?? 0)
        || String(a.id).localeCompare(String(b.id)))
      // The lane's whole allowance, summed over the accounts that could still
      // pay. `null` when nothing could be read — "0 left" and "we could not
      // read it" are different messages, and collapsing them would send the
      // user off to top up an allowance that is fine.
      const known = out
        .filter(row => row.state === 'ok')
        .map(row => row.quota)
        .filter(value => typeof value === 'number' && Number.isFinite(value))
      const total = known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0)
      return {
        accounts: out,
        total,
        claims: DAILY_CLAIMS.map(({ id, label }) => ({ id, label })),
      }
    },

    /** Add an account. The password is written once and never echoed back. */
    setEnabled(id, enabled) {
      const rows = accounts()
      if (!rows.some(row => row.id === id)) throw new Error('没有这个账号')
      store.writeRaw(rows.map(row => row.id === id ? { ...row, enabled: enabled === true } : row))
      // The cached session and listing go with it: a re-enabled account must
      // report today's numbers, not last week's.
      sessions.delete(String(id ?? ''))
      live.delete(String(id ?? ''))
      return { ok: true }
    },

    /**
     * Install a new call order for the accounts.
     *
     * The page sends the ids in the order the user arranged them; this writes
     * that order back as `priority` 0..n-1 so the value survives a restart and
     * stays meaningful when a single account is added or removed later. Ids the
     * page does not mention keep their relative order after the listed ones —
     * a stale page must not silently drop an account from the rotation.
     */
    setOrder(ids) {
      if (!Array.isArray(ids)) throw new Error('ids 必须是数组')
      const rows = accounts()
      const listed = ids.map(id => String(id ?? '')).filter(id => rows.some(row => row.id === id))
      const rest = rows.filter(row => !listed.includes(row.id)).map(row => row.id)
      const final = [...listed, ...rest]
      const rank = new Map(final.map((id, index) => [id, index]))
      store.writeRaw(rows.map(row => ({ ...row, priority: rank.get(row.id) ?? 0 })))
      return { ok: true }
    },

    add({ username, password, note }) {
      const name = String(username ?? '').trim()
      const secret = String(password ?? '')
      if (name === '' || secret === '') throw new Error('用户名和密码都要填')
      const rows = accounts()
      if (rows.length >= MAX_ACCOUNTS) throw new Error(`最多 ${MAX_ACCOUNTS} 个账号`)
      if (rows.some(row => row.username === name)) throw new Error('这个账号已经加过了')
      // A new account joins the back of the queue: it has no history, and putting
      // it first would hand the user's newest, least-tested account their next
      // expensive call.
      const row = { id: `ta-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, username: name, password: secret, enabled: true, note: String(note ?? '').trim(), addedAt: Date.now(), priority: rows.reduce((max, item) => Math.max(max, Number.isFinite(item.priority) ? item.priority : 0), -1) + 1 }
      store.writeRaw([...rows, row])
      return { id: row.id }
    },

    remove(id) {
      const rows = accounts()
      const next = rows.filter(row => row.id !== id)
      if (next.length === rows.length) throw new Error('没有这个账号')
      sessions.delete(String(id ?? ''))
      store.writeRaw(next)
      return { removed: true }
    },

    /** One click: every account, every claim the site offers. */
    async claimAll() {
      const results = []
      for (const row of activeAccounts()) {
        let cookie = await sessionFor(row)
        if (cookie === null) { results.push({ account: row.id, state: 'login_failed' }); continue }
        const items = []
        for (const item of DAILY_CLAIMS) {
          let answer = await runClaim(item, cookie, { fetchImpl })
          // One re-login per account at most: an expired session is worth
          // retrying once, a site fault is not worth hammering.
          if (answer.outcome === 'login_required') {
            sessions.delete(row.id)
            cookie = await sessionFor(row)
            if (cookie === null) { items.push({ ...answer, outcome: 'login_failed' }); break }
            answer = await runClaim(item, cookie, { fetchImpl })
          }
          items.push(answer)
        }
        // Only the daily sign-in is claimed. The site's other `claim` endpoints
        // are invite-threshold unlocks, not daily grants: they refuse every
        // day, and the models they gate are already visible as a difference
        // between what the accounts can serve.
        let me = null
        try {
          // Re-read through the lane's own cache so the claim and the card
          // agree on one number instead of two that can disagree.
          const fresh = await refresh(row, { force: true })
          me = { quota: fresh.quota, dailyQuota: fresh.dailyQuota, permanentQuota: fresh.permanentQuota, inviteCount: fresh.inviteCount, isVip: fresh.isVip, hasApiKey: fresh.apiKey !== '' }
        } catch { /* the claim list still stands */ }
        results.push({ account: row.id, state: 'ok', items, quota: me })
      }
      logger?.info?.(`our-free-model: toter claim-all covered ${results.length} account(s)`)
      return { results, at: Date.now() }
    },

    /**
     * The quota numbers only — the cheap read behind a status line.
     * No claim is attempted, so this is safe to poll.
     */
    async quota() {
      const out = []
      for (const row of accounts()) {
        const state = await refresh(row)
        out.push({
          account: row.id,
          state: state.state,
          quota: state.quota,
          dailyQuota: state.dailyQuota,
          permanentQuota: state.permanentQuota,
          inviteCount: state.inviteCount,
          isVip: state.isVip,
          modelCount: state.models.length,
          hasApiKey: state.apiKey !== '',
        })
      }
      return { accounts: out, at: Date.now() }
    },

    /**
     * The catalog rows this lane can serve, plus what each model costs whom.
     *
     * `byAccount` is what the card prints: a model an account cannot serve is
     * an invite threshold the user has not met, and saying so is the only way
     * the absence stops looking like a bug.
     */
    async models() {
      const states = await refreshAll()
      const rows = catalogOf(states)
      return {
        models: rows.map(row => ({
          id: row.id,
          name: row.name,
          modelId: row.modelId,
          vision: row.vision,
          reasoning: row.reasoning,
          // The catalog builder needs these: `resolveModel` hands
          // `context.contextWindow` to the kernel, which rejects anything that
          // is not a positive integer and then fails the whole model list for
          // the provider. Dropping them here is what made the picker report
          // "invalid context metadata" and hide this lane's models.
          contextWindow: row.contextWindow,
          maxOutput: row.maxOutput,
          wire: row.wire,
          accounts: row.accounts,
          byAccount: states.map(({ row: account, state }) => ({
            account: account.id,
            username: account.username,
            serves: state.state === 'ok' && state.models.some(model => model.id === row.modelId),
            quota: state.quota ?? 0,
          })),
        })),
        accounts: states.map(({ row: account, state }) => ({
          id: account.id, username: account.username, state: state.state,
          quota: state.quota ?? 0, models: (state.models ?? []).map(model => model.id),
        })),
      }
    },

    /**
     * Dial a turn, rotating accounts.
     *
     * The rotation is bounded by the candidate list and stops at the first
     * answer. It continues past an account only on a *payment* refusal — a
     * timeout or a 5xx is reported as-is, because spending another account's
     * quota on a broken network would turn one failed turn into several.
     */
    async stream({ modelId, body, onData, signal, sessionId } = {}) {
      const states = await refreshAll()
      const queue = candidatesFor(modelId, states)
      if (queue.length === 0) {
        const known = catalogOf(states).some(row => row.modelId === modelId)
        return {
          ok: false,
          code: known ? 'no_quota' : 'unknown_model',
          message: known
            ? '所有能服务该模型的账号额度都用完了'
            : `肖恩AI 不提供「${modelId}」（可能是邀请人数门槛未到）`,
        }
      }
      let last = null
      for (const [index, item] of queue.entries()) {
        const answer = await dialWith(item.state, modelId, body, { onData, signal })
        if (answer.ok === true) return { ok: true, account: item.row.id, tried: index + 1 }
        last = answer
        const spent = isAccountSpent(answer.status, answer.message)
        if (answer.status === 401 || answer.status === 403) sessions.delete(item.row.id)
        if (!spent) return { ok: false, code: 'upstream', account: item.row.id, status: answer.status, message: answer.message }
        logger?.warn?.(`our-free-model: 肖恩AI account ${index + 1}/${queue.length} refused ${modelId} (HTTP ${answer.status}); trying the next`)
      }
      return { ok: false, code: 'no_quota', message: last?.message ?? '所有账号额度都不足', status: last?.status ?? 0 }
    },

    /**
     * The call address and key, for the caller that must dial the models.
     *
     * Kept off the page: the settings payload is read by the browser on every
     * poll, and this returns a live credential.
     */
    async endpoint() {
      for (const row of accounts()) {
        const state = await refresh(row)
        if (state.state === 'ok' && state.apiKey !== '') {
          return { baseUrl: state.baseUrl, apiKey: state.apiKey, username: row.username }
        }
      }
      return null
    },
  }
}
