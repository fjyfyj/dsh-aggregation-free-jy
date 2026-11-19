/**
 * Providers whose endpoint this machine *is*.
 *
 * The aggregate lane otherwise dials hosts the user pastes a key for. One row
 * in the registry describes something that lives inside this very process's
 * reach instead: the absorbed channel pack's OpenAI-compatible gateway on the
 * loopback. For that row neither half of the usual pair is user data —
 *
 * - the port is the one the pack binds, which the plugin already reads the same
 *   way its own relay does (`DSH_OPENAI_GATEWAY_PORT`, else 8326);
 * - the credential is the gateway's own key, which the plugin deliberately
 *   never serves to a client and never writes into `settings.json`. It is read
 *   from the pack's credential file per call, exactly as `src/chan-relay.js`
 *   reads it to stamp a forwarded hop.
 *
 * So this module is the one place that answers "can this machine reach that
 * local provider, and with what", and it is a pure read of the environment and
 * one file — no network, no state, nothing to tear down.
 *
 * @module src/local-providers.js
 */

import fs from 'node:fs'
import path from 'node:path'
import { chanGatewayCredential, chanGatewayEnabled, chanGatewayHome, chanGatewayPort } from './chan-relay.js'

/** The registry row this module owns. Keep in step with `src/providers/registry.json`. */
export const CHANNEL_GATEWAY_PROVIDER = 'dsh-channels'

/**
 * The host context, when a host offers one.
 *
 * `resolveProvider` is synchronous and reaches this module directly, so it
 * cannot be handed the Cordis `profileContext` the way `chanGatewayTarget` is.
 * The plugin therefore publishes it once at startup and this reads it per call.
 * Unset is a normal state, not a bug: `chanGatewayHome` then falls back to
 * `DSH_HOME` and the home directory, which is where the gateway's credential
 * actually lives on a machine that runs the pack at all.
 */
let hostContext = { profileContext: undefined, env: undefined }

export function configureLocalProviders(next) {
  hostContext = {
    profileContext: next?.profileContext ?? undefined,
    env: next?.env ?? undefined,
  }
  return hostContext
}

/**
 * Resolve one local provider.
 *
 * Returns `null` for a provider id this module does not own — that is an
 * ordinary aggregate row and the caller resolves it the usual way. For the
 * provider it does own it always answers with `{baseUrl, apiKey, note}`, and an
 * empty `baseUrl` means this machine currently has nothing to dial: the gateway
 * is switched off by its own env flag, or its credential has not been generated
 * yet. A caller must then treat the provider as *absent* — no catalog rows, no
 * picker entry — rather than as configured-but-broken. A dead door advertised as
 * open is the failure users report as "it's in the list and every call errors".
 *
 * @param {string} providerId
 * @param {{profileContext?: object, env?: Record<string, string | undefined>}} [options]
 * @returns {{baseUrl: string, apiKey: string, note: string} | null}
 */
export function localProviderFor(providerId, overrides = {}) {
  if (String(providerId ?? '').trim() !== CHANNEL_GATEWAY_PROVIDER) return null
  const profileContext = overrides.profileContext ?? hostContext.profileContext
  const env = overrides.env ?? hostContext.env ?? process.env
  if (!chanGatewayEnabled(env)) return { baseUrl: '', apiKey: '', note: 'the local gateway is switched off (DSH_OPENAI_GATEWAY_ENABLED)' }
  const home = chanGatewayHome({ profileContext, env })
  // The pack owns a second switch, in its own state file, and that is the one
  // the channels page actually toggles. Without reading it the lane would keep
  // advertising every model after the user turned the gateway off — a dead door
  // in the picker is precisely what this module exists to avoid, and a failed
  // HTTP round cannot tell "off" from "busy", so the answer has to be read here.
  if (!gatewayServesState(home)) return { baseUrl: '', apiKey: '', note: 'the local gateway is switched off in the channel settings' }
  const credential = chanGatewayCredential({ home, profileContext, env })
  if (credential === null) return { baseUrl: '', apiKey: '', note: 'the local gateway has not issued a key yet' }
  const port = chanGatewayPort(env)
  if (!(Number.isInteger(port) && port > 0)) return { baseUrl: '', apiKey: '', note: 'the local gateway port is not readable' }
  // The pack always binds the loopback, and this plugin keeps that choice: the
  // address is spelled `127.0.0.1` rather than `localhost` so a hosts file
  // cannot move it, and no DNS round trip sits in front of a local dial.
  return { baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: credential.key, note: '' }
}

/**
 * The gateway's own liveness bit, read from the pack's state file.
 *
 * Absent file, unreadable file or a missing key all read as *enabled*, matching
 * the pack's own default (`gatewayEnabled !== false`): a state file that has
 * not been written yet means the gateway was never switched off, and treating a
 * read failure as "off" would hide a working lane behind a filesystem hiccup.
 */
function gatewayServesState(home) {
  try {
    const raw = fs.readFileSync(path.join(home, 'channel-pack', 'state.json'), 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed.gatewayEnabled !== false
  } catch { /* no state file yet */ }
  return true
}

/** Whether a registry row is one this module resolves (so callers can skip the work). */
export function isLocalProvider(providerId) {
  return String(providerId ?? '').trim() === CHANNEL_GATEWAY_PROVIDER
}
