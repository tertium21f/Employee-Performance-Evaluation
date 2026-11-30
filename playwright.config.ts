import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.ts',
  use: { baseURL: BASE_URL, locale: 'th-TH', timezoneId: 'Asia/Bangkok' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm build && node scripts/start-standalone.mjs`,
    url: `${BASE_URL}/api/health`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: process.env.DATABASE_URL_E2E ?? '',
      DIRECT_URL: process.env.DATABASE_URL_E2E ?? '',
      PORT: String(PORT),
      APP_URL: BASE_URL,
      NEXTAUTH_URL: BASE_URL,
      NEXTAUTH_SECRET: 'e2e-only-secret-0000000000000000000000',
    },
  },
});
