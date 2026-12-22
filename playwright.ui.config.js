import { defineConfig } from '@playwright/test';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['interface-quality.spec.js', 'upgrade.spec.js', 'course-library.spec.js', 'foundation.spec.js', 'accounts.spec.js'],
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4175',
    // Arabic is the product default; specs written against English copy opt in explicitly.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4175', localStorage: [{ name: 'learning-language', value: 'en' }] }] },
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: 'npm run dev -w frontend -- --host 127.0.0.1 --port 4175 --strictPort',
    url: 'http://127.0.0.1:4175',
    reuseExistingServer: !process.env.CI,
  },
});
