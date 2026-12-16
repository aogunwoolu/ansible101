/**
 * Page dates (sitemap lastmod, "Updated …") come from git history, see
 * seo/meta.js. Cloudflare Pages builds from a shallow clone, which has no
 * history, so fetch it first. If that fails the build goes on without dates
 * rather than with wrong ones.
 */
import { execSync } from 'node:child_process'

const run = (cmd) => execSync(cmd, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim()

try {
  if (run('git rev-parse --is-shallow-repository') === 'true') {
    run('git fetch --unshallow --quiet')
    console.log('git-history: fetched full history for page dates')
  }
} catch (e) {
  console.warn(`git-history: no full history (${e.message.split('\n')[0]}); pages are built without dates`)
}
