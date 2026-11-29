/** 训练管理页：采集 / 标注 / 训练 / 评估 / 模型切换 */
import { $, $$, toast, sleep, escapeHtml, fmtTime } from '../utils.js';
import { api } from '../api.js';
import { STATES, CLASS_LIST } from '../constants.js';
import { appState } from '../state.js';
import { TinyMLP } from '../mlp.js';

let selectedLabel = 'normal';
let samples = [];
let models = [];
let captureFn = null;

function labelOptions(selected) {
  return CLASS_LIST.map((c) => `<option value="${c}" ${c === selected ? 'selected' : ''}>${STATES[c].label}</option>`).join('');
}

function renderChips() {
  const counts = {};
  samples.forEach((s) => { counts[s.label] = (counts[s.label] || 0) + 1; });
  $('#labelChips').innerHTML = CLASS_LIST.map((c) =>
    `<button class="chip ${c === selectedLabel ? 'active' : ''}" data-label="${c}">${STATES[c].label} <span style="opacity:.7">${counts[c] || 0}</span></button>`
  ).join('');
  $$('#labelChips .chip').forEach((el) => el.addEventListener('click', () => {
    selectedLabel = el.dataset.label;
    renderChips();
  }));
}

async function renderGallery() {
  const grid = $('#gallery');
  if (!samples.length) {
    grid.innerHTML = '<div class="empty-block">还没有样本。先开启监测，再采集几张吧。</div>';
    $('#datasetCount').textContent = '0 张样本';
    return;
  }
  grid.innerHTML = samples.map((s) => {
    const info = STATES[s.label] || STATES.normal;
    return `<div class="sample" data-id="${s.id}">
      <input type="checkbox" class="sel">
      <button class="del" title="删除">×</button>
      <img data-src="${s.id}" alt="">
      <div class="meta"><select class="relabel">${labelOptions(s.label)}</select></div>
      <span style="position:absolute;right:5px;bottom:31px;background:${info.color};color:#fff;font-size:9px;padding:1px 5px;border-radius:4px">${info.label}</span>
    </div>`;
  }).join('');
  $('#datasetCount').textContent = `${samples.length} 张样本`;

  for (const img of $$('#gallery img')) {
    const s = samples.find((x) => x.id === img.dataset.src);
    if (!s) continue;
    try { img.src = await api.datasetImage(s); } catch { img.src = ''; }
  }
  $$('.sample .del').forEach((btn) => btn.addEventListener('click', async () => {
    const id = btn.closest('.sample').dataset.id;
    await api.datasetDelete(id);
    samples = samples.filter((s) => s.id !== id);
    renderChips(); renderGallery();
  }));
  $$('.sample .relabel').forEach((sel) => sel.addEventListener('change', async () => {
    const id = sel.closest('.sample').dataset.id;
    await api.datasetRelabel(id, sel.value);
    const s = samples.find((x) => x.id === id);
    if (s) s.label = sel.value;
    renderChips(); renderGallery();
    toast('标签已更新', 'ok');
  }));
}

async function renderModels() {
  models = await api.modelList();
  $('#modelCount').textContent = `${models.length} 个模型`;
  const active = appState.settings.model.active;
  const list = $('#modelList');
  const ruleItem = `<div class="model-item ${active === 'rule' ? 'active' : ''}" data-id="rule">
    <div class="info"><b>内置规则引擎</b><small>开箱即用 · 阈值可配置</small></div>
    ${active === 'rule' ? '<span class="acc">使用中</span>' : '<button class="btn tiny use">启用</button>'}
  </div>`;
  const items = models.map((m) => `<div class="model-item ${active === m.id ? 'active' : ''}" data-id="${m.id}">
    <div class="info"><b>${escapeHtml(m.name)}</b><small>${fmtTime(m.createdAt)} · ${m.sampleCount} 张样本</small></div>
    <span class="acc">${Math.round(m.accuracy * 100)}%</span>
    ${active === m.id ? '<span class="acc">使用中</span>' : '<button class="btn tiny use">启用</button>'}
    <button class="btn tiny danger del">删</button>
  </div>`).join('');
  list.innerHTML = ruleItem + items;
  $$('.model-item .use').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest('.model-item').dataset.id;
    await api.setSettings({ model: { active: id } });
    appState.settings.model.active = id;
    appState.detector.updateSettings(appState.settings);
    await appState.detector.loadActiveModel();
    renderModels();
    toast('模型已切换', 'ok');
  }));
  $$('.model-item .del').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest('.model-item').dataset.id;
    await api.modelDelete(id);
    if (appState.settings.model.active === id) {
      appState.settings.model.active = 'rule';
      appState.detector.updateSettings(appState.settings);
      await appState.detector.loadActiveModel();
    }
    renderModels();
    toast('模型已删除', 'ok');
  }));

  const select = $('#activeModel');
  const current = select.value;
  select.innerHTML = '<option value="rule">内置规则引擎（开箱即用）</option>' + models.map((m) => `<option value="${m.id}">${escapeHtml(m.name)} · ${Math.round(m.accuracy * 100)}%</option>`).join('');
  select.value = models.some((m) => m.id === current) || current === 'rule' ? current : 'rule';
}

async function refresh() {
  samples = await api.datasetList();
  renderChips();
  await renderGallery();
  await renderModels();
}

async function doTrain() {
  const btn = $('#trainBtn');
  if (!appState.detector.running) { toast('请先在实时监控页开启摄像头', 'err'); return; }
  const valid = samples.filter((s) => Array.isArray(s.vector) && s.vector.length === 14);
  if (valid.length < 8) { toast('样本不足 8 张，先去采集一些', 'err'); return; }
  const counts = {};
  valid.forEach((s) => { counts[s.label] = (counts[s.label] || 0) + 1; });
  if (Object.keys(counts).length < 2) { toast('至少需要 2 个类别的样本', 'err'); return; }

  btn.disabled = true;
  $('#trainResult').innerHTML = '';
  const epochs = Math.max(10, Math.min(1000, Number($('#epochs').value) || 120));
  const lr = Math.max(0.001, Number($('#lr').value) || 0.02);
  const hidden = Math.max(8, Math.min(64, Number($('#hidden').value) || 24));
  const ratio = Math.max(0.1, Math.min(0.5, Number($('#testRatio').value) || 0.2));
  const order = valid.slice().sort(() => Math.random() - 0.5);
  const split = Math.floor(order.length * (1 - ratio));
  const train = order.slice(0, split).map((s) => ({ vector: s.vector, labelIndex: CLASS_LIST.indexOf(s.label) }));
  const test = order.slice(split).map((s) => ({ vector: s.vector, labelIndex: CLASS_LIST.indexOf(s.label) }));
  if (test.length < 2) { toast('测试集太少，调低测试比例或多采集样本', 'err'); btn.disabled = false; return; }

  const net = new TinyMLP(14, hidden, CLASS_LIST.length);
  try {
    await net.train(train, {
      epochs, lr,
      onProgress: (e, total) => { $('#trainProgress').style.width = Math.round(e / total * 100) + '%'; }
    });
    const ev = net.evaluate(test);
    const id = 'm_' + Date.now().toString(36);
    const model = {
      id,
      name: ($('#modelName').value || '我的坐姿模型').trim(),
      createdAt: Date.now(),
      sampleCount: valid.length,
      trainCount: train.length,
      testCount: test.length,
      accuracy: ev.accuracy,
      hiddenSize: hidden,
      epochs,
      net: net.toJSON()
    };
    await api.modelSave(model);
    await refresh();

    const rows = CLASS_LIST.map((c, i) => `<tr><th>${STATES[c].label}</th>${CLASS_LIST.map((_, j) => `<td>${ev.confusion[i][j]}</td>`).join('')}</tr>`).join('');
    $('#trainResult').innerHTML = `
      <div class="metric-big"><strong>${Math.round(ev.accuracy * 100)}%</strong><span>测试集准确率（${test.length} 张）</span></div>
      <div class="muted" style="margin-bottom:7px">混淆矩阵（行=真实，列=预测）</div>
      <table class="conf-table"><thead><tr><th></th>${CLASS_LIST.map((c) => `<th>${STATES[c].label.slice(0, 2)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
      <div class="hint-box">模型已保存到本机 models/ 目录。点「启用」即可让监测使用这个模型。</div>`;
    toast('训练完成，模型已保存', 'ok');
  } catch (err) {
    toast('训练失败：' + err.message, 'err');
  } finally {
    btn.disabled = false;
  }
}

export function createTrainingPage(ctx) {
  captureFn = ctx.captureFn;
  return {
    bind() {
      $('#batchLabel').innerHTML = labelOptions('normal');
      $('#captureOne').addEventListener('click', () => {
        if (!captureFn) return;
        captureFn(selectedLabel, appState.detector, 1, 0).then(refresh);
      });
      $('#captureMany').addEventListener('click', async () => {
        if (!captureFn) return;
        $('#captureProgress').style.width = '0%';
        for (let i = 0; i < 10; i++) {
          await captureFn(selectedLabel, appState.detector, 1, 0);
          $('#captureProgress').style.width = ((i + 1) * 10) + '%';
          await sleep(220);
        }
        await refresh();
      });
      $('#batchRelabel').addEventListener('click', async () => {
        const ids = $$('.sample .sel:checked').map((el) => el.closest('.sample').dataset.id);
        if (!ids.length) { toast('先勾选样本', 'err'); return; }
        const target = $('#batchLabel').value;
        for (const id of ids) await api.datasetRelabel(id, target);
        toast(`已把 ${ids.length} 张改为「${STATES[target].label}」`, 'ok');
        refresh();
      });
      $('#deleteSelected').addEventListener('click', async () => {
        const ids = $$('.sample .sel:checked').map((el) => el.closest('.sample').dataset.id);
        if (!ids.length) { toast('先勾选样本', 'err'); return; }
        for (const id of ids) await api.datasetDelete(id);
        toast(`已删除 ${ids.length} 张`, 'ok');
        refresh();
      });
      $('#clearDataset').addEventListener('click', async () => {
        if (!confirm('确定清空全部训练样本？此操作不可恢复。')) return;
        await api.datasetClear();
        refresh();
        toast('数据集已清空');
      });
      $('#trainBtn').addEventListener('click', doTrain);
      $('#activeModel').addEventListener('change', async (e) => {
        await api.setSettings({ model: { active: e.target.value } });
        appState.settings.model.active = e.target.value;
        appState.detector.updateSettings(appState.settings);
        await appState.detector.loadActiveModel();
        toast('模型已切换', 'ok');
      });
    },
    onShow: refresh
  };
}
