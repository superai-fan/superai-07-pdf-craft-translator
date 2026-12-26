import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: '/', // The desktop HTTP server also serves index.html at nested SPA routes.
  plugins: [react()],
  build: { rollupOptions: { output: {manualChunks: { math: ['katex'], markdown: ['react-markdown','remark-gfm'] }} } },
  // Defer jsdom loading until the worker is online on slow mounted volumes.
  test: { setupFiles: ['./test/dom.mjs'] }
})
