/** 实时监控页：画面、状态、信号、时间线、专注计时 */
import { $, $$, toast, sleep, fmtClock } from '../utils.js';
import { api } from '../api.js';
import { STATES, SIGNAL_DEFS } from '../constants.js';
import { appState, focusRatio, elapsedSeconds, tickStats } from '../state.js';
import { icon } from '../icons.js';

const RING_C = 2 * Math.PI * 52;
let lastUi = 0;
let lastState = '';
let lastTimeline = 0;

function btnHtml(iconName, text) {
  return `${icon(iconName)}<span class="btn-text">${text}</span>`;
}

function setStatus(state, confidence) {
  const info = STATES[state] || STATES.normal;
  const dot = $('#statusDot');
  dot.style.background = info.color;
  dot.style.boxShadow = `0 0 0 4px ${info.color}26`;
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
    const color = pct > 78 ? 'var(--bad)' : pct > 45 ? 'var(--warn)' : 'var(--ink)';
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

function refreshRecent() {
  const list = appState.records.slice(0, 5);
  $('#recentLog').innerHTML = list.length
    ? list.map((r) => {
      const info = STATES[r.state] || STATES.distracted;
      return `<div class="log-item"><span class="dot" style="background:${info.color}"></span><span>${info.label}</span><span class="muted">持续 ${r.duration || 0} 秒</span><span class="time">${fmtClock(r.startedAt)}</span></div>`;
    }).join('')
    : '<div class="empty-mini">暂无记录</div>';
}

function renderTimeline() {
  const box = $('#timeline');
  const legend = $('#timelineLegend');
  const now = Date.now();
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const today = appState.records.filter((r) => r.startedAt >= dayStart.getTime());

  if (!today.length) {
    box.innerHTML = '<div class="timeline-empty">今天还没有提醒记录</div>';
    legend.innerHTML = '';
    $('#timelineRange').textContent = '—';
    return;
  }

  const first = Math.min(...today.map((r) => r.startedAt));
  const from = Math.min(first, now - 15 * 60000);
  const span = Math.max(60000, now - from);

  box.innerHTML = today.map((r) => {
    const start = r.startedAt;
    const end = r.endedAt || now;
    const left = Math.max(0, ((start - from) / span) * 100);
    const width = Math.max(0.5, ((end - start) / span) * 100);
    const color = STATES[r.state]?.color || '#8A9099';
    return `<i class="timeline-seg" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;background:${color}" title="${STATES[r.state]?.label || ''}"></i>`;
  }).join('');

  $('#timelineRange').textContent = `${fmtClock(from)} – ${fmtClock(now)}`;

  const counts = {};
  today.forEach((r) => { counts[r.state] = (counts[r.state] || 0) + 1; });
  legend.innerHTML = Object.keys(counts)
    .sort((a, b) => counts[b] - counts[a])
    .map((k) => `<span class="legend-item"><i style="background:${STATES[k]?.color || '#8A9099'}"></i>${STATES[k]?.label || k} ${counts[k]}</span>`)
    .join('');
}

function renderFocus(snap) {
  if (!snap) return;
  const ring = $('#focusRing');
  ring.style.strokeDasharray = String(RING_C);
  ring.style.strokeDashoffset = String(RING_C * (1 - snap.progress));

  const sec = Math.ceil(snap.remainingMs / 1000);
  $('#focusTime').textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  $('#focusTarget').textContent = snap.running ? (snap.paused ? '已暂停' : '专注中') : `${snap.targetMinutes} 分钟`;
  $('#focusDone').textContent = `今天 ${snap.doneToday} 次 · ${snap.minutesToday} 分钟`;

  const startBtn = $('#focusStartBtn');
  const label = !snap.running ? '开始专注' : snap.paused ? '继续' : '暂停';
  const ic = !snap.running || snap.paused ? 'play' : 'pause';
  startBtn.innerHTML = btnHtml(ic, label);

  $$('#focusPresets .seg-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.min) === snap.targetMinutes));

  if (snap.breakEnabled && snap.nextBreakMs) {
    const s = Math.ceil(snap.nextBreakMs / 1000);
    $('#focusBreak').textContent = `护眼提醒 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} 后`;
  } else {
    $('#focusBreak').textContent = '开始监测后启用护眼提醒';
  }
}

export function createMonitorPage() {
  const d = appState.detector;

  function bind() {
    $('#mirrorChk').checked = !!appState.settings.camera.mirror;
    $('#landmarkChk').checked = !!appState.settings.camera.showLandmarks;
    $('#blurChk').checked = !!appState.settings.privacy?.blurPreview;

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
    $('#blurChk').addEventListener('change', (e) => {
      if (!appState.settings.privacy) appState.settings.privacy = {};
      appState.settings.privacy.blurPreview = e.target.checked;
      applyBlur();
      api.setSettings({ privacy: { blurPreview: e.target.checked } }).catch(() => {});
    });

    $$('#focusPresets .seg-btn').forEach((btn) => btn.addEventListener('click', () => {
      const min = Number(btn.dataset.min);
      appState.focus.setTarget(min);
      api.setSettings({ focus: { minutes: min } }).catch(() => {});
      if (appState.settings.focus) appState.settings.focus.minutes = min;
    }));
    $('#focusStartBtn').addEventListener('click', () => appState.focus.toggle());
    $('#focusResetBtn').addEventListener('click', () => appState.focus.reset());

    applyMirror();
    applyBlur();
    refreshRecent();
    renderTimeline();
    renderSignals({ features: appState.detector.lastFeatures });
    window.addEventListener('focusguard:settings', syncToggles);
  }

  function syncToggles() {
    $('#mirrorChk').checked = !!appState.settings.camera.mirror;
    $('#landmarkChk').checked = !!appState.settings.camera.showLandmarks;
    $('#blurChk').checked = !!appState.settings.privacy?.blurPreview;
    applyMirror();
    applyBlur();
  }

  function applyMirror() {
    $('#video').classList.toggle('unmirrored', !appState.settings.camera.mirror);
  }

  function applyBlur() {
    $('#videoWrap').classList.toggle('blurred', !!appState.settings.privacy?.blurPreview);
  }

  async function toggleMonitor() {
    const btn = $('#startBtn');
    if (appState.running) {
      d.stop();
      appState.running = false;
      await appState.alerts.reset();
      appState.focus.setActive(false);
      btn.innerHTML = btnHtml('play', '开始监测');
      btn.classList.add('primary');
      $('#liveChip').classList.remove('on');
      $('#liveText').textContent = '未开始';
      $('#videoPlaceholder').style.display = 'flex';
      $('#camBadge').style.display = 'none';
      $('#calibrateBtn').disabled = true;
      $('#captureBtn').disabled = true;
      setStatus('normal', 0);
      $('#statusLabel').textContent = '已停止';
      $('#statusSub').textContent = '开启监测后实时判定';
      api.trayStatus('').catch(() => {});
      toast('监测已停止');
      return;
    }
    btn.disabled = true;
    btn.innerHTML = btnHtml('refresh', '加载中…');
    try {
      const status = await api.cameraStatus();
      if (status === 'denied') {
        const ok = await api.requestCamera();
        if (!ok) throw new Error('摄像头权限被拒绝，请在系统设置中允许');
      }
      await d.start();
      appState.running = true;
      appState.focus.setActive(true);
      btn.innerHTML = btnHtml('stop', '停止监测');
      btn.classList.remove('primary');
      $('#liveChip').classList.add('on');
      $('#liveText').textContent = '监测中';
      $('#videoPlaceholder').style.display = 'none';
      $('#camBadge').style.display = 'flex';
      $('#calibrateBtn').disabled = false;
      $('#captureBtn').disabled = false;
      $('#monitorTip').textContent = d.baseline
        ? '已加载你的坐姿基准，可以直接开始。想重新校准随时点按钮。'
        : '建议先点「校准坐姿」，坐端正看着屏幕，几秒完成。';
      api.trayStatus('监测中').catch(() => {});
      toast('监测已开始，画面只在本机处理', 'ok');
      await refreshRecent();
      renderTimeline();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  }

  async function doCalibrate() {
    const btn = $('#calibrateBtn');
    btn.disabled = true;
    try {
      await d.calibrate((p) => { btn.innerHTML = btnHtml('target', `校准中 ${Math.round(p * 100)}%`); });
      $('#monitorTip').textContent = '校准完成，基准已保存到本机。';
      toast('标准坐姿已校准', 'ok');
      renderSignals({ features: d.lastFeatures });
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.innerHTML = btnHtml('target', '校准坐姿');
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
    toggle: toggleMonitor,
    renderFocus,
    onShow() {
      refreshMetrics();
      refreshRecent();
      renderTimeline();
      renderFocus(appState.focus.snapshot());
      renderSignals({ features: appState.detector.lastFeatures });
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
        api.trayStatus(`监测中 · ${STATES[frame.state]?.label || ''}`).catch(() => {});
      }
      if (now - lastTimeline > 5000) {
        lastTimeline = now;
        renderTimeline();
      }
    }
  };
}
