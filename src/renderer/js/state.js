/** 跨页面共享的运行时状态（不落盘） */
import { dayKey } from './utils.js';

export const appState = {
  settings: null,
  detector: null,
  alerts: null,
  focus: null,
  running: false,
  records: [],
  lastFrame: null,
  session: { startedAt: 0, frames: 0, normalFrames: 0, streak: 0, maxStreak: 0 }
};

export function resetSession() {
  appState.session = { startedAt: Date.now(), frames: 0, normalFrames: 0, streak: 0, maxStreak: 0 };
}

/** 每帧累计专注数据 */
export function tickStats(state) {
  const s = appState.session;
  if (!s.startedAt) return;
  s.frames++;
  if (state === 'normal') {
    s.normalFrames++;
    s.streak++;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
  } else {
    s.streak = 0;
  }
}

export function focusRatio() {
  const s = appState.session;
  return s.frames ? s.normalFrames / s.frames : 0;
}

export function elapsedSeconds() {
  const s = appState.session;
  return s.startedAt ? Math.floor((Date.now() - s.startedAt) / 1000) : 0;
}

/* 每日汇总存在浏览器本地存储，仅用于统计展示 */
const DAILY_KEY = 'focusguard_daily_stats';
let lastSave = 0;

export function dailyStats() {
  try { return JSON.parse(localStorage.getItem(DAILY_KEY) || '{}'); } catch { return {}; }
}

export function recordDaily(state) {
  const now = Date.now();
  if (now - lastSave < 1000) return;
  lastSave = now;
  const key = dayKey(now);
  const all = dailyStats();
  const item = all[key] || { monitored: 0, normal: 0 };
  item.monitored++;
  if (state === 'normal') item.normal++;
  all[key] = item;
  localStorage.setItem(DAILY_KEY, JSON.stringify(all));
}
