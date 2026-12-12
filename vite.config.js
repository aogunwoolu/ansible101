import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // The browser build of nunjucks has no Node fs/path dependencies.
      nunjucks: 'nunjucks/browser/nunjucks.js',
    },
  },
  build: {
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
