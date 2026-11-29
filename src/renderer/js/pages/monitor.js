/** 实时监控页 */
import { $, $$, toast, sleep } from '../utils.js';
import { api } from '../api.js';
import { STATES, SIGNAL_DEFS } from '../constants.js';
import { appState, focusRatio, elapsedSeconds, tickStats } from '../state.js';

let lastUi = 0;
let lastState = '';

function setStatus(state, confidence) {
  const info = STATES[state] || STATES.normal;
  $('#statusIcon').textContent = info.icon;
  $('#statusIcon').style.background = info.color + '1a';
  $('#statusIcon').style.color = info.color;
  $('#statusLabel').textContent = info.label;
  $('#statusSub').textContent = info.desc;
  $('#confBar').style.width = Math.round(confidence * 100) + '%';
  $('#confBar').style.background = info.color;
  $('#confText').textContent = Math.round(confidence * 100) + '%';
}

function renderSignals(frame) {
  const f = frame.features;
  const b = appState.detector?.baseline || null;
  const box = $('#signalList');
  if (!f || !b) {
    box.innerHTML = '<div class="empty-mini">校准后显示姿态偏差</div>';
    return;
  }
  box.innerHTML = SIGNAL_DEFS.map((d) => {
    const raw = d.key === 'dx' ? (f.cx - b.cx)
      : d.key === 'dy' ? (f.cy - b.cy)
      : d.key === 'areaRatio' ? (f.area / Math.max(b.area, 1e-4) - 1)
      : d.key === 'rollDelta' ? (f.roll - b.roll) / 0.26
      : d.key === 'pitchDelta' ? (f.pitch - b.pitch)
      : (f.yaw - b.yaw);
    const pct = Math.min(100, Math.abs(raw * (d.key === 'rollDelta' ? 1 : 100)) / (d.key === 'rollDelta' ? 0.26 : 0.3) * 100);
    const color = pct > 78 ? '#ef4444' : pct > 45 ? '#f59e0b' : '#22c55e';
    const shown = d.key === 'rollDelta' ? (raw * 180 / Math.PI).toFixed(1) + '°' : (raw * 100).toFixed(0) + '%';
    return `<div class="signal"><span class="name">${d.name}</span><span class="bar"><i style="width:${pct.toFixed(0)}%;background:${color}"></i></span><span class="val">${shown}</span></div>`;
  }).join('');
}

function refreshMetrics() {
  const s = appState.session;
  $('#mFocus').textContent = s.frames ? Math.round(focusRatio() * 100) + '%' : '--';
  $('#mAlerts').textContent = appState.records.filter((r) => new Date(r.startedAt).toDateString() === new Date().toDateString()).length;
  const mins = Math.floor(elapsedSeconds() / 60);
  $('#mDuration').textContent = mins + ' 分';
  $('#mStreak').textContent = Math.floor((s.maxStreak / Math.max(1, s.frames || 1)) * elapsedSeconds() / 60) + ' 分';
}

async function refreshRecent() {
  const list = appState.records.slice(0, 5);
  $('#recentLog').innerHTML = list.length
    ? list.map((r) => {
      const info = STATES[r.state] || STATES.distracted;
      return `<div class="log-item"><span class="tag" style="background:${info.color}">${info.label}</span><span>持续 ${r.duration || 0} 秒</span><span class="time">${new Date(r.startedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}</span></div>`;
    }).join('')
    : '<div class="empty-mini">暂无记录</div>';
}

export function createMonitorPage() {
  const d = appState.detector;

  function bind() {
    $('#mirrorChk').checked = !!appState.settings.camera.mirror;
    $('#landmarkChk').checked = !!appState.settings.camera.showLandmarks;
    $('#startBtn').addEventListener('click', toggleMonitor);
    $('#calibrateBtn').addEventListener('click', doCalibrate);
    $('#captureBtn').addEventListener('click', doCapture);
    $('#mirrorChk').addEventListener('change', (e) => {
      appState.settings.camera.mirror = e.target.checked;
      applyMirror();
      api.setSettings({ camera: { mirror: e.target.checked } }).catch(() => {});
    });
    $('#landmarkChk').addEventListener('change', (e) => {
      appState.settings.camera.showLandmarks = e.target.checked;
      d.updateSettings(appState.settings);
      api.setSettings({ camera: { showLandmarks: e.target.checked } }).catch(() => {});
    });
    applyMirror();
    refreshRecent();
  }

  function applyMirror() {
    $('#video').classList.toggle('unmirrored', !appState.settings.camera.mirror);
  }

  async function toggleMonitor() {
    const btn = $('#startBtn');
    if (appState.running) {
      d.stop();
      appState.running = false;
      await appState.alerts.reset();
      btn.textContent = '▶ 开始监测';
      btn.classList.add('primary');
      $('#liveChip').classList.remove('on');
      $('#liveText').textContent = '未开始监测';
      $('#videoPlaceholder').style.display = 'flex';
      $('#camBadge').style.display = 'none';
      $('#calibrateBtn').disabled = true;
      $('#captureBtn').disabled = true;
      setStatus('normal', 0);
      $('#statusLabel').textContent = '已停止';
      $('#statusSub').textContent = '开启监测后实时判定';
      toast('监测已停止');
      return;
    }
    btn.disabled = true;
    btn.textContent = '加载中…';
    try {
      const status = await api.cameraStatus();
      if (status === 'denied') {
        const ok = await api.requestCamera();
        if (!ok) throw new Error('摄像头权限被拒绝，请在系统设置中允许');
      }
      await d.start();
      appState.running = true;
      btn.textContent = '■ 停止监测';
      btn.classList.remove('primary');
      $('#liveChip').classList.add('on');
      $('#liveText').textContent = '监测中 · 本地';
      $('#videoPlaceholder').style.display = 'none';
      $('#camBadge').style.display = 'block';
      $('#calibrateBtn').disabled = false;
      $('#captureBtn').disabled = false;
      $('#monitorTip').textContent = d.baseline ? '已加载你的坐姿基准，可直接开始。想重新校准随时点按钮。' : '建议先点「校准标准坐姿」，坐端正看着屏幕，3 秒完成。';
      toast('监测已开始，画面只在本机处理', 'ok');
      await refreshRecent();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  }

  async function doCalibrate() {
    const btn = $('#calibrateBtn');
    btn.disabled = true;
    const original = btn.textContent;
    try {
      await d.calibrate((p) => { btn.textContent = `校准中 ${Math.round(p * 100)}%`; });
      $('#monitorTip').textContent = '校准完成！基准已保存到本机，识别会更贴合你。';
      toast('标准坐姿已校准 ✓', 'ok');
      renderSignals({ features: d.lastFeatures });
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.textContent = original;
      btn.disabled = false;
    }
  }

  async function doCapture() {
    const label = $('#quickLabel').value;
    await captureWith(label, d, 1, 0);
  }

  async function captureWith(label, detector, count, gap = 260) {
    for (let i = 0; i < count; i++) {
      const image = detector.captureFrame();
      if (!image) { toast('画面还没准备好', 'err'); return; }
      const features = detector.lastFeatures ? { ...detector.lastFeatures } : null;
      const vector = Array.from(detector.lastVector);
      await api.datasetSave({ label, features, vector, imageDataUrl: image });
      if (i < count - 1) await sleep(gap);
    }
    toast(`已采集 ${count} 张「${STATES[label]?.label || label}」样本`, 'ok');
  }

  return {
    bind,
    get captureWith() { return captureWith; },
    onShow() {
      refreshMetrics();
      refreshRecent();
      setStatus(appState.running ? appState.detector.lastState : 'normal', appState.detector.lastConfidence || 0);
    },
    onFrame(frame) {
      tickStats(frame.state);
      const now = performance.now();
      if (now - lastUi < 160) return;
      lastUi = now;
      setStatus(frame.state, frame.confidence);
      renderSignals(frame);
      $('#fpsText').textContent = Math.round(appState.detector.fps) + ' FPS';
      refreshMetrics();
      if (frame.state !== lastState) {
        lastState = frame.state;
        refreshRecent();
      }
    }
  };
}
