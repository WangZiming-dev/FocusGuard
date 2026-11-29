/** Electron 主进程：窗口、协议、IPC、通知、弹窗、托盘 */
const { app, BrowserWindow, ipcMain, protocol, Notification, screen, shell, systemPreferences, Menu, Tray, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const P = require('./persistence');
const { STATES } = require('./constants');

const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const ASSETS_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'fg-assets')
  : path.join(__dirname, '..', '..', 'assets');

const isDev = process.argv.includes('--dev');

protocol.registerSchemesAsPrivileged([
  { scheme: 'focusguard', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, allowServiceWorkers: false } }
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function resolveResource(pathname) {
  let rel = pathname.replace(/^\/+/, '');
  if (!rel) rel = 'index.html';
  let base = RENDERER_DIR;
  if (rel.startsWith('assets/')) {
    base = ASSETS_DIR;
    rel = rel.slice('assets/'.length);
  }
  const file = path.resolve(base, rel);
  if (!file.startsWith(base)) return null;
  return file;
}

function registerProtocol() {
  protocol.handle('focusguard', async (request) => {
    const url = new URL(request.url);
    const file = resolveResource(decodeURIComponent(url.pathname));
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return new Response('FocusGuard: 404 ' + url.pathname, { status: 404, headers: { 'Content-Type': 'text/plain' } });
    }
    const ext = path.extname(file).toLowerCase();
    const data = await fs.promises.readFile(file);
    return new Response(data, { headers: { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' } });
  });
}

let mainWindow = null;
let popupWindow = null;
let tray = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1020,
    minHeight: 680,
    title: '端坐小管家 FocusGuard',
    frame: false,
    backgroundColor: '#f6f8fb',
    show: !P.getSettings().general.startMinimized,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadURL('focusguard://local/index.html');
  if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });

  mainWindow.on('close', (e) => {
    if (P.getSettings().general.closeToTray && !app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

/* ---------- 提醒弹窗 ---------- */
function showPopup(stateKey, message) {
  const info = STATES[stateKey] || STATES.distracted;
  if (!popupWindow || popupWindow.isDestroyed()) {
    popupWindow = new BrowserWindow({
      width: 380,
      height: 132,
      frameless: false,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      transparent: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true }
    });
    popupWindow.setMenu(null);
  }
  const display = screen.getPrimaryDisplay().workArea;
  popupWindow.setBounds({
    x: display.x + display.width - 400,
    y: display.y + display.height - 160,
    width: 380,
    height: 132
  });
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;height:100vh;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;
    background:#fff;border-left:6px solid ${info.color};display:flex;align-items:center;padding:18px 20px}
    .ic{width:46px;height:46px;border-radius:14px;background:${info.color}18;color:${info.color};font-size:26px;
    display:flex;align-items:center;justify-content:center;margin-right:14px;flex:none}
    h3{margin:0 0 6px;font-size:17px;color:#111827}p{margin:0;font-size:13px;color:#6b7280;line-height:1.5}
    .t{position:absolute;right:14px;top:12px;color:#9ca3af;font-size:11px}
  </style></head><body><div class="ic">${info.icon}</div><div><h3>${info.label} · 该调整啦</h3><p>${message}</p></div>
  <span class="t">端坐小管家</span></body></html>`;
  popupWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  popupWindow.showInactive();
  if (popupWindow._timer) clearTimeout(popupWindow._timer);
  popupWindow._timer = setTimeout(() => {
    if (popupWindow && !popupWindow.isDestroyed()) popupWindow.hide();
  }, 6000);
}

function sendNotification(stateKey, message) {
  if (!Notification.isSupported()) return false;
  const info = STATES[stateKey] || STATES.distracted;
  new Notification({ title: `端坐小管家 · ${info.label}`, body: message, silent: true }).show();
  return true;
}

/* ---------- IPC ---------- */
function registerIpc() {
  const h = (name, fn) => ipcMain.handle(name, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; }
    catch (err) { return { ok: false, error: err.message }; }
  });

  h('app:settings', () => P.getSettings());
  h('app:setSettings', (patch) => P.setSettings(patch));
  h('app:resetSettings', () => P.resetSettings());
  h('app:setBaseline', (baseline) => P.setBaseline(baseline));
  h('app:paths', () => P.DIRS);
  h('app:openPath', (p) => shell.openPath(p));
  h('app:version', () => app.getVersion());
  h('app:assetUrl', (name) => {
    const file = path.join(ASSETS_DIR, name);
    return file;
  });

  h('system:cameraStatus', () =>
    process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('camera') : 'granted');
  h('system:requestCamera', async () =>
    process.platform === 'darwin' ? await systemPreferences.askForMediaAccess('camera') : true);
  h('system:autoStart', (enabled) => {
    app.setLoginItemSettings({ openAtLogin: !!enabled, openAsHidden: true });
    return app.getLoginItemSettings().openAtLogin;
  });

  h('dataset:list', () => P.listSamples());
  h('dataset:save', (payload) => P.saveSample(payload));
  h('dataset:image', (sample) => P.sampleImageUrl(sample));
  h('dataset:relabel', (id, label) => P.relabelSample(id, label));
  h('dataset:delete', (id) => P.deleteSample(id));
  h('dataset:clear', () => P.clearDataset());

  h('model:list', () => P.listModels());
  h('model:get', (id) => P.getModel(id));
  h('model:save', (model) => P.saveModel(model));
  h('model:delete', (id) => P.deleteModel(id));

  h('record:list', () => P.listRecords());
  h('record:add', (record) => P.addRecord(record));
  h('record:update', (id, patch) => P.updateRecord(id, patch));
  h('record:clear', () => P.clearRecords());
  h('record:snapshot', (dataUrl) => P.saveSnapshot(dataUrl));
  h('record:snapshotUrl', (rel) => P.snapshotUrl(rel));
  h('record:export', () => P.exportCsv());

  h('alert:popup', (stateKey, message) => { showPopup(stateKey, message); return true; });
  h('alert:notification', (stateKey, message) => sendNotification(stateKey, message));

  ipcMain.on('window:control', (_e, action) => {
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    if (action === 'maximize') mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
    if (action === 'close') mainWindow.close();
  });
}

function createTray() {
  try {
    const icon = nativeImage.createFromDataURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAXUlEQVR42mNkYPhfz0AEYBxVSF+FABJADveWkH6oPGMwhgFNGFAfX6p4wDgCwzYQWY0QxvBqDJgGmNwM2M4ZQ1w1gGx3WZjA0MTAwMDAwAAB2DAP/6m0kSDOOAAAAAElFTkSuQmCC');
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
    tray.setToolTip('端坐小管家 FocusGuard');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开主窗口', click: () => mainWindow && mainWindow.show() },
      { label: '退出', click: () => { app.isQuitting = true; app.quit(); } }
    ]));
    tray.on('click', () => mainWindow && (mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show()));
  } catch { /* 托盘失败不影响主功能 */ }
}

app.whenReady().then(() => {
  registerProtocol();
  createWindow();
  registerIpc();
  createTray();
  P.cleanup();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow && mainWindow.show();
  });
});

app.on('before-quit', () => { app.isQuitting = true; });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
