/** The PC version: a window with the web version. It adds the lola:// protocol, the microphone and the file dialogs. */
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, screen, session, type IpcMainInvokeEvent, type Rectangle } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { serveFile } from './files';

const ORIGIN = 'lola://app';
/** `pnpm dev:desktop` can show the Vite server: LOLA_DEV_URL=http://localhost:5173 */
const DEV_URL = app.isPackaged ? undefined : process.env.LOLA_DEV_URL;
const WEB = path.resolve(__dirname, '../../..');
const WEB_ROOT = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(WEB, 'apps/web/dist');
const CONTENT_ROOT = app.isPackaged ? path.join(process.resourcesPath, 'content') : process.env.LOLA_CONTENT_DIR ?? path.join(WEB, 'content-dist');

// before "ready": the page is a normal secure origin with storage, streams and fetch
protocol.registerSchemesAsPrivileged([{ scheme: 'lola', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

const ours = (url: string) => { try { const u = new URL(url); return `${u.protocol}//${u.host}` === ORIGIN || (!!DEV_URL && u.origin === new URL(DEV_URL).origin); } catch { return false; } };
let win: BrowserWindow | null = null;

// ------------------------------------------------------------------ the size of the window
const boundsFile = () => path.join(app.getPath('userData'), 'window.json');
function savedBounds(): { bounds?: Rectangle; maximized: boolean } {
  try {
    const { maximized, ...bounds } = JSON.parse(readFileSync(boundsFile(), 'utf8')) as Rectangle & { maximized: boolean };
    const area = screen.getDisplayMatching(bounds).workArea; // the second screen may be gone
    const visible = bounds.x < area.x + area.width - 80 && bounds.x + bounds.width > area.x + 80 && bounds.y >= area.y - 10 && bounds.y < area.y + area.height - 80;
    return { bounds: visible ? bounds : undefined, maximized: maximized === true };
  } catch { return { maximized: false }; }
}

function createWindow(): void {
  const { bounds, maximized } = savedBounds();
  win = new BrowserWindow({
    width: 1280, height: 860, ...bounds, minWidth: 380, minHeight: 560, title: 'Lola Speak', backgroundColor: '#111111', show: false, autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), additionalArguments: [`--lola-version=${app.getVersion()}`],
      contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false,
    },
  });
  win.once('ready-to-show', () => { if (maximized) win?.maximize(); win?.show(); });
  win.on('close', () => {
    try { writeFileSync(boundsFile(), JSON.stringify({ ...win!.getNormalBounds(), maximized: win!.isMaximized() })); } catch { /* only the size */ }
  });
  win.on('closed', () => { win = null; });
  win.webContents.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && d.reason !== 'killed') win?.reload(); });
  void win.loadURL(DEV_URL ?? `${ORIGIN}/`);
}

// ------------------------------------------------------------------ what the page may do
app.on('web-contents-created', (_e, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (e) => { if (!ours(e.url)) e.preventDefault(); });
  contents.on('will-redirect', (e) => { if (!ours(e.url)) e.preventDefault(); });
  contents.on('will-attach-webview', (e) => e.preventDefault());
});
function secure(): void {
  const s = session.defaultSession;
  const allowed = (permission: string, url: string) => ours(url) && (permission === 'media' || permission === 'persistent-storage');
  s.setPermissionRequestHandler((contents, permission, done, details) => {
    const video = permission === 'media' && 'mediaTypes' in details && details.mediaTypes?.includes('video');
    done(allowed(permission, details.requestingUrl || contents.getURL()) && !video); // the microphone, never the camera
  });
  s.setPermissionCheckHandler((_contents, permission, origin) => allowed(permission, origin));
  // the app is offline: whatever asks for the internet gets nothing
  s.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'] }, (d, done) => done({ cancel: !DEV_URL || !['localhost', '127.0.0.1'].includes(new URL(d.url).hostname) }));
}
/** Only our page can use the dialogs, and only the main frame. */
const check = (e: IpcMainInvokeEvent) => { if (!e.senderFrame || e.senderFrame.parent || !ours(e.senderFrame.url)) throw new Error('Not allowed'); };

ipcMain.handle('file:save', async (e, name: unknown, bytes: unknown) => {
  check(e);
  if (typeof name !== 'string' || !(bytes instanceof Uint8Array)) throw new TypeError('file:save');
  const extension = path.extname(name).slice(1);
  const r = await dialog.showSaveDialog(win!, { defaultPath: path.join(app.getPath('documents'), path.basename(name)), filters: extension ? [{ name: 'Lola Speak', extensions: [extension] }] : [] });
  if (r.canceled || !r.filePath) return false;
  await writeFile(r.filePath, bytes);
  return true;
});
ipcMain.handle('file:open', async (e, extensions: unknown) => {
  check(e);
  const list = Array.isArray(extensions) ? extensions.filter((x): x is string => typeof x === 'string' && /^[a-z0-9]+$/i.test(x)) : [];
  const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: list.length ? [{ name: 'Lola Speak', extensions: list }] : [] });
  const file = r.canceled ? undefined : r.filePaths[0];
  return file ? { name: path.basename(file), bytes: new Uint8Array(await readFile(file)) } : null;
});

// ------------------------------------------------------------------ start
if (process.platform === 'win32') app.setAppUserModelId('com.lolaspeak.desktop');
if (!app.requestSingleInstanceLock()) app.quit(); // two windows cannot share the database
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    // one origin for the app and its content: no other header is needed for the isolation
    protocol.handle('lola', (request) => {
      const { host, pathname } = new URL(request.url);
      if (host !== 'app' || !['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 404 });
      const range = request.headers.get('Range');
      if (pathname.startsWith('/content/')) return serveFile(CONTENT_ROOT, pathname.slice('/content/'.length), request.method, range);
      return serveFile(WEB_ROOT, pathname === '/' ? 'index.html' : pathname.slice(1), request.method, range);
    });
    secure();
    // no menu bar, but its keys: zoom, full screen, copy and paste
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []), { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'CmdOrCtrl+=', visible: false }, { role: 'zoomOut' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }])] },
    ]));
    createWindow();
    app.on('activate', () => { if (!win) createWindow(); });
  });
}
