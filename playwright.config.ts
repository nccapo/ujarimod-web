import { defineConfig } from '@playwright/test'

// The admin smoke test (e2e/admin.smoke.ts) drives the admin panel in a real
// browser against the isolated end-to-end stack (Bible dev/e2e/stack.sh,
// web origin :8188, Mailpit :8126). Playwright starts this repo's Vite on
// :5180 in front of that stack, so it tests the working tree, not the
// stack's built image. `npm run smoke` runs it; see README "Admin smoke test".
const port = Number(process.env.UJR_SMOKE_PORT ?? 5180)
const stack = process.env.UJR_SMOKE_STACK ?? 'http://localhost:8188'

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.smoke.ts',
  // One admin session is shared by the serial tests: a TOTP code works once
  // per 30 s, so signing in again for every test would be slow.
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL: `http://localhost:${port}`,
    // The installed Google Chrome by default (no browser download); set
    // UJR_SMOKE_BROWSER=chromium after `npx playwright install chromium`.
    channel: process.env.UJR_SMOKE_BROWSER === 'chromium' ? undefined : (process.env.UJR_SMOKE_BROWSER ?? 'chrome'),
    headless: process.env.UJR_SMOKE_HEADED ? false : true,
    locale: 'ka-GE',
    timezoneId: 'Asia/Tbilisi',
    viewport: { width: 1400, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx vite --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    env: { UJR_WEB_IDENTITY_URL: stack, UJR_WEB_GATEWAY_URL: stack },
  },
})
