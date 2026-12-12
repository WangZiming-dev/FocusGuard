/** 主题：跟随系统 / 浅色 / 深色 */
const mq = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();
let mode = 'system';

export function applyTheme(next) {
  if (next) mode = next;
  const dark = mode === 'dark' || (mode === 'system' && mq.matches);
  const root = document.documentElement;
  const prev = root.dataset.theme;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.themeMode = mode;
  if (prev !== root.dataset.theme) listeners.forEach((fn) => { try { fn(root.dataset.theme); } catch {} });
  return dark;
}

export function currentThemeMode() { return mode; }
export function isDark() { return document.documentElement.dataset.theme === 'dark'; }
export function onThemeChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function watchTheme() {
  mq.addEventListener('change', () => applyTheme());
}
