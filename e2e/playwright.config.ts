import { defineConfig, devices } from '@playwright/test';
import { APP } from './tests/base';

export default defineConfig({
  testDir: './tests',
  testIgnore: /real-gemini/,
  // One at a time: the tests share one private brain, and each starts by emptying it.
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: 'list',
  use: { baseURL: APP, channel: 'chrome', screenshot: 'only-on-failure' },
  projects: [
    {
      name: 'chrome',
      testIgnore: /real-gemini|phone/,
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'edge',
      testMatch: /visitor/,
      use: { viewport: { width: 1440, height: 900 }, channel: 'msedge' },
    },
    {
      name: 'phone',
      testMatch: /phone/,
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: { command: 'node serve.mjs', url: `${APP}/api/health`, timeout: 120_000 },
});
