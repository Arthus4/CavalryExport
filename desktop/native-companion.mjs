import {
  prepareWorkingFolder,
  workingFiles,
  legacyWorkingFiles,
  privateMedia,
} from './working-folder.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { authOrigin } from '../server/central-login.mjs';
import { workspaceForAccount } from './workspace.mjs';
import { authorizeCompanion, templateResources } from './bridge.mjs';
import { externalLogin } from './external-login.mjs';
import { rememberWorkspace, cleanupDesktop } from './uninstall.mjs';

export async function nativeCompanion({ root, dataDir, emit, session = null }) {
  const platform = authOrigin(
    process.env.CAVALRY_AUTH_URL ||
      JSON.parse(await readFile(join(root, 'desktop/platform.json'), 'utf8')).url,
  );
  const stateDir = dirname(dataDir),
    locationFile = join(stateDir, 'desktop-location.json');
  await mkdir(stateDir, { recursive: true });
  await mkdir(dataDir, { recursive: true });
  process.env.PLAYWRIGHT_BROWSERS_PATH = join(root, '.cache/playwright');
  for (const key of [
    'CONTROL_PLANE_URL',
    'CONTROL_PLANE_TOKEN',
    'UPDATE_PUBLIC_KEY_FILE',
    'SELF_HOSTED_ENABLED',
  ])
    delete process.env[key];
  let token =
    session?.platform === platform &&
    /^[a-f0-9]{64}$/.test(session?.value || '') &&
    session.expires > Date.now() / 1000
      ? session
      : null;
  let folder = null,
    files = null,
    storageFolder = dataDir,
    mediaFolder = join(dataDir, 'media'),
    workspaceDataFolder = dataDir,
    node = null,
    cookie = null,
    email = null,
    peer = null,
    login = null,
    closed = false,
    queue = Promise.resolve(),
    tickBusy = false;
  let state = {
    phase: 'setup',
    message: 'Preparing Cavalry',
    platform,
    email: null,
    folder: null,
    online: false,
    remote: false,
  };
  const update = (value) => {
    state = { ...state, ...value };
    emit({ type: 'state', ...state });
  };
  try {
    const saved = JSON.parse(await readFile(locationFile, 'utf8'));
    if (typeof saved.folder === 'string') folder = resolve(saved.folder);
    storageFolder =
      typeof saved.storageFolder === 'string'
        ? resolve(saved.storageFolder)
        : folder
          ? join(folder, '.cavalry')
          : dataDir;
    mediaFolder =
      typeof saved.mediaFolder === 'string'
        ? resolve(saved.mediaFolder)
        : join(folder || storageFolder, 'media');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const centralFetch = async (path, options = {}) =>
    fetch(platform + path, {
      ...options,
      headers: {
        ...options.headers,
        Origin: platform,
        ...(token ? { Cookie: 'cavalry_session=' + token.value } : {}),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  async function stop() {
    peer?.close();
    peer = null;
    await node?.close();
    node = null;
    cookie = null;
    email = null;
    update({ online: false, remote: false, email: null });
  }
  async function clearSession() {
    token = null;
    emit({ type: 'session', value: null });
    await stop();
    update({ phase: 'login', message: 'Sign in on your Cavalry website' });
  }
  const localRequest = (path, options = {}) => {
    if (!node || !cookie) throw Error('Desktop disconnected.');
    if (path === '/api/deployment')
      return Promise.resolve(
        Response.json({
          mode: 'node',
          desktop: true,
          companion: true,
          remoteCompanion: true,
          projectStorage: 'central',
        }),
      );
    const headers = new Headers(options.headers);
    headers.set('Origin', node.url);
    headers.set('Cookie', cookie);
    return fetch(node.url + path, { ...options, headers, redirect: 'error' });
  };
  async function templates() {
    const r = await centralFetch('/api/templates');
    if (!r.ok) throw Error('The template catalogue is unavailable.');
    const list = await r.json();
    if (!Array.isArray(list) || list.length > 1000) throw Error('Invalid catalogue.');
    const result = [];
    for (const item of list) {
      if (!/^[a-f0-9-]{36}(?:-c[0-9]+)?$/.test(item.id)) throw Error('Invalid template.');
      const scene = await centralFetch('/api/templates/' + item.id + '/scene');
      if (!scene.ok) throw Error('Template unavailable.');
      result.push({ ...item, ...(await scene.json()) });
    }
    return result;
  }
  async function connect() {
    if (closed) return;
    const response = await centralFetch('/api/auth/session');
    if (!response.ok) throw Error('The platform is unavailable.');
    const account = await response.json();
    if (!account.email) {
      await clearSession();
      return;
    }
    if (node && email === account.email) {
      if (!state.online) update({ online: true, message: 'Desktop connected' });
      return;
    }
    await stop();
    update({ phase: 'connecting', message: 'Connecting Desktop…' });
    const base = storageFolder,
      workspace = await workspaceForAccount(base, platform, account.email);
    workspaceDataFolder = workspace;
    files = workingFiles(workspace, storageFolder, folder);
    const finishMigration = await prepareWorkingFolder(
      legacyWorkingFiles(workspace, storageFolder, folder),
      files,
    );
    const { startDesktop } = await import('../server/desktop.mjs'),
      { Renderer } = await import('../server/renderer.mjs');
    node = await startDesktop({
      dataDir: workspace,
      ownerEmail: account.email,
      platform,
      port: process.env.CAVALRY_DESKTOP_EPHEMERAL_PORT === '1' ? 0 : 47831,
      distDir: join(root, 'dist'),
      renderer: new Renderer({
        publicDir: join(root, 'public'),
        outputDir: join(workspace, 'render-cache'),
        legacyOutputDir:
          mediaFolder === join(storageFolder, 'media')
            ? join(workspace, 'exports')
            : join(dirname(privateMedia(workspace, storageFolder, mediaFolder)), 'renders'),
      }),
      filesDir: files || workspace,
      mediaDir: privateMedia(workspace, storageFolder, mediaFolder),
      templateLoader: templates,
      templateAssetsLoader: () => templateResources(centralFetch, account.email),
    });
    try {
      cookie = await authorizeCompanion(node.url, platform, (url, options) =>
        centralFetch(new URL(url).pathname, options),
      );
    } catch (e) {
      await stop();
      throw e;
    }
    await finishMigration();
    email = account.email;
    const { nativePeerHost } = await import('./native-peer.mjs');
    peer = await nativePeerHost({
      centralFetch,
      localRequest,
      onStatus: (remote) => update({ remote }),
    });
    update({
      phase: 'ready',
      message: 'Desktop connected',
      code: null,
      email,
      online: true,
      folder: files || dataDir,
      localOrigin: node.url,
    });
  }
  async function startLogin() {
    if (login) return;
    await stop();
    login = await externalLogin(platform, { openApp: true });
    const attempt = login;
    update({
      phase: 'authorizing',
      message: 'Confirm the connection in your browser',
      code: attempt.userCode,
    });
    emit({ type: 'open', url: attempt.url });
    void attempt.result
      .then((value) =>
        serial(async () => {
          if (closed || login !== attempt) return;
          login = null;
          token = { ...value, platform };
          emit({ type: 'session', value: token });
          await connect();
        }),
      )
      .catch((e) => {
        if (!closed) {
          login = null;
          update({ phase: 'login', message: e.message, code: null });
        }
      });
  }
  const serial = (task) => {
    const next = queue.then(() => {
      if (!closed) return task();
    });
    queue = next.catch((e) => update({ phase: node ? 'ready' : 'login', message: e.message }));
    return next;
  };
  let initial = serial(async () => {
    if (token) await connect();
    else update({ phase: 'login', message: 'Sign in on your Cavalry website' });
  });
  void initial.catch(() => {});
  const timer = setInterval(() => {
    if (closed || tickBusy || !token) return;
    tickBusy = true;
    void serial(async () => {
      await connect();
      if (!node) return;
      const identity = await localRequest('/api/auth/session');
      if (!(await identity.json()).email) {
        await clearSession();
        return;
      }
    })
      .catch(() => update({ online: false, message: 'Platform unavailable · Reconnecting' }))
      .finally(() => {
        tickBusy = false;
      });
  }, 10000);
  return {
    async command(data) {
      if (data.type === 'quit') {
        await this.close();
        return;
      }
      return serial(async () => {
        if (data.type === 'login') await startLogin();
        else if (data.type === 'retry') {
          if (token) await connect();
          else await startLogin();
        } else if (data.type === 'cancel') {
          login?.cancel();
          login = null;
          update({ phase: 'login', message: 'Sign in on your Cavalry website', code: null });
        } else if (data.type === 'link') {
          const u = new URL(data.url);
          if (
            u.protocol !== 'cavalry-desktop:' ||
            u.hostname !== 'connect' ||
            u.username ||
            u.password ||
            u.port ||
            u.hash ||
            !['', '/'].includes(u.pathname)
          )
            return;
          await login?.complete({
            state: u.searchParams.get('state'),
            handoff: u.searchParams.get('code'),
          });
        } else if (data.type === 'folder') {
          if (typeof data.folder !== 'string' || !data.folder || !node)
            throw Error('Connect Desktop first.');
          const selected = resolve(data.folder),
            previous = folder,
            source = files;
          await stop();
          let finish;
          try {
            finish = await prepareWorkingFolder(
              source,
              workingFiles(workspaceDataFolder, storageFolder, selected),
            );
            await rememberWorkspace(stateDir, selected);
            await writeFile(
              locationFile,
              JSON.stringify({ folder: selected, storageFolder, mediaFolder }),
              { mode: 0o600 },
            );
            folder = selected;
            await connect();
          } catch (error) {
            await stop();
            folder = previous;
            await writeFile(locationFile, JSON.stringify({ folder, storageFolder, mediaFolder }), {
              mode: 0o600,
            });
            await connect().catch(() => {});
            throw error;
          }
          await finish();
        } else if (data.type === 'logout') {
          const r = await centralFetch('/api/auth/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          });
          if (!r.ok) throw Error('Could not sign out.');
          await clearSession();
        } else if (data.type === 'studio' || data.type === 'assistant')
          emit({
            type: 'open',
            url: platform + (data.type === 'assistant' ? '/?account=assistant' : '/'),
          });
        else if (data.type === 'status') emit({ type: 'state', ...state });
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      login?.cancel();
      clearInterval(timer);
      await initial.catch(() => {});
      await queue;
      await stop();
      const { cleanup } = await import('node-datachannel');
      cleanup();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--cleanup')) {
    await cleanupDesktop(process.env.LOCALAPPDATA);
    process.exit(0);
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  let app;
  const emit = (value) => process.stdout.write(JSON.stringify(value) + '\n');
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  lines.on('line', (line) => {
    if (line.length > 20000) return;
    try {
      const value = JSON.parse(line);
      if (value.type === 'init' && !app) {
        app = nativeCompanion({
          root,
          dataDir: resolve(value.dataDir),
          emit,
          session: value.session,
        });
        app.catch(() =>
          emit({ type: 'state', phase: 'error', message: 'Could not prepare Desktop.' }),
        );
      } else if (app) void app.then((a) => a.command(value)).catch(() => {});
    } catch {}
  });
  const quit = () =>
    void (async () => {
      try {
        await (await app)?.close();
      } finally {
        process.exit(0);
      }
    })();
  lines.on('close', quit);
  process.on('SIGTERM', quit);
  process.on('SIGINT', quit);
}
