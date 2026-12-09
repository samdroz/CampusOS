import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: './e2e-results',
  use: {
    baseURL: 'http://127.0.0.1:18439',
    channel: 'msedge',
    headless: true,
    viewport: { width: 1280, height: 820 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: '..\\.venv\\Scripts\\python.exe e2e\\backend_harness.py',
    url: 'http://127.0.0.1:18439/api/health',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
