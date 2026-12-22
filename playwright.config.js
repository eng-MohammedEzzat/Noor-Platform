import { defineConfig } from '@playwright/test';

const customBrowser = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    // Arabic is the product default; specs written against English copy opt in explicitly.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'learning-language', value: 'en' }] }] },
    launchOptions: customBrowser ? { executablePath: customBrowser } : {},
  },
  webServer: [
    {
      command: 'node --env-file-if-exists=.env backend/src/server.js',
      env: { API_PORT: '4174', WEB_ORIGIN: 'http://127.0.0.1:4173' },
      url: 'http://127.0.0.1:4174/api/health',
    },
    {
      command: 'npm run dev -w frontend -- --port 4173 --strictPort',
      env: { API_PROXY_TARGET: 'http://127.0.0.1:4174' },
      url: 'http://127.0.0.1:4173',
    },
  ],
});
