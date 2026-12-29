import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e/results',
  use: { baseURL: 'http://localhost:4317', channel: 'chrome' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 860 } } },
    { name: 'phone', use: { viewport: { width: 375, height: 740 }, hasTouch: true } },
  ],
  webServer: { command: 'vite build site && vite preview site --port 4317 --strictPort', url: 'http://localhost:4317', reuseExistingServer: true },
})
