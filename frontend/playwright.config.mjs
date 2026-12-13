// Browser tests (e2e/). They need the local backend (:8001) and `npm run dev` (:3000) running,
// and the Clerk development keys in .env.local. Run: npm run test:e2e
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:3000', viewport: { width: 1280, height: 800 }, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
});
