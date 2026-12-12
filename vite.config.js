import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import seoPages from './seo/plugin.js'

export default defineConfig({
  plugins: [react(), seoPages()],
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
