/**
 * POST /api/feedback — Cloudflare Pages Function.
 *
 * Relays the in-app feedback form to a Discord channel. The webhook URL is a
 * secret, so it lives in the Pages environment variable DISCORD_WEBHOOK_URL,
 * never in the browser bundle.
 *
 * Abuse limits: same-site requests only, a honeypot field, length caps,
 * one message per IP every 30 seconds, and Discord mentions disabled so a
 * message can't ping @everyone.
 */

const MAX_MESSAGE = 2000
const MAX_CONTACT = 200
const WAIT_SECONDS = 30
const ALLOWED_HOSTS = new Set(['ansible101.com', 'www.ansible101.com', 'localhost', '127.0.0.1'])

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

export async function onRequestPost({ request, env }) {
  if (!env.DISCORD_WEBHOOK_URL) return json(503, { error: 'Feedback isn’t set up yet.' })
  if (!sameSite(request)) return json(403, { error: 'Not allowed.' })

  let body
  try {
    body = await request.json()
  } catch {
    return json(400, { error: 'That didn’t look like a message.' })
  }

  // Bots fill every field; people never see this one. Pretend it worked.
  if (body.website) return json(200, { ok: true })

  const message = String(body.message ?? '').trim()
  const contact = String(body.contact ?? '').trim().slice(0, MAX_CONTACT)
  const view = String(body.view ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 20) || 'unknown'
  if (message.length < 3) return json(400, { error: 'Write a little more first.' })
  if (message.length > MAX_MESSAGE) return json(400, { error: `Keep it under ${MAX_MESSAGE} characters.` })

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

  // The webhook points at a Discord forum channel: thread_name makes each
  // message its own post, titled with its number and first words.
  const preview = message.replace(/\s+/g, ' ').slice(0, 60)
  const threadName = `Feedback #${number} · ${preview}${message.length > 60 ? '…' : ''}`.slice(0, 100)

  const res = await fetch(env.DISCORD_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'Ansible101 feedback',
      thread_name: threadName,
      allowed_mentions: { parse: [] },
      embeds: [{
        title: `Feedback #${number}`,
        description: message,
        color: 0x0057b8,
        fields,
        timestamp: new Date().toISOString(),
      }],
    }),
  })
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
