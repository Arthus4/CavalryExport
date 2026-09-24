import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { totp, totpAuth } from '../server/totp-auth.mjs';
test('RFC 6238 SHA-1 vectors', () => {
  for (const [time, code] of [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ])
    assert.equal(totp(Buffer.from('12345678901234567890'), Math.floor(time / 30), 8), code);
});
test('private activation, code replay, encrypted persistence and reset', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-totp-test-'));
  let time = 1800000;
  try {
    let auth = await totpAuth({
      dir,
      ownerEmail: 'owner@example.com',
      now: () => time,
    });
    const password = 'Correct horse studio 2026';
    const call = async (path, body = {}, cookie = '') => {
      if (path === 'verify' || path === 'activate') body = { password, ...body };
      const req = Readable.from([Buffer.from(JSON.stringify(body))]);
      Object.assign(req, {
        method: 'POST',
        headers: {
          host: 'localhost',
          origin: 'http://localhost',
          'content-type': 'application/json',
          cookie,
        },
        socket: { remoteAddress: '127.0.0.1' },
      });
      let status, data;
      const headers = {};
      await auth.handle(
        req,
        {
          setHeader: (k, v) => (headers[k] = v),
          writeHead: (s, h) => {
            status = s;
            Object.assign(headers, h);
          },
          end: (s) => (data = JSON.parse(s)),
        },
        '/api/auth/' + path,
      );
      return { status, data, headers };
    };
    assert.equal((await call('setup', { email: 'owner@example.com' })).status, 400);
    const token = await auth.invite('owner@example.com'),
      setup = await call('setup', { token });
    assert.match(setup.data.qr, /^data:image\/png;base64,/);
    let bits = '';
    for (const c of setup.data.secret)
      bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
    const secret = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
    const code = totp(secret, time / 30000),
      activated = await call('activate', { token, code });
    assert.equal(activated.status, 200);
    const cookie = activated.headers['Set-Cookie'];
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    assert.equal(auth.user({ headers: { cookie } }), 'owner@example.com');
    assert.equal((await call('setup', { token })).status, 400);
    assert.equal(
      (
        await call('verify', {
          email: 'owner@example.com',
          code,
          password: 'wrong password',
        })
      ).status,
      400,
    );
    assert.equal((await call('verify', { email: 'owner@example.com', code })).status, 400);
    auth = await totpAuth({
      dir,
      ownerEmail: 'owner@example.com',
      now: () => time,
    });
    assert.equal((await call('verify', { email: 'owner@example.com', code })).status, 400);
    time += 30000;
    const signedIn = await call('verify', {
      email: 'owner@example.com',
      code: totp(secret, time / 30000),
    });
    assert.equal(signedIn.status, 200);
    const currentCookie = signedIn.headers['Set-Cookie'],
      version = auth.accountVersion('owner@example.com');
    const changedPassword = 'A different studio passphrase';
    assert.equal(
      (
        await call(
          'password',
          {
            currentPassword: password,
            password: changedPassword,
            code: totp(secret, time / 30000),
          },
          currentCookie,
        )
      ).status,
      400,
    );
    time += 30000;
    const changed = await call(
      'password',
      {
        currentPassword: password,
        password: changedPassword,
        code: totp(secret, time / 30000),
      },
      currentCookie,
    );
    assert.equal(changed.status, 200);
    assert.equal(auth.user({ headers: { cookie: currentCookie } }), null);
    assert.equal(
      auth.user({ headers: { cookie: changed.headers['Set-Cookie'] } }),
      'owner@example.com',
    );
    assert.equal(auth.accountVersion('owner@example.com'), version);
    const profileCookie = changed.headers['Set-Cookie'];
    const readProfile = async () => {
      let result;
      await auth.handle(
        { method: 'GET', headers: { cookie: profileCookie } },
        { writeHead: () => {}, end: (value) => (result = JSON.parse(value)) },
        '/api/auth/profile',
      );
      return result;
    };
    assert.equal(
      (await call('profile', { name: 'Owner', company: 'Studio' }, profileCookie)).status,
      200,
    );
    assert.equal((await readProfile()).model, '');
    assert.equal(
      (await call('profile', { provider: 'nous', model: 'example-model' }, profileCookie)).status,
      200,
    );
    assert.equal((await readProfile()).name, 'Owner');
    assert.equal((await call('profile', { name: 'Updated owner' }, profileCookie)).status, 200);
    assert.equal((await readProfile()).model, 'example-model');
    const telegram = {
      allowedUsers: '1234567',
      token: 'telegram-fixture-secret',
    };
    await auth.telegramConfiguration('owner@example.com', telegram);
    assert.equal((await readProfile()).telegram, undefined);
    assert.equal(auth.profile('owner@example.com').telegram, undefined);
    for (const invalid of [
      { ...telegram, allowedUsers: '*' },
      { ...telegram, allowedUsers: '' },
      { ...telegram, token: 'bad\nsecret' },
      { ...telegram, email: 'other@example.com' },
    ])
      await assert.rejects(auth.telegramConfiguration('owner@example.com', invalid));
    await assert.rejects(auth.telegramConfiguration('other@example.com'));
    const encrypted = await readFile(join(dir, 'accounts.enc'));
    assert.equal(encrypted.includes(Buffer.from(telegram.token)), false);
    const reopened = await totpAuth({
      dir,
      ownerEmail: 'owner@example.com',
      now: () => time,
    });
    assert.deepEqual(await reopened.telegramConfiguration('owner@example.com'), telegram);
    for (const invalid of [
      {},
      [],
      { email: 'other@example.com' },
      { password: 'injected' },
      { name: 'x'.repeat(101) },
      { company: 'bad\nvalue' },
      { provider: 'nous' },
      { model: 'another-model' },
      { provider: 'nous', model: '' },
    ]) {
      assert.equal((await call('profile', invalid, profileCookie)).status, 400);
    }
    assert.equal((await readProfile()).name, 'Updated owner');
    assert.equal((await readProfile()).model, 'example-model');
    await auth.invite('owner@example.com', true);
    time += 30000;
    assert.equal(
      (
        await call('verify', {
          email: 'owner@example.com',
          code: totp(secret, time / 30000),
        })
      ).status,
      400,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
