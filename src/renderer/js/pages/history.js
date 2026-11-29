/** 历史记录页 */
import { $, $$, toast, escapeHtml, fmtTime, downloadFile } from '../utils.js';
import { api } from '../api.js';
import { STATES, CLASS_LIST } from '../constants.js';
import { appState } from '../state.js';

let page = 1;
const perPage = 12;

function filtered() {
  const f = $('#historyFilter').value;
  const days = Number($('#historyDays').value || 0);
  const cutoff = days ? Date.now() - days * 86400000 : 0;
  return appState.records.filter((r) => (f === 'all' || r.state === f) && r.startedAt >= cutoff);
}

async function render() {
  const list = filtered();
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  page = Math.min(page, pages);
  const rows = list.slice((page - 1) * perPage, page * perPage);
  const tbody = $('#historyTable tbody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:30px">暂无记录</td></tr>';
  } else {
    tbody.innerHTML = rows.map((r) => {
      const info = STATES[r.state] || STATES.distracted;
      return `<tr>
        <td>${fmtTime(r.startedAt)}</td>
        <td><span class="tag" style="background:${info.color}">${info.label}</span></td>
        <td>${r.duration || 0} 秒</td>
        <td>${escapeHtml(r.severity || '-')}</td>
        <td>${r.snapshot ? `<img class="thumb" data-snap="${escapeHtml(r.snapshot)}" alt="">` : '<span class="muted">无</span>'}</td>
        <td>${escapeHtml(r.note || '-')}</td>
      </tr>`;
    }).join('');
    for (const img of $$('#historyTable img[data-snap]')) {
      try { img.src = await api.snapshotUrl(img.dataset.snap); } catch { img.src = ''; }
    }
  }
  $('#pageInfo').textContent = `${page}/${pages}`;
  const totalSec = list.reduce((a, r) => a + (r.duration || 0), 0);
  $('#historySummary').textContent = `共 ${list.length} 条记录 · 异常累计 ${Math.floor(totalSec / 60)} 分 ${totalSec % 60} 秒`;
}

export function createHistoryPage() {
  return {
    bind() {
      $('#historyFilter').innerHTML = '<option value="all">全部状态</option>' + CLASS_LIST.map((c) => `<option value="${c}">${STATES[c].label}</option>`).join('');
      $('#historyFilter').addEventListener('change', () => { page = 1; render(); });
      $('#historyDays').addEventListener('change', () => { page = 1; render(); });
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
