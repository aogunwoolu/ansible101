/**
 * Tells IndexNow search engines (Bing, Yandex, Seznam, Naver; Bing's index
 * also feeds DuckDuckGo, Yahoo and ChatGPT search) about every URL in the
 * live sitemap, so new and changed pages are crawled within days.
 *
 *   npm run indexnow            after a deploy has finished
 *
 * The key file public/<key>.txt proves the site is ours.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE = 'https://ansible101.com'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const keyFile = fs.readdirSync(path.join(root, 'public')).find((f) => /^[0-9a-f]{32}\.txt$/.test(f))
if (!keyFile) throw new Error('no IndexNow key file in public/')
const key = keyFile.slice(0, -4)

const live = await fetch(`${SITE}/${keyFile}`).then((r) => (r.ok ? r.text() : ''))
if (live.trim() !== key) throw new Error(`${SITE}/${keyFile} is not live yet; deploy first`)

const sitemap = await fetch(`${SITE}/sitemap.xml`).then((r) => r.text())
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/${keyFile}`, urlList }),
})
console.log(`IndexNow: ${res.status} ${res.statusText} for ${urlList.length} URLs`)
if (!res.ok && res.status !== 202) process.exit(1)
