import { defineConfig, devices } from '@playwright/test';

const apiUrl = process.env.ADMIN_E2E_API_URL ?? 'http://127.0.0.1:5300';
const baseURL = process.env.ADMIN_E2E_BASE_URL ?? 'http://127.0.0.1:5174';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.ADMIN_E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run dev -- --port 5174',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
        env: {
          ...process.env,
          VITE_API_PROXY: apiUrl,
        },
      },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.ADMIN_E2E_CHANNEL ?? 'chrome',
      },
    },
  ],
});
