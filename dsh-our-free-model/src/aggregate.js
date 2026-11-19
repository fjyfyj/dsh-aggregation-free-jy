/**
 * Outbound wire for the aggregate lane: the user's own keys at third-party
 * providers.
 *
 * The other three lanes are fixed outlets — a pooled anonymous credential, a
 * co-paid relay, a keyless gateway — and each owns its own module. This lane is
 * the orthogonal one: the 76 providers of `src/providers/registry.json`, each
 * reachable only with material the user pastes into the settings page. The
 * module therefore does three things and no more:
 *
 *   1. `buildAggregateCatalog` turns the settings section into catalog rows the
 *      picker and the router already understand — the shape the EAC and Kilo
 *      rows use, `channel: 'aggregate'`, one row per enabled provider/model.
 *   2. `resolveProvider` is the one place a provider's effective credential,
 *      base URL and headers are decided, so the poster and the two probes can
 *      never disagree about which host a key is sent to.
 *   3. `postAggregateStreamed` posts one turn with the discipline every other
 *      lane's poster uses — body shape sniffed before the Content-Type is
 *      believed, head replayed so no token is buffered, the shared readers
 *      owning the deadline — and, when a provider ignores `stream:true` and
 *      answers with one JSON document, synthesises the frame sequence the
 *      wire's decoder needs to see a complete turn.
 *
 * Wire shapes: the registry names a `format`, the plugin names a `wire`
 * (src/stream.js). openai-chat -> chat, openai-responses -> responses, and
 * anthropic-messages -> messages. The last mapping is the judgement worth
 * stating: Anthropic's SSE is a different event vocabulary, and the honest move
 * is not to fold it into OpenAI chunks — the plugin already has a complete
 * native consumer for it (`readStream(..., 'messages')` / `feedClaude` on the
 * response side, `buildPayload('messages', …)` on the request side, both
 * exercised by the free lane's own Messages models). Translating would
 * duplicate that shaper in reverse and lose what it carries: `system`
 * placement, interleaved text/tool_use block indices, `cache_read_input_tokens`
 * accounting, and stop reasons like `refusal` have no faithful chat equivalent.
 * An anthropic-messages row is therefore served on the messages wire end to
 * end, and the poster pushes the provider's own frames through untouched.
 *
 * Reasoning effort: the registry declares no provider-native effort fields, so
 * a row here declares no thinking menu either. The harness's effort ids are the
 * plugin's own ladder (`light`/`balanced`/`deep`, src/effort.js), which the
 * shared budget logic turns into a `max_tokens` ceiling — the one control every
 * provider in this registry accepts.
 *
 * Keys: every string that reaches a message — a classified failure, a body
 * snippet, a probe's answer — passes through `redact`, so a provider that
 * echoes the credential back (a 401 body usually does) still cannot put it in
 * front of the user, a log, or the harness's durable session log.
 *
 * @module src/aggregate.js
 */

import { CODE, UpstreamError, classifyFailure, classifyStreamFailure, readHead, readSse, replayStream, sniffBody, transportCause } from './http.js'
import { egressFetch } from './egress.js'
import { chatEndpoint, defaultHeaders, getProvider, modelsEndpoint, providerModelId } from './providers/index.js'
import { localProviderFor } from './local-providers.js'
import { displayModelName } from './catalog.js'

/** The channel tag every aggregate row carries, the way EAC and Kilo rows do. */
export const AGGREGATE_CHANNEL = 'aggregate'

/** Registry `format` -> the plugin's wire vocabulary (src/stream.js). */
const WIRE_BY_FORMAT = Object.freeze({
  'openai-chat': 'chat',
  'openai-responses': 'responses',
  'anthropic-messages': 'messages',
})

/**
 * Wire suffixes, needed only for the one record the registry gives no base URL
 * to (Azure names its endpoint per deployment, so `chatEndpoint` is null there
 * and there is no registry endpoint to read the suffix off). `registry-test`
 * pins the same three suffixes, so a drift here fails a test, not a turn.
 */
const CHAT_SUFFIX = Object.freeze({
  'openai-chat': '/chat/completions',
  'openai-responses': '/responses',
  'anthropic-messages': '/messages',
})

// 网关模型清单不带真实窗口大小。兜底给大窗口 + 高输出，让高能力模型
// 能发挥全部实力，而不是一律压成 131K/32K；真实能力由模型行自己声明。
const DEFAULT_CONTEXT_WINDOW = 1048576
const DEFAULT_MAX_OUTPUT = 524288
const SNIFF_BYTES = 4096
const LISTING_TIMEOUT_MS = 15000
const TURN_TIMEOUT_MS = 300000
const USER_AGENT = 'dsh-our-free-model'

/** A trimmed non-empty string, or ''. */
function text(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : ''
}

/** A positive finite number, or undefined — the catalog's own reading of one. */
function number(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.trunc(value) : undefined
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** The per-provider settings object, or null when the config names none. */
function settingFor(config, providerId) {
  const providers = config?.providers
  if (!isRecord(providers)) return null
  const setting = providers[providerId]
  return isRecord(setting) ? setting : null
}

/** A base URL a request can actually be sent to. */
function hasPlaceholder(baseUrl) {
  return /\{[^}]*\}/.test(baseUrl)
}

/** The user's `baseUrl` override when present, else the registry's own, slash-trimmed. */
function effectiveBaseUrl(provider, setting) {
  const override = text(setting?.baseUrl)
  const base = override !== '' ? override : text(provider.baseUrl)
  return base.replace(/\/+$/, '')
}

/**
 * The provider's model listing URL, moved by a `baseUrl` override when — and
 * only when — the declared listing actually lives under the registry base.
 * Three providers (cohere, deepinfra, ollama_cloud) publish their listing on
 * another path; rewriting a URL that never pointed at the override would invent
 * one, and a guessed listing URL is worse than none.
 */
function effectiveModelsUrl(provider, setting) {
  const declared = modelsEndpoint(provider)
  if (declared === null) return null
  const override = text(setting?.baseUrl).replace(/\/+$/, '')
  const registryBase = text(provider.baseUrl).replace(/\/+$/, '')
  if (override === '' || registryBase === '' || !declared.startsWith(registryBase)) return declared
  return `${override}${declared.slice(registryBase.length)}`
}

/**
 * The full URL a turn is posted to, with the override applied; null when the
 * provider has no dialable endpoint (Azure without a user-supplied base URL, or
 * a base URL still carrying the registry's `{account_id}`-style placeholder).
 */
function effectiveChatUrl(provider, setting) {
  const override = text(setting?.baseUrl).replace(/\/+$/, '')
  const declared = chatEndpoint(provider)
  if (declared !== null) {
    const registryBase = text(provider.baseUrl).replace(/\/+$/, '')
    const url = override === '' || registryBase === '' ? declared : `${override}${declared.slice(registryBase.length)}`
    return hasPlaceholder(url) ? null : url
  }
  const suffix = CHAT_SUFFIX[provider.format]
  if (override === '' || suffix === undefined || hasPlaceholder(override)) return null
  return `${override}${suffix}`
}

/**
 * Can this provider's row exist at all? A key is required exactly where the
 * registry declares one is: keyless and local providers are complete without
 * it, and the two credential flows the registry names but this lane cannot
 * drive — oauth and adc, whose tokens are minted by their own sign-in — are
 * never usable here, key pasted or not (`defaultHeaders` would not even send
 * it, so the row would be a guaranteed 401).
 */
function authUsable(provider, setting) {
  if (provider.auth.kind === 'oauth' || provider.auth.kind === 'adc') return false
  // A local provider carries its credential in the machine's own gateway file,
  // not in the settings the page edits. The settings would have nothing to
  // store: the key is minted by the gateway, and pasting it by hand would only
  // create a second copy of a secret that already exists.
  if (provider.auth.kind === 'apiKey') return text(setting?.apiKey) !== '' || localProviderFor(provider.id)?.apiKey !== ''
  return true
}


/**
 * Live rosters for providers this machine serves, kept in memory.
 *
 * A local provider's model list is the gateway's state *right now*: a model
 * switched off in the channel settings must leave the picker on the next
 * refresh instead of lingering as a row that errors. Persisting it would do the
 * opposite — a stale file would keep advertising models the user already turned
 * off, which is the exact complaint this lane exists to answer.
 *
 * A failed listing round leaves the previous roster in place (the rule the Kilo
 * channel follows): one unreachable round must not empty the picker.
 */
const localRosters = new Map()

/**
 * Record one round's listing. Returns the rows now held.
 *
 * `ids` is what the listing answered, and the two shapes mean different things:
 * `null` is a failed round, `[]` is an authoritative empty one. A failed round
 * must not be passed at all (the caller skips it, so the previous roster
 * survives); an empty array really does mean "nothing is offered", and clearing
 * on it is what makes a switched-off model leave the picker.
 */
/**
 * Record one listing round.
 *
 * A row is kept as `{ id, name }`, not a bare id. The gateway's own listing
 * carries the name the provider publishes ("Qwen3.8-Max · x0.5"), and building
 * the catalog row from the *id* instead turned `qmodel_38max` into "Qmodel
 * 38max" — the same model named one way in the channel settings and another way
 * in the chain editor. Keeping the name is what makes the two agree.
 */
export function setLocalRoster(providerId, ids) {
  const id = text(providerId)
  if (id === '') return 0
  if (!Array.isArray(ids)) return localRosters.get(id)?.length ?? 0
  // No top-level count cap. The gateway's roster is what it is, and a silent
  // `slice` here was the bug that truncated a 1113-model gateway to 1000 rows
  // the user could not select. Individual ids are still bounded (a truncated id
  // could never round-trip to a diallable model) — the list as a whole is not.
  const seen = new Set()
  const clean = []
  for (const raw of ids) {
    // Accept both shapes: a bare id (older callers) and `{ id, name }`.
    const modelId = text(typeof raw === 'string' ? raw : raw?.id).slice(0, 200)
    if (modelId === '' || seen.has(modelId) || isSelfEcho(modelId)) continue
    seen.add(modelId)
    const vision = typeof raw === 'string' ? false
      : raw?.vision === true
        || (Array.isArray(raw?.input) && raw.input.includes('image'))
        || raw?.capabilities?.vision === true
        || raw?.capabilities?.image_input === true
    clean.push({ id: modelId, name: text(typeof raw === 'string' ? '' : raw?.name).slice(0, 120), vision })
  }
  localRosters.set(id, clean)
  return clean.length
}

/**
 * The name the gateway published for one model, or '' when it published none.
 *
 * Separate from `localRosterOf` so the ids-only contract of `modelIdsFor` stays
 * intact: the catalog row asks for the name of the one model it is building.
 */
export function localRosterName(providerId, modelId) {
  const rows = localRosters.get(text(providerId))
  if (!Array.isArray(rows)) return ''
  const id = text(modelId)
  const hit = rows.find(row => row.id === id)
  return hit === undefined ? '' : text(hit.name)
}

/**
 * Whether the gateway said this model can read images.
 *
 * Read from the roster rather than the registry: a channel's registry entry
 * carries no model list at all, so every question about a channel model's
 * capabilities has to be answered from the roster the gateway published.
 */
export function localRosterVision(providerId, modelId) {
  const rows = localRosters.get(text(providerId))
  if (!Array.isArray(rows)) return null
  const hit = rows.find(row => row.id === text(modelId))
  return hit === undefined ? null : hit.vision === true
}

/** The roster last recorded for a local provider, or null if it has none. */
export function localRosterOf(providerId) {
  const id = text(providerId)
  if (id === '') return null
  const rows = localRosters.get(id)
  return rows === undefined ? null : rows
}

/**
 * The plugin's own lane names, spelled out rather than imported.
 *
 * `adapter.js` imports this module, so importing the route constants back from
 * it would be a cycle. These two strings are the adapter's `ROUTE_MAIN` and
 * `ROUTE_REGION`; a change there must be mirrored here, and the self-echo test
 * below is what makes that drift visible rather than silent.
 */
const SELF_LANES = ['our-free-model', 'our-free-model-region']

/**
 * Is this gateway id the plugin's own catalog reflected back at it?
 *
 * The loop this guards: this plugin publishes its catalog (which, once the local
 * gateway is a provider, includes `dsh-channels/…`) on its forwarding port; the
 * channel pack registers that port as a provider named after the lane; the
 * gateway then lists `our-free-model/…`; swallowing that roster re-adds every
 * one of those rows under `dsh-channels/`, so the *next* listing round contains
 * both the originals and their copies. The count grows without bound — the user
 * saw it as 623, then 1113, then a mixed 226.
 *
 * A genuine channel model is never affected, because the pack names its
 * providers after the upstream account (trae, loomy, deepseek-official, …),
 * never after this plugin.
 */
export function isSelfEcho(modelId) {
  const slash = String(modelId ?? '').indexOf('/')
  if (slash <= 0) return false
  return SELF_LANES.includes(String(modelId).slice(0, slash))
}

/** The roster last recorded for a local provider. */
export function localRoster(providerId) {
  const rows = localRosters.get(text(providerId))
  return Array.isArray(rows) ? [...rows] : []
}

/** The ids a provider should be served with, and where that list came from. */
function modelIdsFor(provider, setting) {
  // A local provider's roster is the gateway's state *right now*, not the
  // user's data and not a cache worth a file: the whole point of showing it is
  // that a model switched off upstream leaves the list on the next refresh
  // instead of lingering as a row that errors.
  const local = localProviderFor(provider.id)
  if (local !== null && local.apiKey !== '') {
    const roster = localRosterOf(provider.id)
    // The roster carries `{ id, name }`; this function's contract is ids only,
    // so the names are dropped here and looked up again by `entryOf`. Keeping
    // the shape unchanged is what stops this from rippling into every caller.
    if (roster !== null) return { ids: roster.map(row => row.id), source: 'discovered' }
  }
  const override = stringList(setting?.models)
  if (override.length > 0) return { ids: override, source: 'static' }
  // `discovered` is the optional cache a listing round writes back (see
  // `fetchProviderModels`): rows built from it are the only ones marked
  // 'discovered', so a picker can tell a live roster from a configured one.
  const discovered = stringList(setting?.discovered)
  if (discovered.length > 0) return { ids: discovered, source: 'discovered' }
  return { ids: provider.models.map(model => model.id), source: 'static' }
}

/** A de-duplicated list of non-empty trimmed strings from an untrusted array. */
function stringList(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const ids = []
  for (const raw of value) {
    const id = text(raw)
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

/**
 * One catalog row. Capacities come from the registry's model row where it has
 * them and fall back to the plugin's own defaults where it does not (most rows
 * carry no context window, and none carries an output ceiling — the registry
 * records ids and published capacities, not a serving contract).
 */
function entryOf(provider, modelId, source, defaultContextWindow) {
  const row = provider.models.find(model => model.id === modelId) ?? null
  // 网关清单不带窗口；真实声明的优先，没有则用全局默认上下文兜底
  const contextWindow = number(row?.contextWindow) ?? (Number.isFinite(Number(defaultContextWindow)) && Number(defaultContextWindow) > 0 ? Math.trunc(Number(defaultContextWindow)) : DEFAULT_CONTEXT_WINDOW)
  // 名字的来源有三个，按可信度排序：注册表（一般没有）、网关清单（真实名字，
  // 如「Qwen3.8-Max · x0.5」）、最后才是把 id 机械美化。之前只查了前两个，
  // 所以渠道模型全落到第三个，同一个模型在渠道页和链路编辑器里叫两个名字。
  const published = text(row?.name)
  const fromGateway = localRosterName(provider.id, modelId)
  const label = published !== '' ? published
    : fromGateway !== '' ? fromGateway
      : displayModelName(modelId)
  return {
    id: providerModelId(provider.id, modelId),
    name: `${provider.name} ${label}`,
    // 链路编辑器和模型卡用 label 显示短名字；没有它就只能回落到 id，
    // 于是同一个模型在渠道页和链路里又叫两个名字。
    label,
    channel: AGGREGATE_CHANNEL,
    providerId: provider.id,
    modelId,
    format: provider.format,
    // 网关的模型清单用 `input: ['text','image']` 表示能否看图，不是 `vision`
    // 布尔值。只认 `row.vision` 的结果是每个渠道模型都被判成纯文本，用户看到
    // 链路「只能纯文本」就是这个。
    //
    // 三种来源，先看布尔声明，再看 input 数组；都没有就当作不支持。
    vision: localRosterVision(provider.id, modelId) ?? (row?.vision === true),
    reasoning: row?.reasoning !== false,
    contextWindow,
    // The gateway's model list carries ids and modalities, not a serving
    // contract — there is no published output ceiling to honour. So the row
    // carries the window's *usable* share rather than the plugin's blanket
    // 32K default: a model with a 1M window can serve a long answer, and the
    // old 32K was the plugin's policy rather than the provider's limit.
    //
    // Half the window, because the other half is the prompt. The user's
    // per-model setting (`modelMaxOutputs`) can raise or lower this; see
    // `maxOutputFor`.
    // 网关模型清单不带真实窗口大小。默认给足空间（上限 = 窗口），
    // 让模型能发挥全部实力，而不是一刀切压到 32K。要调低，用总开关 defaultMaxTokens。
    maxOutput: Math.min(DEFAULT_MAX_OUTPUT, contextWindow),
    wire: WIRE_BY_FORMAT[provider.format],
    source,
    // No declared menu, so the free lane's token ladder is the control and the
    // answer owns the whole window: nothing here doubles a ceiling for
    // thinking the provider never promised to stream.
    canDisableThinking: true,
    regionSensitive: false,
  }
}

/**
 * Build catalog entries for every enabled provider/model in the user's config.
 *
 * @param {object} config - the plugin settings' `aggregate` section:
 *   { enabled: boolean, providers: { [providerId]: { enabled, apiKey, baseUrl?, models?: string[], discovered?: string[], addedAt? } } }
 * @returns {Array<object>} entries shaped like other lanes' rows, plus:
 *   { id: 'provider/model', name, channel:'aggregate', providerId, modelId, format, vision, reasoning, contextWindow, maxOutput, wire: 'chat'|'messages'|'responses', source: 'static'|'discovered' }
 */
export function buildAggregateCatalog(config, defaultContextWindow) {
  // The section's own switch: a lane the user turned off contributes no rows at
  // all, whatever the per-provider flags say.
  if (config?.enabled === false) return []
  const providers = config?.providers
  if (!isRecord(providers)) return []
  const entries = []
  for (const [key, setting] of Object.entries(providers)) {
    if (!isRecord(setting) || setting.enabled !== true) continue
    const provider = getProvider(key)
    if (provider === null) continue
    if (!authUsable(provider, setting)) continue
    // A row whose endpoint cannot be composed is a picker entry that can never
    // answer; the registry's placeholder hosts and Azure-without-a-deployment
    // stay out until the user supplies a real base URL.
    if (effectiveChatUrl(provider, setting) === null) continue
    const { ids, source } = modelIdsFor(provider, setting)
    for (const modelId of ids) entries.push(entryOf(provider, modelId, source, defaultContextWindow))
  }
  return entries
}

/** Is this catalog entry an aggregate-lane row? */
export function isAggregateEntry(entry) {
  return entry?.channel === AGGREGATE_CHANNEL
}

/**
 * Resolve one provider's effective settings.
 *
 * Throws an `UpstreamError` whose code is outside the retryable set — the
 * aggregate lane's `LANE_LOCKED` shape: an unknown id, a switched-off provider,
 * an unusable credential flow or a missing key are states the user fixes in the
 * settings page, not transport faults to retry.
 *
 * @param {object} config - the plugin settings' `aggregate` section
 * @param {string} providerId - a registry provider id
 * @returns {{providerId:string, provider:object, apiKey:string, baseUrl:string, format:string, wire:string, chatUrl:string, modelsUrl:string|null, headers:Record<string,string>}}
 */
export function resolveProvider(config, providerId) {
  const id = text(providerId)
  const provider = id === '' ? null : getProvider(id)
  if (provider === null) {
    throw new UpstreamError(`the aggregate lane has no provider "${id === '' ? String(providerId ?? '') : id}"`, CODE.client)
  }
  const setting = settingFor(config, provider.id)
  if (setting?.enabled === false) {
    throw new UpstreamError(`"${provider.name}" is switched off in the aggregate settings`, CODE.client)
  }
  if (provider.auth.kind === 'oauth' || provider.auth.kind === 'adc') {
    throw new UpstreamError(`"${provider.name}" signs in with ${provider.auth.kind}, not with an API key, so the aggregate lane does not serve it`, CODE.credential)
  }
  // A local provider's key lives in the machine's gateway file. The page has
  // nothing to paste it into — the gateway mints it — so it is read from there.
  const local = localProviderFor(provider.id)
  const apiKey = text(setting?.apiKey) !== '' ? text(setting.apiKey) : text(local?.apiKey)
  if (provider.auth.kind === 'apiKey' && apiKey === '') {
    throw new UpstreamError(`"${provider.name}" needs an API key: paste one in the aggregate settings (the provider issues them at ${provider.auth.url})`, CODE.credential)
  }
  // The local gateway's address is the live one the pack bound, not the
  // registry's default: the pack may have moved it.
  const baseUrl = local !== null && local.baseUrl !== '' ? local.baseUrl : effectiveBaseUrl(provider, setting)
  if (baseUrl === '') {
    throw new UpstreamError(`"${provider.name}" has no base URL of its own — set one in the aggregate settings`, CODE.client)
  }
  if (hasPlaceholder(baseUrl)) {
    throw new UpstreamError(`"${provider.name}"'s base URL still carries a registry placeholder — set the real URL in the aggregate settings`, CODE.client)
  }
  const chatUrl = effectiveChatUrl(provider, setting)
  if (chatUrl === null) {
    throw new UpstreamError(`"${provider.name}" has no usable ${provider.format} endpoint`, CODE.client)
  }
  // The provider's own declared headers first, credential last: a provider that
  // ships a `user-agent` (kimchi) or an `anthropic-beta` (minimax-cn) keeps it.
  const headers = defaultHeaders(provider, apiKey)
  if (headers['user-agent'] === undefined) headers['user-agent'] = USER_AGENT
  return {
    providerId: provider.id,
    provider,
    apiKey,
    baseUrl,
    format: provider.format,
    wire: WIRE_BY_FORMAT[provider.format],
    chatUrl,
    modelsUrl: effectiveModelsUrl(provider, setting),
    headers,
  }
}

/**
 * Remove a credential from anything that may reach a message.
 *
 * Providers echo credentials back — a 401 body routinely repeats the rejected
 * key — and this text is folded into failure messages the harness writes to its
 * durable session log. The comparison is a plain substring search because the
 * secret is known verbatim; there is nothing to normalise.
 */
function redact(value, apiKey) {
  let source = String(value ?? '')
  const key = text(apiKey)
  if (key === '') return source
  // Two spellings, because the text may already be JSON-encoded when it is
  // redacted: a key containing a quote or a backslash appears escaped there and
  // a raw-substring search would walk past it.
  const escaped = JSON.stringify(key).slice(1, -1)
  for (const needle of escaped === key ? [key] : [key, escaped]) {
    if (source.includes(needle)) source = source.split(needle).join('[redacted]')
  }
  return source
}

/**
 * Classify an upstream refusal, with the credential scrubbed out of whatever
 * the provider's body said about it.
 *
 * The body is redacted before it is truncated: slicing first could cut a key in
 * half and leave the front of it in the snippet.
 */
function classifyUpstream(status, bodyText, retryAfterMs, apiKey) {
  const safe = redact(bodyText, apiKey)
  let payload
  try { payload = JSON.parse(safe) } catch { payload = { error: { message: safe.slice(0, 300) || `HTTP ${status}` } } }
  const failure = classifyFailure(status, payload, retryAfterMs)
  // The classifier copies the envelope's own strings onto the error (`message`,
  // and the machine-readable `type`), so both are scrubbed: a hostile or merely
  // clumsy provider could echo the credential in either.
  for (const field of ['message', 'type']) {
    if (typeof failure[field] === 'string') failure[field] = redact(failure[field], apiKey)
  }
  return failure
}

/** `Retry-After` seconds -> milliseconds, the conversion every poster applies. */
function retryAfterMs(response) {
  const seconds = Number(response.headers.get('retry-after'))
  return Number.isFinite(seconds) && seconds > 0 ? Math.trunc(seconds * 1000) : undefined
}

/**
 * Fetch a provider's live model list when it declares a models endpoint;
 * returns ids, or null when the provider is unknown/unconfigured, declares no
 * listing, or the listing cannot be read.
 *
 * An authoritative empty listing returns `[]`, not null: the caller can then
 * clear a persisted roster, while a failed round keeps it — the same discipline
 * the Kilo channel's roster already follows.
 */
export async function fetchProviderModels(config, providerId, { signal, timeoutMs = LISTING_TIMEOUT_MS } = {}) {
  let resolved
  try { resolved = resolveProvider(config, providerId) } catch { return null }
  if (resolved.modelsUrl === null) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  timer.unref?.()
  let callerAborted = false
  const onCallerAbort = () => { callerAborted = true; controller.abort() }
  signal?.addEventListener('abort', onCallerAbort, { once: true })
  try {
    const response = await egressFetch(resolved.modelsUrl, {
      headers: { ...resolved.headers, accept: 'application/json' },
      redirect: 'error',
      signal: controller.signal,
    })
    if (!response.ok) return null
    const body = await response.text()
    let payload
    try { payload = JSON.parse(body) } catch { return null }
    // Rows, not ids: the caller records the roster and the names together.
    return modelRowsFrom(payload)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', onCallerAbort)
  }
}

/**
 * Verify a key with a cheap non-generating call: the provider's model listing.
 * Never throws — the settings page shows the answer, and a probe that throws is
 * a probe the page has to guard.
 *
 * A provider that declares no listing (Anthropic, OpenAI, …) cannot be verified
 * without spending a generation, and this lane does not spend the user's money
 * behind their back: the answer says so instead of guessing at a URL.
 *
 * @returns {Promise<{ok:boolean, status:number, message:string, modelCount?:number}>}
 */
export async function testProvider(config, providerId, { signal, timeoutMs = LISTING_TIMEOUT_MS } = {}) {
  let resolved
  try {
    resolved = resolveProvider(config, providerId)
  } catch (error) {
    return { ok: false, status: 0, message: String(error?.message ?? error) }
  }
  if (resolved.modelsUrl === null) {
    return {
      ok: false,
      status: 0,
      message: `"${resolved.provider.name}" declares no model listing, so its key cannot be verified without spending a generation`,
    }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  timer.unref?.()
  let callerAborted = false
  const onCallerAbort = () => { callerAborted = true; controller.abort() }
  signal?.addEventListener('abort', onCallerAbort, { once: true })
  try {
    const response = await egressFetch(resolved.modelsUrl, {
      headers: { ...resolved.headers, accept: 'application/json' },
      redirect: 'error',
      signal: controller.signal,
    })
    const body = await response.text().catch(() => '')
    if (!response.ok) {
      const failure = classifyUpstream(response.status, body, retryAfterMs(response), resolved.apiKey)
      return { ok: false, status: response.status, message: failure.message }
    }
    let payload
    try { payload = JSON.parse(redact(body, resolved.apiKey)) } catch { payload = null }
    const ids = modelIdsFrom(payload)
    if (ids === null) {
      return { ok: false, status: response.status, message: `the listing answered HTTP ${response.status} but its shape was not recognised` }
    }
    return { ok: true, status: response.status, message: `the key is accepted; ${ids.length} model(s) listed`, modelCount: ids.length }
  } catch (error) {
    if (callerAborted || signal?.aborted === true) return { ok: false, status: 0, message: 'request aborted' }
    if (error?.name === 'AbortError') return { ok: false, status: 0, message: `the provider did not answer within ${timeoutMs}ms` }
    return { ok: false, status: 0, message: redact(`the provider could not be reached: ${error?.message ?? error}${transportCause(error)}`, resolved.apiKey) }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', onCallerAbort)
  }
}

/**
 * Read a model-listing document into ids, or null when the shape is not a
 * listing at all.
 *
 * Tolerant on purpose: the registry's endpoints speak several dialects — the
 * OpenAI `{data:[{id}]}`, Cohere's `{models:[{name}]}`, Ollama's
 * `{models:[{name}]}`, DeepInfra's `[{model_name}]` — and a row's id is the
 * first of those fields it actually carries.
 */
/**
 * The same listing, keeping the published name beside each id.
 *
 * `modelIdsFrom` predates the local providers and is used by callers that only
 * want ids; this one exists so the local roster can carry the name the gateway
 * publishes, which is the name the user reads everywhere else on the page.
 */
function modelRowsFrom(payload) {
  const rows = Array.isArray(payload) ? payload
    : Array.isArray(payload?.data) ? payload.data
      : Array.isArray(payload?.models) ? payload.models
        : null
  if (rows === null) return null
  const seen = new Set()
  const out = []
  for (const row of rows) {
    let id = ''
    let name = ''
    if (typeof row === 'string') id = text(row)
    else if (isRecord(row)) {
      for (const field of ['id', 'name', 'model', 'model_name']) {
        id = text(row[field])
        if (id !== '') break
      }
      // Only take `name` when `id` came from the `id` field; a row whose id was
      // read out of `name` has no separate display name to report.
      name = text(row.id) === id ? text(row.name) : ''
    }
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      name,
      vision: isRecord(row) && (row.vision === true
        || (Array.isArray(row.input) && row.input.includes('image'))
        || row.capabilities?.vision === true
        || row.capabilities?.image_input === true),
    })
  }
  return out
}

function modelIdsFrom(payload) {
  const rows = Array.isArray(payload) ? payload
    : Array.isArray(payload?.data) ? payload.data
      : Array.isArray(payload?.models) ? payload.models
        : null
  if (rows === null) return null
  const seen = new Set()
  const ids = []
  for (const row of rows) {
    let id = ''
    if (typeof row === 'string') id = text(row)
    else if (isRecord(row)) {
      for (const field of ['id', 'name', 'model', 'model_name']) {
        id = text(row[field])
        if (id !== '') break
      }
    }
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

/**
 * POST one streaming completion to the provider and push raw SSE `data:`
 * payloads to `onData`.
 *
 * Catalog ids include the provider namespace; the provider only accepts its
 * own bare model id. When modelId is supplied it overrides body.model for
 * object and serialized JSON bodies alike. Routed bodies get `stream:true`;
 * a serialized body without modelId is posted as given. The response's shape,
 * not its Content-Type, decides how it is read, and the caller's signal is
 * the only deadline owner besides the shared readers' idle budget.
 *
 * A JSON answer to a streamed request is normalised into the frame sequence
 * the row's wire decodes: chat chunks for `chat`, Anthropic events for
 * `messages`, Responses events for `responses`.
 *
 * @param {object} options
 * @param {object} options.config - the plugin settings' `aggregate` section
 * @param {string} options.providerId - registry provider id
 * @param {string} [options.modelId] - the bare outbound model id and label for synthesised frames
 * @param {object|string} options.body - the request body the caller built for this wire
 * @param {string} [options.session] - the stable upstream session id for this conversation; rides `x-session-id` so a provider that keeps per-session state cannot merge concurrent conversations
 * @param {AbortSignal} [options.signal]
 * @param {(payload: string) => void} options.onData - one `data:` payload, in order
 * @param {number} [options.timeoutMs] - idle budget handed to the shared readers
 * @returns {Promise<{status:number}>}
 */
export async function postAggregateStreamed({ config, providerId, modelId, body, session, signal, onData, timeoutMs = TURN_TIMEOUT_MS }) {
  const resolved = resolveProvider(config, providerId)
  const model = text(modelId)
  let outbound = body
  if (typeof outbound === 'string' && model !== '') {
    try { outbound = JSON.parse(outbound) }
    catch { throw new UpstreamError('aggregate request body is not valid JSON', CODE.client) }
    if (!isRecord(outbound)) throw new UpstreamError('aggregate request body must be a JSON object', CODE.client)
  }
  const bodyText = typeof outbound === 'string' ? outbound
    : JSON.stringify({ ...outbound, ...(model === '' ? {} : { model }), stream: true })
  let response
  try {
    response = await egressFetch(resolved.chatUrl, {
      method: 'POST',
      headers: {
        ...resolved.headers,
        accept: 'text/event-stream',
        // The provider's gateway either ignores this or uses it to keep this
        // conversation's state separate from concurrent ones on the same key —
        // the free lane's session dimension, without its fingerprint family.
        ...(text(session) === '' ? {} : { 'x-session-id': text(session) }),
      },
      body: bodyText,
      redirect: 'error',
      signal,
    })
  } catch (error) {
    if (signal?.aborted === true || error?.name === 'AbortError') throw new UpstreamError('request aborted', CODE.aborted)
    throw new UpstreamError(
      `model request to ${resolved.provider.name} failed: ${redact(error?.message ?? error, resolved.apiKey)}${transportCause(error)}`,
      CODE.transport)
  }

  const setRetry = retryAfterMs(response)
  if (!response.ok) {
    const refusal = await response.text().catch(() => '')
    throw classifyUpstream(response.status, refusal, setRetry, resolved.apiKey)
  }
  if (response.body === null) throw new UpstreamError('model stream returned no body', CODE.empty)

  const head = await readHead(response.body, SNIFF_BYTES, { signal, timeoutMs })
  const shape = sniffBody(head.text)
  if (shape === 'empty') throw new UpstreamError('model stream returned no body', CODE.empty)
  if (shape === 'sse') {
    // Raw payloads, straight through: the wire's own decoder reads them, so
    // nothing is rewritten between the provider and the harness.
    await readSse(replayStream(head), onData, signal, timeoutMs)
    return { status: response.status }
  }

  // A provider that answered a stream request with one JSON document. Fold the
  // whole answer in, then emit the frame sequence its wire's decoder expects.
  let rawText = head.text
  if (!head.done) {
    try {
      while (true) {
        const row = await head.reader.read()
        if (row.done) break
        if (row.value !== undefined) rawText += head.decoder.decode(row.value, { stream: true })
      }
    } catch (error) {
      await head.reader.cancel().catch(() => {})
      throw classifyStreamFailure(error, signal)
    }
  }
  rawText += head.decoder.decode()
  let payload
  try {
    payload = JSON.parse(redact(rawText, resolved.apiKey))
  } catch {
    // A 200 body that is not JSON is a hop speaking for the provider. Markup is
    // a front proxy (a WAF page, a CDN error), and replaying the identical body
    // draws it again — so it is not retryable SERVER.
    if (/^\s*<(!doctype|html[\s>])/i.test(rawText)) {
      throw new UpstreamError(
        `the provider's front proxy answered HTTP ${response.status} with an HTML error page`,
        CODE.client, { status: response.status })
    }
    throw new UpstreamError(`unexpected non-stream response: ${redact(rawText, resolved.apiKey).slice(0, 200)}`, CODE.server, { status: response.status })
  }
  if (payload?.error !== undefined || payload?.type === 'error') {
    throw classifyUpstream(response.status, rawText, setRetry, resolved.apiKey)
  }
  for (const frame of synthesisedFrames(resolved.wire, payload, model)) onData(frame)
  return { status: response.status }
}

/**
 * The frames one JSON answer turns into, in the vocabulary of the row's wire.
 *
 * Each wire gets a terminal frame, always: a decoder that sees no terminal
 * event reads a finished turn as a stream the provider cut, which the harness
 * answers with a retry.
 */
function synthesisedFrames(wire, payload, model) {
  if (wire === 'messages') return anthropicFrames(payload, model)
  if (wire === 'responses') return responsesFrames(payload, model)
  return chatFrames(payload, model)
}

/** One `chat.completion.chunk` per field the chat decoder reads. */
function chatFrames(payload, model) {
  const choice = payload?.choices?.[0] ?? {}
  const message = choice.message ?? {}
  const frames = []
  const head = { id: text(payload?.id) || 'aggregate', object: 'chat.completion.chunk', created: number(payload?.created) ?? Math.floor(Date.now() / 1000), model }
  const reasoning = typeof message.reasoning_content === 'string' ? message.reasoning_content
    : typeof message.reasoning === 'string' ? message.reasoning : ''
  if (reasoning !== '') {
    frames.push(JSON.stringify({ ...head, choices: [{ index: 0, delta: { role: 'assistant', reasoning_content: reasoning }, finish_reason: null }] }))
  }
  const content = typeof message.content === 'string' ? message.content
    : Array.isArray(message.content) ? message.content.map(part => (typeof part?.text === 'string' ? part.text : '')).join('') : ''
  if (content !== '') {
    frames.push(JSON.stringify({ ...head, choices: [{ index: 0, delta: { role: 'assistant', content }, finish_reason: null }] }))
  }
  let index = 0
  for (const call of Array.isArray(message.tool_calls) ? message.tool_calls : []) {
    frames.push(JSON.stringify({
      ...head,
      choices: [{
        index: 0,
        delta: {
          tool_calls: [{
            index,
            id: text(call?.id) || `call_${index}`,
            type: 'function',
            function: { name: text(call?.function?.name), arguments: typeof call?.function?.arguments === 'string' ? call.function.arguments : '' },
          }],
        },
        finish_reason: null,
      }],
    }))
    index += 1
  }
  frames.push(JSON.stringify({
    ...head,
    choices: [{ index: 0, delta: {}, finish_reason: text(choice.finish_reason) || 'stop' }],
    ...payload?.usage === undefined ? {} : { usage: payload.usage },
  }))
  return frames
}

/** One Anthropic event sequence per block, plus the terminal pair. */
function anthropicFrames(payload, model) {
  const usage = isRecord(payload?.usage) ? payload.usage : undefined
  const frames = [JSON.stringify({
    type: 'message_start',
    message: {
      id: text(payload?.id) || 'aggregate',
      type: 'message',
      role: 'assistant',
      model,
      ...usage === undefined ? {} : { usage },
    },
  })]
  const blocks = Array.isArray(payload?.content) ? payload.content : []
  blocks.forEach((block, index) => {
    const type = text(block?.type)
    if (type === 'tool_use') {
      frames.push(JSON.stringify({ type: 'content_block_start', index, content_block: { type: 'tool_use', id: text(block?.id) || `toolu_${index}`, name: text(block?.name) } }))
      frames.push(JSON.stringify({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block?.input ?? {}) } }))
    } else if (type === 'thinking' || type === 'redacted_thinking') {
      frames.push(JSON.stringify({ type: 'content_block_start', index, content_block: { type } }))
      const thinking = typeof block?.thinking === 'string' ? block.thinking : ''
      if (thinking !== '') frames.push(JSON.stringify({ type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking } }))
    } else {
      frames.push(JSON.stringify({ type: 'content_block_start', index, content_block: { type: type === '' ? 'text' : type } }))
      const value = typeof block?.text === 'string' ? block.text : ''
      if (value !== '') frames.push(JSON.stringify({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: value } }))
    }
    frames.push(JSON.stringify({ type: 'content_block_stop', index }))
  })
  frames.push(JSON.stringify({
    type: 'message_delta',
    delta: { stop_reason: text(payload?.stop_reason) || 'end_turn', stop_sequence: payload?.stop_sequence ?? null },
    ...usage === undefined ? {} : { usage: { output_tokens: number(usage.output_tokens) ?? 0 } },
  }))
  frames.push(JSON.stringify({ type: 'message_stop' }))
  return frames
}

/** One Responses event sequence per output item, then the terminal frame. */
function responsesFrames(payload, model) {
  const frames = []
  const output = Array.isArray(payload?.output) ? payload.output : []
  output.forEach((item, outputIndex) => {
    const type = text(item?.type)
    if (type === 'reasoning') {
      const summary = Array.isArray(item?.summary) ? item.summary : []
      const delta = summary.map(part => (typeof part?.text === 'string' ? part.text : '')).join('')
      if (delta !== '') frames.push(JSON.stringify({ type: 'response.reasoning_summary_text.delta', item_id: text(item?.id), output_index: outputIndex, delta }))
      return
    }
    if (type === 'message') {
      const content = Array.isArray(item?.content) ? item.content : []
      const delta = content.map(part => (typeof part?.text === 'string' ? part.text : '')).join('')
      if (delta !== '') frames.push(JSON.stringify({ type: 'response.output_text.delta', item_id: text(item?.id), output_index: outputIndex, delta }))
      return
    }
    if (type === 'function_call') {
      frames.push(JSON.stringify({ type: 'response.output_item.added', output_index: outputIndex, item }))
      frames.push(JSON.stringify({
        type: 'response.function_call_arguments.delta',
        item_id: text(item?.id),
        output_index: outputIndex,
        delta: typeof item?.arguments === 'string' ? item.arguments : '',
      }))
    }
  })
  frames.push(JSON.stringify({ type: 'response.completed', response: { ...payload, model: text(payload?.model) || model } }))
  return frames
}
