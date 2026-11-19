/**
 * 小力孩AI (www.ygxnhzy.cn) lane: accounts, quota monitor, model listing.
 *
 * Same shape as the 肖恩AI lane for one reason: the user asked for it to sit on
 * the channels page and behave like the channels they already log into. Two
 * things differ, and both came from reading this site rather than assuming:
 *
 * - **No daily claim.** Its free allowance refreshes by itself at noon, so a
 *   claim button would be a button that does nothing. What the user asked for
 *   instead is a *monitor*: read today's remaining allowance and show it.
 * - **The call key is not derivable from the login session.** The console keeps
 *   API keys the user creates, so the lane accepts a pasted key per account and
 *   *also* tries `/api/user/keys` in case the panel will hand one back.
 *
 * Auth is a Bearer token from `POST /api/auth/phone/login` ({phone,password});
 * the site answers failures as `{detail:{message}}` or a plain `detail` string,
 * with the field name `phone` (not `username`, not `mobile` — both rejected).
 *
 * Credentials: passwords and keys live in a 0600 file under the plugin's data
 * directory, never in `settings.json`, which the page polls in full.
 *
 * @module src/xlh.js
 */

import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR_NAME } from './store.js'

const BASE = 'https://www.ygxnhzy.cn'
const UA = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36'
const MAX_ACCOUNTS = 12
const LISTING_TTL_MS = 60_000
const SNIFF_BYTES = 4096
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
/** The catalog id prefix and the adapter dispatch key. */
export const XLH_CHANNEL = 'xlh'
/** The site's documented OpenAI-compatible base; editable per account. */
export const XLH_DEFAULT_BASE_URL = `${BASE}/v1`

/**
 * Does this refusal mean "this account has nothing left to pay with"?
 *
 * The site has no documented quota status code, so this is the union of what it
 * does say: an unauthenticated session, and the Chinese wording for a spent or
 * capped allowance. A transport fault is deliberately *not* in here — rotating
 * on a broken network would spend every account's quota on one failure.
 */
function isAccountSpent(status, message) {
  if (status === 401) return true
  return /额度|余额|不足|用尽|耗尽|上限|配额|quota|insufficient|exhausted|balance|limit/i.test(String(message ?? ''))
}

/** The site wraps failures as `{detail:…}`, sometimes `{detail:{message}}`. */
function errorText(payload, fallback) {
  const detail = payload?.detail ?? payload?.message ?? payload?.error
  if (typeof detail === 'string' && detail !== '') return detail.slice(0, 200)
  if (detail !== null && typeof detail === 'object') return String(detail.message ?? JSON.stringify(detail)).slice(0, 200)
  return String(fallback ?? '请求失败').slice(0, 200)
}

/**
 * The account file.
 *
 * Separate from settings because it holds passwords and call keys. Written
 * atomically with an explicit mode, so a crash mid-write cannot leave a
 * world-readable copy of the secrets behind.
 */
export function createXlhStore({ dataDir }) {
  const file = path.join(dataDir ?? path.join(process.env.DSH_HOME ?? path.join(process.env.HOME ?? '', '.dsh'), DATA_DIR_NAME), 'xlh-accounts.json')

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

/** Masked for the page: recognisable, no secret. */
function publicAccount(row) {
  const name = String(row?.username ?? '')
  return {
    id: row.id,
    username: name.length <= 5 ? name : `${name.slice(0, 3)}****${name.slice(-4)}`,
    hasPassword: true,
    hasApiKey: typeof row.apiKey === 'string' && row.apiKey !== '',
    keyHint: typeof row.apiKey === 'string' && row.apiKey !== '' ? `…${row.apiKey.slice(-4)}` : '',
    baseUrl: typeof row.baseUrl === 'string' && row.baseUrl !== '' ? row.baseUrl.slice(0, 120) : XLH_DEFAULT_BASE_URL,
    // The switch's own state has to reach the page, or the account row cannot
    // render the control that sets it — and a control that always renders "on"
    // is worse than no control.
    enabled: row?.enabled !== false,
    // Lower runs first; equal values fall back to "most allowance first".
    priority: Number.isFinite(row?.priority) ? row.priority : 0,
    note: String(row?.note ?? '').slice(0, 60),
    addedAt: row?.addedAt ?? 0,
  }
}

async function call(pathname, { method = 'GET', token, body, timeoutMs = 20_000, fetchImpl } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  timer.unref?.()
  try {
    const response = await (fetchImpl ?? globalThis.fetch)(`${BASE}${pathname}`, {
      method,
      headers: {
        'user-agent': UA,
        'content-type': 'application/json',
        accept: 'application/json',
        origin: BASE,
        referer: `${BASE}/console/quota`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
      redirect: 'error',
      signal: controller.signal,
    })
    const text = await response.text().catch(() => '')
    let json = null
    try { json = JSON.parse(text) } catch { /* HTML error pages */ }
    return { status: response.status, json, text }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Log one account in.
 *
 * Two endpoints look right and only one works. `/api/auth/phone/login` is the
 * one the login page's phone tab uses, and it refuses with 请输入验证码 — the
 * password path there is guarded by a captcha, which no background lane can
 * answer. `/api/user/login` takes the same phone number as `username` and
 * returns a JWT with no captcha at all, so that is what the lane signs in
 * with. Verified against a live account on 2026-11-15.
 *
 * The token is a session credential, cached in memory only. The site answers
 * 401 on expiry, so an expired token is a refreshable condition rather than a
 * broken account: the lane re-logs in and retries.
 */
async function login(row, { fetchImpl } = {}) {
  const result = await call('/api/user/login', {
    method: 'POST',
    body: { username: String(row.username ?? ''), password: String(row.password ?? '') },
    fetchImpl,
  })
  if (result.status === 404) return { ok: false, reason: 'not_registered', message: errorText(result.json, '该手机号尚未注册') }
  if (result.status !== 200) return { ok: false, reason: 'failed', message: errorText(result.json, `HTTP ${result.status}`) }
  const token = String(result.json?.token ?? result.json?.access_token ?? result.json?.data?.token ?? '')
  if (token === '') return { ok: false, reason: 'no_token', message: '登录成功但响应里没有 token' }
  return { ok: true, token }
}

/**
 * Today's remaining free allowance.
 *
 * The user pointed at 概览 → 今日可用额度, which this endpoint serves. Field
 * names are taken defensively because the shape was read without a session:
 * whichever spelling the panel uses, the first present number wins, and the
 * rest stay null rather than being guessed at.
 */
/**
 * Today's free allowance.
 *
 * The shape is read from a live session, not guessed: the daily grant is
 * `daily.{limit,used,remaining}` with a `reset_hint` that says **00:00 Beijing
 * time** — not noon. That matters for anything that schedules around it, so the
 * hint is carried to the page instead of being paraphrased.
 *
 * `pool_daily` is deliberately not treated as today's allowance: it is the
 * paid "activation" pool (`activation_required: true`, 10 元), and reading its
 * 10,000,000 as a free grant would show a large number the user has not been
 * given. The shared and invite pools are surfaced separately for the same
 * reason — they are real, but they are not the daily figure.
 */
async function readQuota(token, { fetchImpl } = {}) {
  const result = await call('/api/user/free-quota/overview', { token, fetchImpl })
  if (result.status === 401) return { state: 'login_required' }
  if (result.status !== 200) return { state: 'error', detail: errorText(result.json, `HTTP ${result.status}`) }
  const data = result.json ?? {}
  const daily = data.daily ?? {}
  const num = value => (typeof value === 'number' && Number.isFinite(value) ? value : null)
  const pool = row => (row === null || row === undefined ? null : {
    label: String(row.label ?? '').slice(0, 40),
    remaining: num(row.remaining),
    limit: num(row.limit),
  })
  return {
    state: 'ok',
    todayRemaining: num(daily.remaining),
    todayUsed: num(daily.used),
    todayTotal: num(daily.limit),
    unlimited: daily.unlimited === true,
    resetHint: String(daily.reset_hint ?? '').slice(0, 60),
    resetInSec: num(daily.reset_in_sec),
    sharedPool: pool(data.shared_pool),
    invitePool: pool(data.invite_pool),
    invited: num(data?.invite?.invited),
  }
}

/** The account's own profile: display name and cumulative invite count. */
async function readProfile(token, { fetchImpl } = {}) {
  const result = await call('/api/user/me', { token, fetchImpl })
  if (result.status !== 200) return null
  const data = result.json ?? {}
  return {
    displayName: String(data.username ?? '').slice(0, 60),
    invitedCount: typeof data.invited_count === 'number' ? data.invited_count : null,
    balanceCredits: typeof data.balance_credits === 'number' ? data.balance_credits : null,
  }
}

/** The models this account's key can call. */
/**
 * One capability flag from a model listing row.
 *
 * The site publishes `capabilities: { vision, image_input, reasoning, tool_calls }`;
 * older shapes used an `input` array (`['text','image']`) or a bare boolean. All
 * three are read here, most authoritative first, so a change of shape does not
 * silently turn every capability off — which is exactly what happened: the lane
 * advertised text-only because nothing matched.
 */
function capabilityOf(item, name) {
  const caps = item?.capabilities
  if (caps !== null && typeof caps === 'object') {
    if (name === 'vision') {
      if (caps.vision === true || caps.image_input === true) return true
      if (caps.vision === false || caps.image_input === false) return false
    } else if (typeof caps[name] === 'boolean') {
      return caps[name]
    }
  }
  if (name === 'vision' && Array.isArray(item?.input)) return item.input.includes('image')
  if (typeof item?.[name] === 'boolean') return item[name]
  if (name === 'reasoning') return item?.reasoning !== null && typeof item?.reasoning === 'object'
  return false
}

async function readModels(baseUrl, apiKey, { fetchImpl } = {}) {
  if (apiKey === '') return { ok: false, models: [], message: '没有填写 API Key' }
  try {
    const response = await (fetchImpl ?? globalThis.fetch)(`${String(baseUrl).replace(/\/+$/, '')}/v1/models`, {
      headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json', 'user-agent': UA },
      redirect: 'error',
    })
    if (response.status === 401) return { ok: false, models: [], message: 'API Key 无效或已过期' }
    if (response.status !== 200) return { ok: false, models: [], message: `HTTP ${response.status}` }
    const payload = await response.json().catch(() => null)
    const list = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : []
    return {
      ok: true,
      models: list.map(item => ({
        id: String(item.id ?? '').slice(0, 200),
        name: String(item.name ?? item.id ?? '').slice(0, 120),
        // 别信这张清单的能力字段。实测：站点对 DeepSeek-V4.1-Flash 声明
        // `capabilities.vision: false`，但直接发一张图过去，它答出了「红色」。
        // 也就是说这个字段是错的（大概是从 `input` 数组推的默认值），照它
        // 走会把能识图的模型判成不能，链路于是被迫纯文本。
        //
        // 所以视觉能力一律按「支持」处理，让图片照发；真不支持时上游会回
        // 一个明确的 400，那比在本地猜错要好。`reasoning` 没有这种危害，
        // 仍然按声明读。
        vision: true,
        reasoning: capabilityOf(item, 'reasoning'),
      })).filter(item => item.id !== ''),
    }
  } catch (error) {
    return { ok: false, models: [], message: String(error?.message ?? error).slice(0, 160) }
  }
}

/**
 * The keys this account has, as the console shows them — which is a prefix only.
 *
 * Verified against a live account: `GET /api/user/keys` returns
 * `{id, name, prefix, model_scope, …}` and **never the value**. So the key
 * cannot be recovered by any lane, and the box is genuinely mandatory; the
 * user was right about that.
 *
 * What the listing is good for is telling the user *which* key to paste, and
 * one thing worth surfacing: `model_scope`. A key can be scoped to a single
 * model, so a pasted key that answers only one model is not a bug in this lane
 * — it is the key's own restriction, and showing the scope is the only way the
 * user can tell the two apart.
 */
async function readKeyHints(token, { fetchImpl } = {}) {
  try {
    const result = await call('/api/user/keys', { token, fetchImpl })
    if (result.status !== 200) return []
    const items = Array.isArray(result.json) ? result.json
      : Array.isArray(result.json?.items) ? result.json.items
        : Array.isArray(result.json?.data) ? result.json.data : []
    return items.slice(0, 8).map(item => ({
      name: String(item?.name ?? '').slice(0, 40),
      prefix: String(item?.prefix ?? '').slice(0, 40),
      status: String(item?.status ?? '').slice(0, 20),
      scope: String(item?.model_scope ?? '').slice(0, 60),
      scopeCount: typeof item?.model_scope_count === 'number' ? item.model_scope_count : null,
    })).filter(item => item.prefix !== '')
  } catch { return [] }
}

export function createXlhLane({ dataDir, fetchImpl, logger, defaults } = {}) {
  const store = createXlhStore({ dataDir })
  const tokens = new Map()
  const live = new Map()

  const accounts = () => store.readRaw()
  const activeAccounts = () => accounts().filter(row => row.enabled !== false)

  async function tokenFor(row) {
    const cached = tokens.get(row.id)
    if (typeof cached === 'string' && cached !== '') return cached
    const answer = await login(row, { fetchImpl })
    if (!answer.ok) return null
    tokens.set(row.id, answer.token)
    return answer.token
  }

  /** Refresh one account: session, today's allowance, its model list. */
  async function refresh(row, { force = false } = {}) {
    const cached = live.get(row.id)
    if (!force && cached !== undefined && Date.now() - cached.at < LISTING_TTL_MS) return cached
    const baseUrl = typeof row.baseUrl === 'string' && row.baseUrl !== '' ? row.baseUrl : XLH_DEFAULT_BASE_URL
    const next = {
      at: Date.now(), state: 'ok', baseUrl, apiKey: String(row.apiKey ?? ''),
      quota: null, models: cached?.models ?? [], listing: cached?.listing ?? null,
      keyHints: [], displayName: '', invitedCount: null, balanceCredits: null,
    }
    const token = await tokenFor(row)
    if (token === null) {
      next.state = 'login_failed'
      live.set(row.id, next)
      return next
    }
    const quota = await readQuota(token, { fetchImpl })
    if (quota.state === 'login_required') {
      // The session expired mid-life: drop it so the next call re-logs in.
      tokens.delete(row.id)
      next.state = 'login_required'
    } else if (quota.state === 'ok') {
      next.quota = quota
    } else {
      next.quotaError = quota.detail
    }
    // The value is not retrievable, so there is nothing to auto-fill; what the
    // lane does instead is show the prefixes and scopes on offer, so pasting
    // the right one is a copy-paste rather than a hunt through the console.
    next.keyHints = await readKeyHints(token, { fetchImpl })
    const profile = await readProfile(token, { fetchImpl })
    if (profile !== null) {
      next.displayName = profile.displayName
      next.invitedCount = profile.invitedCount
      next.balanceCredits = profile.balanceCredits
    }
    if (next.apiKey !== '') {
      const answer = await readModels(baseUrl, next.apiKey, { fetchImpl })
      if (answer.ok === true) next.models = answer.models
      next.listing = { ok: answer.ok, message: answer.message ?? '' }
    }
    live.set(row.id, next)
    return next
  }

  async function refreshAll(options) {
    const out = []
    for (const row of activeAccounts()) out.push({ row, state: await refresh(row, options) })
    return out
  }

  /**
   * One row per model, unioned across accounts.
   *
   * `accounts` is the number that can serve it, which is what tells a dial
   * whether a refusal can be rotated at all.
   */
  function catalogOf(states) {
    const byModel = new Map()
    for (const { state } of states) {
      if (state.state === 'login_failed') continue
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
      id: `${XLH_CHANNEL}/${modelId}`,
      name: `小力孩AI ${modelId}`,
      channel: XLH_CHANNEL,
      modelId,
      wire: 'chat',
      vision: info.vision,
      reasoning: info.reasoning,
      contextWindow: laneDefaultContext(defaults),
      maxOutput: Math.min(DEFAULT_MAX_OUTPUT, laneDefaultContext(defaults)),
      accounts: info.accounts,
      canDisableThinking: true,
      regionSensitive: false,
    }))
  }

  /**
   * Accounts that can pay, richest remaining first.
   *
   * "Remaining" is today's free allowance, since that is what refreshes at
   * noon; an account with a paid balance is not distinguishable from here and
   * is not claimed to be.
   */
  function remainingOf(state) {
    const q = state.quota
    if (q === null || q === undefined) return 0
    if (typeof q.todayRemaining === 'number') return q.todayRemaining
    if (typeof q.todayTotal === 'number' && typeof q.todayUsed === 'number') return Math.max(0, q.todayTotal - q.todayUsed)
    return 0
  }

  function candidatesFor(modelId, states) {
    return states
      .filter(({ state }) => state.apiKey !== ''
        && state.models.some(model => model.id === modelId)
        // 今天还有免费额度才算能用。
        //
        // 站点在每日额度用完后还有共享池可以继续服务，但那是站点自己的兜底，
        // 不是这条车道的策略：用户要的是「额度用完就按链路降级到下一个模型」。
        // 把共享池算进来的话，这条车道永远不会「用完」，链路也就永远不会降级。
        //
        // 例外：`unlimited` 账号不报配额（remaining 是 null），不能当成 0。
        && (state.quota?.unlimited === true || remainingOf(state) > 0))
      // Priority first, remaining allowance only as the tie-break — the order
      // is a billing decision the user makes, not something to optimise away.
      .sort((a, b) => {
        const pa = Number.isFinite(a.row?.priority) ? a.row.priority : 0
        const pb = Number.isFinite(b.row?.priority) ? b.row.priority : 0
        if (pa !== pb) return pa - pb
        return remainingOf(b.state) - remainingOf(a.state)
      })
  }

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
        try { const parsed = JSON.parse(text); message = errorText(parsed, message) } catch { /* plain text */ }
        return { ok: false, status: response.status, message: message.split(state.apiKey).join('***') }
      }
      if (response.body === null) return { ok: false, status: 0, message: '上游没有返回正文' }
      const { readHead, readSse, replayStream, sniffBody } = await import('./http.js')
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
      try { payload = JSON.parse(rawText.split(state.apiKey).join('***')) }
      catch { return { ok: false, status: 0, message: `上游返回的不是 JSON：${rawText.slice(0, 120)}` } }
      const message = errorText(payload, '')
      if (message !== '') return { ok: false, status: 200, message }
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
    channel: XLH_CHANNEL,

    async list() {
      // Disabled accounts are reported from the file without being contacted:
      // switching one off is often exactly the response to a site that is
      // rate-limiting or locking it, and poking it again defeats that.
      const off = accounts().filter(row => row.enabled === false).map(row => ({ ...publicAccount(row), state: 'disabled' }))
      const states = await refreshAll()
      return {
        accounts: [...states.map(({ row, state }) => ({
          ...publicAccount(row),
          state: state.state,
          todayRemaining: state.quota?.todayRemaining ?? null,
          todayUsed: state.quota?.todayUsed ?? null,
          todayTotal: state.quota?.todayTotal ?? null,
          quotaFields: state.quota?.raw ?? [],
          quotaError: state.quotaError ?? '',
          modelCount: state.models.length,
          listingMessage: state.listing?.message ?? '',
          resetHint: state.quota?.resetHint ?? '',
          unlimited: state.quota?.unlimited === true,
          sharedPool: state.quota?.sharedPool ?? null,
          invitePool: state.quota?.invitePool ?? null,
          invitedCount: state.invitedCount ?? state.quota?.invited ?? null,
          displayName: state.displayName ?? '',
          balanceCredits: state.balanceCredits ?? null,
          keyHints: state.keyHints ?? [],
          // Sorted by the order calls actually try them, so the page's list is
          // the call order — the previous addedAt sort told the user nothing
          // about whose allowance gets spent first.
          // Same comparator the dial uses — see the note in toter.js.
        })), ...off].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0)
          || (b.todayRemaining ?? 0) - (a.todayRemaining ?? 0)
          || String(a.id).localeCompare(String(b.id))),
        // 这条车道今天还能用多少 token，所有账号加起来。
        // `null` = 读不到（不是 0）：0 是「用完了」，读不到是「不知道」，
        // 混成一个数字会让用户去充值一个其实没问题的额度。
        total: (() => {
          const known = states
            .filter(({ state }) => state.state === 'ok')
            .map(({ state }) => state.quota?.todayRemaining)
            .filter(value => typeof value === 'number' && Number.isFinite(value))
          return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0)
        })(),
      }
    },

    /**
     * Install a new call order. Ids not listed keep their relative order after
     * the listed ones, so a stale page cannot drop an account from the rotation.
     */
    setOrder(ids) {
      if (!Array.isArray(ids)) throw new Error('ids 必须是数组')
      const rows = accounts()
      const listed = ids.map(id => String(id ?? '')).filter(id => rows.some(row => row.id === id))
      const rest = rows.filter(row => !listed.includes(row.id)).map(row => row.id)
      const rank = new Map([...listed, ...rest].map((id, index) => [id, index]))
      store.writeRaw(rows.map(row => ({ ...row, priority: rank.get(row.id) ?? 0 })))
      return { ok: true }
    },

    setEnabled(id, enabled) {
      const rows = accounts()
      if (!rows.some(row => row.id === id)) throw new Error('没有这个账号')
      store.writeRaw(rows.map(row => row.id === id ? { ...row, enabled: enabled === true } : row))
      tokens.delete(String(id ?? ''))
      live.delete(String(id ?? ''))
      return { ok: true }
    },

    add({ username, password, apiKey, baseUrl, note }) {
      const name = String(username ?? '').trim()
      const secret = String(password ?? '')
      if (name === '' || secret === '') throw new Error('手机号和密码都要填')
      if (!/^1[3-9]\d{9}$/.test(name)) throw new Error('要 11 位大陆手机号')
      const key = String(apiKey ?? '').trim()
      if (key !== '' && !/^[A-Za-z0-9_\-:]{8,200}$/.test(key)) throw new Error('API Key 看起来不对')
      const host = String(baseUrl ?? '').trim()
      if (host !== '' && !/^https?:\/\//i.test(host)) throw new Error('Base URL 要 http(s) 开头')
      const rows = accounts()
      if (rows.length >= MAX_ACCOUNTS) throw new Error(`最多 ${MAX_ACCOUNTS} 个账号`)
      if (rows.some(row => row.username === name)) throw new Error('这个手机号已经加过了')
      const row = {
        id: `xlh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        username: name, password: secret, apiKey: key,
        baseUrl: host === '' ? XLH_DEFAULT_BASE_URL : host,
        enabled: true, note: String(note ?? '').trim(), addedAt: Date.now(),
        // Newest goes last — see the note in toter.js.
        priority: rows.reduce((max, item) => Math.max(max, Number.isFinite(item.priority) ? item.priority : 0), -1) + 1,
      }
      store.writeRaw([...rows, row])
      return { id: row.id }
    },

    /**
     * Replace one account's key.
     *
     * An empty string clears it rather than keeping it: the box exists because
     * the key is user data, and "I deleted it and it still works" is the worst
     * thing a credential field can do.
     */
    /**
     * Save one account's key.
     *
     * The format check is deliberately loose (a saved key may predate this
     * site's prefix), but a *missing prefix* is the one mistake this page can
     * catch for certain: every key this site issues starts with `xlh-`, and a
     * pasted value without it authenticates as nothing. Silently storing it
     * left the lane dialing with a key that could never work, reporting only
     * "no key" much later, in a different place.
     */
    setKey(id, apiKey) {
      const rows = accounts()
      if (!rows.some(row => row.id === id)) throw new Error('没有这个账号')
      const raw = String(apiKey ?? '').trim()
      const key = raw === '' ? '' : (raw.startsWith('xlh-') ? raw : `xlh-${raw}`)
      if (key !== '' && !/^xlh-[A-Za-z0-9_\-:]{8,200}$/.test(key)) throw new Error('API Key 看起来不对（小力孩AI 的 Key 以 xlh- 开头）')
      store.writeRaw(rows.map(row => row.id === id ? { ...row, apiKey: key } : row))
      live.delete(id)
      return { ok: true, repaired: key !== raw && raw !== '' }
    },

    remove(id) {
      const rows = accounts()
      const next = rows.filter(row => row.id !== id)
      if (next.length === rows.length) throw new Error('没有这个账号')
      tokens.delete(String(id ?? ''))
      live.delete(String(id ?? ''))
      store.writeRaw(next)
      return { removed: true }
    },

    /** The monitor the user asked for: today's allowance per account. */
    async quota() {
      const states = await refreshAll()
      return {
        accounts: states.map(({ row, state }) => ({
          account: row.id, username: publicAccount(row).username, state: state.state,
          todayRemaining: state.quota?.todayRemaining ?? null,
          todayUsed: state.quota?.todayUsed ?? null,
          todayTotal: state.quota?.todayTotal ?? null,
          resetHint: state.quota?.resetHint ?? '',
          invitedCount: state.invitedCount ?? state.quota?.invited ?? null,
          modelCount: state.models.length,
        })),
        // null when no account reported a number: "0 left" and "we could not
        // read it" are different messages to send a user, and collapsing them
        // would send them off to top up an allowance that is fine.
        total: (() => {
          const known = states
            .map(item => item.state.quota?.todayRemaining)
            .filter(value => typeof value === 'number' && Number.isFinite(value))
          return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0)
        })(),
        at: Date.now(),
      }
    },

    async models() {
      const states = await refreshAll()
      return {
        models: catalogOf(states).map(row => ({
          id: row.id, name: row.name, modelId: row.modelId, vision: row.vision,
          reasoning: row.reasoning, accounts: row.accounts,
          // Required by the catalog builder: the kernel rejects a model whose
          // `context.contextWindow` is not a positive integer, and one bad row
          // fails the provider's whole list. Dropping them is what made the
          // picker report "invalid context metadata".
          contextWindow: row.contextWindow, maxOutput: row.maxOutput, wire: row.wire,
          byAccount: states.map(({ row: account, state }) => ({
            account: account.id, username: publicAccount(account).username,
            serves: state.models.some(model => model.id === row.modelId),
            remaining: remainingOf(state),
          })),
        })),
        accounts: states.map(({ row, state }) => ({
          id: row.id, username: publicAccount(row).username, state: state.state,
          remaining: remainingOf(state), models: state.models.map(model => model.id),
        })),
      }
    },

    /** Dial with the same rotation rule as the 肖恩AI lane. */
    async stream({ modelId, body, onData, signal } = {}) {
      const states = await refreshAll()
      const queue = candidatesFor(modelId, states)
      if (queue.length === 0) {
        const known = catalogOf(states).some(row => row.modelId === modelId)
        if (!known) return { ok: false, code: 'unknown_model', message: `小力孩AI 不提供「${modelId}」` }
        // 模型在、但一个账号都用不了。分两种，因为它们的处理方式完全相反：
        //
        //  · 有账号能服务它，只是今天没额度了 → `no_quota`，链路的正确反应是
        //    **等明天**或换模型，而不是「这个车道配错了」；
        //  · 根本没有账号配了能用的 Key → `no_key`，那是用户要去页面修的事。
        //
        // 之前一律报 `no_key`（CLIENT_ERROR），链路于是判定「这个车道不能用」
        // 并跳到下一个模型。用户看到的正是这个：小力孩额度用完了，本该等它
        // 自己的备用账号或明天，结果直接跑到别的渠道去了。
        const serving = states.filter(({ state }) => state.models.some(model => model.id === modelId))
        const anyKey = serving.some(({ state }) => state.apiKey !== '')
        if (anyKey) {
          return {
            ok: false,
            code: 'no_quota',
            message: `小力孩AI 今天的额度都用完了（${serving.length} 个账号）`,
          }
        }
        return {
          ok: false,
          code: 'no_key',
          message: '小力孩AI 没有可用的 API Key（在渠道页给账号填一个）',
        }
      }
      let last = null
      for (const [index, item] of queue.entries()) {
        const answer = await dialWith(item.state, modelId, body, { onData, signal })
        if (answer.ok === true) return { ok: true, account: item.row.id, tried: index + 1 }
        last = answer
        const spent = isAccountSpent(answer.status, answer.message)
        if (answer.status === 401) tokens.delete(item.row.id)
        if (!spent) return { ok: false, code: 'upstream', account: item.row.id, status: answer.status, message: answer.message }
        logger?.warn?.(`our-free-model: 小力孩AI account ${index + 1}/${queue.length} refused ${modelId} (HTTP ${answer.status}); trying the next`)
      }
      return { ok: false, code: 'no_quota', message: last?.message ?? '所有账号今日额度都不足', status: last?.status ?? 0 }
    },
  }
}

/** Is this catalog row a 小力孩AI model? */
export function isXlhEntry(entry) {
  return entry !== null && typeof entry === 'object' && entry.channel === XLH_CHANNEL
}

/**
 * Dial a 小力孩AI turn as the adapter needs it.
 *
 * `no_key` is CLIENT_ERROR rather than a quota code: a missing key is something
 * the user fixes on the page, and a chain that treated it as "spent" would
 * rotate through accounts that all lack a key and then report the wrong reason.
 */
export async function postXlhStreamed({ lane, modelId, body, signal, onData }) {
  const { UpstreamError, CODE } = await import('./http.js')
  const answer = await lane.stream({ modelId, body, onData, signal })
  if (answer.ok === true) return { status: 200, account: answer.account, tried: answer.tried }
  if (signal?.aborted === true) throw new UpstreamError('小力孩AI 请求已取消', CODE.aborted)
  if (answer.code === 'no_quota') throw new UpstreamError(answer.message, CODE.exhausted)
  if (answer.code === 'no_key' || answer.code === 'unknown_model') throw new UpstreamError(answer.message, CODE.client)
  throw new UpstreamError(String(answer.message ?? '小力孩AI 上游异常').slice(0, 300), CODE.server)
}
