/** 命令面板：⌘K / Ctrl+K 呼出，方向键选择，回车执行 */
import { escapeHtml } from './utils.js';

export function initPalette(getCommands) {
  const backdrop = document.getElementById('paletteBackdrop');
  const input = document.getElementById('paletteInput');
  const list = document.getElementById('paletteList');
  if (!backdrop || !input || !list) return { open() {}, close() {}, toggle() {} };

  let filtered = [];
  let index = 0;

  function render() {
    const q = input.value.trim().toLowerCase();
    const all = getCommands() || [];
    filtered = q
      ? all.filter((c) => (c.label + ' ' + (c.keywords || '')).toLowerCase().includes(q))
      : all;
    index = Math.min(index, Math.max(0, filtered.length - 1));
    if (!filtered.length) {
      list.innerHTML = '<li class="palette-empty">没有匹配的命令</li>';
      return;
    }
    list.innerHTML = filtered.map((c, i) => `
      <li class="palette-item ${i === index ? 'active' : ''}" data-i="${i}">
        <span class="pi-label">${escapeHtml(c.label)}</span>
        <span class="pi-hint">${escapeHtml(c.hint || '')}</span>
      </li>`).join('');
  }

  function run(i) {
    const cmd = filtered[i];
    if (!cmd) return;
    close();
    try { cmd.run(); } catch { /* 命令内部自己会提示 */ }
  }

  function open() {
    backdrop.hidden = false;
    input.value = '';
    index = 0;
    render();
    setTimeout(() => input.focus(), 0);
  }

  function close() { backdrop.hidden = true; }

  input.addEventListener('input', () => { index = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); index = Math.min(filtered.length - 1, index + 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); index = Math.max(0, index - 1); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(index); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  list.addEventListener('click', (e) => {
    const li = e.target.closest('.palette-item');
    if (li) run(Number(li.dataset.i));
  });
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      backdrop.hidden ? open() : close();
    }
  });

  return { open, close, toggle: () => (backdrop.hidden ? open() : close()) };
}
