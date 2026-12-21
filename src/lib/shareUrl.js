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
  const vw = compactView(meta.viewState)
  if (vw) out.vw = vw

  return out
}

/** Where the sharer was looking: view, selected task, host, compare host. */
function compactView(v) {
  if (!v || typeof v !== 'object') return undefined
  const out = {}
  if (['run', 'graph', 'resolve', 'checks', 'upgrade'].includes(v.view)) out.v = v.view
  if (typeof v.selected === 'string' && v.selected) out.s = v.selected
  if (typeof v.host === 'string' && v.host) out.h = v.host
  if (typeof v.compareHost === 'string' && v.compareHost) out.c = v.compareHost
  return Object.keys(out).length ? out : undefined
}

function expandView(c) {
  if (!isObject(c)) return null
  const out = {}
  if (['run', 'graph', 'resolve', 'checks', 'upgrade'].includes(c.v)) out.view = c.v
  if (typeof c.s === 'string') out.selected = c.s
  if (typeof c.h === 'string') out.host = c.h
  if (typeof c.c === 'string') out.compareHost = c.c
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
    if (parsed.vw) out.viewState = expandView(parsed.vw)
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

// ── passphrase-protected links ───────────────────────────────────────────
// "p:" + base64url(salt[16] | iv[12] | AES-GCM ciphertext of the deflated
// payload). The key comes from the passphrase (PBKDF2-SHA256, 600,000
// rounds). It all happens in the browser: the passphrase is never stored
// or sent, and without it the link is unreadable.
const LOCKED_PREFIX = 'p:'
const PBKDF2_ROUNDS = 600000

async function passphraseKey(passphrase, salt) {
  const base = await crypto.subtle.importKey('raw', strToU8(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ROUNDS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export const isLockedHash = (hash) => typeof hash === 'string' && hash.startsWith(LOCKED_PREFIX)

/** Like encodeState, but readable only with the passphrase. */
export async function encodeLockedState(yaml, facts, extraFiles = [], meta = {}, passphrase) {
  const payload = deflateSync(strToU8(JSON.stringify(compactState(yaml, facts, extraFiles, meta))), { level: 9, mem: 8 })
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await passphraseKey(passphrase, salt)
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, payload))
  const all = new Uint8Array(salt.length + iv.length + sealed.length)
  all.set(salt, 0); all.set(iv, salt.length); all.set(sealed, salt.length + iv.length)
  return LOCKED_PREFIX + toBase64Url(all)
}

/** Opens a "p:" link. Resolves to the state, or null if the passphrase is wrong. */
export async function decodeLockedState(hash, passphrase) {
  try {
    const all = fromBase64Url(hash.slice(LOCKED_PREFIX.length))
    const salt = all.slice(0, 16)
    const iv = all.slice(16, 28)
    const key = await passphraseKey(passphrase, salt)
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, all.slice(28)))
    return expandState(JSON.parse(strFromU8(inflateSync(plain))))
  } catch {
    return null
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
  return shareUrlFor(encodeState(yaml, facts, extraFiles, meta))
}

/** A link for an already encoded hash (plain or locked), on a given page. */
export function shareUrlFor(encoded, pathname = globalThis.location.pathname) {
  if (!encoded || `#${encoded}`.length > MAX_HASH) return { url: '', tooLong: true, length: encoded ? encoded.length + 1 : 0 }
  return { url: `${globalThis.location.origin}${pathname}#${encoded}`, tooLong: false, length: encoded.length + 1 }
}

export const MAX_LINK_HASH = MAX_HASH

// ── share files ──────────────────────────────────────────────────────────
// For anything too big for a link: the same encoded state in a small JSON
// file you send however you like. Dropping or opening it restores it.
export const SHARE_FILE_EXT = '.ansible101'

export function shareFileContent(encoded, pathname) {
  return `${JSON.stringify({ ansible101: 'share', version: 1, page: pathname, state: encoded })}\n`
}

/** The encoded state in a share file, or null if this isn't one. */
export function readShareFile(name, content) {
  if (!name?.toLowerCase().endsWith(SHARE_FILE_EXT) && !/^\s*\{\s*"ansible101"\s*:\s*"share"/.test(content ?? '')) return null
  try {
    const data = JSON.parse(content)
    return data?.ansible101 === 'share' && typeof data.state === 'string' ? { state: data.state, page: typeof data.page === 'string' ? data.page : null } : null
  } catch {
    return null
  }
}

/** The last auto-saved playbook session, or null. Used by the start screen. */
export function loadLocalSession() {
  return loadLocal()
}

// The session before this one, kept when another project replaces it.
const LS_PREVIOUS = 'ansible101:project-previous'

/** Best effort: one too big for localStorage can still be reopened until the tab closes. */
export function savePrevious(state) {
  try { globalThis.localStorage.setItem(LS_PREVIOUS, JSON.stringify(compactState(state.yaml, state.facts, state.extraFiles, { mainPath: state.mainPath }))) } catch { /* too big, or storage blocked */ }
}
export function loadPrevious() {
  try {
    const payload = globalThis.localStorage.getItem(LS_PREVIOUS)
    return payload ? expandState(JSON.parse(payload)) : null
  } catch { return null }
}
/** Start over: forget the saved session and the one before it. */
export function clearSessions() {
  try { globalThis.localStorage.removeItem(LS_PROJECT); globalThis.localStorage.removeItem(LS_PREVIOUS) } catch { /* storage blocked */ }
  idbDelete(IDB_FALLBACK_KEY)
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
  // A protected link: the app asks for the passphrase before showing anything.
  if (isLockedHash(hash)) return { locked: hash, fromHash: true }
  if (hash && hash !== LS_PREFIX) {
    const decoded = decodeState(hash)
    if (decoded) return { ...decoded, fromHash: true }
  }
  if (globalThis.location.pathname !== '/' || hash === LS_PREFIX) {
    return loadLocal()
  }
  return null
}
