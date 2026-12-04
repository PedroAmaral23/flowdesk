import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4174';

export default defineConfig({
  testDir: './tests',
  use: { baseURL: origin },
  globalSetup: './tests/setup.js',
});
