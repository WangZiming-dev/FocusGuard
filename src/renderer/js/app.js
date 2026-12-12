/** 应用入口：初始化、路由、检测回调、快捷键、命令面板 */
import { $, $$, toast } from './utils.js';
import { api } from './api.js';
import { appState, resetSession, recordDaily } from './state.js';
import { PostureDetector } from './detector.js';
import { AlertManager } from './alerts.js';
import { FocusEngine } from './focus.js';
import { initPalette } from './palette.js';
import { applyTheme, isDark, onThemeChange, watchTheme } from './theme.js';
import { icon, hydrateIcons } from './icons.js';
import { createMonitorPage } from './pages/monitor.js';
import { createTrainingPage } from './pages/training.js';
import { createHistoryPage } from './pages/history.js';
import { createStatsPage } from './pages/stats.js';
import { createSettingsPage } from './pages/settings.js';
import { createHelpPage } from './pages/help.js';

const PAGE_META = {
  monitor: ['实时监控', '摄像头本地检测，画面不上传'],
  training: ['训练管理', '采集 · 标注 · 训练 · 评估 · 切换'],
  history: ['历史记录', '所有提醒都保存在本机'],
  stats: ['数据统计', '看看坐姿进步了多少'],
  settings: ['设置', '阈值、提醒、专注与数据'],
  help: ['帮助', '使用说明与隐私说明']
};

let currentPage = 'monitor';
let pages = {};
let lastAlertState = 'normal';

function route(page) {
  if (!PAGE_META[page]) return;
  currentPage = page;
  $$('.page').forEach((el) => el.classList.toggle('active', el.id === 'page-' + page));
  $$('.nav-item').forEach((el) => el.classList.toggle('active', el.dataset.page === page));
  $('#pageTitle').textContent = PAGE_META[page][0];
  $('#pageDesc').textContent = PAGE_META[page][1];
  pages[page]?.onShow?.();
}

function refreshThemeIcon() {
  $('#themeIcon').innerHTML = icon(isDark() ? 'sun' : 'moon');
}

function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  applyTheme(next);
  if (appState.settings?.appearance) appState.settings.appearance.theme = next;
  api.setSettings({ appearance: { theme: next } }).catch(() => {});
  toast(next === 'dark' ? '已切换到深色外观' : '已切换到浅色外观');
}

async function init() {
  document.body.classList.add('platform-' + (api.platform || 'unknown'));
  hydrateIcons();

  try {
    appState.settings = await api.settings();
    appState.records = await api.recordList();
    $('#version').textContent = 'v' + (await api.version());
  } catch (err) {
    toast('初始化失败：' + err.message, 'err');
    return;
  }

  applyTheme(appState.settings.appearance?.theme || 'system');
  watchTheme();
  refreshThemeIcon();
  onThemeChange(() => {
    refreshThemeIcon();
    pages[currentPage]?.onShow?.();
  });

  const detector = new PostureDetector({
    video: $('#video'),
    canvas: $('#overlay'),
    settings: appState.settings,
    onStatus: (msg) => { $('#monitorTip').textContent = msg; },
    onFrame: (frame) => {
      appState.lastFrame = frame;
      recordDaily(frame.state);
      pages.monitor?.onFrame?.(frame);
      if (frame.state !== lastAlertState) {
        lastAlertState = frame.state;
        const snapshot = frame.state === 'normal' ? '' : detector.captureFrame();
        appState.alerts.handle(frame.state, frame.confidence, snapshot).catch(() => {});
        if (frame.state !== 'normal') {
          api.recordList().then((list) => { appState.records = list; }).catch(() => {});
        }
      }
    }
  });
  appState.detector = detector;

  appState.alerts = new AlertManager({
    settings: appState.settings,
    onUi: (info) => {
      if (info.message) toast(info.message, info.type || 'warn');
    }
  });

  appState.focus = new FocusEngine({
    getSettings: () => appState.settings,
    onTick: (snap) => pages.monitor?.renderFocus?.(snap),
    onDone: ({ minutes }) => {
      const cfg = appState.settings.focus || {};
      const msg = cfg.autoBreak === false
        ? `已专注 ${minutes} 分钟。`
        : `已专注 ${minutes} 分钟，休息 ${cfg.breakMinutes || 5} 分钟，站起来走一走。`;
      appState.alerts.notifyCustom({ title: '专注完成', message: msg, color: '#0E7C5A', seconds: 10 });
    },
    onBreak: ({ seconds }) => {
      appState.alerts.notifyCustom({
        title: '护眼时间',
        message: `看向 6 米外的地方，保持 ${seconds} 秒。`,
        color: '#1F5FA8',
        seconds: Math.max(8, seconds)
      });
    }
  });

  const monitor = createMonitorPage();
  pages = {
    monitor,
    training: createTrainingPage({ captureFn: monitor.captureWith }),
    history: createHistoryPage(),
    stats: createStatsPage(),
    settings: createSettingsPage(),
    help: createHelpPage()
  };
  Object.values(pages).forEach((p) => p.bind?.());

  $$('.nav-item').forEach((el) => el.addEventListener('click', () => route(el.dataset.page)));
  $$('[data-page]').forEach((el) => {
    if (!el.classList.contains('nav-item')) el.addEventListener('click', () => route(el.dataset.page));
  });
  $$('[data-win]').forEach((el) => el.addEventListener('click', () => api.windowControl(el.dataset.win)));
  $('#openDataBtn').addEventListener('click', async () => {
    const dirs = await api.paths();
    api.openPath(dirs.root);
  });
  $('#themeBtn').addEventListener('click', toggleTheme);

  const palette = initPalette(() => {
    const cmds = Object.keys(PAGE_META).map((k, i) => ({
      label: '前往 ' + PAGE_META[k][0],
      keywords: k + ' page',
      hint: '⌘' + (i + 1),
      run: () => route(k)
    }));
    cmds.push({
      label: appState.running ? '停止监测' : '开始监测',
      keywords: 'monitor start stop',
      run: () => pages.monitor.toggle()
    });
    const snap = appState.focus.snapshot();
    cmds.push({
      label: snap.running ? (snap.paused ? '继续专注' : '暂停专注') : '开始专注计时',
      keywords: 'focus timer pomodoro',
      run: () => appState.focus.toggle()
    });
    cmds.push({
      label: '重置专注计时',
      keywords: 'focus reset',
      run: () => appState.focus.reset()
    });
    cmds.push({
      label: '稍后提醒',
      keywords: 'snooze',
      hint: 'S',
      run: () => appState.alerts.snooze(appState.settings.alerts.snoozeMinutes || 5)
    });
    cmds.push({
      label: isDark() ? '切换到浅色外观' : '切换到深色外观',
      keywords: 'theme dark light 主题',
      run: toggleTheme
    });
    cmds.push({
      label: '打开数据目录',
      keywords: 'data folder 数据',
      run: async () => { const dirs = await api.paths(); api.openPath(dirs.root); }
    });
    return cmds;
  });
  $('#paletteBtn').addEventListener('click', () => palette.toggle());

  document.addEventListener('keydown', (e) => {
    if (/input|textarea|select/i.test(document.activeElement?.tagName || '')) return;
    if ((e.ctrlKey || e.metaKey) && /^[1-6]$/.test(e.key)) {
      e.preventDefault();
      route(Object.keys(PAGE_META)[Number(e.key) - 1]);
    }
    if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
      appState.alerts.snooze(appState.settings.alerts.snoozeMinutes || 5);
    }
  });

  window.addEventListener('beforeunload', () => {
    if (appState.running) detector.stop();
  });

  route('monitor');
  const hash = (location.hash || '').replace(/^#/, '');
  if (PAGE_META[hash]) route(hash);
  resetSession();
  appState.focus.setTarget(appState.settings.focus?.minutes || 25);
  appState.focus.reset();
}

init();
