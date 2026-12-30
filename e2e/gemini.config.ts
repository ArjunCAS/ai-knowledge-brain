// A few questions to the real model. Start the app the normal way first (port 8000, sample notes
// loaded). It uses about ten calls of the Gemini quota, so it is not part of `npm test`.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /real-gemini/,
  workers: 1,
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8000', channel: 'chrome' },
});
