/**
 * OpenAI-compatible forward listener.
 *
 * Other local harnesses speak OpenAI at a base URL; this turns one of those
 * requests into a harness-shaped call and streams the answer back in the spelling
 * the caller expects. It exists so the same免密 lane that powers the picker can
 * also serve a `baseURL` in someone else's config.
 *
 * The harness's own web server is deliberately not reused: its port belongs to
 * the application, while this port belongs to the user and has to be settable
 * independently. Authentication is ours to enforce too — the listener is a
 * network-facing door with no session behind it, so every request must present a
 * issued key, compared in constant time.
 *
 * Two wire-hygiene rules keep the answer executable for the caller, both from
 * issue #20's "forwarded clients cannot call tools":
 *
 * - `tool_calls[].index` is renumbered from 0. Upstream block indices are
 *   shared with reasoning/text blocks, so the first tool call of a thinking
 *   turn usually arrived as index 2+, and every client that accumulates
 *   `tool_calls` by index (the common OpenAI shape) got a sparse array with
 *   holes and merged or dropped arguments.
 * - Tool calls aimed at the fingerprint decoys are suppressed. The free tier's
 *   gate makes the plugin declare `read` and `shell` (v2) even when the caller
 *   has no such tools, and a model that dialed one of those placeholders handed
 *   the client a tool it never registered — the call came back as an error the
 *   caller could do nothing about.
 *
 * @module src/forward.js
 */

import http from 'node:http'
import net from 'node:net'
import dns from 'node:dns'
import crypto from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { baseModelId, FINGERPRINT_TOOLS } from './upstream.js'
import { anthropicFrames, anthropicMessage, countTokens, foldAnthropicOutcome, fromAnthropicRequest } from './anthropic.js'
import { toMessagesResponse, tryOptimizations } from './local-optimize.js'
import { carryFailure, forwardFailure } from './failure.js'
import { deferStreamResponse } from './deferred-response.js'
import { geminiEndpoint, geminiError, geminiRoute } from './gemini.js'
// 设备 Key 的查找放在 store.js：设置里存着设备清单，匹配逻辑属于存储层，
// 这里只负责从请求里取出凭据并交给它。
//
// 为什么用命名空间导入而不是 `import { matchDevice }`：具名导入在 ESM 链接
// 阶段就要校验导出名，store.js 还没实现 `matchDevice` 时整个模块连加载都失败，
// 监听器连起都起不来。命名空间导入把缺失退化成运行期的 undefined，
// 于是 store.js 补齐之前插件照常工作，补齐之后无需再动这个文件。
import * as store from './store.js'

const MAX_BODY_BYTES = 8 * 1024 * 1024
/**
 * 调用者设备标记头。局域网中继是唯一的跨机器入口，只有它会替调用者
 * 断言这两项，并总是在转发前改写，调用者自己伪造的会被覆盖掉。
 */
const RELAY_PEER_HEADER = 'x-ofm-relay-peer'
const RELAY_DEVICE_HEADER = 'x-ofm-relay-device'
/**
 * 中继上用来出示「我是哪台设备」的凭据头。中继的门 key 与设备 key 分属两个
 * 概念，不能让同一把钥匙兼任；这一头只在局域网门内有效，转发前会被删掉，
 * 本机端口永远看不到设备 key 本身。
 */
const DEVICE_KEY_HEADER = 'x-ofm-device-key'
/**
 * 设备显示名。中继核对出设备后连带名字一起传，本机端口就不必再去猜
 * store.js 里设备清单的形状——名称只是给人看的标签，id 才是身份。
 *
 * 值要 URL 编码：设备名常常是中文，而 HTTP 头只允许可见 ASCII，直接把
 * 原文塞进去会让中继在建请求时抛 ERR_INVALID_CHAR，整条请求都发不出去。
 */
const RELAY_DEVICE_NAME_HEADER = 'x-ofm-relay-device-name'
const REQUEST_ID_HEADER = 'x-ofm-request-id'
const COMPLETION_PATHS = new Set(['/v1/chat/completions', '/chat/completions', '/v1/responses', '/responses'])
const NO_TRACE = { step() {}, setOutcome() {} }

/** Fixed-size diagnostics: never serialize caller headers, bodies or errors. */
function traceRequest(req, res, hop, onTrace) {
  let path
  try {
    path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/\/+$/, '') || '/'
  } catch {
    return NO_TRACE
  }
  if (req.method !== 'POST' || !COMPLETION_PATHS.has(path)) {
    return NO_TRACE
  }
  const started = performance.now()
  const requestId = crypto.randomBytes(16).toString('hex')
  const parent = req.headers[REQUEST_ID_HEADER]
  const parentId = hop === 'forward' && req.headers['x-ofm-relay-hop'] === '1'
    && typeof parent === 'string' && /^[a-f0-9]{32}$/.test(parent) ? parent : undefined
  let ended = false
  let outcome = hop === 'relay' ? 'relayed' : 'completed'
  const step = (stage, fields = {}) => {
    if (ended) return
    try {
      onTrace({
        requestId, ...(parentId === undefined ? {} : { parentId }),
        hop, path, stage, at: Date.now(),
        elapsedMs: Math.round((performance.now() - started) * 1000) / 1000,
        ...fields,
      })
    } catch { /* Diagnostics must not interrupt the request. */ }
  }
  const end = stage => {
    if (ended) return
    step(stage, {
      status: res.headersSent ? res.statusCode : null,
      outcome: stage === 'aborted' ? 'aborted' : res.statusCode >= 400 ? 'failed' : outcome,
    })
    ended = true
    req.off('aborted', onAbort)
    res.off('finish', onFinish)
    res.off('close', onClose)
  }
  const onAbort = () => end('aborted')
  const onFinish = () => end('finished')
  const onClose = () => end(res.writableFinished ? 'finished' : 'aborted')
  req.once('aborted', onAbort)
  res.once('finish', onFinish)
  res.once('close', onClose)
  res.setHeader(REQUEST_ID_HEADER, requestId)
  step('received')
  return { requestId, step, setOutcome: value => { outcome = value } }
}

/** 定长 32 位 key 的字符集：小写字母加数字，避免大小写和易混字符带来的手抄错误。 */
const KEY_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const KEY_BODY_LENGTH = 32

/**
 * 签发一把设备 key，形如 `ofm-` + 32 位随机串。
 *
 * 为什么不用 randomUUID：UUID 的连字符和版本位让长度不固定、字符集更杂，
 * 而设备 key 要能被人们从屏幕上抄到另一台设备里，短、纯字母数字、定长更稳。
 * 为什么用拒绝采样：直接对 256 取模会让前 8 个字符概率偏高，32 位熵里
 * 每一位的偏差都会缩小爆破空间，这里对超出字母表边界的字节重抽。
 */
export function generateKey() {
  const out = new Array(KEY_BODY_LENGTH)
  let filled = 0
  const limit = 256 - (256 % KEY_ALPHABET.length)
  while (filled < KEY_BODY_LENGTH) {
    for (const byte of crypto.randomBytes(KEY_BODY_LENGTH)) {
      if (byte >= limit) continue
      out[filled] = KEY_ALPHABET[byte % KEY_ALPHABET.length]
      filled += 1
      if (filled === KEY_BODY_LENGTH) break
    }
  }
  return `ofm-${out.join('')}`
}

/**
 * 恒定时间比较调用者出示的 key 和已签发的 key。
 *
 * 为什么不直接 timingSafeEqual：它在长度不等时会抛异常，而长度不等恰好是最
 * 常见的失败（空头、被截断、别人的 key），异常路径的耗时会把「长度对不对」
 * 泄露成计时侧信道。这里先各自 sha256 成 32 字节定长摘要再做定长比较，
 * 于是长度差异不会变成耗时差异，也不需要捕获异常。
 */
export function keyMatches(presented, stored) {
  if (typeof presented !== 'string' || typeof stored !== 'string') return false
  const a = crypto.createHash('sha256').update(presented).digest()
  const b = crypto.createHash('sha256').update(stored).digest()
  return crypto.timingSafeEqual(a, b)
}

/**
 * 从请求里取出调用者出示的 key。
 *
 * 为什么两种头都要认：OpenAI 系客户端走 `authorization: Bearer`，
 * 而不少本机工具只肯发 `x-ofm-key`。两种都没有就返回空串——空串永远
 * 匹配不上已签发的 key（格式是 `ofm-` + 32 位），所以「没带 key」自然走入
 * 拒绝分支，调用方不必再判一次 null。
 */
export function bearerOf(req) {
  const raw = req?.headers?.authorization
  const header = typeof raw === 'string' ? raw : ''
  const match = /^bearer\s+(\S+)\s*$/i.exec(header)
  if (match !== null) return match[1]
  const key = req?.headers?.['x-ofm-key']
  return typeof key === 'string' ? key.trim() : ''
}

/**
 * 把连接地址归一成给人看的设备地址。
 *
 * 为什么需要：双栈 socket 上 IPv4 映射地址会带 `::ffff:` 前缀，同一个设备
 * 在同一份清单里会变成两个字符串，去重和比对都失效。空地址（连接已断、
 * 内存里的假 socket）返回空串而不是 'undefined' 一类的脏值。
 */
export function peerLabel(address) {
  if (typeof address !== 'string') return ''
  const trimmed = address.trim()
  if (trimmed === '') return ''
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(trimmed)
  return mapped === null ? trimmed : mapped[1]
}

/**
 * 把一次请求交给 store.js 的设备清单，换回它认得的设备。
 *
 * 为什么做成导出的薄封装：Key 的取出与比较规则属于这个模块，设备清单属于
 * store.js，两边都不该重复实现对方的那一半。返回值按 store.js 的约定是
 * `{id, name}` 或 undefined；找不到、或 store.js 还没实现 `matchDevice`
 * （队友在补）时都返回 undefined，调用方据此当作匿名调用者。
 *
 * `presented` 用来覆盖从请求里取的凭据：中继的门 key 和自己的设备 key 是两把
 * 不同的钥匙，核对设备时要用后者，而不是把门 key 拿去当设备 key 比对。
 */
export function matchDeviceKey(req, settings, presented = bearerOf(req)) {
  // 每次调用都现取，这样 store.js 后来补上实现立即生效，不必重启监听器。
  const matchDevice = store.matchDevice
  if (typeof matchDevice !== 'function') return undefined
  try {
    return matchDevice(settings, presented, keyMatches)
  } catch {
    // 设备匹配是记账用的，匹配实现出问题不该让整条请求失败。
    return undefined
  }
}

/** 中继上单独出示的设备 key；没带就是空串，匹配必然落空。 */
function deviceKeyOf(req) {
  const key = req?.headers?.[DEVICE_KEY_HEADER]
  return typeof key === 'string' ? key.trim() : ''
}

/** 统一取出设备 id / 名称，兼容 store.js 返回的几种拼写。只接受有效 id。 */
function deviceOf(matched) {
  const id = matched?.id ?? matched?.deviceId
  if (typeof id !== 'string' || id.trim() === '') return undefined
  const name = matched?.name ?? matched?.deviceName
  return {
    deviceId: id.trim(),
    deviceName: typeof name === 'string' ? name.trim() : '',
  }
}

/**
 * 这个请求是不是直连本机端口进来的。
 *
 * 中继总会改写这两个头（没有设备时置空串，但头一定在），所以「两个头都不在」
 * 才是本机或同机工具的亲笔请求；此时它们的设备 key 才由本机的清单直接核对。
 */
function directCallerOnly(req) {
  return req.headers[RELAY_PEER_HEADER] === undefined
    && req.headers[RELAY_DEVICE_HEADER] === undefined
    && req.headers[RELAY_DEVICE_NAME_HEADER] === undefined
}

/**
 * 解出这次请求的调用者设备，并把「调用者地址」一并记下。
 *
 * 两条路各用不同的凭据：直连本机的请求出示设备 key 本身，由本机清单核对；
 * 中继转来的请求凭据已经换成本机 key，设备 id 由中继在门内核对后写在头里，
 * 这里只补出名称。中继是本机唯一信任这两个头的来源——局域网门会覆盖它们，
 * 而本机端口绑定回环，外部改不到。
 */
function callerDevice(req, settings) {
  if (directCallerOnly(req)) return deviceOf(matchDeviceKey(req, settings))
  const id = req.headers[RELAY_DEVICE_HEADER]
  if (typeof id !== 'string' || id.trim() === '') return undefined
  // 中继已经核对过设备 key，并连带名字写在头里（URL 编码，见该头常量）。
  // 没有名字也照样记下 id：名字是给人看的，id 才是这台设备的身份。
  return { deviceId: id.trim(), deviceName: decodeHeaderText(req.headers[RELAY_DEVICE_NAME_HEADER]) }
}

/** 还原 URL 编码的头文字；坏编码按原文放行，标签不该让请求失败。 */
function decodeHeaderText(value) {
  if (typeof value !== 'string' || value.trim() === '') return ''
  try { return decodeURIComponent(value).trim() } catch { return value.trim() }
}

/** An error carrying the HTTP status the caller should see (400s, not 500s). */
function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode })
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw httpError(413, 'request body too large')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw httpError(400, 'request body is not valid JSON')
  }
  // Every endpoint below reads fields off the body (`model`, `messages`, ...).
  // A parsed `null`, array or scalar would turn that read into a TypeError and
  // answer 500 with an internal message; it is caller input, so it is a 400.
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw httpError(400, 'request body must be a JSON object')
  }
  return value
}

function json(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, { ...corsHeaders(), 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' })
  res.end(body)
}

function openAiError(res, status, type, message, code = null) {
  json(res, status, { error: { message, type, param: null, code } })
}

/** Send classified early failures before committing an SSE success status. */
function failureReply(res, outcome, anthropic = false, force = false) {
  const failure = forwardFailure(outcome, anthropic)
  if (res.headersSent || (!force && !failure.classified)) return false
  if (['EAC_UPSTREAM_FAILED', 'NO_PROGRESS'].includes(failure.error.code) || (failure.status >= 400 && failure.status < 500 && failure.error.type !== 'rate_limit_error')) res.setHeader('x-should-retry', 'false')
  if (failure.retryAfterMs !== undefined) res.setHeader('retry-after', String(Math.ceil(failure.retryAfterMs / 1000)))
  json(res, failure.status, anthropic ? { type: 'error', error: failure.error } : { error: { ...failure.error, param: null } })
  return true
}

/**
 * Resolve the bind address for the listener.
 *
 * A hostname — `localhost` above all — must be resolved and *every* answer must
 * be a loopback address before `listen` sees anything: `localhost` is otherwise
 * matched as a string here and resolved as a name by the OS, and a hosts file
 * or enterprise DNS that points it at a routable interface would hand the
 *免密 lane's quota to the whole subnet while the check kept passing (issue #19).
 * The listener binds a resolved IP, never the original spelling.
 *
 * @returns {Promise<string>} the address to pass to `server.listen`
 */
export async function resolveLoopbackBind(host) {
  const value = String(host ?? '').trim() || '127.0.0.1'
  const literal = value.replace(/^\[|\]$/g, '')
  if (net.isIP(literal)) {
    if (!isLoopbackIp(literal)) throw new Error(`the forward listener binds a loopback address only (got ${value})`)
    return literal
  }
  let addresses
  try {
    addresses = await dns.promises.lookup(literal, { all: true, verbatim: true })
  } catch (error) {
    throw new Error(`could not resolve the forward bind host "${value}" (${error?.message ?? error})`)
  }
  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new Error(`the forward bind host "${value}" resolved to no address`)
  }
  const routable = addresses.find(address => !isLoopbackIp(address.address))
  if (routable !== undefined) {
    throw new Error(`the forward listener binds a loopback address only — "${value}" resolves to ${routable.address}`)
  }
  return addresses[0].address
}

function isLoopbackIp(ip) {
  return ip === '::1' || ip.startsWith('127.')
}

/**
 * Read a failed `listen` into something a settings page can show.
 *
 * `EACCES` is the interesting one. On Windows a port already owned by a
 * wildcard (`0.0.0.0`) listener does not answer `EADDRINUSE` on a loopback
 * bind — it answers `EACCES`, which reads like a permission problem and sends
 * the reader looking at the wrong thing. The usual owner is a
 * `netsh interface portproxy` rule (served by IP Helper) or a Hyper-V/WinNAT
 * reservation, both of which outlive the process that needed them.
 *
 * @returns {{kind: 'held'|'in-use'|'unavailable'|'unknown', code: string, retryable: boolean, hint: string}}
 */
export function classifyBindError(error) {
  const code = String(error?.code ?? '')
  if (code === 'EACCES' || code === 'EPERM') {
    return {
      kind: 'held',
      code,
      retryable: true,
      hint: 'another process already owns this port; on Windows a listener on 0.0.0.0 — a "netsh interface portproxy" rule served by IP Helper, for one — makes the loopback bind fail with EACCES instead of EADDRINUSE',
    }
  }
  if (code === 'EADDRINUSE') {
    return { kind: 'in-use', code, retryable: true, hint: 'another process already owns this port' }
  }
  if (code === 'EADDRNOTAVAIL') {
    return { kind: 'unavailable', code, retryable: false, hint: 'the resolved loopback address is not on this machine' }
  }
  return { kind: 'unknown', code, retryable: false, hint: '' }
}

/** Shape one bind failure for the settings payload. */
function bindFailure(error) {
  const verdict = classifyBindError(error)
  return { code: verdict.code, kind: verdict.kind, message: String(error?.message ?? error), hint: verdict.hint }
}

function listenOnce(server, port, address) {
  return new Promise((resolve, reject) => {
    const onError = error => {
      server.off('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve(server.address()?.port ?? 0)
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, address)
  })
}

const delay = ms => new Promise(resolve => { setTimeout(resolve, ms) })

const BIND_ATTEMPTS = 4
const BIND_BACKOFF_MS = 150
const BIND_SCAN = 10

/**
 * Bind the listener, tolerating a port that is *temporarily* or *permanently*
 * someone else's.
 *
 * Two failure shapes matter and they need different answers. A listener that is
 * closing, or a portproxy rule that was just removed, frees the port within a
 * few hundred milliseconds — so the same port is worth a few retries before the
 * listener is declared dead. A port that is genuinely taken never frees, and the
 * old behaviour (one `listen`, one rejected promise) left the forward listener
 * down until the user guessed a different port or restarted the host. Walking to
 * the next free port keeps the feature usable; the caller publishes the real
 * port, so nothing is silent about it.
 *
 * @returns {Promise<{port: number, requested: number, fellBack: boolean, bindError: object|null}>}
 */
export async function bindForwardPort(server, { address, port, attempts = BIND_ATTEMPTS, backoffMs = BIND_BACKOFF_MS, scan = BIND_SCAN, log = () => {} } = {}) {
  const requested = Number.isFinite(Number(port)) && Number(port) > 0 ? Math.trunc(Number(port)) : 0
  if (requested === 0) {
    // An ephemeral port was asked for; the OS picks and there is nothing to fall back to.
    return { port: await listenOnce(server, 0, address), requested: 0, fellBack: false, bindError: null }
  }
  let last = null
  for (let attempt = 0; attempt < Math.max(1, attempts); attempt += 1) {
    try {
      return { port: await listenOnce(server, requested, address), requested, fellBack: false, bindError: null }
    } catch (error) {
      last = error
      const verdict = classifyBindError(error)
      if (!verdict.retryable) throw error
      log(`port ${requested} is not available yet (${verdict.code}); retrying`)
      if (attempt < attempts - 1) await delay(backoffMs * 2 ** attempt)
    }
  }
  for (let offset = 1; offset <= Math.max(0, scan) && requested + offset <= 65535; offset += 1) {
    try {
      return { port: await listenOnce(server, requested + offset, address), requested, fellBack: true, bindError: last }
    } catch (error) {
      last = error
      if (!classifyBindError(error).retryable) throw error
    }
  }
  // Every nearby port is taken too; an ephemeral port still beats no listener.
  return { port: await listenOnce(server, 0, address), requested, fellBack: true, bindError: last }
}

/**
 * Start the listener.
 *
 * @param {object} options
 * @param {() => {host: string, port: number, enabled: boolean, key: string}} options.config
 * @param {(request: object, onChunk: (chunk: object) => void) => Promise<object>} options.complete -
 *   runs one completion through the adapter and reports chunks as they arrive
 * @param {() => Array<{id: string, created: number, owned_by: string}>} options.modelRows
 * @param {(message: string) => void} [options.log]
 * @param {(event: object) => void} [options.onTrace] - bounded request diagnostics, separate from warnings
 * @param {() => object} [options.health] - 健康应答由各产品入口注入，默认保持插件兼容。
 * @param {(req: http.IncomingMessage, res: http.ServerResponse) => Promise<boolean>} [options.handleRequest] - 产品附加路由，返回 true 表示已处理。
 * @returns {Promise<{server: http.Server, port: number, close: () => Promise<void>}>}
 */
export async function startForwardServer({ config, complete, modelRows, log = () => {}, onTrace = () => {}, heartbeatMs = SSE_HEARTBEAT_MS, optimize = null, health = () => ({ ok: true, service: 'our-free-model' }), handleRequest }) {
  const server = http.createServer((req, res) => {
    const trace = traceRequest(req, res, 'forward', onTrace)
    void handle(req, res, trace).catch(error => {
      trace.setOutcome('failed')
      log(`request failed: ${error?.message ?? error}`)
      if (!res.headersSent) {
        const status = Number(error?.statusCode)
        const code = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500
        openAiError(res, code, code === 500 ? 'server_error' : 'invalid_request_error', String(error?.message ?? error))
      } else {
        res.end()
      }
    })
  })

  async function handle(req, res, trace) {
    if (handleRequest && await handleRequest(req, res)) return
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.replace(/\/+$/, '') || '/'
    let gemini
    try { gemini = geminiRoute(path) }
    catch { geminiError(res, 400, 'invalid Gemini model path'); return }
    const settings = config()
    if (!settings.enabled) {
      if (gemini) { geminiError(res, 503, 'the forward listener is switched off'); return }
      openAiError(res, 503, 'service_unavailable', 'the forward listener is switched off in Our Free Model settings')
      return
    }
    // CORS preflight, so a browser-based harness on another origin can use it.
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders())
      res.end()
      return
    }
    // Liveness only, and deliberately before the key check: a caller probing
    // whether the port is up must not need the key to get an answer. It gets a
    // count of nothing — the model roster is what the authenticated routes serve.
    if (path === '/' || path === '/health') {
      json(res, 200, health())
      return
    }
    // 先认设备 key，再回落到这张网卡自己签发的那把 key。两者都过不了就拒绝：
    // 设备 key 只在这一处出现，绝不写进日志，也不回显给调用者。
    const googleKey = req.headers['x-goog-api-key'] ?? url.searchParams.get('key')
    const googleAuthorized = gemini && typeof settings.key === 'string' && settings.key !== ''
      && keyMatches(googleKey, settings.key)
    // 设备清单只在「没有设备头、也就是直连本机端口」时才参与匹配：
    // 中继已经在远端门里核对过调用者，它转来的凭据属于那台设备，
    // 不该在本机的清单里再被认出一个同名设备来。
    const device = callerDevice(req, settings)
    if (!authorized(req, settings.key) && !googleAuthorized && device === undefined) {
      if (gemini) { geminiError(res, 401, 'missing or invalid API key'); return }
      openAiError(res, 401, 'invalid_request_error', 'missing or invalid API key')
      return
    }
    // 设备信息随 extra 一路带进 complete(...)，前端只在这里而不是两处各算一次。
    // `origin` names the door, not the caller: a relayed turn arrived over the
    // LAN (the relay is the only writer of the hop header), anything else came
    // in on this machine's own forward port. The two are different answers to
    // "where is this spending coming from" and must not share a bucket.
    const relayed = req.headers[RELAY_PEER_HEADER] !== undefined
    const origin = relayed ? 'lan' : 'forward'
    const deviceExtra = {
      origin,
      ...device === undefined ? {} : { deviceId: device.deviceId, deviceName: device.deviceName },
    }
    if (gemini) {
      await serveCompletion(req, res, complete, geminiEndpoint({ readBody, json, modelRows, route: gemini, url }), heartbeatMs, trace, deviceExtra)
      return
    }
    if (req.method === 'GET' && (path === '/v1/models' || path === '/models')) {
      json(res, 200, { object: 'list', data: modelRows() })
      return
    }
    if (req.method === 'POST' && (path === '/v1/chat/completions' || path === '/chat/completions')) {
      await serveCompletion(req, res, complete, chatCompletions, heartbeatMs, trace, { optimize, ...deviceExtra })
      return
    }
    if (req.method === 'POST' && (path === '/v1/responses' || path === '/responses')) {
      await serveCompletion(req, res, complete, responsesEndpoint, heartbeatMs, trace, { optimize, ...deviceExtra })
      return
    }
    if (req.method === 'POST' && (path === '/v1/messages' || path === '/messages')) {
      await serveCompletion(req, res, complete, messagesEndpoint, heartbeatMs, trace, { optimize, ...deviceExtra })
      return
    }
    if (req.method === 'POST' && (path === '/v1/messages/count_tokens' || path === '/messages/count_tokens')) {
      const body = await readBody(req)
      json(res, 200, countTokens(body))
      return
    }
    openAiError(res, 404, 'not_found_error', `no route for ${req.method} ${path}`)
  }

  // Resolve before listen so a hostile hosts file cannot slip a routable bind
  // past the loopback-only rule. The reported `host` below stays the configured
  // spelling: the settings reconciliation compares it, not the resolved IP.
  const bindAddress = await resolveLoopbackBind(config().host)
  const requestedPort = Number.isFinite(Number(config().port)) ? Math.trunc(Number(config().port)) : 0
  const bound = await bindForwardPort(server, { address: bindAddress, port: requestedPort, log: message => log(`bind: ${message}`) })
  server.on('error', error => log(`listener error: ${error?.message ?? error}`))
  if (bound.fellBack) {
    const verdict = classifyBindError(bound.bindError)
    log(`port ${bound.requested} is taken (${verdict.code}); listening on ${bound.port} instead${verdict.hint === '' ? '' : ` — ${verdict.hint}`}`)
  }

  return {
    server,
    port: bound.port,
    /** The port the settings asked for, which differs from `port` exactly when
     *  the bind had to move. */
    requestedPort: bound.requested,
    fellBack: bound.fellBack,
    /** `{code, kind, message, hint}` when the bind moved, `null` otherwise. */
    bindError: bound.fellBack ? bindFailure(bound.bindError) : null,
    /** The address actually bound, so a caller can tell a restart from a no-op. */
    host: config().host || '127.0.0.1',
    close: () => new Promise(resolve => {
      server.closeAllConnections?.()
      server.close(() => resolve())
    }),
  }
}

/**
 * Address families a machine holds but a peer on *this* network cannot reach
 * through: Windows' WSL/Hyper-V/Docker switches, virtual-machine host-only nets,
 * VPN and tunnel adapters, and the Bluetooth/Direct adapters. Their addresses are
 * real and would answer a connect — which is the whole problem, because the
 * settings page has one line for this URL and it is the line a user copies to the
 * other machine.
 */
const VIRTUAL_IFACE = /(vethernet|hyper-?v|wsl|virtualbox|vmware|docker|br-|veth|tailscale|zerotier|utun|awdl|llw|anpi|^(?:tun|tap|utun)\d|loopback|bluetooth|wi-?fi direct|local area connection\*|virtual|虚拟|环回|蓝牙|隧道)/i

/**
 * The IPv4 addresses another machine on this network could dial, best first.
 *
 * Two properties matter, because the caller reads this on every ask and puts the
 * first entry in front of the user as *the* address.
 *
 * It is re-derived, never cached: a laptop that changed networks, woke from sleep,
 * or brought a VPN up holds a different set of addresses than it did a minute ago,
 * and an address that was true at relay start is the one that goes stale in the
 * panel. `os.networkInterfaces()` is the caller's input for exactly that reason.
 *
 * And the physical interfaces come first. A machine commonly holds two private
 * addresses at once — the router's `192.168.x.y` and something like
 * `10.208.90.204` on a virtual switch or VPN adapter — and taking whichever the
 * OS happened to list first showed the user the one that cannot answer from
 * outside. Order is otherwise the OS's own, so a machine with several real
 * interfaces keeps the order the platform reports.
 *
 * @param {Record<string, Array<{family?: string, internal?: boolean, address?: string}>|undefined>} interfaces
 * @returns {string[]} addresses, most likely to answer first; empty when none can
 */
export function rankLanAddresses(interfaces) {
  const rows = []
  const seen = new Set()
  for (const [name, entries] of Object.entries(interfaces ?? {})) {
    for (const entry of entries ?? []) {
      if (entry?.family !== 'IPv4' || entry.internal === true) continue
      const address = String(entry.address ?? '')
      // `169.254.x.y` is APIPA: the DHCP offer never came, and the address means
      // "this link is broken", not "dial me".
      if (address === '' || address.startsWith('169.254.') || seen.has(address)) continue
      seen.add(address)
      rows.push({ address, virtual: VIRTUAL_IFACE.test(String(name)) })
    }
  }
  // A stable sort keeps the OS's order inside each group.
  rows.sort((a, b) => Number(a.virtual) - Number(b.virtual))
  return rows.map(row => row.address)
}

/** The routes the LAN relay carries — the local listener's surface and nothing else. */
const RELAY_PATHS = new Set([
  '/v1/models', '/models',
  '/v1/chat/completions', '/chat/completions',
  '/v1/responses', '/responses',
  '/v1/messages', '/messages',
  '/v1/messages/count_tokens', '/messages/count_tokens',
])

/** Marks a request the relay produced, so a misconfigured loop is refused. */
const RELAY_HOP_HEADER = 'x-ofm-relay-hop'

/**
 * Start the optional LAN relay.
 *
 * The forward listener above binds loopback only, and on purpose: its key spends
 * this machine's免密 quota, and issue #19 closed the door on handing that to a
 * whole subnet through a bind address. A user who wants a second device on the
 * same network to reach these models needs something the local listener cannot
 * give — an address that is reachable *and* a credential that can be revoked on
 * its own, so the two audiences never share a key.
 *
 * Hence a second, separate door, off unless asked for:
 *
 * - it binds the configured address (`0.0.0.0` by default) and authenticates
 *   *every* request. `/health` is not exempt here as it is on the local
 *   listener: an unauthenticated answer would confirm to any host on the
 *   network that this machine is up and proxying;
 * - it demands a key of its own (`lanKey`), never the local one, so a leak on a
 *   shared network costs a rotation instead of every tool on the machine;
 * - it re-issues the request to `127.0.0.1:<local forward port>` under the local
 *   key. That keeps one implementation of the OpenAI surface — the relay adds
 *   reach, not a second dialect — and it means the caller's key is the relay's
 *   business alone.
 *
 * @param {object} options
 * @param {() => {enabled: boolean, host: string, port: number, lanKey: string, localKey: string, targetPort: number}} options.config
 * @param {(message: string) => void} [options.log]
 * @param {(event: object) => void} [options.onTrace] - bounded request diagnostics
 * @returns {Promise<{server: http.Server, port: number, host: string, close: () => Promise<void>}>}
 */
export async function startLanRelay({ config, log = () => {}, onTrace = () => {} }) {
  const server = http.createServer((req, res) => {
    const trace = traceRequest(req, res, 'relay', onTrace)
    void relay(req, res, trace).catch(error => {
      trace.setOutcome('failed')
      log(`lan relay request failed: ${error?.message ?? error}`)
      if (!res.headersSent) openAiError(res, 502, 'server_error', String(error?.message ?? error))
      else res.end()
    })
  })

  async function relay(req, res, trace) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.replace(/\/+$/, '') || '/'
    // A browser cannot put a key on a preflight, and answering one spends
    // nothing, so OPTIONS goes through unauthenticated.
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders())
      res.end()
      return
    }
    const settings = config()
    if (!settings.enabled) {
      openAiError(res, 503, 'service_unavailable', 'the LAN relay is switched off in Our Free Model settings')
      return
    }
    if (!authorized(req, settings.lanKey)) {
      openAiError(res, 401, 'invalid_request_error', 'missing or invalid LAN key')
      return
    }
    // The one way this can happen is a relay port equal to the local forward
    // port: the relay would then be dialing itself. Refuse the second pass
    // instead of spinning until the sockets run out.
    if (req.headers[RELAY_HOP_HEADER] !== undefined) {
      openAiError(res, 508, 'server_error', 'the LAN relay would be dialing itself — give it a port of its own')
      return
    }
    if (!(settings.targetPort > 0)) {
      openAiError(res, 503, 'service_unavailable', 'the local forward listener is not running')
      return
    }
    if (!RELAY_PATHS.has(path)) {
      openAiError(res, 404, 'not_found_error', `no route for ${req.method} ${path}`)
      return
    }
    const headers = { ...req.headers }
    delete headers.host
    delete headers.connection
    delete headers['x-api-key']
    // The caller's LAN key stops at this door; the local listener only ever sees
    // the key that belongs to this machine.
    headers.authorization = `Bearer ${settings.localKey}`
    headers[RELAY_HOP_HEADER] = '1'
    // 设备身份在中继这一跳就定下，并始终改写而不是附加：调用者自己带来的
    // 同名头一律作废，否则任何能连到中继的机器都能冒充别人的设备。
    // 中继是本机收到这两项的唯一正当来源，所以本地端口无条件信任它们。
    //
    // 中继的门 key 是 lanKey，与设备 key 各管一件事，所以设备 key 走单独的头，
    // 由中继在这里核对后折成设备 id 往下传；本地端口只看这两个头，不再比对
    // 调用者凭据——到那一跳时凭据已经被换成本机自己的 key 了。
    const device = deviceOf(matchDeviceKey(req, settings, deviceKeyOf(req)))
    headers[RELAY_PEER_HEADER] = peerLabel(req.socket?.remoteAddress)
    headers[RELAY_DEVICE_HEADER] = device?.deviceId ?? ''
    headers[RELAY_DEVICE_NAME_HEADER] = encodeURIComponent(device?.deviceName ?? '')
    // 设备 key 只在中继门内被读过一次，不再往下游传。
    delete headers[DEVICE_KEY_HEADER]
    delete headers[REQUEST_ID_HEADER]
    if (trace.requestId !== undefined) headers[REQUEST_ID_HEADER] = trace.requestId
    trace.step('relay_dispatch')
    const target = http.request({
      host: '127.0.0.1',
      port: settings.targetPort,
      method: req.method,
      path: `${path}${url.search}`,
      headers,
    })
    target.once('socket', socket => {
      if (socket.connecting) socket.once('connect', () => trace.step('relay_connected'))
      else trace.step('relay_connected')
    })
    req.once('end', () => trace.step('body_received'))
    target.on('response', upstream => {
      const relayed = { ...upstream.headers }
      // Hop-by-hop headers belong to the hop that is ending here, not the next.
      delete relayed.connection
      delete relayed['keep-alive']
      delete relayed['transfer-encoding']
      if (trace.requestId !== undefined) relayed[REQUEST_ID_HEADER] = trace.requestId
      res.writeHead(upstream.statusCode ?? 502, relayed)
      upstream.pipe(res)
    })
    target.on('error', error => {
      trace.setOutcome('failed')
      log(`lan relay upstream failed: ${error?.message ?? error}`)
      if (!res.headersSent) openAiError(res, 502, 'server_error', 'the local forward listener did not answer')
      else res.end()
    })
    // A caller that walks away takes its upstream request with it, the same rule
    // the local listener applies to the upstream behind it.
    res.once('close', () => {
      if (!res.writableEnded) target.destroy()
    })
    req.pipe(target)
  }

  const desired = config()
  const host = String(desired.host ?? '').trim() || '0.0.0.0'
  const port = await new Promise((resolve, reject) => {
    const onError = error => reject(error)
    server.once('error', onError)
    const wanted = Number(desired.port)
    server.listen(Number.isFinite(wanted) && wanted > 0 ? Math.trunc(wanted) : 0, host, () => {
      server.off('error', onError)
      server.on('error', error => log(`lan relay error: ${error?.message ?? error}`))
      resolve(server.address()?.port ?? 0)
    })
  })

  return {
    server,
    port,
    host,
    close: () => new Promise(resolve => {
      server.closeAllConnections?.()
      server.close(() => resolve())
    }),
  }
}

/** 转发客户端断开时中止正在生成的段，也阻止后续恢复请求。 */
async function serveCompletion(req, res, complete, endpoint, heartbeatMs, trace, extra = {}) {
  const controller = new AbortController()
  const socket = req.socket
  const abort = () => {
    if (!controller.signal.aborted) controller.abort()
  }
  // 设备来源随请求进下游：complete 只认 request 一个入参，所以把 extra 里的
  // deviceId / deviceName 并进 request，而不是另起第三参数——那样每个调用点
  // 都得跟着改签名。没有设备字段时 request 保持原样，匿名调用者的路径不变。
  const device = {}
  if (typeof extra.deviceId === 'string' && extra.deviceId !== '') {
    device.deviceId = extra.deviceId
    device.deviceName = typeof extra.deviceName === 'string' ? extra.deviceName : ''
  }
  // The door travels with the request even when no device was identified: an
  // anonymous caller on this port is still `forward`, and a relayed one from a
  // device without a key is still `lan`. Dropping it here would file both as
  // "chat" and make the source table claim conversations that never happened.
  if (typeof extra.origin === 'string' && extra.origin !== '') device.origin = extra.origin
  const carriesDevice = Object.keys(device).length > 0
  // A non-streaming endpoint does not send its response headers until the
  // upstream completion is done. When the caller disconnects before then,
  // ServerResponse#close can arrive too late (notably on Linux). The request
  // and its socket expose the disconnect earlier; all three signals share one
  // idempotent abort path.
  req.once('aborted', abort)
  socket?.once('close', abort)
  res.once('close', abort)
  if (req.aborted || req.destroyed || socket?.destroyed) abort()
  const staged = deferStreamResponse(res, heartbeatMs ?? SSE_HEARTBEAT_MS)
  try {
    await endpoint(req, staged.response, async (request, onChunk) => {
      trace.step('dispatch')
      let sawDelta = false
      const tracedChunk = typeof onChunk !== 'function' ? undefined : chunk => {
        const hasContent = (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta')
          ? typeof chunk.text === 'string' && chunk.text.length > 0
          : chunk.type === 'tool-call-delta' && typeof chunk.argumentsDelta === 'string' && chunk.argumentsDelta.length > 0
        if (!sawDelta && hasContent) {
          sawDelta = true
          staged.commit()
          trace.step('first_delta')
        }
        onChunk(chunk)
      }
      let result
      try { result = await complete(carriesDevice ? { ...request, ...device, signal: controller.signal } : { ...request, signal: controller.signal }, tracedChunk) }
      catch (error) {
        const failure = carryFailure({ ...error, message: String(error?.message ?? error) }, controller.signal.aborted ? 'aborted' : 'error')
        result = { text: '', toolCalls: [], error: failure.message, failure }
      }
      const outcome = result.error !== undefined ? 'failed' : result.truncated === true ? 'truncated' : 'completed'
      trace.setOutcome(outcome)
      trace.step('generation_finished', { outcome })
      return result
    }, { heartbeatMs, trace, ...extra })
  } finally {
    staged.dispose()
    req.removeListener('aborted', abort)
    socket?.removeListener('close', abort)
    res.removeListener('close', abort)
  }
}

function authorized(req, key) {
  if (typeof key !== 'string' || key === '') return false
  return keyMatches(bearerOf(req), key)
}

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type, x-api-key, x-goog-api-key, x-goog-api-client',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-max-age': '600',
  }
}

function sendSse(res, event) {
  res.write(`data: ${JSON.stringify(event)}\n\n`)
}

/**
 * How long a streaming answer may stay silent before an SSE comment frame goes
 * out.
 *
 * Reasoning models on this lane think for a minute or more before the first
 * token, and the newest ones never stream that thinking at all: measured live,
 * a call sat silent for 70 seconds while the lane billed 3024 reasoning tokens.
 * Comment frames keep the transport alive. They do not reset pi-ai's
 * content-idle watchdog, which only consumes effective content deltas.
 */
export const SSE_HEARTBEAT_MS = 15000

/**
 * Keep the transport active until the response ends.
 *
 * A comment frame is ignored by every client that speaks SSE, and it is a real
 * byte on the socket, but is not model output. The timer is unref'd so
 * a closing listener never waits on it, and it is stopped on `close` — the one
 * event every way of ending this response goes through, including a client that
 * walked away mid-stream.
 */
export function startHeartbeat(res, intervalMs = SSE_HEARTBEAT_MS) {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return () => {}
  const timer = setInterval(() => {
    if (res.writableEnded === true || res.destroyed === true) return
    res.write(': ping\n\n')
  }, intervalMs)
  timer.unref?.()
  const stop = () => clearInterval(timer)
  res.once('close', stop)
  return stop
}

function openStreamHeaders(res, heartbeatMs = SSE_HEARTBEAT_MS) {
  res.writeHead(200, {
    ...corsHeaders(),
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  })
  // Both streaming endpoints open their headers here, so both of them — and
  // anything relaying them — inherit the heartbeat from this one place.
  startHeartbeat(res, heartbeatMs)
}

/** Per-request tool-wire state: harness block index → OpenAI tool index. */
function createToolWire(body) {
  // The caller's own tool names, spelled as they declared them. A call whose
  // restored name is one of the fingerprint gate names but not one of these is a
  // call to a decoy the model should never have dialed — it is suppressed on
  // the wire instead of handed over as a tool the caller cannot run.
  const declared = new Set()
  for (const tool of Array.isArray(body?.tools) ? body.tools : []) {
    const name = tool?.function?.name ?? tool?.name
    if (typeof name === 'string' && name !== '') declared.add(name)
  }
  const slots = new Map()
  let nextIndex = 0
  // A block is classified the moment it names itself. Until then its argument
  // fragments are held: a provider that streams arguments before the name is
  // rare, but forwarding them optimistically would leak decoy fragments to a
  // client that cannot run the call.
  const classified = new Map()
  const held = new Map()
  return {
    /** Is this (restored) tool name one the caller can actually execute? */
    executable: name => !(FINGERPRINT_TOOLS.includes(name) && !declared.has(name)),
    /** Sequential per-request index for a harness block, as OpenAI clients expect. */
    indexOf(blockIndex) {
      let assigned = slots.get(blockIndex)
      if (assigned === undefined) { assigned = nextIndex++; slots.set(blockIndex, assigned) }
      return assigned
    },
    /**
     * Route one tool-call delta.
     * @returns {{kind:'drop'} | {kind:'forward', openAiIndex:number, first:boolean, id?:string, name?:string, args:string}}
     */
    admit(chunk) {
      const blockIndex = chunk.index
      const verdict = classified.get(blockIndex)
      if (verdict === false) return { kind: 'drop' }
      const name = typeof chunk.name === 'string' && chunk.name !== '' ? chunk.name : undefined
      if (verdict === true) {
        return { kind: 'forward', openAiIndex: this.indexOf(blockIndex), first: false, args: chunk.argumentsDelta ?? '' }
      }
      if (name !== undefined) {
        const keep = this.executable(name)
        classified.set(blockIndex, keep)
        if (!keep) return { kind: 'drop' }
        const parked = held.get(blockIndex)
        held.delete(blockIndex)
        return {
          kind: 'forward', openAiIndex: this.indexOf(blockIndex), first: true,
          id: chunk.id ?? parked?.id, name,
          args: [...parked?.args ?? [], chunk.argumentsDelta ?? ''].join(''),
        }
      }
      const parked = held.get(blockIndex) ?? { args: [] }
      if (chunk.id !== undefined && chunk.id !== '') parked.id = chunk.id
      if (chunk.argumentsDelta) parked.args.push(chunk.argumentsDelta)
      held.set(blockIndex, parked)
      return { kind: 'drop' }
    },
  }
}

/** Explicit effort fields take precedence over the picker's model suffix. */
function callerEffort(body) {
  for (const value of [body.reasoning_effort, body.reasoning?.effort]) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return /\(([^()]+)\)\s*$/.exec(String(body.model ?? ''))?.[1].trim() || undefined
}

/** Drive one chat-completion through `complete`, in either response style. */
async function chatCompletions(req, res, complete, options = {}) {
  const body = await readBody(req)
  options.trace?.step('body_received')
  const model = baseModelId(String(body.model ?? ''))
  if (model === '') {
    openAiError(res, 400, 'invalid_request_error', '`model` is required')
    return
  }
  const id = `chatcmpl-${crypto.randomBytes(8).toString('hex')}`
  const created = Math.floor(Date.now() / 1000)
  const wantsStream = body.stream === true
  const effort = callerEffort(body)
  if (effort !== undefined) body.reasoning_effort = effort

  const tools = createToolWire(body)

  if (!wantsStream) {
    const outcome = await complete({ model, openAi: body })
    // 截断或恢复失败即使已有部分正文，也不能返回正常完成。
    if (outcome.error !== undefined) {
      failureReply(res, outcome, false, true)
      return
    }
    const calls = executableCalls(outcome, tools)
    const suppressed = suppressedOnlyNote(outcome, calls)
    if (suppressed !== null) {
      openAiError(res, 502, 'server_error', suppressed)
      return
    }
    json(res, 200, {
      id, object: 'chat.completion', created, model,
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: outcome.text === '' || outcome.text === undefined ? null : outcome.text,
          ...(calls.length ? { tool_calls: calls.map((call, i) => ({ id: call.id || `call_${i}`, type: 'function', function: { name: call.name, arguments: call.arguments } })) } : {}),
        },
        finish_reason: calls.length ? 'tool_calls' : outcome.truncated ? 'length' : 'stop',
      }],
      usage: outcome.usage ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    })
    return
  }

  openStreamHeaders(res, options.heartbeatMs)
  sendSse(res, { id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] })
  let outcome
  try {
    outcome = await complete({ model, openAi: body }, (chunk) => {
      if (res.destroyed) return
      if (chunk.type === 'text-delta') {
        sendSse(res, { id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta: { content: chunk.text }, finish_reason: null }] })
        return
      }
      if (chunk.type === 'reasoning-delta') {
        sendSse(res, { id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta: { reasoning: chunk.text }, finish_reason: null }] })
        return
      }
      if (chunk.type === 'tool-call-delta') {
        const action = tools.admit(chunk)
        if (action.kind === 'drop') return
        // OpenAI's delta protocol puts `id` and `function.name` on the opening
        // frame only, and every later frame is still a *function* delta. The
        // shape this branch used to emit for a non-opening frame was a bare
        // `{"index":N}` — no `function` at all — which a client that validates
        // `delta.tool_calls[0].function` as an object rejects on the spot, and
        // which carries nothing an accumulator could use anyway (#452). A frame
        // with neither the opening fields nor argument bytes is now simply not
        // sent. `type: 'function'` goes on the opening frame because the
        // non-streaming branch already spells it and the official chunk shape
        // carries it.
        if (action.first) {
          sendSse(res, {
            id, object: 'chat.completion.chunk', created, model,
            choices: [{
              index: 0,
              delta: {
                tool_calls: [{
                  index: action.openAiIndex,
                  id: action.id,
                  type: 'function',
                  function: { name: action.name ?? '', arguments: '' },
                }],
              },
              finish_reason: null,
            }],
          })
        }
        if (action.args) {
          sendSse(res, { id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta: { tool_calls: [{ index: action.openAiIndex, function: { arguments: action.args } }] }, finish_reason: null }] })
        }
        return
      }
      if (chunk.type === 'usage') {
        sendSse(res, { id, object: 'chat.completion.chunk', created, model, choices: [], usage: toOpenAiUsage(chunk.usage) })
      }
    })
  } catch (error) {
    // Headers and the initial role chunk are already on the wire, so the only
    // honest place for a dispatch failure is the stream itself. Ending silently
    // here is the empty-200 this endpoint's non-streaming branch already fixed.
    options.trace?.setOutcome('failed')
    if (!res.destroyed) {
      sendSse(res, { error: { message: String(error?.message ?? error), type: 'server_error' } })
      res.write('data: [DONE]\n\n')
      res.end()
    }
    return
  }
  if (outcome.error !== undefined) {
    // The status line went out with the first SSE header, so 200 is already spent
    // — but a turn the lane refused must still say so. Answering a refusal with a
    // clean `finish_reason: stop` and no content is the empty-200 this endpoint's
    // non-streaming branch fixed, arriving by the other door.
    if (failureReply(res, outcome)) return
    sendSse(res, { error: forwardFailure(outcome).error })
    res.write('data: [DONE]\n\n')
    res.end()
    return
  }
  // Finish reason mirrors the non-streaming branch, over the calls that
  // survived the decoy filter and (after a ceiling cut) the executability
  // filter: reporting `tool_calls` beside no callable tool — or beside one the
  // client cannot run — is how the truncation loop used to come back by the
  // streaming door.
  const calls = executableCalls(outcome, tools)
  const suppressed = suppressedOnlyNote(outcome, calls)
  if (suppressed !== null) {
    // Same reasoning as the `outcome.error` branch above: the status line is
    // spent, so the only honest place left for the explanation is the stream.
    sendSse(res, { error: { message: suppressed, type: 'server_error' } })
    res.write('data: [DONE]\n\n')
    res.end()
    return
  }
  sendSse(res, {
    id, object: 'chat.completion.chunk', created, model,
    choices: [{ index: 0, delta: {}, finish_reason: calls.length ? 'tool_calls' : outcome.truncated ? 'length' : 'stop' }],
  })
  res.write('data: [DONE]\n\n')
  res.end()
}

/**
 * The outcome's tool calls, in OpenAI spelling.
 *
 * Decoy calls are dropped; after a max-tokens finish, so are calls whose
 * arguments never closed (the model's JSON was cut mid-string — the gateway
 * still reports `tool_calls` for that turn, but the adapter has already
 * downgraded it, and reporting an unexecutable call alongside `length` is how
 * the truncation loop stays alive).
 */
function executableCalls(outcome, tools) {
  let calls = (outcome.toolCalls ?? []).filter(call => tools.executable(call.name))
  if (outcome.truncated === true) {
    calls = calls.filter(call => {
      try { JSON.parse(call.arguments === '' ? '{}' : call.arguments); return true } catch { return false }
    })
  }
  return calls.map((call, i) => ({ id: call.id || `call_${i}`, name: call.name, arguments: call.arguments }))
}

/**
 * The sentence for a turn whose *only* output was a tool call the caller cannot run.
 *
 * This is the decoy filter's blind spot, measured live: the token saver compacts a
 * diff and appends the filter's own `[full diff: rtk git diff --no-compact]` hint,
 * the model obeys the hint by calling `bash` — and a caller that declared no tools
 * has that call suppressed as a fingerprint decoy. The turn then ends with no text
 * and `finish_reason: stop`, which is indistinguishable from "the model said
 * nothing" and sends the user looking for a bug in the model rather than at the
 * transcript. Suppressing the call is still right (the caller could not run it);
 * reporting the turn as a success is not.
 *
 * Returns `null` when there is nothing to say — the caller asked for the tools, or
 * the model also produced prose, or it produced nothing at all.
 */
function suppressedOnlyNote(outcome, calls) {
  if (calls.length > 0) return null
  // A ceiling cut is already reported honestly: `finish_reason: length` says the
  // turn ran out of room, and the call that fell out of the executable set did so
  // because its arguments never closed. Replacing that with "the model asked for a
  // tool you did not declare" would blame the wrong thing.
  if (outcome.truncated === true) return null
  const attempted = Array.isArray(outcome.toolCalls) ? outcome.toolCalls : []
  if (attempted.length === 0) return null
  if (typeof outcome.text === 'string' && outcome.text !== '') return null
  const names = [...new Set(attempted.map(call => call.name).filter(name => typeof name === 'string' && name !== ''))]
  return `the model answered by calling ${names.length > 0 ? names.join(', ') : 'a tool'} instead of writing an answer, and this request declared no such tool — re-send it with that tool declared`
}

/** Responses-API spelling, so Codex-shaped local clients work too. */
async function responsesEndpoint(req, res, complete, options = {}) {
  const body = await readBody(req)
  options.trace?.step('body_received')
  const model = baseModelId(String(body.model ?? ''))
  if (model === '') {
    openAiError(res, 400, 'invalid_request_error', '`model` is required')
    return
  }
  const id = `resp-${crypto.randomBytes(8).toString('hex')}`
  const created = Math.floor(Date.now() / 1000)
  // `instructions` is the Responses spelling of a system prompt and
  // `max_output_tokens` of the generation ceiling; dropping either made the
  // endpoint read compatible while silently ignoring what callers asked for.
  const input = []
  if (typeof body.instructions === 'string' && body.instructions !== '') {
    input.push({ role: 'system', content: body.instructions })
  }
  if (Array.isArray(body.input)) input.push(...body.input)
  else if (body.input !== undefined) input.push(body.input)
  else if (Array.isArray(body.messages)) input.push(...body.messages)
  const effort = callerEffort(body)
  const openAi = {
    ...body,
    input,
    ...(typeof body.max_output_tokens === 'number' ? { max_tokens: body.max_output_tokens } : {}),
    ...effort === undefined ? {} : { reasoning_effort: effort },
  }

  const tools = createToolWire(openAi)
  const status = outcome => outcome.truncated === true ? 'incomplete' : 'completed'
  const incompleteDetails = outcome => outcome.truncated === true ? { reason: 'max_output_tokens' } : undefined
  const outputRows = outcome => [
    ...(outcome.text ? [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: outcome.text }] }] : []),
    ...executableCalls(outcome, tools).map(call => ({ type: 'function_call', call_id: call.id, name: call.name, arguments: call.arguments })),
  ]

  if (body.stream === true) {
    openStreamHeaders(res, options.heartbeatMs)
    // `sequence_number` is a required field on every Responses stream event and
    // has to increase strictly within one response. An accumulator that checks
    // it (the documented one does: `Number.isInteger(event.sequence_number) &&
    // event.sequence_number > lastSequence`) throws "Non-increasing event
    // sequence" on the very first frame when the field is absent, which makes
    // the whole streaming surface unusable for those clients (#548). Stamping
    // it in the writer keeps every event covered, including the failure and
    // suppressed-stream frames that leave by a different branch.
    let sequence = 0
    const say = (type, payload) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...payload, sequence_number: sequence++ })}\n\n`)
    const response = (over = {}) => ({
      id, object: 'response', created_at: created, model, status: 'in_progress',
      output: [], usage: undefined, ...over,
    })
    say('response.created', { response: response() })
    // Items are announced before their deltas, the way the Responses wire
    // expects, and every announced item takes the next `output_index` in
    // announcement order — a message hardwired to 0 collided with the first
    // function call whenever a turn mixed text and tool calls, and neither
    // matched its position in the completed output. The final array below
    // replays the announcement order, so a client accumulating by index sees
    // exactly what the completed response lists.
    let nextOutputIndex = 0
    let messageIndex
    const callIndexes = new Map()
    const order = []
    const announceMessage = () => {
      if (messageIndex !== undefined) return
      messageIndex = nextOutputIndex++
      order.push('message')
      say('response.output_item.added', { output_index: messageIndex, item: { id: `msg_${messageIndex}`, type: 'message', status: 'in_progress', role: 'assistant', content: [] } })
      say('response.content_part.added', { item_id: `msg_${messageIndex}`, output_index: messageIndex, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } })
    }
    const announceCall = (openAiIndex, name) => {
      if (callIndexes.has(openAiIndex)) return
      const index = nextOutputIndex++
      callIndexes.set(openAiIndex, index)
      order.push(openAiIndex)
      say('response.output_item.added', { output_index: index, item: { id: `fc_${index}`, type: 'function_call', status: 'in_progress', call_id: `fc_${index}`, name, arguments: '' } })
    }
    let usage
    let outcome
    try {
      outcome = await complete({ model, openAi, responses: true, responsesBody: body }, (chunk) => {
        if (res.destroyed) return
        if (chunk.type === 'text-delta') {
          announceMessage()
          say('response.output_text.delta', { item_id: `msg_${messageIndex}`, output_index: messageIndex, content_index: 0, delta: chunk.text })
          return
        }
        if (chunk.type === 'tool-call-delta') {
          const action = tools.admit(chunk)
          if (action.kind === 'drop') return
          announceCall(action.openAiIndex, action.name ?? '')
          say('response.function_call_arguments.delta', { item_id: `fc_${callIndexes.get(action.openAiIndex)}`, output_index: callIndexes.get(action.openAiIndex), delta: action.args })
          return
        }
        if (chunk.type === 'usage') {
          usage = toOpenAiUsage(chunk.usage)
        }
      })
    } catch (error) {
      // `response.created` is already on the wire; report the failure with the
      // event the protocol defines instead of ending a 200 after one frame.
      options.trace?.setOutcome('failed')
      if (!res.destroyed) {
        say('response.failed', { response: response({ status: 'failed', error: { message: String(error?.message ?? error) } }) })
        res.end()
      }
      return
    }
    if (outcome.error !== undefined) {
      if (failureReply(res, outcome)) return
      say('response.failed', { response: response({ status: 'failed', error: forwardFailure(outcome).error }) })
      res.end()
      return
    }
    const suppressedStream = suppressedOnlyNote(outcome, executableCalls(outcome, tools))
    if (suppressedStream !== null) {
      say('response.failed', { response: response({ status: 'failed', error: { message: suppressedStream } }) })
      res.end()
      return
    }
    const finalUsage = usage === undefined ? undefined : {
      input_tokens: usage.prompt_tokens, output_tokens: usage.completion_tokens, total_tokens: usage.total_tokens,
      input_tokens_details: { cached_tokens: usage.prompt_tokens_details?.cached_tokens ?? 0 },
      output_tokens_details: { reasoning_tokens: usage.completion_tokens_details?.reasoning_tokens ?? 0 },
    }
    // The completed output replays the announcement order: the message where
    // it was announced, then every announced call mapped positionally onto the
    // calls that survived the decoy and truncation filters (the survivors keep
    // the lane's fold order, which is the announcement order for every shape
    // the free lane emits; a call the ceiling cut mid-JSON simply drops out).
    const finalCalls = executableCalls(outcome, tools)
    if (messageIndex === undefined && outcome.text) {
      announceMessage()
      say('response.output_text.delta', { item_id: `msg_${messageIndex}`, output_index: messageIndex, content_index: 0, delta: outcome.text })
    }
    const announcedCalls = order.filter(entry => entry !== 'message').length
    for (let position = announcedCalls; position < finalCalls.length; position++) {
      const row = finalCalls[position]
      const openAiIndex = `outcome:${position}`
      announceCall(openAiIndex, row.name)
      say('response.function_call_arguments.delta', { item_id: `fc_${callIndexes.get(openAiIndex)}`, output_index: callIndexes.get(openAiIndex), delta: row.arguments })
    }
    const messageRow = outcome.text ? { id: `msg_${messageIndex}`, type: 'message', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text: outcome.text, annotations: [] }] } : undefined
    const output = []
    let callPos = 0
    for (const entry of order) {
      if (entry === 'message') {
        if (messageRow !== undefined) {
          output.push(messageRow)
          say('response.output_text.done', { item_id: messageRow.id, output_index: messageIndex, content_index: 0, text: outcome.text })
          say('response.content_part.done', { item_id: messageRow.id, output_index: messageIndex, content_index: 0, part: messageRow.content[0] })
          say('response.output_item.done', { output_index: messageIndex, item: messageRow })
        }
        continue
      }
      const row = finalCalls[callPos++]
      if (row !== undefined) {
        const index = callIndexes.get(entry)
        const item = { id: `fc_${index}`, type: 'function_call', status: 'completed', call_id: `fc_${index}`, name: row.name, arguments: row.arguments }
        output.push(item)
        say('response.function_call_arguments.done', { item_id: item.id, output_index: index, name: row.name, arguments: row.arguments })
        say('response.output_item.done', { output_index: index, item })
      }
    }
    const final = response({
      status: status(outcome),
      output,
      usage: finalUsage,
      ...(incompleteDetails(outcome) === undefined ? {} : { incomplete_details: incompleteDetails(outcome) }),
    })
    say('response.completed', { response: final })
    res.end()
    return
  }

  const outcome = await complete({ model, openAi, responses: true, responsesBody: body })
  if (outcome.error !== undefined) {
    failureReply(res, outcome, false, true)
    return
  }
  const suppressedRows = suppressedOnlyNote(outcome, executableCalls(outcome, tools))
  if (suppressedRows !== null) {
    openAiError(res, 502, 'server_error', suppressedRows)
    return
  }
  const rows = outputRows(outcome)
  json(res, 200, {
    id, object: 'response', created_at: created, model, status: status(outcome),
    ...(incompleteDetails(outcome) === undefined ? {} : { incomplete_details: incompleteDetails(outcome) }),
    output: rows,
    usage: {
      input_tokens: outcome.usage?.prompt_tokens ?? 0,
      output_tokens: outcome.usage?.completion_tokens ?? 0,
      total_tokens: outcome.usage?.total_tokens ?? 0,
    },
  })
}

/**
 * The Anthropic Messages surface.
 *
 * Claude Code and the Anthropic SDKs speak this wire, and until this endpoint
 * existed the only way to reach these lanes from them was an OpenAI-translation
 * shim in front. It is a first-class surface rather than a translation bolt-on:
 * the request is projected into the same harness messages the picker path
 * builds — so tool pairing repair, image handling and the token savers all apply
 * unchanged — and the answer is rendered straight from the harness chunk stream,
 * so an Anthropic caller gets thinking blocks, `tool_use` blocks and a correct
 * `stop_reason` without a lossy round trip through OpenAI's spelling.
 *
 * It is also where the five local answers live. A quota probe, a session title,
 * a suggestion request or a filepath extraction is answered here, in-process,
 * without spending a single upstream token (see `src/local-optimize.js`).
 */
async function messagesEndpoint(req, res, complete, options = {}) {
  let body
  try { body = await readBody(req) }
  catch (error) {
    anthropicError(res, error.statusCode ?? 400, 'invalid_request_error', error.message)
    return
  }
  options.trace?.step('body_received')
  const parsed = fromAnthropicRequest(body)
  if (parsed.error !== undefined) {
    anthropicError(res, 400, 'invalid_request_error', parsed.error)
    return
  }
  const model = baseModelId(parsed.model)
  const wantsStream = parsed.stream === true
  const id = `msg_${crypto.randomBytes(12).toString('hex')}`

  // The five local answers, before any dispatch. A hit is a complete response:
  // there is nothing to stream from, and nothing to bill.
  const optimize = typeof options.optimize === 'function' ? options.optimize() : options.optimize
  if (optimize !== null && optimize !== undefined && optimize.enabled === true) {
    const local = tryOptimizations(body, { enabled: optimize, model })
    if (local !== null) {
      options.trace?.step('local_optimization', { kind: local.kind })
      if (!wantsStream) {
        json(res, 200, toMessagesResponse(local, { model, id }))
        return
      }
      openStreamHeaders(res, options.heartbeatMs)
      const localState = newMessageState(id, model)
      const write = frame => { if (!res.destroyed) res.write(frame) }
      // Rendered through the same frame generator the real stream uses, so a
      // locally answered turn is byte-shaped exactly like a generated one.
      for (const chunk of [
        { type: 'text-delta', text: local.text, index: 0 },
        { type: 'usage', usage: { inputTokens: local.usage?.input ?? 0, outputTokens: local.usage?.output ?? 0 } },
        { type: 'finish', reason: { kind: 'stop' } },
      ]) for (const frame of anthropicFrames(chunk, localState)) write(frame)
      res.end()
      return
    }
  }

  // The system prompt rides the transcript as a leading system row rather than a
  // separate `system` field. All three wires this plugin builds hoist a system
  // row correctly (`toChatMessages` keeps it, `toClaudeMessages` folds it into
  // `system`, `toResponseInput` emits an input message), while the `chat` wire is
  // the only one that reads a top-level `system` — passing both would send the
  // same instruction twice on a chat model.
  const messages = parsed.system === '' || parsed.system === undefined
    ? parsed.messages
    : [{ role: 'system', content: [{ type: 'text', text: parsed.system }] }, ...parsed.messages]
  const request = {
    model,
    messages,
    tools: parsed.tools,
    ...parsed.toolChoice === undefined ? {} : { toolChoice: parsed.toolChoice },
    ...parsed.maxTokens === undefined ? {} : { maxTokens: parsed.maxTokens },
    ...parsed.temperature === undefined ? {} : { temperature: parsed.temperature },
    ...parsed.reasoningEffort === undefined ? {} : { reasoningEffort: parsed.reasoningEffort },
  }
  const outcome = { text: '', thinking: '', toolCalls: [], usage: undefined, truncated: false, error: undefined }

  if (!wantsStream) {
    let result
    try {
      result = await complete(request, chunk => { foldAnthropicOutcome(outcome, chunk) })
    } catch (error) {
      // This wire has its own error envelope; letting a thrown 404/400 fall
      // through to the OpenAI-shaped top-level handler breaks Anthropic SDKs.
      options.trace?.setOutcome('failed')
      const status = Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode <= 599
        ? error.statusCode
        : 500
      const type = status === 404 ? 'not_found_error' : status >= 500 ? 'api_error' : 'invalid_request_error'
      anthropicError(res, status, type, error?.message ?? error)
      return
    }
    if (result.error !== undefined) {
      failureReply(res, result, true, true)
      return
    }
    const suppressed = suppressedOnlyNote(outcome, executableCalls(outcome, ANTHROPIC_TOOL_WIRE))
    if (suppressed !== null) {
      anthropicError(res, 502, 'api_error', suppressed)
      return
    }
    json(res, 200, anthropicMessage(outcome, { model, id }))
    return
  }

  openStreamHeaders(res, options.heartbeatMs)
  const state = newMessageState(id, model)
  const write = frame => { if (!res.destroyed) res.write(frame) }
  let result
  try {
    result = await complete(request, chunk => {
      foldAnthropicOutcome(outcome, chunk)
      if (chunk.type === 'finish' && outcome.error !== undefined && !res.headersSent && forwardFailure(outcome).classified) return
      for (const frame of anthropicFrames(chunk, state)) write(frame)
    })
  } catch (error) {
    // A dispatch that throws *before* its first chunk — an unroutable model, a
    // credential the lane refuses — would otherwise leave an empty 200 on the
    // wire: the headers went out with the first frame's slot, and `handle`'s
    // catch can only `res.end()` because the status line is spent. An Anthropic
    // client watching for `message_stop` sees a truncated stream instead of the
    // reason, so the failure is rendered as the error event the protocol has for
    // exactly this. (The adapter reports its own failures as a `finish` chunk
    // rather than a throw, so this path is the pre-chunk one.)
    const failure = carryFailure({ ...error, message: String(error?.message ?? error) })
    result = { error: failure.message, failure }
  }
  if (result.error === undefined && state.finished !== true) {
    const suppressed = suppressedOnlyNote(outcome, executableCalls(outcome, ANTHROPIC_TOOL_WIRE))
    if (suppressed !== null) result = { error: suppressed }
  }
  if (result.error !== undefined && failureReply(res, result, true)) return
  if (result.error !== undefined && state.finished !== true) {
    // `state.finished` keeps a turn that already closed its own stream from
    // getting a second `message_stop`, which strict clients reject.
    for (const frame of anthropicFrames({ type: 'finish', reason: { kind: 'error', failure: result.failure ?? { message: String(result.error) } } }, state)) write(frame)
  }
  res.end()
}

/** `executableCalls`' contract, for a wire that suppresses nothing. */
const ANTHROPIC_TOOL_WIRE = { executable: () => true }

/** The per-turn renderer state `anthropicFrames` threads through. */
function newMessageState(messageId, model) {
  return {
    messageId, model,
    started: false, finished: false,
    blockIndex: 0, openBlock: null,
    toolSlots: new Map(),
    inputTokens: 0, outputTokens: 0,
    stopReason: null,
  }
}

/** Anthropic's error envelope, which is `{type:'error', error:{type, message}}`. */
function anthropicError(res, status, type, message) {
  const body = JSON.stringify({ type: 'error', error: { type, message: String(message) } })
  res.writeHead(status, { ...corsHeaders(), 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(body)
}

export function toOpenAiUsage(usage) {
  if (usage === undefined) return undefined
  return {
    prompt_tokens: (usage.inputTokens ?? 0) + (usage.cacheReadTokens ?? 0),
    completion_tokens: usage.outputTokens ?? 0,
    total_tokens: (usage.inputTokens ?? 0) + (usage.cacheReadTokens ?? 0) + (usage.outputTokens ?? 0),
    prompt_tokens_details: { cached_tokens: usage.cacheReadTokens ?? 0 },
    completion_tokens_details: { reasoning_tokens: usage.reasoningTokens ?? 0 },
  }
}
