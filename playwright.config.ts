import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

if (process.platform === 'win32' && !process.env.PLAYWRIGHT_BROWSERS_PATH)
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/playwright');

// Fresh backend state keeps browser runs independent and below the project limit.
const tempRoot = realpathSync(tmpdir());
const dataDir = mkdtempSync(join(tempRoot, 'cavalry-browser-'));
process.once('exit', () => {
  try {
    if (dirname(realpathSync(dataDir)) === tempRoot)
      rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // A Windows file lock can defer temporary directory cleanup.
  }
});

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  projects: [
    { name: 'production', use: { baseURL: 'http://127.0.0.1:3002' } },
    { name: 'development', use: { baseURL: 'http://127.0.0.1:5174' } },
  ],
  webServer: [
    {
      command: 'node tests/browser/test-server.mjs',
      url: 'http://127.0.0.1:3002/api/health',
      reuseExistingServer: false,
      env: { API_PORT: '3002', DATA_DIR: join(dataDir, 'production') },
    },
    {
      command: 'node tests/browser/test-server.mjs',
      url: 'http://127.0.0.1:3003/api/health',
      reuseExistingServer: false,
      env: { API_PORT: '3003', DATA_DIR: join(dataDir, 'development') },
    },
    {
      command: 'node node_modules/vite/bin/vite.js --port 5174',
      url: 'http://127.0.0.1:5174/api/health',
      reuseExistingServer: false,
      env: { API_PORT: '3003' },
    },
  ],
});
