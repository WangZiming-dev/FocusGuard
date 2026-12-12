/** 帮助页 */
import { $, escapeHtml } from '../utils.js';
import { api } from '../api.js';
import { STATES, CLASS_LIST } from '../constants.js';

const SHORTCUTS = [
  ['命令面板', '⌘ K'],
  ['切换页面', '⌘ 1 – 6'],
  ['稍后提醒', 'S'],
  ['关闭面板 / 取消编辑', 'Esc']
];

export function createHelpPage() {
  return {
    async onShow() {
      $('#stateHelp').innerHTML = CLASS_LIST.map((c) => {
        const s = STATES[c];
        return `<div class="state-item"><i style="background:${s.color}"></i><div><b>${s.label}</b><span>${s.desc}</span></div></div>`;
      }).join('');

      $('#shortcutList').innerHTML = SHORTCUTS.map(([name, key]) =>
        `<div class="shortcut"><span>${escapeHtml(name)}</span><kbd>${escapeHtml(key)}</kbd></div>`).join('');

      try {
        const v = await api.version();
        $('#aboutText').textContent = `端坐小管家 FocusGuard v${v} · 纯本地 Electron 应用`;
      } catch {
        $('#aboutText').textContent = '端坐小管家 FocusGuard · 纯本地 Electron 应用';
      }
    }
  };
}
