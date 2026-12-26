import { defineConfig } from 'vitest/config'

// Keep the Node integration suite separate from the parent app's jsdom suite.
export default defineConfig({test: {include: ['test/**/*.integration.ts']}})
