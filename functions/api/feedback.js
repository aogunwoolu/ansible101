/**
 * POST /api/feedback — Cloudflare Pages Function.
 *
 * Relays the in-app feedback form to a Discord forum channel: each message
 * becomes its own post, "Feedback #N · first words". The message is sent as
 * the post's content, so Discord renders its markdown; details go in an
 * embed below it, and any files are attached.
 *
 * Settings (Pages → Settings):
 *   DISCORD_WEBHOOK_URL  secret: the forum channel's webhook
 *   FEEDBACK_KV          optional KV binding: counter for #1, #2, ...
 *
 * Abuse limits: same-site requests only, a honeypot field, length and size
 * caps, an allowlist of file types, one message per IP every 30 seconds, and
 * Discord mentions disabled so a message can't ping @everyone.
 */

const MAX_MESSAGE = 2000
const MAX_CONTACT = 200
const MAX_FILES = 6 // up to 4 from the person, plus console.txt and workspace.txt
const MAX_MEDIA_TOTAL = 10 * 1024 * 1024
const MAX_TEXT_FILE = 512 * 1024
const WAIT_SECONDS = 30
const ALLOWED_HOSTS = new Set(['ansible101.com', 'www.ansible101.com', 'localhost', '127.0.0.1'])
const MEDIA_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'])
const TEXT_FILES = new Set(['console.txt', 'workspace.txt'])
const DEVICE_KEYS = ['build', 'view', 'theme', 'browser', 'platform', 'mobile', 'language', 'timezone', 'screen', 'window', 'prefersDark', 'reducedMotion', 'installedApp', 'cpuCores', 'memoryGB', 'online']

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
})

function sameSite(request) {
  const origin = request.headers.get('Origin')
  if (!origin) return false
  try {
    const host = new URL(origin).hostname
    return ALLOWED_HOSTS.has(host) || host.endsWith('.ansible101.pages.dev')
  } catch {
    return false
  }
}

const safeName = (name, fallback) => (String(name || fallback).replace(/[^\w.\-]+/g, '_').replace(/^\.+/, '').slice(0, 80) || fallback)

/** Read the form (multipart from the app, or JSON from older clients). */
async function readForm(request) {
  const type = request.headers.get('Content-Type') || ''
  if (type.includes('multipart/form-data')) {
    const form = await request.formData()
    return {
      message: form.get('message'),
      contact: form.get('contact'),
      view: form.get('view'),
      website: form.get('website'),
      device: form.get('device'),
      files: form.getAll('files').filter((f) => f && typeof f === 'object' && 'arrayBuffer' in f),
    }
  }
  const body = await request.json()
  return { ...body, files: [] }
}

function deviceText(raw) {
  if (!raw) return null
  let d
  try { d = JSON.parse(String(raw)) } catch { return null }
  if (!d || typeof d !== 'object') return null
  const lines = DEVICE_KEYS.filter((k) => d[k] !== undefined && d[k] !== null && d[k] !== '')
    .map((k) => `${k}: ${String(d[k]).replace(/`/g, "'").slice(0, 200)}`)
  const text = lines.join('\n')
  return text ? `\`\`\`\n${text.slice(0, 1000)}\n\`\`\`` : null
}

export async function onRequestPost({ request, env }) {
  if (!env.DISCORD_WEBHOOK_URL) return json(503, { error: 'Feedback isn’t set up yet.' })
  if (!sameSite(request)) return json(403, { error: 'Not allowed.' })

  let form
  try {
    form = await readForm(request)
  } catch {
    return json(400, { error: 'That didn’t look like a message.' })
  }

  // Bots fill every field; people never see this one. Pretend it worked.
  if (form.website) return json(200, { ok: true })

  const message = String(form.message ?? '').replace(/\r\n?/g, '\n').trim()
  const contact = String(form.contact ?? '').trim().slice(0, MAX_CONTACT)
  const view = String(form.view ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 20) || 'unknown'
  if (message.length < 3) return json(400, { error: 'Write a little more first.' })
  if (message.length > MAX_MESSAGE) return json(400, { error: `Keep it under ${MAX_MESSAGE} characters.` })

  // Check attachments before anything is counted or sent.
  const files = form.files ?? []
  if (files.length > MAX_FILES) return json(400, { error: 'Too many files.' })
  let mediaTotal = 0
  const attachments = []
  for (const [i, f] of files.entries()) {
    const name = safeName(f.name, `file-${i + 1}`)
    if (TEXT_FILES.has(name)) {
      if (f.size > MAX_TEXT_FILE) return json(413, { error: `${name} is too large.` })
      attachments.push({ file: f, name, type: 'text/plain' })
    } else if (MEDIA_TYPES.has(f.type)) {
      mediaTotal += f.size
      if (mediaTotal > MAX_MEDIA_TOTAL) return json(413, { error: 'Attachments can add up to 10 MB in total.' })
      attachments.push({ file: f, name, type: f.type })
    } else {
      return json(415, { error: `${name}: only images and videos can be attached.` })
    }
  }

  // One message per IP per WAIT_SECONDS, using the edge cache as a timer.
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  const cache = caches.default
  const key = new Request(`https://ansible101.com/__ratelimit/feedback/${encodeURIComponent(ip)}`)
  if (await cache.match(key)) return json(429, { error: 'One message every 30 seconds, please.' })
  await cache.put(key, new Response('1', { headers: { 'Cache-Control': `max-age=${WAIT_SECONDS}` } }))

  const number = await nextNumber(env)

  const fields = [{ name: 'View', value: view, inline: true }]
  if (contact) fields.push({ name: 'Reply to', value: contact, inline: true })
  const country = request.cf?.country
  if (country) fields.push({ name: 'Country', value: String(country), inline: true })
  const device = deviceText(form.device)
  if (device) fields.push({ name: 'Device', value: device, inline: false })
  if (attachments.length) fields.push({ name: 'Attached', value: attachments.map((a) => a.name).join(', ').slice(0, 1000), inline: false })

  // The webhook points at a forum channel: thread_name makes each message its
  // own post. The message is the content, so Discord renders its markdown.
  // Title the post with the first line that has words in it, markdown removed.
  const plain = (line) => line.replace(/^\s*([#>*+-]|\d+\.)+\s*/, '').replace(/[*_`~|]+/g, '').trim()
  const firstLine = message.split('\n').map(plain).find((l) => l.length >= 3 && !/^```/.test(l)) ?? plain(message)
  const title = firstLine.length > 70 ? `${firstLine.slice(0, 70)}…` : firstLine
  const payload = {
    username: 'Ansible101 feedback',
    thread_name: `Feedback #${number} · ${title}`.slice(0, 100),
    content: message,
    allowed_mentions: { parse: [] },
    embeds: [{ title: `Feedback #${number}`, color: 0x0057b8, fields, timestamp: new Date().toISOString() }],
    attachments: attachments.map((a, i) => ({ id: i, filename: a.name })),
  }

  const out = new FormData()
  out.append('payload_json', JSON.stringify(payload))
  attachments.forEach((a, i) => out.append(`files[${i}]`, new Blob([a.file], { type: a.type }), a.name))

  const res = await fetch(env.DISCORD_WEBHOOK_URL, { method: 'POST', body: out })
  if (res.status === 413) return json(413, { error: 'Discord says the files are too large. Try smaller ones.' })
  if (!res.ok) return json(502, { error: 'Couldn’t deliver that just now.' })
  return json(200, { ok: true, number })
}

/**
 * Feedback numbers count up from 1, stored in the KV namespace bound as
 * FEEDBACK_KV. Without the binding, fall back to a short time-based id so
 * every post still has a unique label.
 */
async function nextNumber(env) {
  if (env.FEEDBACK_KV) {
    const current = Number(await env.FEEDBACK_KV.get('counter')) || 0
    const next = current + 1
    await env.FEEDBACK_KV.put('counter', String(next))
    return next
  }
  return Date.now().toString(36).slice(-6).toUpperCase()
}

export function onRequest() {
  return json(405, { error: 'Use POST.' })
}
