import test from 'node:test';
import assert from 'node:assert/strict';
import { loginPage } from '../desktop/login-page.mjs';
test('startup view has loading status, reduced-motion support and no premature login action', () => {
  const html = decodeURIComponent(loginPage('http://127.0.0.1:5173', { loading: true }));
  assert.match(html, /Starting Cavalry/);
  assert.match(html, /role="status"/);
  assert.match(html, /prefers-reduced-motion/);
  assert.ok(!html.includes('cavalry://login/start'));
  assert.ok(!html.includes('<script'));
  const ready = decodeURIComponent(loginPage('http://127.0.0.1:5173'));
  assert.ok(ready.includes('cavalry://login/start'));
  assert.match(ready, /<h1>Sign in<\/h1>/);
  assert.ok(!ready.includes('Cavalry Companion'));
  assert.match(ready, /--color-background:\s*#111111/);
  assert.match(ready, /--color-accent:\s*#a7f175/);
  assert.ok(!ready.includes('@theme'));
  assert.ok(!ready.includes('--color-accent:#2457ff'));
});
