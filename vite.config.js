import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import seoPages from './seo/plugin.js'

// Shown in feedback device info so a report says which build it came from.
// Cloudflare Pages sets CF_PAGES_COMMIT_SHA; locally, ask git.
function buildId() {
  const sha = process.env.CF_PAGES_COMMIT_SHA
  if (sha) return sha.slice(0, 7)
  try { return execSync('git rev-parse --short HEAD').toString().trim() } catch { return 'dev' }
}

export default defineConfig({
  plugins: [react(), seoPages()],
  define: {
    __APP_BUILD__: JSON.stringify(buildId()),
  },
  resolve: {
    alias: {
      // The browser build of nunjucks has no Node fs/path dependencies.
      nunjucks: 'nunjucks/browser/nunjucks.js',
    },
  },
  build: {
    // The editor is bundled (no CDN) and loads lazily; it is big on purpose.
    chunkSizeWarningLimit: 3200,
    rollupOptions: {
      // runner: the "Edit and run" script on the static reference pages.
      input: { main: 'index.html', runner: 'src/runner/entry.js' },
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          nunjucks: ['nunjucks'],
          yaml: ['js-yaml'],
        },
      },
    },
  },
})
