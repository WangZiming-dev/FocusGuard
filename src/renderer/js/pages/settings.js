/** 设置页 */
import { $, $$, toast } from '../utils.js';
import { api } from '../api.js';
import { THRESHOLD_DEFS } from '../constants.js';
import { appState } from '../state.js';

let settings;

function thresholdsToForm() {
  $('#thresholdFields').innerHTML = THRESHOLD_DEFS.map((d) => {
    const v = settings.detection.thresholds[d.key];
    return `<div class="field">
      <label>${d.name} <span style="color:#94a3b8">· ${d.tip}</span></label>
      <div style="display:flex;gap:10px;align-items:center">
        <input type="range" data-th="${d.key}" min="${d.min}" max="${d.max}" value="${v}" style="flex:1;accent-color:#2563eb">
        <input class="input" data-th-num="${d.key}" type="number" min="${d.min}" max="${d.max}" value="${v}" style="width:74px">
        <span class="muted">${d.unit}</span>
      </div>
    </div>`;
  }).join('');
  $$('[data-th]').forEach((el) => el.addEventListener('input', () => {
    settings.detection.thresholds[el.dataset.th] = Number(el.value);
    $(`[data-th-num="${el.dataset.th}"]`).value = el.value;
    saveDebounced();
  }));
  $$('[data-th-num]').forEach((el) => el.addEventListener('change', () => {
    settings.detection.thresholds[el.dataset.thNum] = Number(el.value);
    $(`[data-th="${el.dataset.thNum}"]`).value = el.value;
    save();
  }));
}

let timer = null;
function saveDebounced() {
  clearTimeout(timer);
  timer = setTimeout(save, 350);
}
async function save() {
  await api.setSettings(settings);
  appState.settings = settings;
  appState.detector.updateSettings(settings);
  appState.alerts.updateSettings(settings);
}

function fillForm() {
  thresholdsToForm();
  $$('[data-alert]').forEach((el) => { el.checked = !!settings.alerts[el.dataset.alert]; });
  $('#soundType').value = settings.alerts.soundType;
  $('#cooldown').value = settings.alerts.cooldownSeconds;
  $('#maxPerHour').value = settings.alerts.maxPerHour;
  $('#snooze').value = settings.alerts.snoozeMinutes;
  $('#resolution').value = `${settings.camera.width}x${settings.camera.height}`;
  $('#fps').value = settings.camera.fps;
  $('#mirrorSetting').checked = !!settings.camera.mirror;
  $('#showLandmarks').checked = !!settings.camera.showLandmarks;
  $('#minFrames').value = settings.detection.minFrames;
  $('#autoStart').checked = !!settings.general.autoStart;
  $('#closeToTray').checked = !!settings.general.closeToTray;
  $('#retention').value = settings.general.retentionDays;
  $('#activeModel').innerHTML = '<option value="rule">内置规则引擎（开箱即用）</option>';
  // 模型列表异步补上
  api.modelList().then((models) => {
    $('#activeModel').innerHTML += models.map((m) => `<option value="${m.id}">${m.name} · ${Math.round(m.accuracy * 100)}%</option>`).join('');
    $('#activeModel').value = settings.model.active;
  }).catch(() => {});
}

function bind() {
  $$('[data-alert]').forEach((el) => el.addEventListener('change', async () => {
    settings.alerts[el.dataset.alert] = el.checked;
    await save();
  }));
  const bindNum = (sel, path, key) => $(sel).addEventListener('change', async () => {
    settings[path][key] = Number($(sel).value);
    await save();
  });
  $('#soundType').addEventListener('change', async () => { settings.alerts.soundType = $('#soundType').value; await save(); });
  bindNum('#cooldown', 'alerts', 'cooldownSeconds');
  bindNum('#maxPerHour', 'alerts', 'maxPerHour');
  bindNum('#snooze', 'alerts', 'snoozeMinutes');
  bindNum('#fps', 'camera', 'fps');
  bindNum('#minFrames', 'detection', 'minFrames');
  bindNum('#retention', 'general', 'retentionDays');
  $('#resolution').addEventListener('change', () => {
    const [w, h] = $('#resolution').value.split('x').map(Number);
    settings.camera.width = w; settings.camera.height = h;
    save();
  });
  $('#mirrorSetting').addEventListener('change', async () => { settings.camera.mirror = $('#mirrorSetting').checked; await save(); });
  $('#showLandmarks').addEventListener('change', async () => { settings.camera.showLandmarks = $('#showLandmarks').checked; await save(); });
  $('#autoStart').addEventListener('change', async () => {
    settings.general.autoStart = $('#autoStart').checked;
    try { await api.autoStart(settings.general.autoStart); } catch {}
    await save();
  });
  $('#closeToTray').addEventListener('change', async () => { settings.general.closeToTray = $('#closeToTray').checked; await save(); });
  $('#activeModel').addEventListener('change', async () => {
    settings.model.active = $('#activeModel').value;
    await save();
    await appState.detector.loadActiveModel();
    toast('模型已切换', 'ok');
  });
  $('#resetThresholds').addEventListener('click', async () => {
    settings = await api.resetSettings();
    appState.settings = settings;
    appState.detector.updateSettings(settings);
    appState.alerts.updateSettings(settings);
    fillForm();
    toast('阈值已恢复默认', 'ok');
  });
  $('#resetAll').addEventListener('click', async () => {
    if (!confirm('确定恢复全部默认设置？训练数据和记录不会被删除。')) return;
    settings = await api.resetSettings();
    appState.settings = settings;
    appState.detector.updateSettings(settings);
    appState.alerts.updateSettings(settings);
    fillForm();
    toast('已恢复默认设置', 'ok');
  });
  $('#openDataDir').addEventListener('click', async () => {
    const dirs = await api.paths();
    await api.openPath(dirs.root);
  });
  $('#cameraSelect').addEventListener('change', async () => {
    settings.camera.deviceId = $('#cameraSelect').value;
    await save();
    toast('摄像头已切换，重新开始监测生效', 'ok');
  });
}

export function createSettingsPage() {
  return {
    bind,
    async onShow() {
      settings = JSON.parse(JSON.stringify(appState.settings));
      fillForm();
      const devices = await appState.detector.refreshCameras();
      $('#cameraSelect').innerHTML = '<option value="">默认摄像头</option>' + devices.map((d, i) =>
        `<option value="${d.deviceId}">${d.label || `摄像头 ${i + 1}`}</option>`).join('');
      $('#cameraSelect').value = settings.camera.deviceId || '';
    }
  };
}
