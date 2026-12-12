/** 历史记录页：筛选、搜索、备注编辑 */
import { $, $$, toast, escapeHtml, fmtTime, downloadFile } from '../utils.js';
import { api } from '../api.js';
import { STATES, CLASS_LIST } from '../constants.js';
import { appState } from '../state.js';

let page = 1;
const perPage = 12;

function filtered() {
  const f = $('#historyFilter').value;
  const days = Number($('#historyDays').value || 0);
  const q = ($('#historySearch')?.value || '').trim().toLowerCase();
  const cutoff = days ? Date.now() - days * 86400000 : 0;
  return appState.records.filter((r) => {
    if (f !== 'all' && r.state !== f) return false;
    if (r.startedAt < cutoff) return false;
    if (q) {
      const label = (STATES[r.state]?.label || '').toLowerCase();
      const note = (r.note || '').toLowerCase();
      if (!label.includes(q) && !note.includes(q)) return false;
    }
    return true;
  });
}

async function render() {
  const list = filtered();
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  page = Math.min(page, pages);
  const rows = list.slice((page - 1) * perPage, page * perPage);
  const tbody = $('#historyTable tbody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--ink-3);padding:30px">暂无记录</td></tr>';
  } else {
    tbody.innerHTML = rows.map((r) => {
      const info = STATES[r.state] || STATES.distracted;
      const note = r.note ? escapeHtml(r.note) : '';
      return `<tr>
        <td>${fmtTime(r.startedAt)}</td>
        <td><span class="state"><i style="background:${info.color}"></i>${info.label}</span></td>
        <td>${r.duration || 0} 秒</td>
        <td>${escapeHtml(r.severity || '-')}</td>
        <td>${r.snapshot ? `<img class="thumb" data-snap="${escapeHtml(r.snapshot)}" alt="">` : '<span class="muted">无</span>'}</td>
        <td class="note-cell" data-id="${escapeHtml(r.id)}">${note || '<span class="note-empty">点此写备注</span>'}</td>
      </tr>`;
    }).join('');
    for (const img of $$('#historyTable img[data-snap]')) {
      try { img.src = await api.snapshotUrl(img.dataset.snap); } catch { img.src = ''; }
    }
    bindNoteCells();
  }
  $('#pageInfo').textContent = `${page}/${pages}`;
  const totalSec = list.reduce((a, r) => a + (r.duration || 0), 0);
  $('#historySummary').textContent = `共 ${list.length} 条记录 · 异常累计 ${Math.floor(totalSec / 60)} 分 ${totalSec % 60} 秒`;
}

function bindNoteCells() {
  $$('#historyTable .note-cell').forEach((cell) => cell.addEventListener('click', () => {
    if (cell.querySelector('input')) return;
    const id = cell.dataset.id;
    const record = appState.records.find((r) => r.id === id);
    const input = document.createElement('input');
    input.className = 'input note-input';
    input.value = record?.note || '';
    input.maxLength = 60;
    input.placeholder = '写一句备注，回车保存';
    cell.innerHTML = '';
    cell.appendChild(input);
    input.focus();

    let done = false;
    const commit = async (saveIt) => {
      if (done) return;
      done = true;
      const value = input.value.trim();
      if (saveIt && record) {
        record.note = value;
        try { await api.recordUpdate(id, { note: value }); } catch { toast('备注保存失败', 'err'); }
      }
      render();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(true); }
      else if (e.key === 'Escape') { e.preventDefault(); commit(false); }
    });
    input.addEventListener('blur', () => commit(true));
  }));
}

export function createHistoryPage() {
  return {
    bind() {
      $('#historyFilter').innerHTML = '<option value="all">全部状态</option>' + CLASS_LIST.map((c) => `<option value="${c}">${STATES[c].label}</option>`).join('');
      $('#historyFilter').addEventListener('change', () => { page = 1; render(); });
      $('#historyDays').addEventListener('change', () => { page = 1; render(); });
      $('#historySearch').addEventListener('input', () => { page = 1; render(); });
      $('#prevPage').addEventListener('click', () => { page = Math.max(1, page - 1); render(); });
      $('#nextPage').addEventListener('click', () => { page++; render(); });
      $('#exportCsv').addEventListener('click', async () => {
        const csv = await api.exportCsv();
        downloadFile(`FocusGuard-提醒记录-${new Date().toISOString().slice(0, 10)}.csv`, csv);
        toast('CSV 已导出', 'ok');
      });
      $('#clearHistory').addEventListener('click', async () => {
        if (!confirm('确定清空全部历史记录？')) return;
        await api.recordClear();
        appState.records = [];
        render();
        toast('历史已清空', 'ok');
      });
    },
    onShow: render
  };
}
