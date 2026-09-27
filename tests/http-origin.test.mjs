import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSameOrigin, origin } from '../server/http.mjs';

test('shared origin validation preserves scheme, host and port checks and fails closed', () => {
  for (const [value, host, allowed] of [
    ['https://studio.example', 'studio.example', true],
    ['http://127.0.0.1:5173', '127.0.0.1:5173', true],
    ['http://[::1]:5173', '[::1]:5173', true],
    ['https://foreign.example', 'studio.example', false],
    ['http://127.0.0.1:5174', '127.0.0.1:5173', false],
    ['ftp://studio.example', 'studio.example', false],
    ['null', 'studio.example', false],
    ['', 'studio.example', false],
    [undefined, 'studio.example', false],
  ]) {
    const request = { headers: { origin: value, host } };
    assert.equal(hasSameOrigin(request), allowed);
    if (allowed) assert.doesNotThrow(() => origin(request));
    else assert.throws(() => origin(request), { status: 403 });
  }
});
