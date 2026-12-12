/**
 * Saving and sharing.
 *
 * `persistState` saves to localStorage (IndexedDB if it doesn't fit) and
 * never touches the URL. `buildShareUrl` encodes the state into a link only
 * when Share is clicked. `loadFromUrl` restores either on page load.
 *
 * Share-hash formats, all still readable:
 *   - v3 (default): #d:<base64url(deflate(json-compact))>
 *   - v2: #z:<base64url(lz-uint8(json-compact))>
 *   - v1: #lz:<lz-uri-encoded-json>
 *   - legacy: #<plain-base64-yaml>
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import LZString from 'lz-string'
import { idbGet, idbSet, idbDelete } from './idbStore'

const V3_PREFIX = 'd:'
const V2_PREFIX = 'z:'
const V1_PREFIX = 'lz:'

function isObject(value) {
  return value !== null && typeof value === 'object'
}

function bytesToBase64(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCodePoint(byte)
  return btoa(binary)
}

function base64ToBytes(base64) {
  const binary = atob(base64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.codePointAt(i) ?? 0
  return out
}

function base64ToUtf8(base64) {
  return new TextDecoder().decode(base64ToBytes(base64))
}

function toBase64Url(bytes) {
  let out = bytesToBase64(bytes)
    .replaceAll('+', '-')
    .replaceAll('/', '_')

  while (out.endsWith('=')) out = out.slice(0, -1)
  return out
}

function fromBase64Url(base64url) {
  const padded = base64url
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .padEnd(Math.ceil(base64url.length / 4) * 4, '=')
  return base64ToBytes(padded)
}

function compactExtraFiles(extraFiles) {
  if (!Array.isArray(extraFiles) || extraFiles.length === 0) return undefined
  return extraFiles
    .filter((f) => f && typeof f.name === 'string')
    .map((f) => ({ n: f.name, c: typeof f.content === 'string' ? f.content : '' }))
}

function expandExtraFiles(compactFiles) {
  if (!Array.isArray(compactFiles)) return []
  return compactFiles
    .filter((f) => f && typeof f.n === 'string')
    .map((f) => ({ name: f.n, content: typeof f.c === 'string' ? f.c : '' }))
}

function compactLimits(limits) {
  if (!limits || typeof limits !== 'object') return undefined
  const out = {}
  if (limits.inventory && typeof limits.inventory === 'object') out.i = limits.inventory
  if (limits.hostvars && typeof limits.hostvars === 'object') out.h = limits.hostvars
  if (typeof limits.limit === 'string' && limits.limit) out.l = limits.limit
  return Object.keys(out).length ? out : undefined
}

function expandLimits(compact) {
  if (!compact || typeof compact !== 'object') return null
  return {
    inventory: compact.i && typeof compact.i === 'object' ? compact.i : {},
    hostvars: compact.h && typeof compact.h === 'object' ? compact.h : {},
    limit: typeof compact.l === 'string' ? compact.l : '',
  }
}

function compactState(yaml, facts, extraFiles = [], meta = {}) {
  const out = {}
  if (typeof yaml === 'string' && yaml.length > 0) out.y = yaml
  if (facts && typeof facts === 'object' && Object.keys(facts).length > 0) out.f = facts

  const files = compactExtraFiles(extraFiles)
  if (files?.length) out.x = files

  if (typeof meta.mode === 'string' && meta.mode) out.m = meta.mode
  const limits = compactLimits(meta.limits)
  if (limits) out.l = limits
  if (typeof meta.mainPath === 'string' && meta.mainPath) out.mp = meta.mainPath

  return out
}

function expandState(parsed) {
  if (!isObject(parsed)) return null

  const isCompact = 'y' in parsed || 'f' in parsed || 'x' in parsed || 'm' in parsed || 'l' in parsed || 'mp' in parsed
  if (isCompact) {
    const out = {
      yaml: typeof parsed.y === 'string' ? parsed.y : '',
      facts: isObject(parsed.f) ? parsed.f : null,
      extraFiles: expandExtraFiles(parsed.x),
    }
    if (typeof parsed.m === 'string') out.mode = parsed.m
    if (parsed.l) out.limits = expandLimits(parsed.l)
    if (typeof parsed.mp === 'string') out.mainPath = parsed.mp
    return out
  }

  const out = {
    yaml: typeof parsed.yaml === 'string' ? parsed.yaml : '',
    facts: isObject(parsed.facts) ? parsed.facts : null,
    extraFiles: Array.isArray(parsed.extraFiles) ? parsed.extraFiles : [],
  }
  if (typeof parsed.mode === 'string') out.mode = parsed.mode
  if (parsed.limits) out.limits = parsed.limits
  return out
}

export function encodeState(yaml, facts, extraFiles = [], meta = {}) {
  try {
    const payload = JSON.stringify(compactState(yaml, facts, extraFiles, meta))
    const compressed = deflateSync(strToU8(payload), { level: 9, mem: 8 })
    return V3_PREFIX + toBase64Url(compressed)
  } catch {
    return ''
  }
}

export function decodeState(hash) {
  if (!hash) return null
  try {
    if (hash.startsWith(V3_PREFIX)) {
      const bytes = fromBase64Url(hash.slice(V3_PREFIX.length))
      const raw = strFromU8(inflateSync(bytes))
      return expandState(JSON.parse(raw))
    }

    if (hash.startsWith(V2_PREFIX)) {
      const bytes = fromBase64Url(hash.slice(V2_PREFIX.length))
      const raw = LZString.decompressFromUint8Array(bytes)
      if (!raw) return null
      return expandState(JSON.parse(raw))
    }

    if (hash.startsWith(V1_PREFIX)) {
      const raw = LZString.decompressFromEncodedURIComponent(hash.slice(V1_PREFIX.length))
      if (!raw) return null
      return expandState(JSON.parse(raw))
    }

    // Legacy plain-base64 YAML. Ignore short or non-base64 hashes such as
    // in-page anchors, which would otherwise decode to garbage.
    if (hash.length < 16 || !/^[A-Za-z0-9+/=]+$/.test(hash)) return null
    const yaml = base64ToUtf8(hash)
    return { yaml, facts: null, extraFiles: [] }
  } catch {
    return null
  }
}

const LS_PROJECT = 'ansible101:project'
const LS_PREFIX = 'ls'
// Links longer than this get truncated by some browsers and chat apps.
const MAX_HASH = 14000

// Where a session goes when it's too big for localStorage (~5MB).
const IDB_FALLBACK_KEY = 'project-fallback'

/** Save to localStorage, or IndexedDB when the quota is exceeded. */
export function persistState(yaml, facts, extraFiles = [], meta = {}) {
  const payload = compactState(yaml, facts, extraFiles, meta)
  try {
    globalThis.localStorage.setItem(LS_PROJECT, JSON.stringify(payload))
    idbDelete(IDB_FALLBACK_KEY)
  } catch {
    idbSet(IDB_FALLBACK_KEY, payload).catch(() => { /* best-effort only */ })
  }
}

/**
 * Check IndexedDB for a project payload that overflowed localStorage on a
 * previous save. Returns the same shape as loadFromUrl(), or null.
 */
export async function loadFallbackFromIndexedDb() {
  const payload = await idbGet(IDB_FALLBACK_KEY)
  if (!payload) return null
  return expandState(payload)
}

/**
 * Build a shareable absolute URL with the state encoded in the hash, for the
 * user to copy. Doesn't change the address bar.
 * Returns { url, tooLong }. When the encoded state can't fit in a practical
 * link, `url` is '' and `tooLong` is true.
 */
export function buildShareUrl(yaml, facts, extraFiles = [], meta = {}) {
  const encoded = encodeState(yaml, facts, extraFiles, meta)
  if (!encoded || `#${encoded}`.length > MAX_HASH) return { url: '', tooLong: true }
  const { origin, pathname } = globalThis.location
  return { url: `${origin}${pathname}#${encoded}`, tooLong: false }
}

/** The last auto-saved playbook session, or null. Used by the start screen. */
export function loadLocalSession() {
  return loadLocal()
}

function loadLocal() {
  try {
    const payload = globalThis.localStorage.getItem(LS_PROJECT)
    if (payload) return expandState(JSON.parse(payload))
  } catch { /* ignore */ }
  return null
}

/**
 * Resolve the state to hydrate on page load.
 *   1. A share hash in the URL wins. It's flagged `fromHash`.
 *   2. Otherwise the last session from localStorage, except on '/', so the
 *      landing page still shows there.
 * Returns { yaml, facts, extraFiles, …, fromHash? } or null.
 */
export function loadFromUrl() {
  const hash = globalThis.location.hash.slice(1)
  if (hash && hash !== LS_PREFIX) {
    const decoded = decodeState(hash)
    if (decoded) return { ...decoded, fromHash: true }
  }
  if (globalThis.location.pathname !== '/' || hash === LS_PREFIX) {
    return loadLocal()
  }
  return null
}
