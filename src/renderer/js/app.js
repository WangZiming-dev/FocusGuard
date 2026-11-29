/** 应用入口：初始化、路由、检测回调、快捷键 */
import { $, $$, toast } from './utils.js';
import { api } from './api.js';
import { appState, resetSession, recordDaily } from './state.js';
import { PostureDetector } from './detector.js';
import { AlertManager } from './alerts.js';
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
  settings: ['设置', '阈值、提醒、模型与数据'],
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

async function init() {
  try {
    appState.settings = await api.settings();
    appState.records = await api.recordList();
    $('#version').textContent = 'v' + (await api.version());
  } catch (err) {
    toast('初始化失败：' + err.message, 'err');
    return;
  }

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
  resetSession();
}

init();
