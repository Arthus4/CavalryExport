import { defineConfig } from '@playwright/test';
import {resolve} from 'node:path';
if(process.platform==='win32'&&!process.env.PLAYWRIGHT_BROWSERS_PATH)process.env.PLAYWRIGHT_BROWSERS_PATH=resolve('.cache/playwright');
export default defineConfig({
  testDir: './tests/browser', workers: 1,
  projects: [
    { name: 'node', testMatch: '**/self-hosted-node.spec.ts', use: { baseURL: 'http://127.0.0.1:3004' } },
    { name: 'production', testIgnore: '**/self-hosted-node.spec.ts', use: { baseURL: 'http://127.0.0.1:3002' } },
    { name: 'development', testIgnore: '**/self-hosted-node.spec.ts', use: { baseURL: 'http://127.0.0.1:5174' } },
  ],
  webServer: [
    { command: 'node tests/browser/test-server.mjs', url: 'http://127.0.0.1:3005/api/health', reuseExistingServer: false, env: { API_PORT: '3005', DATA_DIR: '.test-data-login', TEST_NODE: 'true', TEST_CENTRAL_LOGIN: 'true' } },
    { command: 'node tests/browser/test-server.mjs', url: 'http://127.0.0.1:3004/api/health', reuseExistingServer: false, env: { API_PORT: '3004', DATA_DIR: '.test-data-node', TEST_NODE: 'true' } },
    { command: 'node tests/browser/test-server.mjs', url: 'http://127.0.0.1:3002/api/health', reuseExistingServer: false, env: { API_PORT: '3002', DATA_DIR: '.test-data' } },
    { command: 'node tests/browser/test-server.mjs', url: 'http://127.0.0.1:3003/api/health', reuseExistingServer: false, env: { API_PORT: '3003', DATA_DIR: '.test-data-dev' } },
    { command: 'node node_modules/vite/bin/vite.js --port 5174', url: 'http://127.0.0.1:5174/api/health', reuseExistingServer: false, env: { API_PORT: '3003' } },
  ],
});
