/** Electron 主进程：窗口、协议、IPC、通知、弹窗、托盘 */
const {
  app, BrowserWindow, ipcMain, protocol, Notification, screen, shell,
  systemPreferences, Menu, Tray, nativeImage, nativeTheme
} = require('electron');
const fs = require('fs');
const path = require('path');
const P = require('./persistence');
const { STATES } = require('./constants');

const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const ASSETS_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'fg-assets')
  : path.join(__dirname, '..', '..', 'assets');

const isDev = process.argv.includes('--dev');
const isMac = process.platform === 'darwin';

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
    // macOS 用系统原生红绿灯（hiddenInset），其他平台保留自绘窗口按钮
    frame: isMac,
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 19, y: 21 } : undefined,
    backgroundColor: '#F4F3EF',
    show: !P.getSettings().general.startMinimized,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  const pageArg = (process.argv.find((a) => a.startsWith('--page=')) || '').slice(7);
  mainWindow.loadURL('focusguard://local/index.html' + (pageArg ? '#' + pageArg : ''));
  if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });

  mainWindow.on('close', (e) => {
    if (P.getSettings().general.closeToTray && !app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

/* ---------- 提醒弹窗（无边框圆角卡片） ---------- */
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function popupHtml({ title, message, color }) {
  const dark = nativeTheme.shouldUseDarkColors;
  const bg = dark ? 'rgba(30,31,34,.97)' : 'rgba(255,255,255,.98)';
  const ink = dark ? '#F2F3F5' : '#16181D';
  const sub = dark ? '#B4B9C2' : '#4E545E';
  const line = dark ? 'rgba(255,255,255,.12)' : 'rgba(22,24,29,.10)';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    html,body{margin:0;height:100vh;background:transparent;overflow:hidden;
      font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}
    .card{position:relative;height:100vh;border-radius:14px;background:${bg};border:1px solid ${line};
      display:flex;align-items:center;gap:14px;padding:18px 20px}
    .dot{width:10px;height:10px;border-radius:50%;background:${color};box-shadow:0 0 0 4px ${color}26;flex:none}
    h3{margin:0 0 5px;font-size:15px;font-weight:600;color:${ink};letter-spacing:.2px}
    p{margin:0;font-size:12.5px;color:${sub};line-height:1.55}
    .brand{position:absolute;right:16px;top:12px;font-size:10.5px;color:${sub};opacity:.65}
  </style></head><body><div class="card"><span class="dot"></span>
    <div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p></div>
    <span class="brand">端坐小管家</span></div></body></html>`;
}

function showPopup(stateKey, message, opts = {}) {
  const info = STATES[stateKey] || STATES.distracted;
  const title = opts.title || `${info.label} · 该调整了`;
  const color = opts.color || info.color;
  const seconds = Math.max(2, Math.min(60, Number(opts.seconds) || 6));
  const W = 384, H = 124;

  if (!popupWindow || popupWindow.isDestroyed()) {
    popupWindow = new BrowserWindow({
      width: W,
      height: H,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: true,
      webPreferences: { nodeIntegration: false, contextIsolation: true }
    });
    popupWindow.setMenu(null);
    popupWindow.on('closed', () => { popupWindow = null; });
  }
  const display = screen.getPrimaryDisplay().workArea;
  popupWindow.setBounds({
    x: display.x + display.width - W - 20,
    y: display.y + display.height - H - 20,
    width: W,
    height: H
  });
  popupWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(popupHtml({ title, message, color })));
  popupWindow.showInactive();
  if (popupWindow._timer) clearTimeout(popupWindow._timer);
  popupWindow._timer = setTimeout(() => {
    if (popupWindow && !popupWindow.isDestroyed()) popupWindow.hide();
  }, seconds * 1000);
  return true;
}

function sendNotification(stateKey, message, opts = {}) {
  if (!Notification.isSupported()) return false;
  const info = STATES[stateKey] || STATES.distracted;
  new Notification({ title: opts.title || `端坐小管家 · ${info.label}`, body: message, silent: true }).show();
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
  h('app:assetUrl', (name) => path.join(ASSETS_DIR, name));
  h('app:trayStatus', (text) => { updateTray(String(text || '')); return true; });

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

  h('alert:popup', (stateKey, message, opts) => showPopup(stateKey, message, opts || {}));
  h('alert:notification', (stateKey, message, opts) => sendNotification(stateKey, message, opts || {}));

  ipcMain.on('window:control', (_e, action) => {
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    if (action === 'maximize') mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
    if (action === 'close') mainWindow.close();
  });
}

/* ---------- 托盘 ---------- */
function trayIconPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'fg-assets', 'tray.png')
    : path.join(__dirname, '..', '..', 'build', 'icon-64.png');
}

function updateTray(status) {
  if (!tray || tray.isDestroyed()) return;
  tray.setToolTip(status ? `端坐小管家 · ${status}` : '端坐小管家 FocusGuard');
  const items = [];
  if (status) items.push({ label: status, enabled: false });
  items.push({ label: '打开主窗口', click: () => mainWindow && mainWindow.show() });
  items.push({ type: 'separator' });
  items.push({ label: '退出', click: () => { app.isQuitting = true; app.quit(); } });
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

function createTray() {
  try {
    let img = nativeImage.createFromPath(trayIconPath());
    if (img.isEmpty()) img = nativeImage.createEmpty();
    else img = img.resize({ width: 18, height: 18 });
    tray = new Tray(img);
    updateTray('');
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
app.on('window-all-closed', () => { if (!isMac) app.quit(); });
