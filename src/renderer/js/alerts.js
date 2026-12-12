/** 提醒管理：去重、冷却、限频、声音、弹窗、系统通知、记录落盘 */
import { api } from './api.js';
import { STATES } from './constants.js';
import { clamp } from './utils.js';

let audioCtx = null;
export function playSound(type = 'chime') {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    const notes = type === 'beep' ? [[880, 0, 0.12]] : type === 'soft' ? [[523, 0, 0.18], [659, 0.2, 0.22]] : [[784, 0, 0.14], [988, 0.16, 0.18], [784, 0.34, 0.14]];
    for (const [freq, delay, dur] of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.16, now + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    }
  } catch { /* 音频不可用时静默 */ }
}

export class AlertManager {
  constructor({ settings, onUi }) {
    this.settings = settings;
    this.onUi = onUi || (() => {});
    this.current = null;
    this.lastAt = {};
    this.timestamps = [];
    this.snoozeUntil = 0;
    this.enabled = true;
  }

  updateSettings(s) { this.settings = s; }

  snooze(minutes) {
    this.snoozeUntil = Date.now() + minutes * 60000;
    this.onUi({ type: 'ok', message: `已稍后提醒 ${minutes} 分钟` });
  }

  /** 非姿态类的系统提醒（专注完成、护眼休息） */
  notifyCustom({ title, message, color = '#0E7C5A', seconds = 8 }) {
    const cfg = this.settings.alerts || {};
    if (cfg.sound) playSound(cfg.soundType);
    if (cfg.popup) api.popup('normal', message, { title, color, seconds }).catch(() => {});
    if (cfg.notification) api.notification('normal', message, { title }).catch(() => {});
    this.onUi({ message: `${title} · ${message}`, type: 'ok' });
  }

  async handle(state, confidence = 0.7, snapshotDataUrl = '') {
    if (state === 'normal') {
      await this._closeCurrent();
      return;
    }
    if (this.current && this.current.state === state) return;
    await this._closeCurrent();

    const now = Date.now();
    const cfg = this.settings.alerts;
    const cooldown = (cfg.cooldownSeconds || 0) * 1000;
    if (now < this.snoozeUntil) return;
    if (this.lastAt[state] && now - this.lastAt[state] < cooldown) return;
    this.timestamps = this.timestamps.filter((t) => now - t < 3600000);
    if (this.timestamps.length >= (cfg.maxPerHour || 20)) return;

    this.lastAt[state] = now;
    this.timestamps.push(now);

    let snapshotRel = '';
    if (snapshotDataUrl) {
      try { snapshotRel = await api.saveSnapshot(snapshotDataUrl); } catch {}
    }
    const info = STATES[state] || STATES.distracted;
    const severity = confidence >= 0.85 ? '高' : confidence >= 0.68 ? '中' : '低';
    const record = {
      id: `rec_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      startedAt: now,
      state,
      label: info.label,
      severity,
      confidence: Math.round(clamp(confidence, 0, 1) * 100) / 100,
      duration: 0,
      endedAt: null,
      snapshot: snapshotRel,
      note: ''
    };
    try { await api.recordAdd(record); } catch {}
    this.current = record;

    const message = info.advice;
    this.onUi({ state, message, type: 'warn' });
    if (cfg.sound) playSound(cfg.soundType);
    if (cfg.popup) api.popup(state, message).catch(() => {});
    if (cfg.notification) api.notification(state, message).catch(() => {});
  }

  async _closeCurrent() {
    if (!this.current) return;
    const r = this.current;
    this.current = null;
    const duration = Math.max(1, Math.round((Date.now() - r.startedAt) / 1000));
    try { await api.recordUpdate(r.id, { endedAt: Date.now(), duration }); } catch {}
  }

  async reset() {
    await this._closeCurrent();
    this.lastAt = {};
    this.timestamps = [];
  }
}
