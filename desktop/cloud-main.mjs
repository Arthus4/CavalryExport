import { app, BrowserWindow, session, shell, Tray, Menu, dialog, nativeTheme } from 'electron';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { authOrigin } from '../server/central-login.mjs';
import { externalLogin } from './external-login.mjs';
import { loginPage } from './login-page.mjs';
import { desktopCloudSync } from './cloud-sync.mjs';
import { desktopUpdates } from './updates.mjs';
import { registerExplorerFolder, unregisterExplorerFolder } from './explorer-folder.mjs';

app.setName('CavalryExport Desktop');
// Preserve accounts and synchronization state across the product rename.
const privateRoot =
  process.env.CAVALRY_DESKTOP_DATA_DIR ||
  join(process.env.LOCALAPPDATA || app.getPath('userData'), 'Cavalry Node', 'cloud');
app.setPath('userData', join(privateRoot, 'browser'));
let win,
  tray,
  sync,
  updates,
  login,
  closing = false,
  starting;
if (app.commandLine.hasSwitch('uninstall-cleanup')) {
  void app.whenReady().then(async () => {
    await unregisterExplorerFolder();
    app.exit(0);
  });
} else if (!app.requestSingleInstanceLock()) app.exit(0);
else if (app.commandLine.hasSwitch('shutdown-for-setup')) app.exit(0);
else {
  app.on('second-instance', (_event, args) => {
    if (args.includes('--shutdown-for-setup')) {
      app.quit();
      return;
    }
    win?.show();
    win?.focus();
    const value = args.find((v) => v.startsWith('cavalry-desktop://'));
    if (value && login)
      try {
        const url = new URL(value);
        if (
          url.hostname === 'connect' &&
          ['', '/'].includes(url.pathname) &&
          !url.username &&
          !url.password &&
          !url.port &&
          !url.hash &&
          [...url.searchParams.keys()].every((k) => ['code', 'state'].includes(k))
        )
          void login
            .complete({
              handoff: url.searchParams.get('code'),
              state: url.searchParams.get('state'),
            })
            .catch(() => {});
      } catch {}
  });
  app.on('before-quit', (event) => {
    if (closing) return;
    event.preventDefault();
    closing = true;
    login?.cancel();
    void (async () => {
      await starting?.catch(() => {});
      await sync?.close();
      await updates?.close();
      app.exit(0);
    })();
  });
  void app
    .whenReady()
    .then(launch)
    .catch((e) => {
      dialog.showErrorBox('CavalryExport Desktop', e.message);
      app.quit();
    });
}

async function launch() {
  const root = app.getAppPath(),
    launcher = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  const configured =
    process.env.CAVALRY_AUTH_URL ||
    JSON.parse(await readFile(join(root, 'desktop/platform.json'), 'utf8')).url;
  const platform = authOrigin(configured);
  const openApp =
    app.isPackaged &&
    isAbsolute(launcher) &&
    app.setAsDefaultProtocolClient('cavalry-desktop', launcher, []);
  await mkdir(privateRoot, { recursive: true, mode: 0o700 });
  // Remove only this app's obsolete installer continuation. Existing Hermes data stays untouched.
  if (process.platform === 'win32')
    execFile(
      join(process.env.SystemRoot || 'C:\\Windows', 'System32/reg.exe'),
      [
        'delete',
        'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce',
        '/v',
        'CavalrySetup',
        '/f',
      ],
      { windowsHide: true, shell: false },
      () => {},
    );
  const browser = session.fromPartition('persist:cavalry-cloud');
  let account = null,
    stateDir,
    folder,
    preferenceFile,
    signingIn = false;
  const allowed = (value) => {
    try {
      const url = new URL(value);
      return url.origin === platform && !url.username && !url.password;
    } catch {
      return false;
    }
  };
  const request = (path, options = {}) => {
    if (!path.startsWith('/api/') || path.includes('..') || path.includes('#'))
      throw Error('Invalid platform request.');
    return browser.fetch(platform + path, {
      ...options,
      headers: { ...options.headers, Origin: platform },
      credentials: 'include',
      redirect: 'error',
      bypassCustomProtocolHandlers: true,
    });
  };
  const showLogin = (options) => win.loadURL(loginPage(platform, options));
  const stop = async () => {
    await sync?.close();
    sync = null;
    account = null;
  };
  async function connect() {
    if (starting) return starting;
    starting = (async () => {
      const response = await request('/api/auth/session', { signal: AbortSignal.timeout(15000) });
      const current = await response.json();
      if (!response.ok || !current.email) {
        await stop();
        throw Error('Sign in to your Cavalry account.');
      }
      if (sync && account === current.email) return;
      await stop();
      const deployment = await (await request('/api/deployment')).json();
      if (!deployment.cloud)
        throw Error('CavalryExport Desktop requires the Cavalry cloud server.');
      account = current.email;
      const identity = createHash('sha256')
        .update(platform + '\0' + account)
        .digest('hex');
      stateDir = join(privateRoot, 'accounts', identity);
      await mkdir(stateDir, { recursive: true, mode: 0o700 });
      preferenceFile = join(stateDir, 'folder.json');
      folder = join(app.getPath('home'), 'Cavalry Export', identity.slice(0, 12));
      try {
        const saved = JSON.parse(await readFile(preferenceFile, 'utf8'));
        if (!isAbsolute(saved.folder)) throw Error('Invalid synchronized folder.');
        folder = saved.folder;
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      sync = await desktopCloudSync({
        root: folder,
        stateDir: join(stateDir, createHash('sha256').update(folder).digest('hex').slice(0, 12)),
        request,
      });
      await registerExplorerFolder(folder, launcher).catch(() => {});
    })().finally(() => {
      starting = null;
    });
    return starting;
  }
  async function signIn() {
    if (signingIn) return;
    signingIn = true;
    try {
      await stop();
      login?.cancel();
      login = await externalLogin(platform, { openApp });
      await showLogin({ code: login.userCode });
      await shell.openExternal(login.url);
      const token = await login.result;
      if (closing) return;
      await browser.cookies.set({
        url: platform,
        name: 'cavalry_session',
        value: token.value,
        path: '/',
        httpOnly: true,
        secure: platform.startsWith('https:'),
        sameSite: 'strict',
        expirationDate: token.expires,
      });
      login = null;
      await connect();
      await win.loadURL(platform);
      win.show();
    } catch (e) {
      login?.cancel();
      login = null;
      if (!closing) await showLogin({ error: e.message });
    } finally {
      signingIn = false;
    }
  }
  updates = desktopUpdates({
    current: app.getVersion(),
    dir: join(privateRoot, 'updates'),
    request,
    launch: async (file) => {
      if (!app.isPackaged) throw Error('Updates require the installed app.');
      const error = await shell.openPath(file);
      if (error) throw Error(error);
      app.quit();
    },
  });
  browser.protocol.handle(new URL(platform).protocol.slice(0, -1), async (req) => {
    const url = new URL(req.url);
    if (url.origin !== platform) return browser.fetch(req, { bypassCustomProtocolHandlers: true });
    try {
      if (url.pathname.startsWith('/api/desktop-shell/')) {
        if (
          !allowed(win?.webContents.getURL()) ||
          (req.referrer && !allowed(req.referrer)) ||
          (req.headers.has('Origin') && req.headers.get('Origin') !== platform)
        )
          return Response.json({ error: 'Platform context required.' }, { status: 403 });
        if (req.method === 'POST' && url.pathname.endsWith('/hide')) {
          win.hide();
          return Response.json({ ok: true });
        }
        if (req.method === 'POST' && url.pathname.endsWith('/quit')) {
          setImmediate(() => app.quit());
          return Response.json({ ok: true });
        }
        if (!sync) await connect();
        if (req.method === 'GET' && url.pathname.endsWith('/sync'))
          return Response.json(
            { ...sync.snapshot(), update: updates.snapshot() },
            { headers: { 'Cache-Control': 'no-store' } },
          );
        if (req.method !== 'POST')
          return Response.json({ error: 'Method not allowed.' }, { status: 405 });
        if (url.pathname.endsWith('/pause-sync')) await sync.pause(true);
        else if (url.pathname.endsWith('/resume-sync')) await sync.pause(false);
        else if (url.pathname.endsWith('/refresh-sync')) void sync.refresh();
        else if (url.pathname.endsWith('/open-folder')) {
          const error = await shell.openPath(folder);
          if (error) throw Error(error);
        } else if (url.pathname.endsWith('/open-studio'))
          await shell.openExternal(platform + '/?app=1');
        else if (url.pathname.endsWith('/open-assistant'))
          await shell.openExternal(platform + '/?account=assistant');
        else if (url.pathname.endsWith('/check-updates')) await updates.check(true);
        else if (url.pathname.endsWith('/download-update')) void updates.download();
        else if (url.pathname.endsWith('/install-update')) await updates.install();
        else if (/^\/api\/desktop-shell\/reveal-export\/[a-f0-9-]{36}$/.test(url.pathname)) {
          const path = await sync.file(url.pathname.split('/').at(-1));
          if (!path) throw Error('This file has not been synchronized yet.');
          shell.showItemInFolder(path);
        } else if (url.pathname.endsWith('/choose-folder')) {
          const selected = await dialog.showOpenDialog(win, {
            properties: ['openDirectory', 'createDirectory'],
            title: 'Choose the parent folder for CavalryExport Desktop',
          });
          if (!selected.canceled && selected.filePaths[0]) {
            await sync.close();
            const identity = createHash('sha256')
              .update(platform + '\0' + account)
              .digest('hex')
              .slice(0, 12);
            const next = join(selected.filePaths[0], 'Cavalry Export', identity);
            // Keep the original offline files. The new folder gets its own download index.
            const nextState = join(
              stateDir,
              createHash('sha256').update(next).digest('hex').slice(0, 12),
            );
            let nextSync;
            try {
              nextSync = await desktopCloudSync({ root: next, stateDir: nextState, request });
              await writeFile(preferenceFile + '.pending', JSON.stringify({ folder: next }), {
                mode: 0o600,
              });
              await rename(preferenceFile + '.pending', preferenceFile);
              sync = nextSync;
              folder = next;
            } catch (error) {
              await nextSync?.close();
              sync = await desktopCloudSync({
                root: folder,
                stateDir: join(
                  stateDir,
                  createHash('sha256').update(folder).digest('hex').slice(0, 12),
                ),
                request,
              });
              throw error;
            }
            await registerExplorerFolder(folder, launcher).catch(() => {});
          }
        } else return Response.json({ error: 'Unknown desktop action.' }, { status: 404 });
        return Response.json({ ok: true });
      }
      const headers = new Headers(req.headers);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        if (
          !allowed(win?.webContents.getURL()) ||
          (headers.has('Origin') && headers.get('Origin') !== platform)
        )
          return Response.json({ error: 'Platform context required.' }, { status: 403 });
        headers.set('Origin', platform);
      }
      const response = await browser.fetch(req.url, {
        method: req.method,
        headers,
        body: req.body || undefined,
        ...(req.body ? { duplex: 'half' } : {}),
        credentials: 'include',
        bypassCustomProtocolHandlers: true,
      });
      if (url.pathname === '/api/auth/logout' && response.ok) {
        await stop();
        setImmediate(() => void showLogin());
      }
      if (url.pathname === '/api/deployment' && response.ok) {
        const data = await response.json();
        if (!data.cloud) throw Error('Enable cloud mode on the Cavalry server.');
        await connect();
        return Response.json(
          { ...data, companion: true, desktop: true },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      }
      return response;
    } catch (e) {
      return Response.json({ error: e.message }, { status: 503 });
    }
  });
  browser.setPermissionRequestHandler((contents, permission, callback) =>
    callback(
      contents === win?.webContents &&
        allowed(contents.getURL()) &&
        permission === 'clipboard-sanitized-write',
    ),
  );
  browser.setPermissionCheckHandler(
    (contents, permission) =>
      contents === win?.webContents &&
      allowed(contents.getURL()) &&
      permission === 'clipboard-sanitized-write',
  );
  browser.setDevicePermissionHandler(() => false);
  nativeTheme.themeSource = 'dark';
  win = new BrowserWindow({
    width: 420,
    height: 600,
    frame: false,
    resizable: false,
    show: false,
    icon: join(root, 'desktop/icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      session: browser,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.on('close', (event) => {
    if (!closing) {
      event.preventDefault();
      win.hide();
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (allowed(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url === 'cavalry://login/start') {
      event.preventDefault();
      void signIn();
    } else if (!allowed(url)) event.preventDefault();
  });
  tray = new Tray(join(root, 'desktop/icon.png'));
  tray.setToolTip('CavalryExport Desktop');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Open CavalryExport Desktop',
        click: () => {
          win.show();
          win.focus();
        },
      },
      { label: 'Open Studio', click: () => void shell.openExternal(platform + '/?app=1') },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  );
  tray.on('click', () => {
    if (win.isVisible()) win.hide();
    else win.show();
  });
  await showLogin({ loading: true });
  win.show();
  try {
    await connect();
    await win.loadURL(platform);
  } catch (e) {
    await showLogin({ error: e.message });
  }
}
