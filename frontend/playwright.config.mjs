// Browser tests (e2e/). They need the local backend (:8001) and `npm run dev` (:3000) running,
// and the Clerk development keys in .env.local. Run from PowerShell: npm run test:e2e
// (from Git Bash the browser fails to start with "spawn UNKNOWN").
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.mjs',
  timeout: 300_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:3000', viewport: { width: 1366, height: 768 }, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } }],
});
