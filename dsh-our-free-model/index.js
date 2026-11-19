/**
 * Our Free Model — plugin entry (Host half).
 *
 * Wiring: one adapter instance, two provider routes (usable now / region-limited
 * on this egress), a live-catalog + availability-probe loop behind them, the
 * browser-facing JSON API the settings page reads, and the OpenAI-compatible
 * forward listener.
 *
 * On top of the model lane the plugin owns a small distribution channel of its
 * own: a remote announcement feed the repository owner publishes by pushing a
 * JSON document, an in-app self-updater that verifies and installs new releases
 * from the same repository, and a self hot-reload that swaps the running plugin
 * for the code now on disk. All three report to the browser over one
 * Server-Sent-Events route, because the kernel has no notification service and
 * the settings page should not have to poll.
 *
 * Every harness facility is reached through `ctx`, and only the one the plugin
 * cannot exist without is declared in `inject`, so a composition that omits the
 * rest degrades a feature rather than failing the plugin: no web server means no
 * in-app dashboard, no attachments means image blocks fall back to the text
 * projection the runtime already performs. See `inject` below.
 *
 * @module index.js
 */

import { snapshot as failureSnapshot, forget as forgetFailure } from './src/route/memory.js'
import { cachedCapability, forgetCapability, listCapabilities, saveCapability } from './src/route/capabilities.js'
import { probeCapabilities } from './src/route/probe.js'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { externalUrl, openExternal } from './src/open-external.js'
import { ROUTE_LABELS, ROUTE_MAIN, ROUTE_REGION } from './src/adapter.js'
import { DATA_DIR_NAME, resolveDshHome, publicModelVisibility, validateModelVisibility, isModelHidden, publicDevices, publicDeviceRows, MAX_DEVICES, hiddenPeerIds } from './src/store.js'
import { isEacEntry, isKiloEntry } from './src/catalog.js'
import { STATE } from './src/probe.js'
import { generateKey, rankLanAddresses, startForwardServer, startLanRelay } from './src/forward.js'
import { chanGatewayCredential, chanGatewayEnabled, chanGatewayPort, startChanRelay } from './src/chan-relay.js'
import { CODE, UpstreamError } from './src/http.js'
import { egressActive, egressFetch, outletLabel, readOutletSelection, startEgressRelay } from './src/egress.js'
import { directFetch } from './src/eac.js'
import { clearEacUser, readEacUser, writeEacUser } from './src/eac-user.js'
import { createEacLoginPoller } from './src/eac-login.js'
import { unlockSealedLane } from './src/vault.js'
import { DEFAULT_LEVEL, budgetLadder, hasDeclaredEffortMenu } from './src/effort.js'
import { modelAvailability } from './src/model-test.js'
import { AnnouncementFeed } from './src/feed.js'
import { createPickStats } from './src/picks.js'
import { PluginUpdater, installationIsManaged } from './src/updater.js'
import { selfReload, watchPackage, isReloading, canSafelyHotReload } from './src/reload.js'
import { createPushHub } from './src/push.js'
import { rejectionFor, isLoopbackHost, connectionAdmissionView } from './src/trust.js'
import { resolveAttributionUserAgent } from './adapter/kernel.js'
import { buildAggregateCatalog, fetchProviderModels, isAggregateEntry, testProvider } from './src/aggregate.js'
import { buildComboCatalog, comboId, COMBO_STRATEGIES, isComboEntry, normalizeCombos, pruneRotation } from './src/combos.js'
import { getProvider, listProviders } from './src/providers/index.js'
import { addSavings, describeSavingsTotal, emptySavings, saverConfig, savingsPercent } from './src/token-saver.js'
import { CAVEMAN_LEVELS, PONYTAIL_LEVELS } from './src/token-saver.js'
import { OPTIMIZATIONS } from './src/local-optimize.js'
import { createModelRuntime, createRuntimeStores } from './src/core/runtime.js'
import { createSubscriptions } from './src/subscriptions.js'
import { createSubscriptionRuntime } from './src/subscription-completion.js'
import { isSubscriptionEntry } from './src/subscription-adapter.js'
import { createMagpieEngine } from './src/magpie-engine.js'
import { createMagpieModels, combineSubscriptionRuntimes } from './src/magpie-models.js'
import { DISCLAIMER, DISCLAIMER_VERSION, disclaimerAcknowledged } from './src/disclaimer.js'
import { configureLocalProviders, localProviderFor } from './src/local-providers.js'
import { createToterLane } from './src/toter.js'
import { createXlhLane } from './src/xlh.js'

export { fromOpenAiMessages } from './src/core/completion.js'
import { buildStats } from './src/core/stats.js'
export { buildStats }

export const name = 'our-free-model'

/** The installed package directory — the self-updater and hot reload operate here. */
const PKG_URL = new URL('./', import.meta.url)
const PKG_DIR = fileURLToPath(PKG_URL)
const ENTRY_URL = new URL('index.js', import.meta.url).href

/** Published version of the installed package, read once at load. */
function readPackageVersion() {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8')).version ?? '')
  } catch {
    return ''
  }
}

// Bind the version to this module generation. Re-registering cached old exports
// after a failed reload must not pick up the new package.json still on disk.
export const version = readPackageVersion()

/**
 * `llm` is what the plugin exists for, so it is the only hard requirement of the
 * plugin itself.
 *
 * Cordis withholds from a context any service its fiber does not name in
 * `inject`, and keeps that fiber PENDING while a named one is absent — which is
 * how v1.2.1 stayed permanently inactive on a composition with no HTTP server,
 * the surface issue #4 reported. So nothing else may be named here: a headless
 * composition would rather serve models without a settings page than serve
 * nothing.
 *
 * What that costs and what still works:
 * - `webServer` — the in-app dashboard and the SSE push channel. Reached through
 *   a nested `ctx.inject` fiber (see the browser-facing API section), which pends
 *   on its own and never blocks the lane above.
 * - `timer` (`ctx.interval`) — nothing. The background loops are plain unref'd
 *   timers (see `every`), because reading a mixin off an undeclared service
 *   throws rather than answering `undefined`.
 * - `connection`, `attachments` — one feature each: the fence falls back to its
 *   structural replica, image blocks to the text projection. Both are read with
 *   `ctx.get()`, which is the opportunistic lookup that answers `undefined`.
 */
export const inject = ['llm']

/** Where the plugin's own announcement copy lives; bump it to re-announce. */
export const ANNOUNCEMENT_VERSION = '2026-10-17.3'

/**
 * Who owns the plugin's bytes — the distribution mode:
 *
 * - `self` (default): the plugin updates itself from its repository, publishes
 *   its announcement feed, and hot-reloads, exactly as before.
 * - `managed`: the plugin arrived through a distribution pack (an EAC
 *   integration pack, a Mojobox install). The pack manager owns the bytes now,
 *   so the in-app updater, the announcement channel and the hot reload stand
 *   down — two writers to one installed directory is a corrupted install. The
 *   model lane is untouched; this is about who ships the code, not what it does.
 *
 * `config.distribution` (what a pack's bundle patch passes) outranks the
 * settings file, and the settings API never accepts the field back, so an
 * install that shipped managed stays managed.
 */
const MANAGED_MESSAGE = 'this installation is managed; updates are handled by the pack that installed it'

/** Effective distribution mode: config override first, then the settings file. */
function distributionOf(config, settings) {
  if (config?.distribution === 'managed' || settings.get().distribution === 'managed') return 'managed'
  return 'self'
}

export function apply(ctx, config) {
  const logger = ctx.logger ?? console
  const home = resolveDshHome()
  const dataDir = path.resolve(home, DATA_DIR_NAME)
  fs.mkdirSync(dataDir, { recursive: true })
  const packageVersion = version

  // A hot reload re-enters apply with fresh stores; the generation counter lives
  // on globalThis so the new instance knows it replaced a predecessor, and does
  // the post-swap bookkeeping itself (the old closure must not touch stores
  // after its own dispose — that would race the new instance's writes).
  const generation = (globalThis[Symbol.for('our-free-model.generation')] ?? 0) + 1
  globalThis[Symbol.for('our-free-model.generation')] = generation

  const stores = createRuntimeStores({ dataDir, logger })
  const { settings, stats, availability } = stores

  if (generation > 1) {
    settings.update({ reloadedAt: Date.now(), reloadCount: generation - 1 })
    settings.flush()
  }

  /** `managed` stands down everything that would rewrite the installed bytes. */
  const distribution = distributionOf(config, settings)
  const managed = distribution === 'managed'
    || installationIsManaged(PKG_DIR)

  let forward = null
  let forwardError = ''
  // Non-fatal: the listener is up, but not where the settings asked for it.
  let forwardNotice = ''
  /** The optional LAN relay: a second door, with a key of its own. */
  let relay = null
  let relayError = ''
  /** The optional egress outlet (subscription or single client), off by
   *  default. Named `outlet*` so the `egress` IP/country snapshot stays clear. */
  let outletRelay = null
  let outletError = ''
  /** Last reading of the outlet's own view of itself, cached for `/summary`. */
  let outletNode = { node: '', delayMs: 0, at: 0 }

  // ── the co-paid lane ────────────────────────────────────────────────────────
  /**
   * The sealed lane is invisible until the host gate passes and the seal opens,
   * both re-checked per use. Its roster persists under `sealIds` in the catalog
   * store so a desktop restart offline still shows what it served last. A host
   * the gate refuses never exposes that list through the runtime, and no
   * entry or request of the lane is observable — but the
   * persisted list survives the refusal, and the refusal itself is logged, so
   * an empty EAC group has a reason in the log instead of silence.
   */
  const profileNameOf = () => {
    const context = typeof ctx.get === 'function' ? ctx.get('profileContext') : undefined
    return typeof context?.name === 'string' ? context.name : undefined
  }
  const sealedCredentialOf = () => unlockSealedLane({ profileName: profileNameOf() })

  // ── the pool snapshot (settings-page gauge) ─────────────────────────────────
  // The co-paid gateway publishes aggregate, non-sensitive numbers (provisioned
  // capacity, live traffic) at `{mount}/pool`; this proxy exists so the browser
  // never needs the gateway URL — the seal stays server-side. Thirty seconds
  // of server-side cache keeps a settings page that re-mounts often from
  // turning into a request flood, while staying fresh enough for the load
  // verdict to mean something. A host without the lane — or a gateway that
  // does not answer — throws a tagged reason, and the route answers 404 with
  // that reason, which the client shows as a muted diagnostic line. The
  // outbound hop rides directFetch, the lane's own node:http(s) transport: if
  // global fetch is wrapped or broken in this composition, the lane still is.
  const poolError = reason => Object.assign(new Error(`pool: ${reason}`), { code: 'POOL_UNAVAILABLE', reason })
  // A snapshot this young still describes the same day; under load the panel
  // shows it rather than blanking while the gateway is slow to answer.
  const POOL_STALE_MS = 10 * 60_000
  let poolCache = { at: 0, data: null }
  async function fetchPoolSnapshot() {
    if (poolCache.data !== null && Date.now() - poolCache.at < 30_000) return poolCache.data
    const credential = sealedCredentialOf()
    if (credential === null || credential.mode !== 'worker') throw poolError('no-lane')
    const gatewayRoot = credential.base.replace(/\/v1\/?$/, '')
    const controller = new AbortController()
    // The gateway may be genuinely slow when it is saturated (that is what the
    // verdict is about); twenty seconds is the patience this hop gets.
    const timer = setTimeout(() => controller.abort(), 20_000)
    timer.unref?.()
    try {
      const response = await directFetch(`${gatewayRoot}/pool`, { headers: { accept: 'application/json' }, signal: controller.signal })
      if (!response.ok) throw poolError('gateway-status')
      const data = await response.json()
      // The gateway may answer a degraded snapshot: stars unreachable means
      // pool/poolSource come back null/'unavailable' while the live counters
      // stay real. That is still a valid snapshot — only the in-flight core
      // is required, and the panel renders the rest as it finds it.
      if (data?.ok !== true || !Number.isFinite(data.inflight)) throw poolError('malformed')
      poolCache = { at: Date.now(), data }
      return data
    } catch (error) {
      if (poolCache.data !== null && Date.now() - poolCache.at < POOL_STALE_MS) return poolCache.data
      throw error?.code === 'POOL_UNAVAILABLE' ? error : poolError('unreachable')
    } finally {
      clearTimeout(timer)
    }
  }

  // ── the GitHub authorization gate on the co-paid lane ───────────────────────
  // One per-user token (src/eac-user.js) is what the gateway's GitHub gate
  // mints after login + star, and these four hops are the settings page's whole
  // relationship with that gate. The token never reaches the browser: the page
  // sees a login name and a verdict, the file and the signed wire keep the
  // credential. `cached` is the sync bit /summary can carry.
  const eacAuthCache = { at: 0, data: { available: false, authorized: false, login: '' } }
  const eacAuthRootOf = credential => credential.base.replace(/\/v1\/?$/, '')
  async function eacAuthStatus() {
    const credential = sealedCredentialOf()
    if (credential === null || credential.mode !== 'worker') {
      return { available: false, authorized: false, login: '', mode: credential?.mode ?? null }
    }
    const local = readEacUser()
    const base = {
      available: true,
      mode: 'worker',
      local: local !== null,
      login: local?.login ?? '',
      avatar: local?.avatar ?? '',
      savedAt: local?.savedAt ?? 0,
    }
    try {
      const response = await directFetch(`${eacAuthRootOf(credential)}/auth/status`, {
        headers: { accept: 'application/json', ...(local === null ? {} : { 'x-ofm-user': local.token }) },
        signal: AbortSignal.timeout(15_000),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || data === null) throw new Error('bad answer')
      const result = {
        ...base,
        configured: data.configured === true,
        required: data.required === true,
        authorized: data.authorized === true,
        login: typeof data.login === 'string' && data.login !== '' ? data.login : base.login,
        avatar: typeof data.avatar === 'string' && data.avatar !== '' ? data.avatar : base.avatar,
        starred: data.starred === true,
        lastCheck: Number.isFinite(data.lastCheck) ? data.lastCheck : 0,
        reason: typeof data.reason === 'string' ? data.reason : null,
        repo: typeof data.repo === 'string' ? data.repo : '',
        checkedAt: Date.now(),
      }
      eacAuthCache.at = Date.now()
      eacAuthCache.data = result
      return result
    } catch {
      // The gateway did not answer: report what this machine holds, marked
      // unverified, rather than claiming an authorization nobody confirmed.
      const fallback = { ...base, authorized: local !== null, unverified: true, checkedAt: Date.now() }
      eacAuthCache.at = Date.now()
      eacAuthCache.data = fallback
      return fallback
    }
  }
  const eacLoginPoller = createEacLoginPoller({
    credentialOf: sealedCredentialOf, fetch: directFetch,
    readUser: readEacUser, writeUser: writeEacUser,
    onSaved: saved => {
      eacAuthCache.data = { ...eacAuthCache.data, available: true, local: true, authorized: true, login: saved.login, avatar: saved.avatar, savedAt: saved.savedAt }
    },
  })
  const eacAuth = {
    /** Fresh read; the settings page calls this on mount and after actions. */
    status: eacAuthStatus,
    /** The last verdict, for the sync /summary document. */
    cached: () => eacAuthCache.data,
    /** Begin a login: mint the link code, hand the URL to the system browser. */
    async start() {
      const credential = sealedCredentialOf()
      if (credential === null || credential.mode !== 'worker') return { error: 'no-lane' }
      const link = crypto.randomBytes(24).toString('base64url')
      const url = `${eacAuthRootOf(credential)}/auth/github/start?link=${link}`
      const prepared = await eacLoginPoller.prepare(link)
      if (prepared.error !== undefined) return prepared
      return { url, link, opened: await openExternal(url) }
    },
    /** Collect the token the browser flow just produced. */
    poll: link => eacLoginPoller.poll(link),
    cancel: link => eacLoginPoller.cancel(link),
    /** Revoke server-side, then forget locally. Local removal is the part that
     * must always happen — a gateway that cannot be reached must not leave the
     * user logged in on this machine. */
    async logout() {
      eacLoginPoller.reset()
      const credential = sealedCredentialOf()
      const local = readEacUser()
      if (local !== null && credential !== null && credential.mode === 'worker') {
        try {
          await directFetch(`${eacAuthRootOf(credential)}/auth/logout`, {
            method: 'POST',
            headers: { accept: 'application/json', 'x-ofm-user': local.token },
            signal: AbortSignal.timeout(8000),
          })
        } catch { /* local removal below is what the user asked for */ }
      }
      const cleared = clearEacUser()
      eacAuthCache.data = { available: credential !== null && credential.mode === 'worker', authorized: false, login: '', local: false }
      return { ok: cleared }
    },
  }

  // ── push channel ────────────────────────────────────────────────────────────
  const push = createPushHub({ logger })

  /** Set of announcement ids the user has acknowledged. */
  const ackedIds = () => new Set(Array.isArray(settings.get().announcementsAcked) ? settings.get().announcementsAcked : [])

  const feed = new AnnouncementFeed({
    settings: () => settings.get(),
    cacheFile: path.join(dataDir, 'feed.json'),
    onArrival: items => {
      push.emit('announcements', { items, unread: feedView().unread })
      refreshUpdatePush?.()
    },
    log: message => logger.info?.(message),
  })
  feed.load()

  // The recommendation page's star counts. Not part of the feed: the feed is
  // the owner's channel to the user, this is a read of GitHub's public numbers,
  // and a failure here only ever costs the page its figures.
  const picks = createPickStats({
    cacheFile: path.join(dataDir, 'picks.json'),
    log: message => logger.info?.(message),
  })

  /**
   * The announcement view the settings page reads. A managed install polls no
   * feed and caches no copy — the pack speaks for the plugin — so its view is a
   * fixed empty one that names its source honestly.
   */
  const MANAGED_FEED_VIEW = { items: [], unread: 0, fetchedAt: 0, source: 'managed', error: '', lastError: '' }
  function feedView() {
    return managed ? MANAGED_FEED_VIEW : feed.view({ ackedIds: ackedIds() })
  }

  const updater = new PluginUpdater({
    pkgDir: PKG_DIR,
    dataDir,
    settings: () => settings.get(),
    log: message => logger.info?.(message),
    runningVersion: packageVersion,
  })
  /** Update versions we have already pushed a notification for. */
  let updateNotifiedFor = typeof settings.get().updateNotifiedFor === 'string' ? settings.get().updateNotifiedFor : ''

  /** Push an `update` event once per version (manual checks force a re-push). */
  function pushUpdate(force = false) {
    if (disposed || managed) return
    const status = updater.status()
    if (status.available !== true || status.latest === '') return
    if (!force && status.latest === updateNotifiedFor) return
    updateNotifiedFor = status.latest
    settings.update({ updateNotifiedFor: status.latest })
    push.emit('update', { current: status.current, latest: status.latest, notes: status.notes })
  }
  let refreshUpdatePush = undefined
  /** Set when this generation is disposed; late async callbacks must stand down. */
  let disposed = false

  // The successor offers a notification callback, but only the caller that
  // confirmed selfReload() and committed the outcome may invoke it. Booting a
  // replacement is not yet evidence that every fiber started successfully.
  const pendingUpgrade = globalThis[Symbol.for('our-free-model.pending-upgrade')]
  if (pendingUpgrade?.version === packageVersion) {
    pendingUpgrade.notify = () => {
      if (disposed) return
      settings.update({ installedVersion: packageVersion })
      settings.flush()
      push.emit('upgraded', { version: packageVersion, clientChanged: true })
    }
  }

  const magpieEngine = createMagpieEngine({ dataDir, logger })
  const magpieModels = createMagpieModels({
    engine: magpieEngine, stats, logger,
    onChanged: () => modelRuntime.syncAggregateCatalog(),
  })
  let subscriptions
  let subscriptionRuntime
  try {
    subscriptions = createSubscriptions({ dataDir })
    subscriptionRuntime = createSubscriptionRuntime({ subscriptions, stats, logger })
  } catch {
    // A broken private sidecar must not disable the anonymous model lane.
    subscriptions = undefined
    logger.warn?.('our-free-model: private subscription storage is unavailable')
  }
  subscriptionRuntime = combineSubscriptionRuntimes(magpieModels, subscriptionRuntime)
  // Providers this machine serves (the channel pack's loopback gateway) resolve
  // their address and credential synchronously inside the aggregate lane, which
  // has no handle on the fiber — so the host context is published once here.
  // `optional` is defined further down, so `ctx.get` is read directly.
  configureLocalProviders({
    profileContext: typeof ctx.get === 'function' ? ctx.get('profileContext') : undefined,
    env: process.env,
  })

  // ── the two lanes this plugin owns ────────────────────────────────────────
  // The channel pack cannot host them: its providers are compiled-in adapters
  // behind a hardcoded dispatch and it exports no registration hook. So they
  // live here, keep their own 0600 account files, contribute catalog rows and
  // dial by rotating between accounts that still hold quota.
  // 全局默认上下文以 getter 注入：设置页改完，下一次刷新车道清单就用新值，不用重启。
  const toterLane = createToterLane({ dataDir, logger, defaults: { contextWindow: () => settings.get().defaultContextWindow } })
  const xlhLane = createXlhLane({ dataDir, logger, defaults: { contextWindow: () => settings.get().defaultContextWindow } })

  const modelRuntime = createModelRuntime({
    ...stores,
    logger,
    subscriptionRuntime,
    attributionUserAgent: 'deepseek-harness',
    resolveImage: imageResolver(ctx, logger),
    sealedCredential: sealedCredentialOf,
    onSealedUnavailable: () => logger.warn?.('our-free-model: the sealed lane is not available in this composition (no recognized host profile); its models stay hidden'),
    onTopology: () => emitTopology(),
    quotaLanes: [toterLane, xlhLane],
    // 车道余额写一份到磁盘，给余额徽标插件读。
    //
    // 不走 HTTP：插件之间的内部 fetch 只认 `registerFetchRoute` 注册过的端点，
    // 普通路由在那里一律 404（`lanes/balances` 就是这么一直返回 404 的）。
    onLaneBalances: lanes => {
      try {
        const file = path.join(dataDir, 'lane-balances.json')
        fs.mkdirSync(path.dirname(file), { recursive: true })
        const temporary = `${file}.tmp`
        fs.writeFileSync(temporary, JSON.stringify({ version: 1, at: Date.now(), lanes }, null, 2), { mode: 0o600 })
        fs.renameSync(temporary, file)
      } catch (error) {
        logger.warn?.(`our-free-model: writing lane balances failed (${error?.message ?? error})`)
      }
    },
  })
  const { state, adapter, refreshCatalog, refreshAvailability, watchEgress, fetchListing, publicModelRows, syncAggregateCatalog } = modelRuntime
  const runForwarded = modelRuntime.complete

  // ── registration ────────────────────────────────────────────────────────────
  const routes = () => Object.keys(state().membership)
  const registration = ctx.llm.registerAdapter([ROUTE_MAIN, ROUTE_REGION], adapter)
  ctx.llm.registerConfigurableProviders?.([
    { provider: ROUTE_MAIN, displayName: ROUTE_LABELS[ROUTE_MAIN], settingsNs: ctx.fiber?.entry?.options?.id ?? name, settingsPath: [] },
  ])

  // Advertise a probe endpoint for the in-app "detect models" button. It offers
  // what the picker itself advertises — a model the gateway refuses to route at
  // all must not be addable to a profile just because it still appears in the
  // upstream listing. Automatic availability probing is disabled by owner
  // policy, so discovery refreshes the listing only.
  ctx.llm.registerModelDiscovery?.(ctx.fiber?.entry?.options?.id ?? name, async () => {
    await refreshCatalog({ probe: false, force: true })
    const advertised = new Set(Object.values(state().membership).flat())
    return modelRuntime.catalog
      .filter(entry => advertised.has(entry.id))
      .map(entry => ({
        id: entry.id,
        name: entry.name,
        contextWindow: entry.contextWindow,
        maxTokens: entry.maxOutput,
        inputModalities: entry.vision ? ['text', 'image'] : ['text'],
      }))
  })

  ctx.on?.('loader/volatile-update', () => {
    registration.replace(routes())
  })

  /**
   * A freshly started outlet needs a moment before its nodes carry traffic: the
   * first read comes back empty. Retry a few times so the settings page gets a
   * reading; no availability probe is fired here (automatic probing is off).
   */
  async function settleOutletWatch() {
    let lastError
    for (let attempt = 0; attempt < 4; attempt++) {
      await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 2500 : 5000))
      if (disposed) return
      try {
        if (await watchEgress()) {
          // The exit answers, but url-test may not have ranked a node yet: read
          // the selection now, and once more a beat later so the settings page
          // does not sit on an empty node until the next periodic tick.
          await readOutletStatus().catch(() => {})
          const later = setTimeout(() => {
            if (!disposed) void readOutletStatus().catch(() => {})
          }, 5000)
          later.unref?.()
          return
        }
      } catch (error) {
        lastError = error
      }
    }
    logger.warn?.(
      `our-free-model: egress changed but the new exit never answered; leaving verdicts alone`
      + (lastError ? ` (${lastError?.message ?? lastError})` : ''),
    )
  }

  // ── forward listener ────────────────────────────────────────────────────────
  // Both reconciles get a serialisation gate: two callers (the boot refresh and
  // every settings POST) used to overlap, and whichever bind finished last wrote
  // its entry-time snapshot of the settings back over the other one - rolling
  // the user's just-saved `enabled` edits back, or leaving an orphan listener
  // behind. The waiter re-runs after the first settles; the early-exit below
  // makes that rerun free when nothing changed.
  let forwardSyncInFlight = null
  async function syncForward() {
    while (forwardSyncInFlight !== null) await forwardSyncInFlight.catch(() => {})
    const run = syncForwardOnce()
    forwardSyncInFlight = run
    try { await run } finally { if (forwardSyncInFlight === run) forwardSyncInFlight = null }
  }
  async function syncForwardOnce() {
    const desired = settings.get().forward ?? {}
    const wanted = desired.enabled === true
    // A listener already bound where the settings want it is left alone. Two
    // callers reconcile the same state — the boot refresh and every settings
    // POST — and the second one used to close and re-bind the port anyway,
    // resetting whatever request was in flight on the old socket.
    if (forward !== null && wanted
      && forward.host === (desired.host || '127.0.0.1')
      && forward.requestedPort === (Number.isFinite(Number(desired.port)) ? Math.trunc(Number(desired.port)) : 0)) return
    if (forward === null && !wanted) return
    if (forward !== null) {
      const closing = forward
      forward = null
      await closing.close().catch(() => {})
    }
    if (!wanted) {
      forwardError = ''
      forwardNotice = ''
      return
    }
    // Checked again here, not only where the settings page posts: a headless
    // composition has no page to click, and `settings.json` is the way in. A
    // routable bind would spend this machine's free lane on the whole subnet.
    if (!isLoopbackHost(desired.host || '127.0.0.1')) {
      forwardError = 'the forward listener binds a loopback address only'
      logger.warn?.(`our-free-model: forward listener not started (${forwardError})`)
      return
    }
    try {
      forward = await startForwardServer({
        config: () => {
          const current = settings.get().forward ?? {}
          return { host: current.host || '127.0.0.1', port: current.port ?? 0, enabled: current.enabled === true, key: forwardKey() }
        },
        complete: (request, onChunk) => runForwarded(request, onChunk),
        modelRows: () => publicModelRows(),
        // Read per request, not captured: the settings page can flip a switch
        // while the listener is up, and a captured snapshot would keep answering
        // a disabled optimization until the next restart.
        optimize: () => optimizeConfig(settings.get().localOptimize),
        log: message => logger.warn?.(`our-free-model forward: ${message}`),
        onTrace: event => logger.info?.(`our-free-model request: ${JSON.stringify(event)}`),
      })
      forwardError = ''
      // Keep the requested configuration; the bound port belongs to runtime state.
      forwardNotice = forward.fellBack === true && forward.bindError !== null
        ? `port ${forward.requestedPort} is not available on this machine (${forward.bindError.code}); the listener is on port ${forward.port} instead`
        : ''
      if (forwardNotice !== '') logger.warn?.(`our-free-model forward: ${forwardNotice}`)
    } catch (error) {
      forwardError = String(error?.message ?? error)
      logger.warn?.(`our-free-model: forward listener could not start (${forwardError})`)
    }
  }

  function forwardKey() {
    const current = settings.get()
    if (typeof current.forwardKey === 'string' && current.forwardKey !== '') return current.forwardKey
    const minted = generateKey()
    settings.update({ forwardKey: minted })
    settings.flush()
    return minted
  }

  /**
   * The relay's own key. Never the local one: a key that has to travel to other
   * devices on a network is a key that will eventually leak, and a leak must
   * cost a rotation here rather than every tool already wired to the local port.
   */
  function relayKey() {
    const current = settings.get()
    if (typeof current.forwardLanKey === 'string' && current.forwardLanKey !== '') return current.forwardLanKey
    const minted = generateKey()
    settings.update({ forwardLanKey: minted })
    settings.flush()
    return minted
  }

  /**
   * IPv4 addresses another machine on this network could dial, best first.
   *
   * Read fresh on every ask — the panel polls it while the relay is on — because
   * the answer is a property of the machine's interfaces and they change under a
   * laptop that switched networks. The ordering lives in `rankLanAddresses`
   * (`src/forward.js`), next to the relay it describes.
   */
  function lanAddresses() {
    return rankLanAddresses(os.networkInterfaces())
  }

  /**
   * Reconcile the optional LAN relay.
   *
   * Deliberately not folded into `syncForward`: the two doors have separate
   * lives, and toggling the relay must not close and re-bind the local port
   * under a request that is already in flight on it.
   */
  let relaySyncInFlight = null
  async function syncRelay() {
    while (relaySyncInFlight !== null) await relaySyncInFlight.catch(() => {})
    const run = syncRelayOnce()
    relaySyncInFlight = run
    try { await run } finally { if (relaySyncInFlight === run) relaySyncInFlight = null }
  }
  async function syncRelayOnce() {
    const desired = settings.get().forward ?? {}
    const lan = desired.lan ?? {}
    const wanted = lan.enabled === true
    const host = String(lan.host ?? '').trim() || '0.0.0.0'
    const port = Number.isFinite(Number(lan.port)) && Number(lan.port) > 0 ? Math.trunc(Number(lan.port)) : 0
    if (relay !== null && wanted && forward !== null && relay.host === host && relay.port === port) return
    if (relay === null && !wanted) return
    if (relay !== null) {
      const closing = relay
      relay = null
      await closing.close().catch(() => {})
    }
    if (!wanted) {
      relayError = ''
      return
    }
    // Without the local listener there is nothing to relay to, and a relay on
    // the local port would dial itself. Both are settings mistakes worth naming
    // here rather than surfacing as a socket error later.
    if (desired.enabled !== true || forward === null) {
      relayError = 'the local forward listener is not running'
      return
    }
    if (port !== 0 && port === forward.port) {
      relayError = 'the LAN relay needs a port of its own'
      logger.warn?.(`our-free-model: LAN relay not started (${relayError})`)
      return
    }
    try {
      relay = await startLanRelay({
        config: () => {
          const current = settings.get().forward ?? {}
          const currentLan = current.lan ?? {}
          return {
            enabled: currentLan.enabled === true,
            host: String(currentLan.host ?? '').trim() || '0.0.0.0',
            port: currentLan.port ?? 0,
            lanKey: relayKey(),
            localKey: forwardKey(),
            targetPort: forward?.port ?? 0,
          }
        },
        log: message => logger.warn?.(`our-free-model lan relay: ${message}`),
        onTrace: event => logger.info?.(`our-free-model request: ${JSON.stringify(event)}`),
      })
      relayError = ''
      // The port that was actually bound goes back into the settings, so the
      // address the page shows is the address that answers. Out of the CURRENT
      // settings — not the entry-time snapshot: an overlapped save during the
      // bind would otherwise be rolled back to the values this run started with.
      const settledForward = settings.get().forward ?? {}
      settings.update({ forward: { ...settledForward, lan: { ...(settledForward.lan ?? {}), port: relay.port } } })
      settings.flush()
    } catch (error) {
      relayError = String(error?.message ?? error)
      logger.warn?.(`our-free-model: LAN relay could not start (${relayError})`)
    }
  }

  // ── the channels' gateway relay ─────────────────────────────────────────────
  /**
   * The absorbed pack serves every 白嫖 provider through one OpenAI-compatible
   * gateway on the loopback. The relay is this plugin's own door in front of
   * it: callers authenticate with `chanGateway.relay.key` and the forwarded
   * hop is re-stamped with the gateway's own credential, which never leaves
   * the host. Off until asked for; the settings page owns the switch.
   */
  let chanRelay = null
  let chanRelayError = ''
  let chanRelaySyncInFlight = null

  function chanRelayKey() {
    const relay = settings.get().chanGateway?.relay ?? {}
    if (typeof relay.key === 'string' && relay.key !== '') return relay.key
    const minted = generateKey()
    settings.update({ chanGateway: { ...(settings.get().chanGateway ?? {}), relay: { ...(settings.get().chanGateway?.relay ?? {}), key: minted } } })
    settings.flush()
    return minted
  }

  function rotateChanRelayKey() {
    const minted = generateKey()
    settings.update({ chanGateway: { ...(settings.get().chanGateway ?? {}), relay: { ...(settings.get().chanGateway?.relay ?? {}), key: minted } } })
    settings.flush()
    return minted
  }

  /** The gateway's address and credential, read fresh: both can move (env). */
  function chanGatewayTarget() {
    return {
      port: chanGatewayPort(process.env),
      enabledByEnv: chanGatewayEnabled(process.env),
      credential: chanGatewayCredential({ profileContext: optional('profileContext'), env: process.env }),
    }
  }

  async function syncChanRelay() {
    while (chanRelaySyncInFlight !== null) await chanRelaySyncInFlight.catch(() => {})
    const run = syncChanRelayOnce()
    chanRelaySyncInFlight = run
    try { await run } finally { if (chanRelaySyncInFlight === run) chanRelaySyncInFlight = null }
  }
  async function syncChanRelayOnce() {
    const relay = settings.get().chanGateway?.relay ?? {}
    const wanted = relay.enabled === true
    const host = String(relay.host ?? '').trim() || '127.0.0.1'
    const port = Number.isFinite(Number(relay.port)) && Number(relay.port) > 0 ? Math.trunc(Number(relay.port)) : 0
    const target = chanGatewayTarget()
    if (chanRelay !== null && wanted && chanRelay.host === host && chanRelay.port === port) return
    if (chanRelay === null && !wanted) return
    if (chanRelay !== null) {
      const closing = chanRelay
      chanRelay = null
      await closing.close().catch(() => {})
    }
    if (!wanted) { chanRelayError = ''; return }
    if (port !== 0 && target.port === port) {
      chanRelayError = 'the relay needs a port of its own (the gateway listens on ' + target.port + ')'
      logger.warn?.(`our-free-model: channel gateway relay not started (${chanRelayError})`)
      return
    }
    try {
      chanRelay = await startChanRelay({
        config: () => {
          const current = settings.get().chanGateway?.relay ?? {}
          const targetNow = chanGatewayTarget()
          return {
            enabled: current.enabled === true,
            host: String(current.host ?? '').trim() || '127.0.0.1',
            port: current.port ?? 0,
            lanKey: chanRelayKey(),
            gatewayHost: '127.0.0.1',
            gatewayPort: targetNow.port,
            gatewayKey: targetNow.credential?.key ?? '',
          }
        },
        log: message => logger.warn?.(`our-free-model channel relay: ${message}`),
      })
      chanRelayError = ''
      // The bound port goes back into the settings, so the page shows the
      // address that actually answers (the OS picks when 0 was asked for).
      const settled = settings.get().chanGateway ?? {}
      settings.update({ chanGateway: { ...settled, relay: { ...(settled.relay ?? {}), port: chanRelay.port } } })
      settings.flush()
    } catch (error) {
      chanRelayError = String(error?.message ?? error)
      logger.warn?.(`our-free-model: channel gateway relay could not start (${chanRelayError})`)
    }
  }

  function chanRelayStatus() {
    const relay = settings.get().chanGateway?.relay ?? {}
    const target = chanGatewayTarget()
    return {
      relay: {
        enabled: relay.enabled === true,
        running: chanRelay !== null,
        host: chanRelay?.host ?? (String(relay.host ?? '').trim() || '127.0.0.1'),
        port: chanRelay?.port ?? relay.port ?? 0,
        hasKey: typeof relay.key === 'string' && relay.key !== '',
        error: chanRelayError,
      },
      gateway: {
        port: target.port,
        enabledByEnv: target.enabledByEnv,
        keyFound: target.credential !== null,
        keyFromEnv: target.credential?.fromEnv === true,
        keyPath: target.credential?.path ?? '',
      },
    }
  }


  // ── egress outlet ───────────────────────────────────────────────────────────
  /** One gateway round trip at a time; the panel polls, the throttle decides. */
  let latencyMeasureInFlight = null
  /**
   * Which node the outlet is carrying traffic on, and what it costs to reach the
   * gateway through it. Purely informational: every failure is a missing reading,
   * never an error, because the outlet itself may be perfectly healthy while the
   * controller call that describes it is not.
   */
  /**
   * The settings page asks "how long does opencode take to answer right now", and
   * the honest answer is a real round trip through the outlet — not the age of the
   * last catalog refresh. Re-reading the listing is the cheapest call that proves
   * the whole path (it is the same request the catalog uses, and free), so it is
   * reused here, throttled so a panel left open cannot turn into a loop.
   */
  async function measureGatewayLatency() {
    if (modelRuntime.gatewayLatency.at !== 0 && Date.now() - modelRuntime.gatewayLatency.at < 60_000) return
    if (latencyMeasureInFlight !== null) return await latencyMeasureInFlight.catch(() => {})
    const run = fetchListing()
      .then(() => {})
      .catch(error => {
        logger.debug?.(`our-free-model: gateway latency reading failed (${error?.message ?? error})`)
      })
    latencyMeasureInFlight = run
    try { await run } finally { if (latencyMeasureInFlight === run) latencyMeasureInFlight = null }
  }

  async function readOutletStatus() {
    const relay = outletRelay
    if (relay === null) {
      outletNode = { node: '', delayMs: 0, at: 0 }
      return { node: '', nodeDelayMs: 0, nodeAt: 0, latencyMs: 0, latencyAt: 0 }
    }
    await measureGatewayLatency().catch(() => {})
    const selection = await readOutletSelection(relay).catch(() => null)
    // A settled read is cached for `/summary`, which cannot await a round trip.
    if (outletRelay === relay) {
      outletNode = { node: selection?.node ?? '', delayMs: selection?.delayMs ?? 0, at: Date.now() }
    }
    return {
      node: selection?.node ?? '',
      nodeDelayMs: selection?.delayMs ?? 0,
      nodeAt: Date.now(),
      latencyMs: modelRuntime.gatewayLatency.ms,
      latencyAt: modelRuntime.gatewayLatency.at,
    }
  }
  // Same serialisation gate as the two listeners above: the boot chain and every
  // settings POST call this, and overlapping runs would leak a spawned mihomo
  // (the loser overwrites `outletRelay` while the winner's child still runs).
  let outletSyncInFlight = null
  /** What the currently running outlet was started with — restart on change. */
  let outletFingerprint = ''
  async function syncEgress() {
    while (outletSyncInFlight !== null) await outletSyncInFlight.catch(() => {})
    const run = syncEgressOnce()
    outletSyncInFlight = run
    try { await run } finally { if (outletSyncInFlight === run) outletSyncInFlight = null }
  }
  async function syncEgressOnce() {
    const desired = settings.get().egress ?? {}
    const wanted = desired.enabled === true
    const mode = desired.mode === 'client' ? 'client' : 'subscription'
    const url = String(desired.url ?? '').trim()
    const mihomoPath = String(desired.mihomoPath ?? '').trim()
    const fingerprint = `${mode}\n${url}\n${mihomoPath}`
    if (outletRelay !== null && wanted && outletFingerprint === fingerprint && !outletRelay.dead) return
    if (outletRelay === null && !wanted) return
    if (outletRelay !== null) {
      const closing = outletRelay
      outletRelay = null
      outletFingerprint = ''
      await closing.close().catch(() => {})
      // The way out changed under every fetch: re-detect the exit so the pill and
      // the model verdicts describe the path the next request actually takes.
      void settleOutletWatch()
    }
    if (!wanted) {
      outletError = ''
      return
    }
    if (url === '') {
      outletError = 'the outlet needs a subscription or proxy URL'
      logger.warn?.(`our-free-model: egress outlet not started (${outletError})`)
      return
    }
    try {
      outletRelay = await startEgressRelay({
        config: () => {
          const current = settings.get().egress ?? {}
          return {
            mode: current.mode === 'client' ? 'client' : 'subscription',
            url: String(current.url ?? '').trim(),
            mihomoPath: String(current.mihomoPath ?? '').trim(),
          }
        },
        dataDir,
        log: message => logger.info?.(`our-free-model egress: ${message}`),
        onDead: scheduleOutletRestart,
      })
      outletFingerprint = fingerprint
      outletError = ''
      outletUpSince = Date.now()
      logger.info?.(`our-free-model: egress outlet up (${outletLabel(url)} via ${mode})`)
      // Same as the close path: the exit IP, its country and the region-gated
      // verdicts all moved with the outlet, so settle them now instead of at the
      // next periodic watch.
      void settleOutletWatch()
    } catch (error) {
      outletError = String(error?.message ?? error)
      logger.warn?.(`our-free-model: egress outlet could not start (${outletError})`)
    }
  }

  // A managed mihomo that dies mid-run used to leave the outlet bricked until
  // the user touched the settings page: the relay stays up but its dial port is
  // gone, so every upstream turn fails. syncEgressOnce already restarts a dead
  // relay with an unchanged fingerprint — this only calls it, with a backoff so
  // a mihomo that dies at boot cannot spin into a start/exit loop. A run that
  // lasted two minutes counts as healthy and resets the ladder.
  const OUTLET_STABLE_MS = 120_000
  let outletUpSince = 0
  let outletRestartAttempts = 0
  let outletRestartTimer = null
  function scheduleOutletRestart() {
    if (outletRestartTimer !== null) return
    if (Date.now() - outletUpSince >= OUTLET_STABLE_MS) outletRestartAttempts = 0
    const delay = Math.min(15_000 * 2 ** outletRestartAttempts, 600_000)
    outletRestartAttempts += 1
    logger.warn?.(`our-free-model: egress outlet went down; restarting in ${Math.round(delay / 1000)}s (attempt ${outletRestartAttempts})`)
    outletRestartTimer = setTimeout(() => {
      outletRestartTimer = null
      void syncEgress().catch(() => {})
    }, delay)
    outletRestartTimer.unref?.()
  }

  // ── hot reload + in-app upgrade ─────────────────────────────────────────────
  /**
   * Swap the running plugin for the code on disk. Called for explicit reloads
   * for development. A failed ordinary reload only restores runtime state;
   * it must never overwrite current edits with an unrelated upgrade backup.
   */
  async function reloadFromDisk() {
    const status = updater.status()
    if (status.applying) throw new Error('an upgrade is already running')
    if (status.recoveryRequired) throw new Error('restore the retained upgrade backup before reloading')
    if (status.restartRequired || !canSafelyHotReload(ctx.loader, PKG_URL.href)) {
      return { ok: false, error: 'safe hot reload is unavailable in this host; restart the host to load installed files', restored: true, restartRequired: true }
    }
    const result = await selfReload(ctx, { logger, packageUrl: PKG_URL.href, entryUrl: ENTRY_URL })
    if (result.ok) return result
    throw new Error(result.error)
  }

  async function applyUpgrade(version) {
    if (managed) throw httpError(409, MANAGED_MESSAGE)
    if (isReloading()) throw new Error('a reload is already in progress')
    if (updater.status().restartRequired) throw new Error('the installed version is ready; restart the host before applying another update')
    const pendingKey = Symbol.for('our-free-model.pending-upgrade')
    let pending
    try {
      const result = await updater.apply({
        version,
        activate: async installed => {
          if (!canSafelyHotReload(ctx.loader, PKG_URL.href)) {
            return { ok: false, error: 'safe hot reload is unavailable in this host; restart the host to load installed files', restored: true, restartRequired: true }
          }
          pending = { version: installed.version }
          globalThis[pendingKey] = pending
          return selfReload(ctx, { logger, packageUrl: PKG_URL.href, entryUrl: ENTRY_URL, expectedVersion: installed.version })
        },
      })
      // Notification uses the successor's stores and hub. The predecessor's
      // effects have already been disposed by the swap.
      try { pending?.notify?.() } catch (error) { logger.warn?.(`our-free-model: upgrade notification failed (${error?.message ?? error})`) }
      if (result.restartRequired === true) {
        settings.update({ installedVersion: result.version })
        settings.flush()
        push.emit('upgraded', { version: result.version, restartRequired: true })
      }
      return { ...result, reloaded: result.restartRequired !== true }
    } finally {
      if (globalThis[pendingKey] === pending) globalThis[pendingKey] = undefined
    }
  }

  /**
   * Watch the installed package and hot-reload when its files change.
   * Off by default; the settings page flips it for development and demos.
   */
  let watcher = undefined
  function syncWatcher() {
    const safeReload = canSafelyHotReload(ctx.loader, PKG_URL.href)
    if (!managed && settings.get().autoReloadWatch === true && !safeReload) {
      settings.update({ autoReloadWatch: false })
      settings.flush()
      logger.warn?.('our-free-model: disabled automatic hot reload because this host does not expose a safe package-module cache')
    }
    const wanted = !managed && settings.get().autoReloadWatch === true && safeReload
    if (wanted && watcher === undefined) {
      watcher = watchPackage(PKG_DIR, {
        logger,
        onChange: () => {
          const status = updater.status()
          if (isReloading() || status.applying || status.recoveryRequired) return
          logger.info?.('our-free-model: watched files changed; hot-reloading')
          void reloadFromDisk().catch(error => logger.warn?.(`our-free-model: hot reload failed (${error?.message ?? error})`))
        },
      })
    } else if (!wanted && watcher !== undefined) {
      watcher()
      watcher = undefined
    }
  }

  // ── browser-facing API ──────────────────────────────────────────────────────
  /**
   * Read a service the composition may or may not mount.
   *
   * `ctx.get` is cordis' opportunistic lookup: it answers `undefined` instead of
   * throwing when the service is absent — and also while it is merely not
   * provided yet, which matters because plugins load before the browser half has
   * published anything. So a service read this way is a snapshot: `connection` is
   * therefore resolved per request below, and `webServer` gets its own fiber (see
   * the `ctx.inject` at the end of this section).
   */
  const optional = service => (typeof ctx.get === 'function' ? ctx.get(service) : undefined)
  /**
   * The trust fence's view of the connection service, looked up per request.
   *
   * The browser half publishes `connection` after plugins have loaded, so reading
   * it once here would freeze in "absent" and leave every request on the replica
   * fence for the life of the process. The view takes the service *thunk* rather
   * than the service, and its `admit` answers `undefined` — not a no-op function
   * — while the service is missing, which is what makes the fence fall through to
   * its own structural check instead of reading as "admitted".
   */
  const fenceConnection = connectionAdmissionView(() => optional('connection'))
  // ── the absorbed free-channel pack ──────────────────────────────────────────
  /**
   * The 白嫖 channels — LobsterAI
   * (有道), Qoder / Qoder CN (阿里系), TRAE (字节), Cline, Loomy (讯飞), Raccoon
   * (商汤), MiniMax Code, ZCode (智谱) and Gemini (Google) — are
   * carried with local integration adaptations from the plugin that shipped them, vendored under
   * `vendor/channel-pack` (provenance in `vendor/channel-pack/NOTICE.md`). Mounting the
   * pack keeps every login flow, account pool, credit claim, model blacklist
   * and its local OpenAI gateway working as they were validated upstream,
   * instead of being re-implemented here and drifting.
   *
   * The pack runs on a fiber of its own, after `credentials`, `commands` and
   * `llm` exist. A composition without them — a headless TUI, the offline test
   * harness — keeps the free lane and loses only the channels, the same trade
   * this plugin makes for every optional service. `channelPack` is the state
   * bit `/summary` reports so the page can say *why* the channel list is empty
   * instead of showing nothing.
   */
  let channelPack = { state: 'pending', error: '' }
  ctx.inject(['credentials', 'commands', 'llm'], scoped => {
    let stopped = false
    scoped.effect(() => () => { stopped = true }, 'our-free-model: channel pack')
    // Dynamic import: the pack's own imports (the kernel's llm and credential
    // modules) are host-provided, and a composition that lacks them must still
    // load this plugin's free lane. `pack.js` is the bundled form of the
    // vendored tree (see scripts/build-channel-pack.mjs) — one file, so the
    // release manifest stays inside its file cap.
    void import('./vendor/channel-pack/pack.js').then(pack => {
      if (stopped) return
      pack.apply(scoped, {
        disableOpencode: true,
        outlet: { active: egressActive, fetch: egressFetch },
      })
      channelPack = { state: 'ready', error: '' }
      logger.info?.('our-free-model: free-channel pack mounted (10 account providers)')
    }).catch(error => {
      if (stopped) return
      channelPack = { state: 'failed', error: String(error?.message ?? error).slice(0, 300) }
      logger.warn?.(`our-free-model: free-channel pack unavailable (${channelPack.error})`)
    })
  })

  const logAdmissionRejection = surface => ({ status, source, reason }) => {
    // Fixed fields only: headers, request URLs and admission errors may contain
    // credentials. JSON API and SSE must report the same admission boundary.
    logger.warn?.(`our-free-model: ${surface} admission rejected status=${status} source=${source} reason=${reason}`)
  }
  const api = createApiRoutes({
    toter: toterLane,
    xlh: xlhLane,
    logger,
    settings, stats, availability, catalog: () => modelRuntime.catalog, state,
    // 真实拨号探测要用同一个 adapter —— 换一个实例会绕过用户配的出口、
    // 副车道和 token saver，测出来的就不是真实对话的路径。
    adapter: () => adapter,
    refreshCatalog, refreshQuotaLanes: modelRuntime.refreshQuotaLanes, refreshAvailability, syncForward, syncRelay, syncEgress,
    onVisibilityChanged: emitTopology,
    pool: fetchPoolSnapshot,
    eacAuth,
    picks,
    magpieEngine,
    magpieModels,
    onEngineStarted: () => {
      settings.update({ magpieEnabled: true })
      settings.flush()
    },
    subscriptions,
    onSubscriptionsChanged: syncAggregateCatalog,
    // ── the aggregate lane's settings surface ────────────────────────────────
    // The registry is static data; the configured half is the settings file with
    // every key masked. Writing one provider rebuilds the catalog and re-emits
    // the topology, because a provider the picker cannot see is a provider the
    // user cannot use, and the picker is driven by `llm/adapters-updated`.
    providers: {
      registry: publicProviderRegistry,
      configured: () => publicAggregate(settings.get().aggregate),
      save: async patch => {
        if (patch === null || typeof patch !== 'object') throw httpError(400, 'the request body must be a JSON object')
        const id = String(patch.providerId ?? '').trim()
        const provider = getProvider(id)
        if (provider === null) throw httpError(400, `unknown provider "${id}"`)
        const section = settings.get().aggregate ?? {}
        const providers = { ...(section.providers ?? {}) }
        const previous = providers[id] ?? {}
        const next = { ...previous, addedAt: Number.isFinite(previous.addedAt) && previous.addedAt > 0 ? previous.addedAt : Date.now() }
        if (patch.enabled !== undefined) next.enabled = patch.enabled === true
        // An absent field keeps the stored value; an empty string clears it. That
        // is the difference between "the page did not touch the key" and "the user
        // emptied the box", and conflating them silently kept a key the user
        // believed they had removed.
        if (typeof patch.apiKey === 'string') next.apiKey = patch.apiKey.trim().slice(0, 512)
        if (typeof patch.baseUrl === 'string') {
          const url = patch.baseUrl.trim()
          if (url !== '' && !/^https?:\/\//i.test(url)) throw httpError(400, 'baseUrl must be an http(s) URL')
          next.baseUrl = url.slice(0, 512)
        }
        if (Array.isArray(patch.models)) next.models = patch.models.map(value => String(value ?? '').trim()).filter(value => value !== '').slice(0, 300)
        providers[id] = next
        settings.update({ aggregate: { ...section, providers } })
        settings.flush()
        syncAggregateCatalog()
        return publicAggregate(settings.get().aggregate)
      },
      remove: async id => {
        const section = settings.get().aggregate ?? {}
        const providers = { ...(section.providers ?? {}) }
        delete providers[String(id ?? '').trim()]
        settings.update({ aggregate: { ...section, providers } })
        settings.flush()
        syncAggregateCatalog()
        return publicAggregate(settings.get().aggregate)
      },
      test: async id => {
        const providerId = String(id ?? '').trim()
        if (getProvider(providerId) === null) throw httpError(400, `unknown provider "${providerId}"`)
        const result = await testProvider(settings.get().aggregate ?? {}, providerId)
        // The verdict is persisted so the page can show "verified 3 minutes ago"
        // without spending a probe on every mount. It is a reading, not a
        // credential, so it rides the public section as-is.
        const section = settings.get().aggregate ?? {}
        const providers = { ...(section.providers ?? {}) }
        if (providers[providerId] !== undefined) {
          providers[providerId] = { ...providers[providerId], lastTest: { at: Date.now(), ok: result.ok === true, status: result.status ?? 0, message: String(result.message ?? '').slice(0, 300) } }
          settings.update({ aggregate: { ...section, providers } })
          settings.flush()
        }
        return result
      },
      discover: async id => {
        const providerId = String(id ?? '').trim()
        if (getProvider(providerId) === null) throw httpError(400, `unknown provider "${providerId}"`)
        const ids = await fetchProviderModels(settings.get().aggregate ?? {}, providerId)
        if (ids === null) return { models: null, note: 'this provider declares no model listing' }
        const section = settings.get().aggregate ?? {}
        const providers = { ...(section.providers ?? {}) }
        if (providers[providerId] !== undefined) {
          providers[providerId] = { ...providers[providerId], discovered: ids.slice(0, 300) }
          settings.update({ aggregate: { ...section, providers } })
          settings.flush()
          syncAggregateCatalog()
        }
        return { models: ids }
      },
    },
    // ── fallback chains ─────────────────────────────────────────────────────
    combos: {
      list: () => ({
        combos: normalizeCombos(settings.get().combos),
        // Every id a chain may reference, with the display name the picker uses —
        // the editor offers a searchable list instead of a free-text field, so a
        // typo cannot become a chain link that silently never resolves.
        //
        // Filtered by the *membership*, not by the raw catalog: the membership
        // is where a model the user switched off (in the model list, or with a
        // lane's master switch) is already excluded. Offering it here would
        // show a model the chain cannot dial — the picker would advertise a
        // door that is closed, and picking it would produce a chain that fails
        // at the first turn.
        models: (() => {
          const snapshot = state()
          const routable = new Set(snapshot.membership[ROUTE_MAIN] ?? [])
          const region = new Set(snapshot.membership[ROUTE_REGION] ?? [])
          return snapshot.catalog
            .filter(entry => routable.has(entry.id) || region.has(entry.id))
            .map(entry => ({
              id: entry.id, name: entry.name, channel: entry.channel ?? 'free', vision: entry.vision === true,
              contextWindow: entry.contextWindow, maxOutput: entry.maxOutput,
              // 选择器按「车道 → 上游渠道」分组，靠这三个字段推导；缺一个
              // 就全落进同一个「本机聚合」组里。
              modelId: entry.modelId ?? '', providerId: entry.providerId ?? '', providerName: entry.providerName ?? '',
            }))
        })(),
        usable: state().catalog.filter(isComboEntry).map(publicCombo),
        strategies: [...COMBO_STRATEGIES],
      }),
      preview: patch => {
        if (patch === null || typeof patch !== 'object' || !Array.isArray(patch.models)
          || patch.models.length > 1000 || patch.models.some(id => typeof id !== 'string' || id.length > 300)) {
          throw httpError(400, 'models must be an array of model ids')
        }
        const entries = buildComboCatalog(normalizeCombos([{ name: 'preview', models: patch.models }]), state().catalog)
        return { capacity: entries.length ? publicCombo(entries[0]) : null }
      },
      save: async patch => {
        if (patch === null || typeof patch !== 'object') throw httpError(400, 'the request body must be a JSON object')
        const rows = normalizeCombos(patch.combos)
        // Stored as entered. Links that name nothing right now are kept on purpose:
        // a chain that reaches an EAC model is still correct on a day the lane is
        // closed, and dropping the link would quietly rewrite the user's chain.
        settings.update({ combos: rows })
        settings.flush()
        const catalog = syncAggregateCatalog()
        return { combos: rows, usable: catalog.filter(isComboEntry).map(publicCombo) }
      },
    },
    // ── token savers ────────────────────────────────────────────────────────
    tokenSaver: {
      get: () => ({ ...publicTokenSaver(settings.get().tokenSaver), savings: buildStats(stats.get(), state().catalog).savings }),
      set: async patch => {
        if (patch === null || typeof patch !== 'object') throw httpError(400, 'the request body must be a JSON object')
        const current = settings.get().tokenSaver ?? {}
        const prompts = { ...(current.prompts ?? {}) }
        if (patch.prompts !== null && typeof patch.prompts === 'object') {
          if (patch.prompts.caveman !== undefined) {
            const level = String(patch.prompts.caveman)
            if (!CAVEMAN_LEVELS.includes(level)) throw httpError(400, `caveman level must be one of ${CAVEMAN_LEVELS.join(', ')}`)
            prompts.caveman = level
          }
          if (patch.prompts.ponytail !== undefined) {
            const level = String(patch.prompts.ponytail)
            if (!PONYTAIL_LEVELS.includes(level)) throw httpError(400, `ponytail level must be one of ${PONYTAIL_LEVELS.join(', ')}`)
            prompts.ponytail = level
          }
        }
        settings.update({ tokenSaver: {
          ...current,
          prompts,
          ...patch.enabled === undefined ? {} : { enabled: patch.enabled === true },
          ...patch.rtk === undefined ? {} : { rtk: patch.rtk === true },
        } })
        settings.flush()
        return publicTokenSaver(settings.get().tokenSaver)
      },
    },
    // ── the five local answers ──────────────────────────────────────────────
    localOptimize: {
      get: () => publicLocalOptimize(settings.get().localOptimize),
      set: async patch => {
        if (patch === null || typeof patch !== 'object') throw httpError(400, 'the request body must be a JSON object')
        const current = settings.get().localOptimize ?? {}
        const next = { ...current }
        if (patch.enabled !== undefined) next.enabled = patch.enabled === true
        for (const kind of OPTIMIZATION_KINDS) if (patch[kind] !== undefined) next[kind] = patch[kind] === true
        settings.update({ localOptimize: next })
        settings.flush()
        return publicLocalOptimize(settings.get().localOptimize)
      },
    },
    // Connection recipes for the local gateway, generated from the live port and
    // key so the page never shows a stale address after a port fallback.
    clients: () => clientSnippets({
      forward: { running: forward !== null, port: forward?.port ?? 0, lan: { running: relay !== null, port: relay?.port ?? 0, addresses: lanAddresses() } },
      key: settings.get().forwardKey ?? '',
      lanKey: settings.get().forwardLanKey ?? '',
      models: publicModelRows().map(row => row.id),
    }),
    // The absorbed channel pack's liveness, for the 白嫖接入 page: the page
    // renders its channel grid from this bit plus the pack's own RPC.
    channels: () => channelPack,
    chanRelay: {
      status: chanRelayStatus,
      apply: async patch => {
        const current = settings.get().chanGateway ?? {}
        const relay = { ...(current.relay ?? {}) }
        if (patch === null || typeof patch !== 'object') throw httpError(400, 'the request body must be a JSON object')
        if (patch.enabled !== undefined) relay.enabled = patch.enabled === true
        if (patch.host !== undefined) {
          const host = String(patch.host ?? '').trim()
          if (host !== '' && host !== '127.0.0.1' && host !== 'localhost' && host !== '0.0.0.0' && host !== '::') {
            throw httpError(400, 'host must be one of 127.0.0.1, localhost, 0.0.0.0, ::')
          }
          relay.host = host === 'localhost' ? '127.0.0.1' : host
        }
        if (patch.port !== undefined) {
          const port = Number(patch.port)
          if (!Number.isInteger(port) || port < 0 || port > 65535) throw httpError(400, 'port must be an integer between 0 and 65535')
          relay.port = port
        }
        settings.update({ chanGateway: { ...current, relay } })
        settings.flush()
        await syncChanRelay()
        return chanRelayStatus()
      },
      key: () => chanRelayKey(),
      rotate: rotateChanRelayKey,
    },
    // Whether the co-paid lane is open on this host at all — the settings page's
    // one-bit answer to "why do I see no EAC group" (issue #60). Reads the gate,
    // not the listing: a closed gate and a dead relay are different sentences.
    laneAvailable: () => sealedCredentialOf() !== null,
    forwardInfo: () => ({
      running: forward !== null,
      port: forward?.port ?? 0,
      error: forwardError,
      notice: forwardNotice,
      egress: modelRuntime.egress,
      lan: {
        running: relay !== null,
        port: relay?.port ?? 0,
        host: relay?.host ?? '',
        error: relayError,
        addresses: lanAddresses(),
      },
    }),
    // The subscription URL is a credential: only its masked label ever leaves
    // this process. `active` mirrors what egressFetch is actually doing right
    // now (direct until the relay finishes starting, direct again once closed).
    egressInfo: () => ({
      running: outletRelay !== null,
      active: outletRelay !== null,
      mode: outletRelay?.mode ?? '',
      outlet: outletRelay === null ? '' : outletLabel(outletRelay.url ?? ''),
      // Cached readings: `/summary` is synchronous, so the live controller call
      // lives in `outletStatus` below and only the last answer is echoed here.
      node: outletNode.node,
      nodeDelayMs: outletNode.delayMs,
      nodeAt: outletNode.at,
      latencyMs: modelRuntime.gatewayLatency.ms,
      latencyAt: modelRuntime.gatewayLatency.at,
      // `dead` is the managed mihomo dying after startup — surfaced through the
      // same field so the settings page shows why traffic fell back to direct.
      error: outletError !== '' ? outletError : (outletRelay?.dead ?? ''),
    }),
    // The settings page polls this while the outlet is on: which node url-test is
    // carrying traffic on is mihomo's own state, and it changes without anything
    // else in this process moving.
    outletStatus: () => readOutletStatus(),
    rotateKey: () => {
      const minted = generateKey()
      settings.update({ forwardKey: minted })
      settings.flush()
      return minted
    },
    rotateLanKey: () => {
      const minted = generateKey()
      settings.update({ forwardLanKey: minted })
      settings.flush()
      return minted
    },
    testModel: (id, effort, options) => modelRuntime.testModel(id, effort, options),
    meta: () => ({
      version: packageVersion,
      distribution,
      restartRequired: updater.status().restartRequired === true,
      generation,
      reloadedAt: settings.get().reloadedAt ?? 0,
      reloadCount: settings.get().reloadCount ?? 0,
      dataDir,
      autoReloadWatch: settings.get().autoReloadWatch === true,
      lastReload: globalThis[Symbol.for('our-free-model.last-reload')] ?? undefined,
      purgeSample: globalThis[Symbol.for('our-free-model.purge-sample')] ?? undefined,
    }),
    announcements: {
      view: feedView,
      /** Persist the complete acked set the caller assembled (full-replace
       *  semantics: the caller decides additions *and* clearings). */
      ack: ids => {
        settings.update({ announcementsAcked: [...ids] })
        settings.flush()
        return feedView()
      },
      refresh: () => feed.poll(),
    },
    update: {
      status: () => {
        const hotReloadAvailable = canSafelyHotReload(ctx.loader, PKG_URL.href)
        const status = { ...updater.status(), hotReloadAvailable,
          autoReloadWatch: !managed && hotReloadAvailable && settings.get().autoReloadWatch === true }
        return managed ? { ...status, managed: true, available: false, latest: '' }
          : { ...status, notifiedFor: updateNotifiedFor }
      },
      check: async () => {
        if (managed) throw httpError(409, MANAGED_MESSAGE)
        const result = await updater.check()
        pushUpdate(true)
        return result
      },
      apply: applyUpgrade,
    },
    hotReload: () => {
      if (managed) throw httpError(409, MANAGED_MESSAGE)
      return reloadFromDisk()
    },
    /** Fixed for this generation; the settings API cannot flip it (see below). */
    managedDistribution: managed,
    push,
    connection: fenceConnection,
    onAdmissionRejection: logAdmissionRejection('settings API'),
    /** Read on every ask, so a machine that changed networks answers with the
     *  interfaces it has now rather than the ones the relay started on. */
    lanAddresses,
    logger,
  })

  // The dashboard half runs in its own fiber so that a composition without an
  // HTTP server cannot take the model lane down with it.
  //
  // `ctx.inject(deps, callback)` is cordis' "run this once these services exist":
  // the callback pends while `webServer` is absent *or merely not provided yet*,
  // and is re-run if the service is replaced. That pending is the whole point —
  // reading `ctx.get('webServer')` once at apply time answered `undefined` in the
  // real web composition (plugins load before the browser half publishes it), the
  // routes never registered, and the settings page had no data source while a web
  // server was busy serving it.
  ctx.inject(['webServer'], scoped => {
    const server = scoped.webServer
    scoped.effect(() => server.register({ kind: 'prefix', path: '/api/our-free-model', handler: api }), 'our-free-model: api routes')
    // The events stream is an exact route: exact dispatch outranks the prefix, so
    // the hub's handler owns the socket while every other path still lands on the
    // JSON API.
    scoped.effect(() => server.register({ kind: 'exact', path: '/api/our-free-model/events', handler: eventsRoute }), 'our-free-model: events stream')
    logger.info?.('our-free-model: settings API mounted at /api/our-free-model')
  })

  /** Adopt one request as a live push stream, after the trust fence. */
  function eventsRoute(req, res) {
    const rejection = rejectionFor(req, fenceConnection, logAdmissionRejection('events'))
    if (rejection !== undefined) {
      res.writeHead(rejection, { 'content-type': 'text/plain; charset=utf-8' })
      res.end(rejection === 401 ? 'unauthorized' : rejection === 503 ? 'admission unavailable' : 'forbidden')
      return
    }
    push.attach(req, res, helloPayload())
  }

  function helloPayload() {
    return {
      version: packageVersion,
      announcements: { unread: feedView().unread, fetchedAt: feedView().fetchedAt },
      update: { available: updater.status().available, latest: updater.status().latest },
      reloadedAt: settings.get().reloadedAt ?? 0,
    }
  }

  // ── boot + background loop ──────────────────────────────────────────────────
  ctx.effect(() => () => {
    magpieModels.close()
    const closing = magpieEngine.close()
    modelRuntime.dispose()
    stores.dispose()
    return closing
  }, 'our-free-model: stores')

  ctx.effect(() => {
    if (settings.get().magpieEnabled === true) {
      void magpieEngine.start().then(() => magpieModels.refresh()).catch(() => {
        logger.warn?.('our-free-model: model workspace could not resume')
      })
    }
  }, 'our-free-model: model workspace')

  ctx.effect(() => () => {
    void forward?.close().catch(() => {})
    void relay?.close().catch(() => {})
    void chanRelay?.close().catch(() => {})
    void outletRelay?.close().catch(() => {})
  }, 'our-free-model: forward listener')

  ctx.effect(() => () => { registration() }, 'our-free-model: adapter routes')

  ctx.effect(() => () => {
    disposed = true
    eacLoginPoller.reset()
    // The geography-reprobe timer belongs to this generation; without this it
    // outlives teardown and fires a forced probe round after the stores it
    // reads have been disposed (the rejection gets swallowed, quota burned).
    modelRuntime.dispose()
    push.dispose()
    watcher?.()
  }, 'our-free-model: push + watcher')

  ctx.effect(() => {
    void (async () => {
      modelRuntime.setAttributionUserAgent(await resolveAttributionUserAgent(logger))
      if (disposed) return
      // First: the catalog refresh and its probe round below go through
      // egressFetch, so the outlet must be carrying traffic before they run.
      await syncEgress()
      if (disposed) return
      // The listeners next, ahead of the round that goes out: they answer local
      // sockets and nothing in them depends on the gateway. Binding them after
      // the full listing + probe round meant a lane that stalled held the port
      // down for the whole round — the settings page still said it was on, and
      // it only started when the user clicked 应用, whose POST calls
      // `syncForward()` by itself.
      await syncForward()
      if (disposed) return
      await syncRelay()
      if (disposed) return
      await syncChanRelay()
      if (disposed) return
      // Every await here is a chance for teardown to have run underneath this
      // boot: a resumed refresh would force a probe round against stores it
      // disposed. The round is boot's only network step, so it is the one held
      // to a failure of its own — a throw here used to take the watcher, the
      // topology event and the upgrade marker below down with it, reported as
      // a single "startup refresh failed" line.
      try {
        await refreshCatalog({ probe: false, force: true })
      } catch (error) {
        logger.warn?.(`our-free-model: startup refresh failed (${error?.message ?? error})`)
      }
      if (disposed) return
      syncWatcher()
      emitTopology()
      push.emit('hello', helloPayload())
    })().catch(error => logger.warn?.(`our-free-model: startup refresh failed (${error?.message ?? error})`))
  }, 'our-free-model: boot refresh')

  // Feed poll: shortly after boot, then on the configured period. Concurrency
  // with a manual refresh is harmless — polls share one in-flight request.
  // A managed install polls nothing: the pack speaks for the plugin.
  ctx.effect(() => {
    if (managed) return
    const first = setTimeout(() => { void feed.poll() }, 12_000)
    first.unref?.()
    return () => clearTimeout(first)
  }, 'our-free-model: first feed poll')

  /**
   * Run one task every `ms` for as long as this generation lives.
   *
   * A plain unref'd timer chain, on purpose. `ctx.interval` is a mixin over the
   * `timer` service, and reading it from a fiber that did not name `timer` in
   * `inject` throws inside the real cordis proxy (`cannot get property "timer"
   * without inject`) instead of answering `undefined` — that one read is what
   * stopped the whole plugin from activating. `timer` is not worth declaring on a
   * headless composition, and the mixin adds nothing here beyond `setTimeout` plus
   * a disposer: it must not hold the process open, and `disposed` ends it when the
   * fiber goes away. Without any loop the catalog would be read once at boot,
   * so a model added, removed or renamed upstream would keep its boot-time
   * position until a manual refresh.
   */
  // `ms` may be a function: the period is re-read on every re-arm, so an
  // interval changed on the settings page takes effect from the next cycle
  // instead of echoing a number the running timer will never observe.
  function every(task, ms) {
    const period = () => typeof ms === 'function' ? ms() : ms
    let handle = setTimeout(function tick() {
      if (disposed) return
      task()
      handle = setTimeout(tick, period())
      handle.unref?.()
    }, period())
    handle.unref?.()
    ctx.effect(() => () => clearTimeout(handle), 'our-free-model: interval')
  }

  if (!managed) {
    every(() => {
      void feed.poll()
      const hours = settings.get().updateCheckHours ?? 6
      if (hours > 0) void updater.check().then(() => pushUpdate(false)).catch(() => {})
    }, () => positiveOr(settings.get().feedPollMinutes, 30, 5) * 60_000)
  }
  // Automatic availability probing is disabled by owner policy. This loop only
  // refreshes the listing and reads the egress; the interval keeps its setting
  // name for upgrade compatibility. `/reprobe` is the only path that still asks
  // for a probe, and it is driven by a manual button.
  every(() => {
    void (async () => {
      await watchEgress()
      await refreshCatalog({ probe: false })
    })().catch(error => logger.warn?.(`our-free-model: periodic refresh failed (${error?.message ?? error})`))
  }, () => positiveOr(settings.get().probeIntervalMinutes, 15, 1) * 60_000)
  // ── 肖恩AI daily claim ────────────────────────────────────────────────────
  // A gate on a short tick, not a timer aimed at noon: a timer would need
  // recomputing after every sleep, restart and clock change, while "is it past
  // my time today, and have I not run today" is correct after all of them
  // without remembering anything. The tick is short so a missed noon (engine
  // down) still claims later the same day, and `lastDate` keeps it to one run.
  const localDate = value => {
    const d = value instanceof Date ? value : new Date()
    const pad = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }
  const claimToterIfDue = () => {
    const cfg = settings.get().toter ?? {}
    // The master switch outranks the schedule: a lane the user closed is not
    // contacted, and a claim against a closed lane would be a background
    // request the page says is off.
    if (cfg.autoClaim !== true || cfg.enabled === false) return Promise.resolve(false)
    const now = new Date()
    const dueAt = new Date(now)
    dueAt.setHours(cfg.atHour ?? 0, cfg.atMinute ?? 1, 0, 0)
    if (now < dueAt) return Promise.resolve(false)
    const today = localDate(now)
    if (cfg.lastDate === today) return Promise.resolve(false)
    return (async () => {
      // Claim first, record after: a round that failed must be retried inside
      // the same day rather than sleep on a stamp that says it ran.
      const answer = await toterLane.claimAll()
      // The companion lane has nothing to claim, but it does have a new
      // allowance: refresh both so the panel is not showing yesterday's totals
      // under a claim that just happened.
      await modelRuntime.refreshQuotaLanes().catch(() => {})
      settings.update({ toter: { ...cfg, lastDate: today } })
      settings.flush()
      const claimed = answer.results.reduce((sum, row) => sum + (row.items ?? []).filter(item => item.outcome === 'claimed').length, 0)
      const already = answer.results.reduce((sum, row) => sum + (row.items ?? []).filter(item => item.outcome === 'already').length, 0)
      const refused = answer.results.filter(row => row.state !== 'ok').length
      logger.info?.(`our-free-model: 肖恩AI auto-claim ran for ${answer.results.length} account(s): ${claimed} claimed, ${already} already, ${refused} login problem(s)`)
      return true
    })().catch(error => {
      logger.warn?.(`our-free-model: 肖恩AI auto-claim failed (${error?.message ?? error}); it will retry within the day`)
      return false
    })
  }
  every(() => { void claimToterIfDue() }, () => positiveOr(settings.get().toterCheckMinutes, 10, 5) * 60_000)
  // 车道余额要自己滚动刷新。
  //
  // 之前只有「手动领取 / 点刷新」才调 `refreshQuotaLanes`，于是写出去的
  // `lane-balances.json` 停在最后那次操作上——余额徽标读到的就是那一刻的数字，
  // 用户额度明明用了半天，它还在显示重置时的 10M。
  //
  // 保底每 5 分钟刷一次。
  //
  // 真正的刷新节奏由余额插件决定：它在每次心跳（用户设的间隔，可以短到
  // 15 秒）里调一次本插件的 `/refresh`，那会自动带上车道余额。这里的定时器
  // 只是没人看着时的兜底，不该跟它抢着打上游。
  every(() => {
    if (settings.get().toter?.enabled === false && settings.get().xlh?.enabled === false) return
    void modelRuntime.refreshQuotaLanes().catch(() => {})
  }, 5 * 60_000)
  // 启动时也来一次：引擎重启后第一次刷新要等十分钟的话，前十分钟显示的就是
  // 重启前那个文件的旧数字。
  void modelRuntime.refreshQuotaLanes().catch(() => {})
  // Also on load: the tick alone means an engine that happens to start at
  // 23:58 waits ten minutes past the reset, and a user who opens the page right
  // after midnight sees yesterday's numbers until it fires. `lastDate` still
  // keeps this to one claim per day, so loading the page cannot double-claim.
  void claimToterIfDue()

  // ── quota watchdog ───────────────────────────────────────────────────────
  // Two lanes bill against an allowance that runs out, and the only way the
  // user finds out today is by opening the page. This loop reads both every
  // half hour and raises a push when either drops below a tenth of its last
  // healthy reading — low enough to avoid noise, early enough to act on.
  //
  // It never *changes* anything. A fallback chain (`额度用完自动降级`) already
  // covers the run-dry case, so switching settings from a background timer
  // would be a second, competing authority over which model runs.
  const quotaFloor = new Map()
  every(() => {
    if (disposed) return
    void (async () => {
      const readings = []
      for (const lane of [toterLane, xlhLane]) {
        try {
          const answer = await lane.quota()
          const accounts = Array.isArray(answer?.accounts) ? answer.accounts : []
          const values = accounts.map(row => row.quota ?? row.todayRemaining).filter(v => typeof v === 'number' && Number.isFinite(v))
          if (values.length === 0) continue
          readings.push({ channel: lane.channel, total: values.reduce((a, b) => a + b, 0), broken: accounts.filter(row => row.state !== 'ok').length })
        } catch (error) {
          logger.warn?.(`our-free-model: ${lane.channel} quota read failed (${error?.message ?? error})`)
        }
      }
      if (disposed || readings.length === 0) return
      const warnings = []
      for (const row of readings) {
        const previous = quotaFloor.get(row.channel)
        // The floor is the *high-water* mark, not the previous sample: an
        // allowance that refills overnight would otherwise re-arm the warning
        // on every dip.
        if (previous === undefined || row.total > previous) quotaFloor.set(row.channel, row.total)
        const ceiling = quotaFloor.get(row.channel) ?? 0
        if (ceiling > 0 && row.total < ceiling / 10) {
          warnings.push({ channel: row.channel, total: row.total, ceiling })
        }
        if (row.broken > 0) warnings.push({ channel: row.channel, broken: row.broken })
      }
      if (warnings.length === 0) return
      push.emit('quota', { warnings, at: Date.now() })
    })()
  }, () => 30 * 60_000)

  // A failing egress watch means the network is down, which is worth one line —
  // and only the first of a streak, or a dead link would write every two minutes
  // until the next restart. A success resets the flag for the next outage.
  let egressWarned = false
  every(() => {
    void watchEgress()
      .then(() => {
        egressWarned = false
        // url-test re-ranks on its own 5-minute cycle; the node shown on the
        // settings page follows the same cadence as the exit reading.
        void readOutletStatus().catch(() => {})
      })
      .catch(error => {
        if (!egressWarned) logger.warn?.(`our-free-model: egress watch failed (${error?.message ?? error})`)
        egressWarned = true
      })
  }, 120_000)
  // The first update check waits for the boot refresh to settle, then runs once
  // even when the periodic poll is disabled (hours === 0 means opt out fully).
  // Managed installs check nothing — the pack that installed them decides.
  ctx.effect(() => {
    if (managed) return
    const first = setTimeout(() => {
      const hours = settings.get().updateCheckHours ?? 6
      if (hours <= 0) return
      void updater.check().then(() => pushUpdate(false)).catch(() => {})
    }, 40_000)
    first.unref?.()
    return () => clearTimeout(first)
  }, 'our-free-model: first update check')

  // Keep the module-level "notified" marker in sync with the stored one so a
  // reload does not re-toast the same version.
  refreshUpdatePush = () => pushUpdate(false)

  function emitTopology() {
    // The composer refreshes on the host LLM service's own notification.
    // `ctx.emit` from this plugin fiber is not that notification.
    try { ctx.llm?.emitAdaptersUpdated?.() } catch { /* composition has no llm method */ }
    try { ctx.emit?.('llm/adapters-updated') } catch { /* no listener surface */ }
    registration.replace(routes())
  }
}

// ── helpers ─────────────────────────────────────────────────────────────────

/**
 * An error the settings API presents with its own status line, not a bare 500.
 * Used where a refusal is the *correct* answer — a managed install declining to
 * update itself — so the page can say why instead of blaming a fault.
 */
function httpError(statusCode, message) {
  const error = new Error(message)
  error.statusCode = statusCode
  return error
}

/**
 * A period that cannot become a hot loop.
 *
 * `setTimeout(fn, NaN)` is `setTimeout(fn, 1)` in Node, and a settings file the
 * user edits by hand (the only way in on a headless composition) can carry
 * anything. Both timers below take their period from a stored number, so the
 * guard belongs here rather than in each caller.
 */function positiveOr(value, fallback, floor = 1) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return fallback
  return Math.max(floor, Math.trunc(number))
}

/**
 * Coerce the settings a timer or the wire reads.
 *
 * The settings page's own cleared input field posts `0`: on the output ceiling
 * that read as `min(model capacity, 0)` and every turn came back capped at the
 * 512-token floor, and on a period it asked for a probe round a minute. A value
 * that is not a positive number is "the user did not set one", so it falls back
 * to what ships rather than being clamped into an extreme.
 */
function sanitizeSettings(patch, current) {
  const next = { ...patch }
  const positive = (key, fallback) => {
    if (next[key] === undefined) return
    const value = Number(next[key])
    next[key] = Number.isFinite(value) && value > 0 ? Math.trunc(value) : (Number(current[key]) || fallback)
  }
  positive('probeIntervalMinutes', 15)
  positive('feedPollMinutes', 30)
  positive('defaultMaxTokens', 524288)
  positive('defaultContextWindow', 1048576)
  if (next.updateCheckHours !== undefined) {
    // Zero is a real answer here: it means "stop checking for updates".
    const hours = Number(next.updateCheckHours)
    next.updateCheckHours = Number.isFinite(hours) && hours >= 0 ? Math.trunc(hours) : (Number(current.updateCheckHours) || 6)
  }
  return next
}

/**
 * Resolve an image attachment into a data URL the provider can accept.
 *
 * The attachment service exposes a host path, not bytes; reading it here keeps the
 * plugin free of a second credential path. An unresolvable image is reported as a
 * warning and dropped — the runtime has already text-projected files, and a
 * text-only model never sees an image block in the first place.
 */
function imageResolver(ctx, logger) {
  if (typeof ctx.get !== 'function') return undefined
  const cache = new Map()
  const MAX_IMAGE_BYTES = 8 * 1024 * 1024
  return ref => {
    // Looked up per call, not once at apply time: this is the third instance of
    // the same cordis trap the release note describes for `webServer` and
    // `connection` — a service that plugins load before is not provided yet, so a
    // one-shot read silently cost the whole feature (here: image attachments,
    // with nothing in the log to say so).
    const attachments = ctx.get('attachments')
    if (attachments === undefined || typeof attachments.imageHostPath !== 'function') return undefined
    const id = String(ref?.attachmentId ?? '')
    if (id === '') return undefined
    const cached = cache.get(id)
    if (cached !== undefined) return cached
    try {
      const hostPath = attachments.imageHostPath(ref)
      if (typeof hostPath !== 'string' || hostPath === '') return undefined
      const size = fs.statSync(hostPath).size
      if (size > MAX_IMAGE_BYTES) { logger.warn?.(`our-free-model: image ${id} is ${size} bytes, above the ${MAX_IMAGE_BYTES} send limit`); return undefined }
      const media = typeof ref.mediaType === 'string' ? ref.mediaType : 'image/png'
      const url = `data:${media};base64,${fs.readFileSync(hostPath).toString('base64')}`
      if (cache.size > 48) cache.clear()
      cache.set(id, url)
      return url
    } catch (error) {
      logger.warn?.(`our-free-model: could not read image ${id} (${error?.message ?? error})`)
      return undefined
    }
  }
}

/**
 * The settings page's HTTP surface.
 *
 * Every route runs the trust fence first: the connection service's own
 * admission when the composition mounts it (the same check the kernel applies
 * to `/api`), otherwise the structural replica in src/trust.js. The plugin's
 * prefix outranks `/api` in webServer's longest-prefix dispatch, so without
 * this fence these routes would answer callers the app itself would refuse.
 */
/** The fixed failure classes the pool proxy may surface to the client. */
const POOL_REASONS = new Set(['no-lane', 'gateway-status', 'malformed', 'unreachable'])

// ── measured capabilities ────────────────────────────────────────────────────
//
// 目录里的能力是「声明」，而声明会撒谎：本机网关把一个能读红色方块的模型标成
// `vision: false`，渠道行甚至不带模型清单。所以能力只能实测——代价是每个模型
// 两次极短的上游请求，于是必须缓存，也必须留一个「我就要重测」的入口：
// 一次网络抖动就把某个能力记成 false，用户不该因此被永久锁死。
//
// 实测走 adapter 而不是直接 fetch：这个插件有四条车道、三种 wire（chat /
// responses / messages），图片在三家的字段名各不相同。绕开 adapter 直接打
// 网关，Anthropic 形状的渠道会把 `image_url` 当成非法字段拒掉，于是「能看图」
// 被记成不支持——正好是这一整段要修的那个错。

/** 一次探测最多认多少个模型。每个模型两轮上游，太长的列表会把设置页拖成半天。 */
const CAPABILITY_PROBE_LIMIT = 50
/** 单个模型的探测预算：两次回答都只有十几个 token，超过这个时间就是上游卡住了。 */
const CAPABILITY_PROBE_TIMEOUT_MS = 25_000
/** 整批探测的预算。保存链路前会等这个请求，不能让它无限期挂着。 */
const CAPABILITY_PROBE_BUDGET_MS = 120_000
/** 同时探几个。上游按会话计配额，串行慢到用户以为卡死，并发太高又会撞 429。 */
const CAPABILITY_PROBE_CONCURRENCY = 3

/**
 * 能力缓存落在哪个目录。
 *
 * apply() 一定把 dataDir 交给路由；这条兜底只防组合式宿主漏传，让能力面板
 * 退化成「什么都还没测过」，而不是把异常扔到设置页上。
 */
function capabilityDir(deps) {
  const configured = typeof deps?.dataDir === 'string' ? deps.dataDir.trim() : ''
  return configured !== '' ? configured : path.resolve(resolveDshHome(), DATA_DIR_NAME)
}

/**
 * 把探测模块的 OpenAI 形状 body 翻成插件内部的会话块。
 *
 * 探测模块写的是 Chat 的 `image_url`，而 adapter 认得的是 harness 的
 * `{type:'image', attachment:{url}}`；不翻译的话图片会在编码前被当成未知块
 * 丢掉，于是每个模型都只被问了「这张图是什么颜色」却没有图——所有模型都会被
 * 测成能看图，比测不出来更糟。
 */
/**
 * 把一个模型的探测请求接到 adapter 上，并记下每一次调用到底答没答上来。
 *
 * 为什么要单独记：探测模块的返回值只表达结论，而「上游根本没答上来」（网络抖动、
 * 429、超时）和「上游明确拒绝了这个能力」在它那里都是同一个 null。前者不是一次
 * 测量，拿它去覆盖已知答案等于让一次抖动抹掉实测结果；所以每次失败的调用连同它
 * 是问哪个能力一起记下来，由调用方判断这次探测究竟学到了什么。
 */
function probeAsk(deps, entry) {
  const adapter = deps.adapter?.()
  if (adapter === undefined) return undefined
  const attempts = []
  const ask = async (body, signal) => {
    const messages = (Array.isArray(body?.messages) ? body.messages : []).map(message => ({
      role: typeof message?.role === 'string' ? message.role : 'user',
      content: Array.isArray(message?.content)
        ? message.content.map(part => part?.type === 'image_url'
          ? { type: 'image', attachment: { url: String(part?.image_url?.url ?? '') } }
          : part)
        : [{ type: 'text', text: String(message?.content ?? '') }],
    }))
    // 问图片的那一次就是可见性探测：探测模块的两次调用靠内容区分，不靠顺序，
    // 免得以后调整探测顺序时这里的归因悄悄错位。
    const field = messages.some(message => Array.isArray(message.content)
      && message.content.some(part => part?.type === 'image')) ? 'vision' : 'reasoning'
    const record = (ok, message) => { attempts.push({ field, ok, message: String(message ?? '') }) }
    let text = ''
    try {
      for await (const chunk of adapter.stream({
        provider: ROUTE_MAIN,
        model: entry.id,
        messages,
        maxTokens: body?.max_tokens,
        // 探测里的 low 只是「用最省的一档」；本车道的 effort 是预算语义，
        // 交给 adapter 按车道自己的规则接住，别在这里硬编码 token 数。
        reasoningEffort: body?.reasoning_effort,
        sessionId: `capability:${entry.id}`,
        signal,
      }, entry, deps.state())) {
        if (chunk?.type === 'text-delta') text += String(chunk.text ?? '')
        const failure = chunk?.type === 'finish' && chunk.reason?.kind === 'error' ? chunk.reason.failure : undefined
        if (failure !== undefined) {
          record(false, failure.message)
          return { ok: false, message: String(failure.message ?? ''), status: failure.status }
        }
      }
    } catch (error) {
      if (signal?.aborted === true) throw error
      record(false, error?.message ?? error)
      return { ok: false, message: String(error?.message ?? error) }
    }
    record(true)
    return { ok: true, text }
  }
  return { ask, attempts }
}

/**
 * 一条链路要按成员的交集报能力，所以链路本身不能当成一个模型去问。
 *
 * 只问链头，链头的「能看图」就会被当成整条链的能力，排在后面的纯文本成员
 * 把图片吃掉——src/combos.js 的交集规则正是为了这件事。递归展开到真模型
 * 为止，深度兜底防一条自引用的链把路由转成死循环。
 */
function capabilityTargets(entry, byId, depth = 0) {
  if (entry?.channel !== 'combo' || !Array.isArray(entry.combo) || depth >= 4) return [entry]
  const leaves = []
  for (const id of entry.combo) {
    const member = byId.get(String(id ?? ''))
    if (member !== undefined) leaves.push(...capabilityTargets(member, byId, depth + 1))
  }
  return leaves.length > 0 ? leaves : [entry]
}

/** 一次探测的结论，缺省即「不知道」——猜一个 false 比不填更伤。 */
function capabilityPatch(vision, reasoning) {
  return {
    vision: vision === true ? true : vision === false ? false : null,
    reasoning: reasoning === true ? true : reasoning === false ? false : null,
  }
}

/**
 * 读能力缓存，读不到就是空表。
 *
 * 这张表是「附加信息」，不是路由能不能工作的前提：宿主没给 dataDir、磁盘满、
 * 文件被手改坏，都不该让模型面板整页报错。
 */
function safeCapabilityRows(deps) {
  try {
    return listCapabilities(capabilityDir(deps))
  } catch {
    return []
  }
}

/** 忘掉一条或全部，同样不因为一次读写失败把请求打成 500。 */
function forgetCapabilitySafe(deps, id) {
  try {
    return forgetCapability(capabilityDir(deps), id)
  } catch {
    return 0
  }
}

/**
 * 给 /combos 的模型行补上实测能力。
 *
 * 声明和实测不一致时以实测为准，但只覆盖非 null 的结论：null 的意思是
 * 「还没测出来」，拿它去抹掉目录里的声明等于让每个未测模型都退化成纯文本，
 * 那正是这个功能要修的 bug。
 */
function withMeasuredCapabilities(deps, listing) {
  const rows = Array.isArray(listing?.models) ? listing.models : null
  if (rows === null || rows.length === 0) return listing
  let cached = new Map()
  try {
    cached = new Map(listCapabilities(capabilityDir(deps)).map(row => [row.id, row]))
  } catch {
    return listing
  }
  if (cached.size === 0) return listing
  return {
    ...listing,
    models: rows.map(row => {
      const measured = cached.get(String(row?.id ?? ''))
      if (measured === undefined) return row
      return {
        ...row,
        ...(measured.vision === true || measured.vision === false ? { vision: measured.vision } : {}),
        ...(measured.reasoning === true || measured.reasoning === false ? { reasoning: measured.reasoning } : {}),
      }
    }),
  }
}

/**
 * 建立一次探测请求的量测器。
 *
 * 同一个模型可能同时出现在好几条链路里（链路可以嵌套链路），同一批里重复问
 * 一遍既慢又费额度，所以这一批内的结果先记忆再回填。
 */
function createCapabilityMeasurer(deps, { force, signal, deadline }) {
  const memo = new Map()
  const dir = capabilityDir(deps)

  const measure = async id => {
    if (memo.has(id)) return memo.get(id)
    const row = await measureOne(id)
    memo.set(id, row)
    return row
  }

  async function measureOne(id) {
    // 缓存优先：用户看到的每一次保存链路都重测一遍，等于按次收费的诊断。
    const cached = cachedCapability(dir, id)
    if (force !== true && cached !== null) {
      return {
        id,
        ...capabilityPatch(cached.vision, cached.reasoning),
        at: Number(cached.at ?? 0),
        probed: false,
        skipped: 'cached',
        ...(typeof cached.note === 'string' && cached.note !== '' ? { note: cached.note } : {}),
      }
    }
    const snapshot = deps.state()
    const byId = new Map(snapshot.catalog.map(entry => [entry.id, entry]))
    const entry = byId.get(id)
    if (entry === undefined) {
      return { id, vision: null, reasoning: null, at: 0, probed: false, skipped: 'missing', note: '目录里已经没有这个模型' }
    }
    // 两条额度车道自己管账号轮换和凭据，没有一条「拿模型名直接问一次」的
    // 通道；宁可不测，也不要为了填一格缓存去造一个假通道。
    if (entry.channel === 'toter' || entry.channel === 'xlh') {
      return { id, ...capabilityPatch(cached?.vision, cached?.reasoning), at: Number(cached?.at ?? 0), probed: false, skipped: 'lane-model', note: '车道模型暂不支持能力探测' }
    }
    const leaves = capabilityTargets(entry, byId)
    if (leaves.length !== 1 || leaves[0] !== entry) {
      const measured = []
      for (const leaf of leaves) measured.push(await measure(leaf.id))
      const usable = measured.filter(row => row.probed === true || row.skipped === 'cached')
      if (usable.length === 0) {
        return { id, vision: null, reasoning: null, at: 0, probed: false, skipped: 'lane-model', note: '链路成员都没有可用的探测通道' }
      }
      // 交集：任何成员明确不行就算不行，全部明确可行才算行，其余保持未知。
      const vision = usable.some(row => row.vision === false) ? false
        : usable.length === measured.length && usable.every(row => row.vision === true) ? true : null
      const reasoning = usable.some(row => row.reasoning === true) ? true
        : usable.length === measured.length && usable.every(row => row.reasoning === false) ? false : null
      const patch = capabilityPatch(vision, reasoning)
      const at = Date.now()
      saveCapability(dir, id, patch, at)
      return { id, ...patch, at, probed: usable.some(row => row.probed === true) }
    }
    if (Date.now() >= deadline) {
      return { id, ...capabilityPatch(cached?.vision, cached?.reasoning), at: Number(cached?.at ?? 0), probed: false, skipped: 'timeout', note: '本次探测的时间用完了，下次再测' }
    }
    const probing = probeAsk(deps, entry)
    if (probing === undefined) {
      return { id, ...capabilityPatch(cached?.vision, cached?.reasoning), at: Number(cached?.at ?? 0), probed: false, skipped: 'no-adapter', note: '本机没有可用的适配器' }
    }
    // 单模型的预算叠在整批预算和请求取消之上：三个信号谁先到都算数。
    const scoped = AbortSignal.any([signal, AbortSignal.timeout(CAPABILITY_PROBE_TIMEOUT_MS)])
    try {
      const verdict = await probeCapabilities({ ask: (body, askSignal) => probing.ask(body, askSignal ?? scoped) }, { signal: scoped })
      // 两个能力都是 null = 这次什么都没学到（两次调用都没答上来，也没有任何
      // 明确的拒绝）。上游抖动是常态，缓存里的值来自一次真答上来的请求，比抖动
      // 可信，所以这种时候不写缓存，如实告诉前端这次没测成、让它下次再试。
      if (verdict.vision === null && verdict.reasoning === null) {
        return {
          id,
          ...capabilityPatch(cached?.vision, cached?.reasoning),
          at: Number(cached?.at ?? 0),
          probed: false,
          skipped: 'failed',
          note: `探测失败：${String(probing.attempts.find(attempt => attempt.message !== '')?.message ?? '上游没有应答').slice(0, 120)}`,
        }
      }
      // 非 null 就是结论（答上来了，或上游明确拒绝了这一项）；两者都是实测。
      // null 那一格同样是结论——「问了，但这台机器不知道」。所以两个字段都写，
      // 明确覆盖旧值：「以这次为准」是重测的全部意思，保留一个更旧的答案反而是
      // 欺骗，用户点了重测却看到旧数字会以为按钮坏了。
      const patch = capabilityPatch(verdict.vision, verdict.reasoning)
      const at = Date.now()
      saveCapability(dir, id, { ...patch, note: String(verdict.note ?? '') }, at)
      return { id, ...patch, at, probed: true, ...(verdict.note ? { note: verdict.note } : {}) }
    } catch (error) {
      // 超时或上游抖动不是结论。保留上一次的测量值，别用一次抖动抹掉已知答案；
      // 用户想以这次为准，再点一次重测即可。
      return {
        id,
        ...capabilityPatch(cached?.vision, cached?.reasoning),
        at: Number(cached?.at ?? 0),
        probed: false,
        skipped: signal?.aborted === true ? 'aborted' : 'failed',
        note: `探测失败：${String(error?.message ?? error).slice(0, 120)}`,
      }
    }
  }

  return measure
}

export function createApiRoutes(deps) {
  return async function handler(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const marker = '/api/our-free-model'
    const markerAt = url.pathname.indexOf(marker)
    const apiPrefix = markerAt >= 0 ? url.pathname.slice(0, markerAt + marker.length) : marker
    const routePath = url.pathname.slice(markerAt >= 0 ? apiPrefix.length : 0).replace(/\/+$/, '') || '/'
    const method = String(req.method ?? 'GET').toUpperCase()
    const rejection = rejectionFor(req, deps.connection, deps.onAdmissionRejection)
    const send = (status, payload) => {
      const body = JSON.stringify(payload)
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(body)
    }
    // Sandboxed extension assets carry a per-run HMAC capability in their path.
    // They have an opaque origin and cannot send the host's authentication.
    // The engine validates the capability and serves only that plugin's files.
    const pluginAsset = ['GET', 'HEAD'].includes(method)
      && /^\/engine\/ui\/_magpie\/plugin\/[a-f0-9]{32}\/[^?]+$/.test(routePath)
    if (pluginAsset && deps.magpieEngine?.status().state !== 'ready') {
      return send(503, { error: 'Model workspace is unavailable' })
    }
    if (rejection !== undefined && !pluginAsset) return send(rejection, {
      error: rejection === 401 ? 'unauthorized' : rejection === 503 ? 'admission unavailable' : 'forbidden',
    })
    try {
      if (routePath === '/engine/status' && method === 'GET') {
        return send(200, deps.magpieEngine?.status() ?? { state: 'unavailable', available: false })
      }
      if (routePath === '/engine/start' && method === 'POST') {
        if (!deps.magpieEngine) return send(503, { error: 'Model workspace is unavailable' })
        await deps.magpieEngine.start()
        await deps.magpieModels?.refresh()
        deps.onEngineStarted?.()
        return send(200, deps.magpieEngine.status())
      }
      if (routePath === '/engine/refresh' && method === 'POST') {
        if (!deps.magpieEngine) return send(503, { error: 'Model workspace is unavailable' })
        await deps.magpieModels?.refresh()
        return send(200, { ok: true })
      }
      if (routePath === '/engine/ui' || routePath.startsWith('/engine/ui/')) {
        if (!deps.magpieEngine) return send(503, { error: 'Model workspace is unavailable' })
        // Authentication above applies to every asset and engine operation.
        if (routePath === '/engine/ui' && !url.pathname.endsWith('/')) {
          res.writeHead(302, { location: `${apiPrefix}/engine/ui/` + url.search })
          return res.end()
        }
        res.once?.('finish', () => {
          if (method === 'POST') void deps.magpieModels?.refresh().catch(() => {})
        })
        const upstreamPath = url.pathname.slice(`${apiPrefix}/engine/ui`.length) || '/'
        return await deps.magpieEngine.proxy(req, res, upstreamPath + url.search)
      }
      if (method === 'GET' && routePath === '/summary') {
        return send(200, buildSummary(deps))
      }
      if (method === 'GET' && routePath === '/stats') {
        // Device labels and the hidden set come from settings: the stats file
        // only knows ids, and an id alone cannot tell the page whose row it is.
        const settingsNow = deps.settings.get()
        const devices = Object.fromEntries(publicDeviceRows(settingsNow).map(row => [row.id, row.name]))
        return send(200, buildStats(deps.stats.get(), deps.catalog(), devices, hiddenPeerIds(settingsNow)))
      }
      if (method === 'GET' && routePath === '/outlet') {
        return send(200, await deps.outletStatus())
      }
      if (routePath === '/subscriptions' || routePath.startsWith('/subscriptions/')) {
        const action = routePath.slice('/subscriptions'.length)
        const mutations = { '/import': 'import', '/import-local': 'importLocal', '/quota': 'refreshQuota',
          '/enabled': 'setEnabled', '/remove': 'remove' }
        if (!(method === 'GET' && (action === '' || action === '/discover'))
          && !(method === 'POST' && Object.hasOwn(mutations, action))) {
          return send(404, { error: 'not found' })
        }
        if (!deps.subscriptions) return send(503, { error: 'Subscription support is unavailable' })
        if (method === 'GET') {
          return send(200, { accounts: action === '/discover'
            ? await deps.subscriptions.discover() : deps.subscriptions.list() })
        }
        const body = await readJson(req)
        if (body === null || typeof body !== 'object' || Array.isArray(body)) {
          throw httpError(400, 'Invalid subscription request')
        }
        const controller = new AbortController()
        const abort = () => controller.abort()
        res.once?.('close', abort)
        try {
          await deps.subscriptions[mutations[action]](action === '/quota'
            ? { id: body.id, signal: controller.signal } : body)
          if (action !== '/quota') deps.onSubscriptionsChanged?.()
          if (!controller.signal.aborted) return send(200, { accounts: deps.subscriptions.list() })
          return
        } finally { res.removeListener?.('close', abort) }
      }
      // ── the aggregate lane ─────────────────────────────────────────────────
      if (method === 'GET' && routePath === '/providers') {
        const id = url.searchParams.get('id')
        if (id !== null && id !== '') {
          const provider = getProvider(id)
          if (provider === null) return send(404, { error: `unknown provider "${id}"` })
          return send(200, { provider, configured: publicAggregate(deps.settings.get().aggregate).providers[id] ?? null })
        }
        return send(200, { registry: deps.providers.registry(), configured: deps.providers.configured() })
      }
      if (method === 'POST' && routePath === '/providers') {
        const body = await readJson(req)
        return send(200, { ok: true, aggregate: await deps.providers.save(body) })
      }
      if (method === 'POST' && routePath === '/providers/remove') {
        const body = await readJson(req)
        return send(200, { ok: true, aggregate: await deps.providers.remove(body?.providerId) })
      }
      if (method === 'POST' && routePath === '/providers/test') {
        const body = await readJson(req)
        return send(200, await deps.providers.test(body?.providerId))
      }
      if (method === 'POST' && routePath === '/providers/discover') {
        const body = await readJson(req)
        return send(200, await deps.providers.discover(body?.providerId))
      }
      // ── fallback chains ────────────────────────────────────────────────────
      if (method === 'GET' && routePath === '/combos') {
        return send(200, withMeasuredCapabilities(deps, deps.combos.list()))
      }
      if (method === 'POST' && routePath === '/combos') {
        const body = await readJson(req)
        return send(200, { ok: true, ...await deps.combos.save(body) })
      }
      /**
       * Which candidates are being skipped right now, and until when.
       *
       * The chain remembers failures that cannot heal within the next turn, so
       * a model the user has not seen tried in a while is not broken — it is
       * cooling down. Without this the page could only show the symptom.
       */
      if (method === 'GET' && routePath === '/chains/cooldowns') {
        return send(200, { rows: failureSnapshot() })
      }
      if (method === 'POST' && routePath === '/chains/forget') {
        const body = await readJson(req)
        const id = typeof body?.id === 'string' ? body.id : undefined
        return send(200, { forgotten: forgetFailure(id) })
      }
      // ── measured capabilities ──────────────────────────────────────────────
      /**
       * 已经测过哪些模型。
       *
       * 链路编辑器按这张表显示「已缓存」还是「刚测过」，所以列表本身就是
       * 界面状态，不是调试信息。
       */
      /**
       * 对话里的「现在用的什么、还剩多少」。
       *
       * 三条信息合在一起才有用：用户选的是哪条链、这次真正服务的是哪个成员、
       * 那个成员背后还剩多少额度。只看链路名说明不了「钱花在哪」。
       *
       * 结构刻意压平，因为手机状态条只有一行 24 个字。
       */
      /**
       * 某个对话上一轮**实际**用的是哪个成员。
       *
       * 链路会降级，所以「用户选了哪条链」回答不了「现在是谁在答」。这个
       * 必须按会话查：共用一张全局表的话，换个对话就显示成别的对话的答案。
       *
       * 只这一个参数，也只答这一件事——`/live` 那套全局聚合正是它出错的原因。
       */
      if (method === 'GET' && routePath === '/served') {
        const sessionId = url.searchParams.get('session') ?? ''
        const statsNow = deps.stats.get() ?? {}
        const sessions = statsNow.logical?.sessions ?? {}
        // 优先按会话取；给不出就退回「全局最近一次」。
        //
        // 为什么要这个兜底：插槽(`conversation.input.left`)的 `sessionId` 不一定
        // 传得到客户端插件手里，拿不到时按会话查永远是 null，界面就只能按成员
        // 顺序瞎猜——用户看到的「明明在用 Raccoon 却显示小力孩」就是这个。
        //
        // 一个界面同一时刻只在一个对话里，全局最近一次命中就是它该显示的。
        let row = sessionId === '' ? null : (sessions[sessionId] ?? null)
        if (row === null) {
          let newest = 0
          for (const value of Object.values(sessions)) {
            if (value === null || typeof value !== 'object') continue
            const at = Number(value.at ?? 0)
            if (at > newest) { newest = at; row = value }
          }
        }
        if (row === null) return send(200, { servedBy: null })
        const served = deps.state().catalog.find(entry => entry.id === row.servedBy) ?? null
        return send(200, {
          servedBy: row.servedBy,
          servedName: served === null ? '' : String(served.name ?? row.servedBy),
          channel: served?.channel ?? '',
          upstream: served?.channel === 'aggregate' ? String(served.modelId ?? '').split('/')[0] : '',
          at: Number(row.at ?? 0),
        })
      }
      if (method === 'GET' && routePath === '/live') {
        const snapshot = deps.state()
        const settingsNow = snapshot.settings ?? {}
        const statsNow = deps.stats.get() ?? {}
        const logical = statsNow.logical ?? {}
        const models = logical.models ?? {}

        // 最近一次被服务过的模型：按 servedAt 取最新的那个。
        let latest = null
        for (const [id, row] of Object.entries(models)) {
          if (row === null || typeof row !== 'object') continue
          const at = Number(row.servedAt ?? 0)
          if (at <= 0) continue
          if (latest === null || at > latest.at) latest = { id, at, servedBy: row.servedBy }
        }

        // 链路的实际成员：链路本身在目录里带 `combo` 数组。
        const chains = Array.isArray(settingsNow.combos) ? settingsNow.combos : []
        // 存下来的模型 id 可能是 `combo:<slug>`，也可能是用户直接存的名字；
        // 两种都认，否则链路名会显示成 undefined。
        const chain = latest === null ? null : chains.find(row =>
          comboId(row.name) === latest.id
          || String(row.name ?? '') === latest.id
          || latest.id.endsWith(comboId(row.name).slice('combo:'.length))) ?? null
        const servedBy = latest?.servedBy
          ?? (chain !== null && Array.isArray(chain.models) && chain.models.length > 0 ? chain.models[0] : undefined)
        const served = servedBy === undefined ? null : snapshot.catalog.find(entry => entry.id === servedBy) ?? null

        // 这个成员背后还剩多少：车道的额度来自车道账号，聚合渠道的余额要去网关问。
        let remaining = null
        let remainingUnit = ''
        let remainingBest = false
        if (served !== null && (served.channel === 'toter' || served.channel === 'xlh')) {
          const lane = served.channel === 'toter' ? deps.toter : deps.xlh
          try {
            const listing = await lane.list()
            const values = (listing.accounts ?? [])
              .filter(row => row.state === 'ok')
              .map(row => (served.channel === 'toter' ? row.quota : row.todayRemaining))
              .filter(value => typeof value === 'number' && Number.isFinite(value))
            if (values.length > 0) {
              remaining = values.reduce((sum, value) => sum + value, 0)
              remainingUnit = served.channel === 'toter' ? '积分' : 'token'
              remainingBest = true
            }
          } catch {
            // 读不到就是未知，不要拿 0 冒充「用完了」。
          }
        }

        return send(200, {
          chain: chain === null ? null : { id: latest.id, name: chain.name, strategy: chain.strategy },
          servedBy: servedBy ?? null,
          servedName: served === null ? '' : String(served.name ?? servedBy),
          channel: served?.channel ?? '',
          upstream: served?.channel === 'aggregate' ? String(served.modelId ?? '').split('/')[0] : '',
          // EAC 走的是登录凭据，站点不报剩余额度——所以这里明确说「没有余额
          // 这个概念」，而不是给一个 0 让用户以为用完了。
          hasBalance: served !== null && (served.channel === 'toter' || served.channel === 'xlh'),
          remaining,
          remainingUnit,
          remainingBest,
          turns: Number(logical.turns ?? 0),
        })
      }
      if (method === 'GET' && routePath === '/capabilities') {
        return send(200, { rows: safeCapabilityRows(deps) })
      }
      /**
       * 忘掉测量结果，等于「下次重新测」。
       *
       * 没有 id 是全清——用户换了出口、或者怀疑一整批数据都过期时的唯一
       * 出路，不该逼他一个个点。
       */
      if (method === 'POST' && routePath === '/capabilities/forget') {
        const body = await readJson(req)
        if (body === null || typeof body !== 'object' || Array.isArray(body)) {
          throw httpError(400, 'the request body must be a JSON object')
        }
        const id = typeof body.id === 'string' && body.id.trim() !== '' ? body.id.trim() : undefined
        return send(200, { forgotten: forgetCapabilitySafe(deps, id) })
      }
      /**
       * 实测一批模型，没测过的不重复花钱。
       *
       * `force` 是用户手动重测的出口：探测会因为网络抖动把某个能力记成
       * false，而那个错误答案会一直跟着缓存走。force 时忽略缓存并在上游重新
       * 问一次，结论（哪怕还是 null）覆盖旧值——「以这次为准」是这句话的全部
       * 意思，保留一个更旧的 false 反而是欺骗。
       */
      if (method === 'POST' && routePath === '/capabilities/probe') {
        const body = await readJson(req)
        if (body === null || typeof body !== 'object' || Array.isArray(body)) {
          throw httpError(400, 'the request body must be a JSON object')
        }
        if (!Array.isArray(body.models)) throw httpError(400, 'models must be an array of model ids')
        if (body.models.length > CAPABILITY_PROBE_LIMIT) {
          throw httpError(400, `too many models to probe (at most ${CAPABILITY_PROBE_LIMIT})`)
        }
        const ids = [...new Set(body.models
          .map(value => String(value ?? '').trim())
          .filter(value => value !== '' && value.length <= 300))]
        const force = body.force === true
        // 请求被客户端放弃就停止后续模型：设置页关掉之后还在后台按模型计费
        // 没有任何意义，而探测恰恰是额度敏感的操作。
        const controller = new AbortController()
        const abort = () => controller.abort()
        res.once?.('close', abort)
        try {
          const measure = createCapabilityMeasurer(deps, {
            force,
            signal: controller.signal,
            deadline: Date.now() + CAPABILITY_PROBE_BUDGET_MS,
          })
          const rows = []
          // 小批量并发：串行会让 50 个模型的保存等上好几分钟，全并发又会把
          // 上游按会话计配额的闸门撞成 429。
          for (let index = 0; index < ids.length; index += CAPABILITY_PROBE_CONCURRENCY) {
            const slice = ids.slice(index, index + CAPABILITY_PROBE_CONCURRENCY)
            // 一个模型把一个异常扔出来，不该让同一批的另外 49 个结果连报告都
            // 送不回去：用户看到的是一整块空，而原因只在其中一个模型身上。
            rows.push(...await Promise.all(slice.map(id => measure(id).catch(error => ({
              id,
              vision: null,
              reasoning: null,
              at: 0,
              probed: false,
              skipped: 'failed',
              note: `探测失败：${String(error?.message ?? error).slice(0, 120)}`,
            })))))
            if (controller.signal.aborted) break
          }
          const probed = rows.filter(row => row.probed === true).length
          const cachedRows = rows.filter(row => row.skipped === 'cached').length
          // 三个计数互不重叠：probed 是这次真的问了上游，cached 是命中缓存没花钱，
          // skipped 是没测成（车道模型、超时、上游抖动）。加在一起就是请求的模型数，
          // 前端才能放心地把它当成一张对账单。
          const skipped = rows.length - probed - cachedRows
          if (controller.signal.aborted) return
          return send(200, {
            rows,
            probed,
            cached: cachedRows,
            skipped,
          })
        } finally { res.removeListener?.('close', abort) }
      }
      if (method === 'POST' && routePath === '/combos/preview') {
        return send(200, deps.combos.preview(await readJson(req)))
      }
      /**
       * Is this chain actually usable right now?
       *
       * Not a dial — a chain can hold eight models and calling all of them
       * would spend the user's allowance on a diagnostic. This answers the
       * questions that make a chain silently useless:
       *
       *  · does the model still exist in the catalog (a lane was removed,
       *    a provider disabled, a model switched off);
       *  · does it have a credential (the case that started this: a pasted
       *    key missing its prefix stored fine and failed only at dial time);
       *  · does it have allowance left today.
       *
       * The answer says which of those it is, because the fixes differ.
       */
      if (method === 'POST' && routePath === '/combos/check') {
        const body = await readJson(req)
        const ids = Array.isArray(body?.models) ? body.models : []
        if (ids.length > 1000) return send(400, { error: 'too many models to check' })
        const snapshot = deps.state()
        const byId = new Map(snapshot.catalog.map(entry => [entry.id, entry]))
        const routable = new Set(snapshot.membership[ROUTE_MAIN] ?? [])
        const region = new Set(snapshot.membership[ROUTE_REGION] ?? [])
        const rows = []
        for (const raw of ids) {
          const id = String(raw ?? '')
          const entry = byId.get(id)
          if (entry === undefined) {
            rows.push({ id, ok: false, reason: 'missing', detail: '目录里已经没有这个模型了' })
            continue
          }
          const visible = routable.has(id) || region.has(id)
          if (!visible) {
            rows.push({ id, name: entry.name, ok: false, reason: 'hidden', detail: '这个模型在设置里被关掉了' })
            continue
          }
          // A lane model's health is its accounts', so ask the lane rather than
          // guessing from the catalog row.
          let verdict = { ok: true, detail: '可以调用' }
          if (entry.channel === 'toter' || entry.channel === 'xlh') {
            const lane = entry.channel === 'toter' ? deps.toter : deps.xlh
            try {
              const listing = await lane.list()
              const serving = (listing.accounts ?? []).filter(row => row.state === 'ok'
                && (row.hasApiKey !== false)
                && Number.isFinite(row.quota ?? row.todayRemaining))
              const withKey = serving.length > 0
              const withAllowance = serving.some(row => (row.quota ?? row.todayRemaining) > 0)
              if (!withKey) verdict = { ok: false, reason: 'no-key', detail: '账号没有可用的 Key' }
              else if (!withAllowance) verdict = { ok: false, reason: 'no-quota', detail: '今天的额度用完了' }
              else verdict = { ok: true, detail: `${serving.length} 个账号可用` }
            } catch (error) {
              verdict = { ok: false, reason: 'lane-error', detail: String(error?.message ?? error).slice(0, 120) }
            }
          }
          rows.push({ id, name: entry.name, channel: entry.channel ?? 'free', ...verdict })
        }
        // 用户要「真的能调用吗」，光看配额回答不了：上游可能因为这个客户端的
        // 出口、模型名或者一次偶发 5xx 而拒绝。`live: true` 时逐个省一次真实
        // 请求（很便宜：要求它只回一个词），拿到的是上游的答复而不是推断。
        if (body?.live === true) {
          const adapter = deps.adapter?.()
          for (const row of rows) {
            if (row.ok !== true || adapter === undefined) continue
            const entry = byId.get(row.id)
            const chunks = []
            try {
              const snapshot2 = deps.state()
              for await (const chunk of adapter.stream({
                provider: ROUTE_MAIN,
                model: row.id,
                messages: [{ role: 'user', content: 'Reply with the single word: OK' }],
                maxTokens: 16,
                sessionId: `probe:${Date.now()}`,
                signal: AbortSignal.timeout(60_000),
              }, entry, snapshot2)) chunks.push(chunk)
              const text = chunks.filter(chunk => chunk.type === 'text-delta').map(chunk => chunk.text).join('')
              const failure = chunks.find(chunk => chunk.type === 'finish' && chunk.reason?.kind === 'error')?.reason?.failure
              if (failure !== undefined) {
                row.ok = false
                row.reason = 'dial-failed'
                row.detail = `上游拒绝：${String(failure.message ?? '').slice(0, 120)}`
              } else {
                row.probe = text.trim().slice(0, 20)
                row.detail = `${row.detail} · 实测通`
              }
            } catch (error) {
              row.ok = false
              row.reason = 'dial-error'
              row.detail = `请求失败：${String(error?.message ?? error).slice(0, 120)}`
            }
          }
        }
        return send(200, {
          rows,
          usable: rows.filter(row => row.ok === true).length,
          total: rows.length,
        })
      }
      // ── token savers ───────────────────────────────────────────────────────
      if (method === 'GET' && routePath === '/token-saver') {
        return send(200, deps.tokenSaver.get())
      }
      if (method === 'POST' && routePath === '/token-saver') {
        const body = await readJson(req)
        return send(200, { ok: true, tokenSaver: await deps.tokenSaver.set(body) })
      }
      // ── the five local answers ─────────────────────────────────────────────
      if (method === 'GET' && routePath === '/local-optimize') {
        return send(200, deps.localOptimize.get())
      }
      if (method === 'POST' && routePath === '/local-optimize') {
        const body = await readJson(req)
        return send(200, { ok: true, localOptimize: await deps.localOptimize.set(body) })
      }
      // ── connection recipes ─────────────────────────────────────────────────
      if (method === 'GET' && routePath === '/clients') {
        return send(200, deps.clients())
      }
      if (method === 'GET' && routePath === '/meta') {
        return send(200, { ...deps.meta(), feed: { fetchedAt: deps.announcements.view().fetchedAt, source: deps.announcements.view().source, error: deps.announcements.view().error }, update: deps.update.status() })
      }
      if (method === 'POST' && routePath === '/eac/login/start') {
        const started = await deps.eacAuth.start()
        return send(started.error === undefined ? 200 : 404, started.error === undefined ? started : { error: started.error })
      }
      if (method === 'GET' && routePath === '/eac/login/poll') {
        const polled = await deps.eacAuth.poll(url.searchParams.get('link') ?? '')
        const status = polled.error === undefined ? 200 : polled.error === 'bad-link' ? 400 : polled.error === 'no-lane' ? 404 : 502
        return send(status, polled)
      }
      if (method === 'POST' && routePath === '/eac/login/cancel') {
        const cancelled = deps.eacAuth.cancel(url.searchParams.get('link') ?? '')
        return send(cancelled.error === undefined ? 200 : 400, cancelled)
      }
      if (method === 'GET' && routePath === '/eac/status') {
        return send(200, await deps.eacAuth.status())
      }
      if (method === 'POST' && routePath === '/eac/logout') {
        return send(200, await deps.eacAuth.logout())
      }
      if (method === 'POST' && routePath === '/open-external') {
        const target = externalUrl((await readJson(req))?.url)
        if (target === null) return send(400, { error: 'bad-url' })
        let opened = false
        try { opened = await (deps.openExternal ?? openExternal)(target) === true } catch { /* manual link remains available */ }
        return send(200, { ok: true, opened })
      }
      if (method === 'GET' && routePath === '/pool') {
        try { return send(200, await deps.pool()) } catch (error) {
          const reason = POOL_REASONS.has(error?.reason) ? error.reason : 'unreachable'
          deps.logger?.warn?.(`our-free-model: pool snapshot unavailable (${reason})`)
          return send(404, { error: `pool unavailable (${reason})` })
        }
      }
      if (method === 'GET' && routePath === '/disclaimer') {
        return send(200, { ...DISCLAIMER, acknowledged: disclaimerAcknowledged(deps.settings.get()) })
      }
      if (method === 'POST' && routePath === '/disclaimer/ack') {
        deps.settings.update({ disclaimerAck: DISCLAIMER_VERSION })
        deps.settings.flush()
        return send(200, { ok: true, acknowledged: true })
      }
      if (method === 'GET' && routePath === '/announcement') {
        // A managed install also stands down the owner's onboarding copy: the
        // pack, not the plugin, speaks for what is new.
        const acknowledged = deps.managedDistribution === true || deps.settings.get().announcementAck === ANNOUNCEMENT_VERSION
        return send(200, { version: ANNOUNCEMENT_VERSION, acknowledged })
      }
      if (method === 'POST' && routePath === '/announcement/ack') {
        // Bounded like every other write to this file: the query string is
        // caller-controlled, and the comparison downstream only ever matches a
        // version id — nothing needs the whole string.
        deps.settings.update({ announcementAck: String(url.searchParams.get('version') ?? ANNOUNCEMENT_VERSION).slice(0, 64) })
        deps.settings.flush()
        return send(200, { ok: true })
      }
      if (method === 'GET' && routePath === '/announcements') {
        const view = deps.announcements.view()
        return send(200, { ...view, acked: [...ackedSet(deps)], notifyOs: deps.settings.get().notifyOs === true })
      }
      if (method === 'GET' && routePath === '/picks') {
        return send(200, await deps.picks.view())
      }
      if (method === 'POST' && routePath === '/announcements/ack') {
        const body = await readJson(req)
        const acked = ackedSet(deps)
        if (body.all === true) {
          // "mark all read": every announcement currently in the feed.
          for (const item of deps.announcements.view().items) acked.add(item.id)
        }
        if (typeof body.id === 'string' && body.id !== '') acked.add(body.id)
        deps.announcements.ack(acked)
        return send(200, { ok: true, view: deps.announcements.view() })
      }
      if (method === 'POST' && routePath === '/announcements/refresh') {
        // Managed installs poll no feed; a manual refresh is a polite no-op
        // rather than a network round the pack never asked for.
        if (deps.managedDistribution !== true) await deps.announcements.refresh()
        return send(200, { ok: true, view: deps.announcements.view() })
      }
      if (method === 'GET' && routePath === '/update/status') {
        return send(200, deps.update.status())
      }
      if (method === 'POST' && routePath === '/update/check') {
        const result = await deps.update.check()
        return send(200, { ...result, status: deps.update.status() })
      }
      if (method === 'POST' && routePath === '/update/apply') {
        const body = await readJson(req)
        const result = await deps.update.apply(body?.version === undefined ? undefined : String(body.version))
        return send(200, { ok: true, ...result })
      }
      if (method === 'POST' && routePath === '/reload') {
        // A managed install does not swap its own bytes; the pack owns them.
        if (deps.managedDistribution === true) return send(409, { error: 'this installation is managed; updates are handled by the pack that installed it' })
        const status = deps.update.status()
        if (status.applying || status.recoveryRequired) return send(409, {
          error: status.applying ? 'an upgrade is already running' : 'restore the retained upgrade backup before reloading',
        })
        if (status.restartRequired === true || status.hotReloadAvailable === false) return send(409, {
          error: 'safe hot reload is unavailable in this host; restart the host to reload plugin files', restartRequired: true,
        })
        // Answer first, then swap: the response rides an already-accepted
        // socket, but the client should not wait on the reload finishing. The
        // swap closure is `deps.hotReload`, applied inside `apply` — this
        // module-level handler has no access to the fiber's own context.
        send(202, { ok: true, note: 'hot reload started' })
        setTimeout(() => {
          Promise.resolve()
            .then(() => deps.hotReload())
            .catch(error => deps.logger?.warn?.(`our-free-model: hot reload failed (${error?.message ?? error})`))
        }, 50).unref?.()
        return
      }
      if (method === 'POST' && routePath === '/settings') {
        const patch = await readJson(req)
        const visibility = validateModelVisibility(patch)
        const current = deps.settings.get()
        const next = sanitizeSettings({ ...current, ...pick(patch, ['enabled', 'exposeRegionModels', 'probeIntervalMinutes', 'defaultMaxTokens', 'defaultContextWindow', 'announcementAck', 'feedUrl', 'feedPollMinutes', 'notifyOs', 'updateCheckHours', 'autoReloadWatch']), ...visibility }, current)
        if (next.autoReloadWatch === true && deps.update.status().hotReloadAvailable === false) next.autoReloadWatch = false
        if (patch.forward !== undefined) {
          const forward = { ...(current.forward ?? {}), ...pick(patch.forward, ['enabled', 'host', 'port']) }
          // The listener spends this machine's lane, and a routable bind address
          // would let the whole subnet spend it too. Refused here so the settings
          // page says why, and again in `syncForward` for a hand-edited file.
          if (forward.enabled === true && !isLoopbackHost(forward.host ?? '127.0.0.1')) {
            return send(400, { error: 'the forward listener binds a loopback address only' })
          }
          if (forward.port !== undefined) {
            const port = Number(forward.port)
            forward.port = Number.isFinite(port) && port >= 0 && port <= 65535 ? Math.trunc(port) : (current.forward?.port ?? 0)
          }
          // The LAN relay is a second door on the same feature, so it travels in
          // the same `forward` patch — but it does *not* inherit the loopback
          // rule, because reaching another machine is its entire purpose.
          if (patch.forward.lan !== undefined) {
            const lan = { ...(current.forward?.lan ?? {}), ...pick(patch.forward.lan, ['enabled', 'port']) }
            if (lan.port !== undefined) {
              const port = Number(lan.port)
              // Zero asks the OS to choose, which is the sane default here: the
              // local port is frequently taken on a machine that already runs
              // something else.
              lan.port = Number.isFinite(port) && port >= 0 && port <= 65535 ? Math.trunc(port) : (current.forward?.lan?.port ?? 0)
            }
            forward.lan = lan
          }
          next.forward = forward
        }
        if (patch.egress !== undefined) {
          const egressPatch = pick(patch.egress, ['enabled', 'mode', 'url', 'mihomoPath'])
          if (egressPatch.mode !== undefined && egressPatch.mode !== 'subscription' && egressPatch.mode !== 'client') {
            return send(400, { error: 'the egress mode is "subscription" or "client"' })
          }
          for (const key of ['url', 'mihomoPath']) {
            if (egressPatch[key] !== undefined) {
              const value = String(egressPatch[key]).trim()
              if (value.length > 2048) return send(400, { error: `the egress ${key} is too long` })
              egressPatch[key] = value
            }
          }
          const egress = { ...(current.egress ?? {}), ...egressPatch }
          if (egress.enabled === true && String(egress.url ?? '') === '') {
            return send(400, { error: 'the outlet needs a subscription or proxy URL' })
          }
          next.egress = egress
        }
        deps.settings.update(next)
        deps.settings.flush()
        if (deps.settings.writeFailed) {
          deps.settings.value = current
          return send(500, { error: 'could not persist settings' })
        }
        if (Object.keys(visibility).length > 0) deps.onVisibilityChanged?.()
        await deps.syncForward()
        await deps.syncRelay()
        await deps.syncEgress()
        return send(200, { ok: true, settings: publicSettings(deps.settings.get(), deps.forwardInfo(), deps.egressInfo()) })
      }
      if (method === 'POST' && routePath === '/refresh') {
        // A listing refresh must not turn into a probe round; only /reprobe does.
        await deps.refreshCatalog({ probe: false, force: true })
        // 车道余额也一起刷。用户点「刷新」想要的是「现在到底还剩多少」，
        // 只刷模型清单的话，余额徽标上的数字不会动——点了跟没点一样。
        await deps.refreshQuotaLanes?.().catch(() => {})
        return send(200, { ok: true, ...buildSummary(deps) })
      }
      // ── quota lanes: 肖恩AI / 小力孩AI ─────────────────────────────────────
      // Everything these touch is reached through `deps`: the routes live in a
      // module-level factory and cannot see `apply`'s scope. That mistake has
      // taken this plugin down twice, so it is stated where it bites.
      const laneSwitch = async (channel, kind) => {
        const body = await readJson(req)
        if (kind === 'account') {
          const id = typeof body?.id === 'string' ? body.id : ''
          if (id === '') return send(400, { ok: false, error: 'id is required' })
          try { deps[channel].setEnabled(id, body?.enabled === true) } catch (error) {
            return send(400, { ok: false, error: String(error?.message ?? error).slice(0, 200) })
          }
        } else {
          const current = deps.settings.get()[channel] ?? {}
          const enabled = body?.enabled === true
          deps.settings.update({ [channel]: { ...current, enabled } })
          deps.settings.flush()
        }
        await deps.refreshQuotaLanes()
        return send(200, { ok: true, ...(await deps[channel].list()) })
      }
      if (method === 'GET' && routePath === '/toter') return send(200, await deps.toter.list())
      if (method === 'GET' && routePath === '/xlh') return send(200, await deps.xlh.list())
      if (method === 'GET' && routePath === '/toter/models') return send(200, await deps.toter.models())
      if (method === 'GET' && routePath === '/xlh/models') return send(200, await deps.xlh.models())
      if (method === 'POST' && routePath === '/toter/enabled') return await laneSwitch('toter', 'lane')
      if (method === 'POST' && routePath === '/xlh/enabled') return await laneSwitch('xlh', 'lane')
      if (method === 'POST' && routePath === '/toter/account') return await laneSwitch('toter', 'account')
      if (method === 'POST' && routePath === '/xlh/account') return await laneSwitch('xlh', 'account')
      if (method === 'POST' && routePath === '/toter/add') {
        try { return send(200, { ok: true, ...deps.toter.add(await readJson(req)), ...(await deps.toter.list()) }) }
        catch (error) { return send(400, { ok: false, error: String(error?.message ?? error).slice(0, 200) }) }
      }
      if (method === 'POST' && routePath === '/xlh/add') {
        try {
          const body = await readJson(req)
          return send(200, { ok: true, ...deps.xlh.add({ ...body, username: body?.username ?? body?.phone }), ...(await deps.xlh.list()) })
        } catch (error) { return send(400, { ok: false, error: String(error?.message ?? error).slice(0, 200) }) }
      }
      if (method === 'POST' && routePath === '/toter/remove') {
        try { deps.toter.remove((await readJson(req))?.id); return send(200, { ok: true, ...(await deps.toter.list()) }) }
        catch (error) { return send(400, { ok: false, error: String(error?.message ?? error).slice(0, 200) }) }
      }
      if (method === 'POST' && routePath === '/xlh/remove') {
        try { deps.xlh.remove((await readJson(req))?.id); return send(200, { ok: true, ...(await deps.xlh.list()) }) }
        catch (error) { return send(400, { ok: false, error: String(error?.message ?? error).slice(0, 200) }) }
      }
      if (method === 'POST' && routePath === '/xlh/key') {
        try {
          const body = await readJson(req)
          deps.xlh.setKey(body?.id, body?.apiKey)
          return send(200, { ok: true, ...(await deps.xlh.list()) })
        } catch (error) { return send(400, { ok: false, error: String(error?.message ?? error).slice(0, 200) }) }
      }
      if (method === 'POST' && routePath === '/xlh/refresh') {
        await deps.refreshQuotaLanes()
        return send(200, await deps.xlh.list())
      }
      // Reordering accounts is not a switch: it decides whose allowance is
      // spent first, which is why it takes the whole list rather than one move.
      // Sending the complete order makes the write idempotent and lets a stale
      // page be detected (unknown ids are appended, never dropped).
      if (method === 'POST' && routePath === '/toter/order') {
        try {
          deps.toter.setOrder((await readJson(req))?.ids)
          return send(200, await deps.toter.list())
        } catch (error) { return send(400, { ok: false, error: String(error?.message ?? error).slice(0, 200) }) }
      }
      if (method === 'POST' && routePath === '/xlh/order') {
        try {
          deps.xlh.setOrder((await readJson(req))?.ids)
          return send(200, await deps.xlh.list())
        } catch (error) { return send(400, { ok: false, error: String(error?.message ?? error).slice(0, 200) }) }
      }
      if (method === 'POST' && routePath === '/toter/claim') {
        // A real action against live accounts, so only an explicit call reaches
        // it — never a poll.
        const outcome = await deps.toter.claimAll()
        // 肖恩AI claims; 小力孩 has no claim endpoint (its allowance resets on
        // its own at 00:00 Beijing time). Refreshing both here is what "the one
        // below follows the one above" means in practice: after the top lane
        // claims, the bottom lane's card shows the new day's numbers instead of
        // yesterday's leftovers.
        await deps.refreshQuotaLanes().catch(error => {
          deps.logger?.warn?.(`our-free-model: quota refresh after claim failed (${error?.message ?? error})`)
        })
        return send(200, { ok: true, ...outcome })
      }
      if (method === 'POST' && routePath === '/toter/settings') {
        const body = await readJson(req)
        const current = deps.settings.get().toter ?? {}
        const next = { ...current }
        if (typeof body?.autoClaim === 'boolean') next.autoClaim = body.autoClaim
        if (Number.isInteger(body?.atHour)) next.atHour = Math.min(23, Math.max(0, body.atHour))
        if (Number.isInteger(body?.atMinute)) next.atMinute = Math.min(59, Math.max(0, body.atMinute))
        deps.settings.update({ toter: next })
        deps.settings.flush()
        return send(200, { ok: true, toter: next })
      }
      // ── lane balances for the companion balance panel ─────────────────────
      // The envelope is the channel pack's own `credits.balances` shape on
      // purpose: that panel already normalizes it, including the distinction
      // between `balance: 0` (spent) and `balance: null` (unreadable).
      if (method === 'GET' && routePath === '/lanes/balances') {
        const laneRow = async (id, name, unit, lane, field) => {
          try {
            const answer = await lane.quota()
            const rows = Array.isArray(answer?.accounts) ? answer.accounts : []
            const known = rows.map(row => row?.[field]).filter(value => typeof value === 'number' && Number.isFinite(value))
            if (known.length === 0) {
              return { id, name, unit, value: { accounts: [{ accountId: id, nickname: name, balance: null, error: '' }] } }
            }
            const unreadable = rows.length - known.length
            return {
              id, name, unit,
              value: { accounts: [{
                accountId: id, nickname: name,
                balance: known.reduce((sum, value) => sum + value, 0),
                error: unreadable > 0 ? `另有 ${unreadable} 个账号未读到` : '',
              }] },
            }
          } catch (error) {
            return { id, name, unit, error: String(error?.message ?? error).slice(0, 160) }
          }
        }
        const lanes = await Promise.all([
          laneRow('toter', '肖恩AI', 'credits', deps.toter, 'quota'),
          laneRow('xlh', '小力孩AI', 'tokens', deps.xlh, 'todayRemaining'),
        ])
        return send(200, { ok: true, at: Date.now(), lanes })
      }
      if (method === 'POST' && routePath === '/reprobe') {
        await deps.refreshAvailability(true)
        return send(200, { ok: true, ...buildSummary(deps) })
      }
      // ── devices ───────────────────────────────────────────────────────────
      // A device key is shown in full exactly once — here, in the reply that
      // minted it. Every other route returns `publicDeviceRows`, which carries
      // a masked hint, because a key echoed on a poll is a key in every
      // screenshot the page ever appears in.
      if (method === 'GET' && routePath === '/devices') {
        const now = deps.settings.get()
        return send(200, {
          devices: publicDeviceRows(now),
          max: MAX_DEVICES,
          hidden: hiddenPeerIds(now),
          forwardKey: typeof now.forwardKey === 'string' ? now.forwardKey : '',
        })
      }
      if (method === 'POST' && routePath === '/devices/add') {
        const body = await readJson(req)
        const now = deps.settings.get()
        const rows = publicDevices(now)
        if (rows.length >= MAX_DEVICES) return send(400, { error: `最多 ${MAX_DEVICES} 台设备` })
        const name = String(body?.name ?? '').trim().slice(0, 40) || `设备 ${rows.length + 1}`
        const row = { id: `dev-${generateKey().slice(4, 16)}`, name, key: generateKey(), enabled: true, ip: '', lastAt: 0, createdAt: Date.now() }
        deps.settings.update({ devices: [...rows, row] })
        deps.settings.flush()
        return send(200, { device: publicDeviceRows({ devices: [row] })[0], key: row.key, devices: publicDeviceRows(deps.settings.get()) })
      }
      if (method === 'POST' && routePath === '/devices/patch') {
        const body = await readJson(req)
        const id = String(body?.id ?? '')
        const now = deps.settings.get()
        const rows = publicDevices(now)
        if (!rows.some(row => row.id === id)) return send(404, { error: '没有这台设备' })
        const next = rows.map(row => row.id !== id ? row : {
          ...row,
          ...(typeof body?.name === 'string' ? { name: body.name.trim().slice(0, 40) || row.name } : {}),
          ...(typeof body?.enabled === 'boolean' ? { enabled: body.enabled } : {}),
          ...(body?.rotate === true ? { key: generateKey() } : {}),
        })
        deps.settings.update({ devices: next })
        deps.settings.flush()
        const rotated = next.find(row => row.id === id)
        return send(200, { devices: publicDeviceRows(deps.settings.get()), ...(body?.rotate === true ? { key: rotated.key } : {}) })
      }
      if (method === 'POST' && routePath === '/devices/remove') {
        const body = await readJson(req)
        const id = String(body?.id ?? '')
        const now = deps.settings.get()
        deps.settings.update({ devices: publicDevices(now).filter(row => row.id !== id) })
        deps.settings.flush()
        return send(200, { devices: publicDeviceRows(deps.settings.get()) })
      }
      // Hiding a device row is not deleting its history: the spending really
      // happened, and the lifetime total must not move. Only the attribution
      // the user asked to forget leaves the tables.
      if (method === 'POST' && routePath === '/usage/hide') {
        const body = await readJson(req)
        const id = String(body?.peer ?? '')
        if (id === '') return send(400, { error: 'peer is required' })
        const now = deps.settings.get()
        deps.settings.update({ hiddenPeers: [...new Set([...hiddenPeerIds(now), id])].slice(0, 128) })
        deps.settings.flush()
        return send(200, { hidden: hiddenPeerIds(deps.settings.get()) })
      }
      if (method === 'POST' && routePath === '/usage/unhide') {
        const body = await readJson(req)
        const id = String(body?.peer ?? '')
        const now = deps.settings.get()
        deps.settings.update({ hiddenPeers: hiddenPeerIds(now).filter(peer => peer !== id) })
        deps.settings.flush()
        return send(200, { hidden: hiddenPeerIds(deps.settings.get()) })
      }
      if (method === 'GET' && routePath === '/forward/key') {
        return send(200, { key: deps.settings.get().forwardKey ?? '' })
      }
      if (method === 'POST' && routePath === '/forward/rotate') {
        return send(200, { key: deps.rotateKey() })
      }
      // The channels' gateway relay (the pack's loopback OpenAI endpoint,
   // re-exposed under this plugin's own key). Status never carries a secret;
      // the key routes are read by the same fence as every other route here.
      if (method === 'GET' && routePath === '/chan-gateway') {
        return send(200, deps.chanRelay.status())
      }
      if (method === 'POST' && routePath === '/chan-gateway/apply') {
        const body = await readJson(req)
        return send(200, await deps.chanRelay.apply(body))
      }
      if (method === 'GET' && routePath === '/chan-gateway/key') {
        return send(200, { key: deps.chanRelay.key() })
      }
      if (method === 'POST' && routePath === '/chan-gateway/rotate') {
        return send(200, { key: deps.chanRelay.rotate() })
      }
      if (method === 'GET' && routePath === '/forward/lan/key') {
        return send(200, { key: deps.settings.get().forwardLanKey ?? '' })
      }
      if (method === 'POST' && routePath === '/forward/lan/rotate') {
        return send(200, { key: deps.rotateLanKey() })
      }
      // The relay binds every interface, so which address a peer should dial is a
      // property of this machine right now — not of the moment the relay started.
      // The panel polls this while the relay is on: a laptop that switched
      // networks (or brought a VPN up) holds different addresses, and the one it
      // was showing is the one the user copies to the other machine.
      if (method === 'GET' && routePath === '/forward/lan/addresses') {
        return send(200, { addresses: deps.lanAddresses() })
      }
      // The subscription/proxy URL is a credential, so it lives outside every
      // routine payload and leaves the process only when the settings page asks
      // for it — the same shape as the forward keys above.
      if (method === 'GET' && routePath === '/egress/url') {
        return send(200, { url: deps.settings.get().egress?.url ?? '' })
      }
      if (method === 'POST' && routePath === '/bench') {
        const body = await readJson(req)
        const controller = new AbortController()
        const abort = () => controller.abort(new UpstreamError('Text test cancelled', CODE.aborted))
        res.once?.('close', abort)
        try {
          const result = await deps.testModel(String(body.model ?? ''), body.effort === undefined ? undefined : String(body.effort), { signal: controller.signal })
          if (!controller.signal.aborted) return send(200, result)
          return
        } catch (error) {
          if (!controller.signal.aborted) throw httpError(error.status === 404 ? 404 : error.code === CODE.timeout ? 504 : 502, String(error.message ?? error))
          return
        } finally { res.removeListener?.('close', abort) }
      }
      return send(404, { error: 'not found' })
    } catch (error) {
      const status = Number(error?.statusCode)
      const responseStatus = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500
      if (routePath === '/subscriptions' || routePath.startsWith('/subscriptions/')) {
        // Parse errors can quote an import body; never echo credential input.
        return send(responseStatus, { error: ({
          400: 'Invalid subscription request', 404: 'Subscription account not found',
          413: 'request body too large', 499: 'Subscription request aborted',
        })[responseStatus] ?? 'Subscription operation failed' })
      }
      return send(responseStatus, { error: String(error?.message ?? error) })
    }
  }
}

function ackedSet(deps) {
  const value = deps.settings.get().announcementsAcked
  return new Set(Array.isArray(value) ? value : [])
}

function pick(source, keys) {
  const out = {}
  for (const key of keys) if (source?.[key] !== undefined) out[key] = source[key]
  return out
}

/** The most a browser-API request body may weigh. The settings patch and the
 *  announcement acks are the largest real payloads here by orders of magnitude;
 *  without a cap, any caller past the fence could buffer unbounded bytes into
 *  the host process — a different standard than the forward listener's 8 MB. */
const MAX_API_BODY_BYTES = 1024 * 1024

async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_API_BODY_BYTES) throw httpError(413, 'request body too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  try { return JSON.parse(text) } catch (error) {
    // A body that was sent but is not JSON is a client bug, not "no body":
    // answering {} made POST /settings a silent 200 no-op. Empty bodies stay
    // legal ({} above) because no-body POSTs are real routes here.
    throw httpError(400, `invalid JSON body (${error?.message ?? error})`)
  }
}


/**
 * The token-saver section as the browser may see it.
 *
 * Normalized rather than echoed: a stored level id that is not in the family's
 * list would otherwise reach a `<select>` with no matching option and render as
 * "off" while the pipeline was still using something else.
 */
function publicTokenSaver(section) {
  const config = saverConfig({ tokenSaver: section })
  return {
    enabled: config.enabled,
    rtk: config.rtk,
    prompts: { caveman: config.caveman, ponytail: config.ponytail },
    cavemanLevels: CAVEMAN_LEVELS,
    ponytailLevels: PONYTAIL_LEVELS,
  }
}

/**
 * The aggregate section with every key replaced by a fingerprint.
 *
 * A provider key is a bearer credential for somebody else's account — the one
 * thing in this document that must never be echoed. It stays in the 0600
 * settings file; `hasKey` plus the last four characters are all the panel needs
 * to tell "configured" from "not configured" and to let a user recognise which
 * key is stored. The value itself is served only to the page that set it, and
 * only as a mask.
 */
function publicAggregate(section) {
  const providers = section?.providers ?? {}
  const out = {}
  for (const [id, value] of Object.entries(providers)) {
    if (value === null || typeof value !== 'object') continue
    const key = typeof value.apiKey === 'string' ? value.apiKey : ''
    out[id] = {
      enabled: value.enabled !== false,
      hasKey: key !== '',
      keyHint: key === '' ? '' : `…${key.slice(-4)}`,
      baseUrl: typeof value.baseUrl === 'string' ? value.baseUrl : '',
      models: Array.isArray(value.models) ? value.models : [],
      discovered: Array.isArray(value.discovered) ? value.discovered : [],
      addedAt: Number.isFinite(value.addedAt) ? value.addedAt : 0,
      lastTest: value.lastTest ?? null,
    }
  }
  return { enabled: section?.enabled !== false, providers: out }
}

/** The provider registry, compact enough for one settings page to hold. */
function publicProviderRegistry() {
  return listProviders().map(provider => ({
    id: provider.id,
    name: provider.name,
    category: provider.category,
    authKind: provider.auth?.kind ?? 'apiKey',
    credentialUrl: provider.auth?.url ?? '',
    baseUrl: provider.baseUrl ?? '',
    baseUrlOverrideEnv: provider.baseUrlOverrideEnv ?? '',
    format: provider.format,
    website: provider.website ?? '',
    notes: provider.notes ?? '',
    local: provider.local === true,
    modelCount: Array.isArray(provider.models) ? provider.models.length : 0,
    models: (Array.isArray(provider.models) ? provider.models : []).map(model => ({
      id: model.id,
      name: model.name ?? model.id,
      contextWindow: model.contextWindow ?? null,
      vision: model.vision === true,
      reasoning: model.reasoning === true,
    })),
  }))
}

/** The five local answers, in evaluation order. */
const OPTIMIZATION_KINDS = OPTIMIZATIONS

/**
 * The local-optimization switches as the browser may see them.
 *
 * Each kind is reported individually even when the section is off, because the
 * page shows five separate switches: a master switch that silently blanked them
 * would look like the per-kind values had been lost.
 */
function publicLocalOptimize(section) {
  const config = section ?? {}
  const out = { enabled: config.enabled !== false }
  for (const kind of OPTIMIZATION_KINDS) out[kind] = config[kind] !== false
  return out
}

/** The switches in the shape `tryOptimizations` wants. */
function optimizeConfig(section) {
  const publicView = publicLocalOptimize(section)
  return publicView.enabled === true ? publicView : null
}

/**
 * Connection recipes for the local gateway.
 *
 * Generated rather than stored: the port can move when the requested one is
 * taken, so a snippet baked into the page at mount time is a snippet that lies
 * after a restart. Everything here is derived from what the listeners actually
 * bound and the keys they actually demand.
 */
function clientSnippets({ forward, key, lanKey, models }) {
  const running = forward.running === true
  const base = running ? `http://127.0.0.1:${forward.port}` : 'http://127.0.0.1:<forward-port>'
  const lanAddress = forward.lan.running === true && forward.lan.addresses.length > 0
    ? `http://${forward.lan.addresses[0]}:${forward.lan.port}`
    : ''
  const shownKey = key === '' ? '<forward-key>' : key
  const shownLanKey = lanKey === '' ? '<lan-key>' : lanKey
  const sample = models[0] ?? 'deepseek-v4-flash-free'
  const snippets = [
    {
      id: 'claude-code',
      name: 'Claude Code',
      language: 'bash',
      body: [
        `export ANTHROPIC_BASE_URL=${base}`,
        `export ANTHROPIC_AUTH_TOKEN=${shownKey}`,
        `export ANTHROPIC_MODEL=${sample}`,
        '# the gateway speaks /v1/messages natively — no translation shim needed',
      ].join('\n'),
    },
    {
      id: 'codex',
      name: 'Codex CLI',
      language: 'toml',
      body: [
        '# ~/.codex/config.toml',
        'model_provider = "ofm"',
        `model = "${sample}"`,
        '',
        '[model_providers.ofm]',
        'name = "Our Free Model"',
        `base_url = "${base}/v1"`,
        'wire_api = "responses"',
        `env_key = "OFM_API_KEY"`,
      ].join('\n'),
    },
    {
      id: 'openai-sdk',
      name: 'OpenAI SDK / any OpenAI-compatible tool',
      language: 'python',
      body: [
        'from openai import OpenAI',
        `client = OpenAI(base_url="${base}/v1", api_key="${shownKey}")`,
        `client.chat.completions.create(model="${sample}", messages=[{"role": "user", "content": "hi"}])`,
      ].join('\n'),
    },
    {
      id: 'anthropic-sdk',
      name: 'Anthropic SDK',
      language: 'python',
      body: [
        'from anthropic import Anthropic',
        `client = Anthropic(base_url="${base}", api_key="${shownKey}")`,
        `client.messages.create(model="${sample}", max_tokens=1024, messages=[{"role": "user", "content": "hi"}])`,
      ].join('\n'),
    },
    {
      id: 'curl',
      name: 'curl',
      language: 'bash',
      body: [
        `curl ${base}/v1/chat/completions \\`,
        `  -H "authorization: Bearer ${shownKey}" \\`,
        '  -H "content-type: application/json" \\',
        `  -d '{"model":"${sample}","messages":[{"role":"user","content":"hi"}]}'`,
        '',
        '# the Anthropic surface answers on the same port:',
        `curl ${base}/v1/messages \\`,
        `  -H "x-api-key: ${shownKey}" \\`,
        '  -H "anthropic-version: 2023-06-01" \\',
        '  -H "content-type: application/json" \\',
        `  -d '{"model":"${sample}","max_tokens":1024,"messages":[{"role":"user","content":"hi"}]}'`,
      ].join('\n'),
    },
  ]
  if (lanAddress !== '') {
    snippets.push({
      id: 'lan',
      name: 'Another device on your network',
      language: 'bash',
      body: [
        `# the LAN relay is up on this machine; its key is not the local one`,
        `export OPENAI_BASE_URL=${lanAddress}/v1`,
        `export OPENAI_API_KEY=${shownLanKey}`,
      ].join('\n'),
    })
  }
  return {
    running,
    baseUrl: base,
    lanUrl: lanAddress,
    key: shownKey,
    models,
    snippets,
  }
}

function publicCombo(entry) {
  return {
    id: entry.id, name: entry.name, models: entry.combo,
    contextWindow: entry.contextWindow, maxOutput: entry.maxOutput, vision: entry.vision === true,
  }
}

function publicSettings(settings, forwardInfo, egressInfo) {
  return {
    ...publicModelVisibility(settings),
    enabled: settings.enabled !== false,
    exposeRegionModels: settings.exposeRegionModels !== false,
    probeIntervalMinutes: settings.probeIntervalMinutes ?? 15,
    defaultMaxTokens: settings.defaultMaxTokens ?? 524288,
    defaultContextWindow: settings.defaultContextWindow ?? 1048576,
    announcementAck: settings.announcementAck ?? '',
    feedUrl: typeof settings.feedUrl === 'string' ? settings.feedUrl : '',
    feedPollMinutes: settings.feedPollMinutes ?? 30,
    notifyOs: settings.notifyOs === true,
    updateCheckHours: settings.updateCheckHours ?? 6,
    autoReloadWatch: settings.autoReloadWatch === true,
    reloadedAt: settings.reloadedAt ?? 0,
    reloadCount: settings.reloadCount ?? 0,
    tokenSaver: publicTokenSaver(settings.tokenSaver),
    aggregate: publicAggregate(settings.aggregate),
    // The two lanes' switches and schedule only — no credential lives in these
    // sections; accounts are in their own 0600 files, which no view reads.
    toter: {
      enabled: settings.toter?.enabled !== false,
      autoClaim: settings.toter?.autoClaim !== false,
      atHour: Number.isInteger(settings.toter?.atHour) ? settings.toter.atHour : 0,
      atMinute: Number.isInteger(settings.toter?.atMinute) ? settings.toter.atMinute : 1,
      lastDate: typeof settings.toter?.lastDate === 'string' ? settings.toter.lastDate : '',
    },
    xlh: { enabled: settings.xlh?.enabled !== false },
    combos: normalizeCombos(settings.combos).map(combo => ({
      id: combo.id,
      name: combo.name,
      models: combo.models,
      strategy: combo.strategy,
      stickyLimit: combo.stickyLimit,
      enabled: combo.enabled,
    })),
    forward: {
      ...(settings.forward ?? {}),
      running: forwardInfo.running,
      actualPort: forwardInfo.port,
      error: forwardInfo.error,
      notice: forwardInfo.notice ?? '',
      lan: {
        ...(settings.forward?.lan ?? {}),
        running: forwardInfo.lan?.running === true,
        actualPort: forwardInfo.lan?.port ?? 0,
        host: forwardInfo.lan?.host ?? '',
        error: forwardInfo.lan?.error ?? '',
        addresses: forwardInfo.lan?.addresses ?? [],
      },
    },
    // A subscription link is not an endpoint, it is a bearer credential: the
    // path of the URL *is* the token, which is why it is handled like the
    // forward keys and not like `feedUrl`. Stored as given, but never echoed —
    // `urlLabel` is the masked host for the panel, `hasUrl` says whether one is
    // set at all, and the value itself is served only by `GET /egress/url`, on
    // the settings page's own ask (see src/egress.js `outletLabel`).
    egress: {
      ...pick(settings.egress ?? {}, ['enabled', 'mode', 'mihomoPath']),
      hasUrl: String(settings.egress?.url ?? '') !== '',
      urlLabel: outletLabel(settings.egress?.url ?? ''),
      outlet: egressInfo?.outlet ?? '',
      running: egressInfo?.running === true,
      active: egressInfo?.active === true,
      // The node url-test is carrying traffic on, its last measured delay, and
      // how long reaching the gateway took. All three are readings, not state.
      node: egressInfo?.node ?? '',
      nodeDelayMs: egressInfo?.nodeDelayMs ?? 0,
      latencyMs: egressInfo?.latencyMs ?? 0,
      latencyAt: egressInfo?.latencyAt ?? 0,
      error: egressInfo?.error ?? '',
    },
  }
}

function buildSummary(deps) {
  const state = deps.state()
  const snapshot = deps.availability.get()
  const forwardInfo = deps.forwardInfo()
  const update = deps.update.status()
  const feedView = deps.announcements.view()
  const defaultMaxTokens = deps.settings.get().defaultMaxTokens
  // Lanes that carry no availability verdict of their own. The absorbed channels
  // and the aggregate lane are named by a listing round that already succeeded,
  // and a combo is a view over rows that were themselves named — none of them is
  // pinged. A listing is not an inference verdict; explicit tests add their own samples.
  const unprobed = entry => isEacEntry(entry) || isKiloEntry(entry) || isAggregateEntry(entry) || isComboEntry(entry) || isSubscriptionEntry(entry)
  return {
    catalog: state.catalog.map(entry => ({
      ...entry,
      hiddenByUser: isModelHidden(entry, state.settings),
      hiddenByGroup: isModelHidden(entry, { ...state.settings, hiddenModelIds: [] }),
      ...modelAvailability(entry.id, snapshot, unprobed(entry)),
      // What each rung of the effort menu will really put on the wire for this
      // model, so the page never shows a 32K "output ceiling" beside a call that
      // was cut off at 8K. A model with no effort menu has no ladder to show;
      // a menu model's rungs are flat (its level, not the ladder, is the wire
      // control), which is what the card's "default ceiling" tag then reads.
      ...(entry.reasoning === true ? { budgets: budgetLadder(entry, undefined, defaultMaxTokens) } : {}),
      // `null` here is what the picker does not advertise; the roster still lists
      // those models, because "the probe refused it" is the user's only evidence.
      route: (state.membership[ROUTE_MAIN] ?? []).includes(entry.id) ? ROUTE_MAIN
        : (state.membership[ROUTE_REGION] ?? []).includes(entry.id) ? ROUTE_REGION : null,
    })),
    settings: publicSettings(deps.settings.get(), forwardInfo, deps.egressInfo()),
    egress: forwardInfo.egress ?? snapshot.egress ?? null,
    outlet: deps.egressInfo(),
    probedAt: snapshot.at ?? 0,
    announcementVersion: ANNOUNCEMENT_VERSION,
    disclaimerVersion: DISCLAIMER_VERSION,
    version: deps.meta().version,
    distribution: deps.meta().distribution,
    announcements: { unread: feedView.unread, fetchedAt: feedView.fetchedAt },
    // One bit for the settings page: false with an empty EAC group means the
    // gate never opened (a host the kernel gave no profile context), which is a
    // different sentence from "the relay is down" (issue #60).
    laneAvailable: deps.laneAvailable?.() === true,
    // The last GitHub-authorization verdict (the settings page refreshes it via
    // /eac/status on mount). `authorized: false` with the lane available is the
    // one state the model cards badge as locked.
    eacAuth: deps.eacAuth?.cached?.() ?? null,
    // Whether the absorbed free-channel pack is live on this host, and its
    // failure reason when it is not (see the mount in `apply`).
    channels: deps.channels?.() ?? { state: 'unknown', error: '' },
    update: { available: update.available, latest: update.latest, current: update.current, checkedAt: update.checkedAt, applying: update.applying, managed: update.managed === true },
  }
}
