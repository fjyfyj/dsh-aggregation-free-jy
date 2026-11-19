/**
 * Measured model capabilities, cached on disk.
 *
 * The listings lie. 小力孩's gateway publishes `capabilities.vision: false` for a
 * model that answers "红色" when you send it a red square, and a channel row in
 * the registry carries no model list at all, so its capabilities cannot be read
 * from anywhere. A chain built on those declarations came out text-only.
 *
 * So the answer is measured, not declared: send a tiny real request and read
 * what came back. That costs one short generation per model, which is why the
 * answer is cached — the second chain containing the same model must not pay
 * for it again.
 *
 * What is stored is deliberately narrow: `vision` and `reasoning`, each one of
 * `true` / `false` / `null` (unknown). A cache entry also carries the model's
 * context window and output ceiling when the probe could see them.
 *
 * @module src/route/capabilities.js
 */

import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'

const FILE_VERSION = 1
const MAX_ROWS = 2000

/** 一次探测的结果多久算过期。模型会变，但不会一天一变。 */
export const CACHE_TTL_MS = 7 * 24 * 60 * 60_000

const EMPTY = Object.freeze({ version: FILE_VERSION, rows: {} })

function pathOf(dataDir) {
  return join(String(dataDir ?? ''), 'model-capabilities.json')
}

/** Read the cache. A missing or broken file is an empty cache, never an error. */
export function readCache(dataDir) {
  const file = pathOf(dataDir)
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (raw === null || typeof raw !== 'object' || typeof raw.rows !== 'object' || raw.rows === null) return { ...EMPTY }
    return { version: FILE_VERSION, rows: raw.rows }
  } catch {
    return { ...EMPTY }
  }
}

function writeCache(dataDir, cache) {
  const file = pathOf(dataDir)
  const rows = cache.rows
  // Bound the file: a gateway with a thousand models and a year of probing would
  // otherwise grow without limit. Oldest entries are dropped first.
  const keys = Object.keys(rows)
  if (keys.length > MAX_ROWS) {
    keys.sort((left, right) => Number(rows[left]?.at ?? 0) - Number(rows[right]?.at ?? 0))
    for (const key of keys.slice(0, keys.length - MAX_ROWS)) delete rows[key]
  }
  const body = JSON.stringify({ version: FILE_VERSION, rows }, null, 2)
  try {
    mkdirSync(dirname(file), { recursive: true })
    const temporary = `${file}.tmp`
    writeFileSync(temporary, body, { mode: 0o600 })
    renameSync(temporary, file)
    return true
  } catch {
    return false
  }
}

/** One cached row, or null when absent/expired. */
export function cachedCapability(dataDir, modelId, now = Date.now()) {
  const id = String(modelId ?? '')
  if (id === '') return null
  const row = readCache(dataDir).rows[id]
  if (row === null || typeof row !== 'object') return null
  if (Number(row.at ?? 0) + CACHE_TTL_MS <= now) return null
  return row
}

/** Store one probe result. */
export function saveCapability(dataDir, modelId, patch, now = Date.now()) {
  const id = String(modelId ?? '')
  if (id === '') return false
  const cache = readCache(dataDir)
  const previous = cache.rows[id] ?? {}
  cache.rows[id] = {
    ...previous,
    ...patch,
    at: now,
  }
  return writeCache(dataDir, cache)
}

/** Every non-expired row, for the settings page. */
export function listCapabilities(dataDir, now = Date.now()) {
  const rows = readCache(dataDir).rows
  const out = []
  for (const [id, row] of Object.entries(rows)) {
    if (row === null || typeof row !== 'object') continue
    if (Number(row.at ?? 0) + CACHE_TTL_MS <= now) continue
    out.push({ id, ...row })
  }
  return out.sort((left, right) => Number(right.at ?? 0) - Number(left.at ?? 0))
}

/** Drop one entry (a user asking to re-measure), or all of them. */
export function forgetCapability(dataDir, modelId) {
  const cache = readCache(dataDir)
  if (modelId === undefined) {
    const count = Object.keys(cache.rows).length
    writeCache(dataDir, { version: FILE_VERSION, rows: {} })
    return count
  }
  const id = String(modelId)
  if (cache.rows[id] === undefined) return 0
  delete cache.rows[id]
  writeCache(dataDir, cache)
  return 1
}
