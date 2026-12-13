import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.js$/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  // Uses the installed Google Chrome. Set PW_CHANNEL=chromium after `npx playwright install chromium` to use Playwright's own build.
  use: { baseURL: 'http://127.0.0.1:8899', trace: 'off', channel: process.env.PW_CHANNEL || 'chrome' },
  webServer: {
    command: 'node tests/serve.mjs',
    url: 'http://127.0.0.1:8899/app/',
    reuseExistingServer: false,
    timeout: 60000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || 'chrome', viewport: { width: 1280, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: process.env.PW_CHANNEL || 'chrome', viewport: { width: 390, height: 844 } } },
  ],
});
