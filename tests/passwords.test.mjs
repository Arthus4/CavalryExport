import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, checkPassword } from '../server/passwords.mjs';
test('password hashes use distinct salts and reject invalid credentials', async () => {
  const password = 'A long studio passphrase';
  const a = await hashPassword(password),
    b = await hashPassword(password);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.hash, b.hash);
  assert.equal(await checkPassword(password, a), true);
  assert.equal(await checkPassword('wrong', a), false);
  assert.equal(await checkPassword(password, null), false);
  await assert.rejects(hashPassword('short'));
});
