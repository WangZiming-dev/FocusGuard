/**
 * 专注计时（番茄钟）+ 护眼提醒（20-20-20）
 * 只用时间戳算进度，页面切走也不会走偏。
 */
const STORE_KEY = 'focusguard_focus_v2';

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function clampNum(v, a, b, dflt) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(a, Math.min(b, n));
}

export class FocusEngine {
  constructor({ getSettings, onTick, onDone, onBreak } = {}) {
    this.getSettings = getSettings || (() => ({}));
    this.onTick = onTick || (() => {});
    this.onDone = onDone || (() => {});
    this.onBreak = onBreak || (() => {});
    this.timer = null;
    this.active = false;
    this.state = { running: false, paused: false, targetMs: 25 * 60000, elapsedMs: 0, lastStart: 0 };
    this.breakAt = 0;
    this.stats = this._load();
  }

  _load() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      if (raw.day !== todayKey()) return { day: todayKey(), count: 0, minutes: 0 };
      return { day: raw.day, count: Number(raw.count) || 0, minutes: Number(raw.minutes) || 0 };
    } catch {
      return { day: todayKey(), count: 0, minutes: 0 };
    }
  }

  _save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.stats)); } catch { /* 存不了就算了 */ }
  }

  _cfg() {
    const s = this.getSettings() || {};
    return {
      focus: s.focus || {},
      brk: s.breakReminder || {}
    };
  }

  /** 监测开始/停止时调用：护眼提醒只在监测期间计时 */
  setActive(on) {
    this.active = !!on;
    if (this.active) {
      this.breakAt = 0;
      this._ensureTimer();
    } else if (!this.state.running) {
      this._stopTimer();
    }
    this._emit();
  }

  _ensureTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => this._tick(), 1000);
  }

  _stopTimer() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  _accumulate() {
    const s = this.state;
    if (s.running && !s.paused) {
      s.elapsedMs += Date.now() - s.lastStart;
      s.lastStart = Date.now();
    }
  }

  start(minutes) {
    const cfg = this._cfg().focus;
    const m = clampNum(minutes ?? cfg.minutes, 1, 180, 25);
    this.state = { running: true, paused: false, targetMs: m * 60000, elapsedMs: 0, lastStart: Date.now() };
    this._ensureTimer();
    this._emit();
  }

  pause() {
    const s = this.state;
    if (!s.running || s.paused) return;
    this._accumulate();
    s.paused = true;
    this._emit();
  }

  resume() {
    const s = this.state;
    if (!s.running || !s.paused) return;
    s.paused = false;
    s.lastStart = Date.now();
    this._emit();
  }

  toggle(minutes) {
    const s = this.state;
    if (!s.running) this.start(minutes);
    else if (s.paused) this.resume();
    else this.pause();
  }

  /** 未开始时切换预设时长 */
  setTarget(minutes) {
    if (this.state.running) return;
    this.state.targetMs = clampNum(minutes, 1, 180, 25) * 60000;
    this._emit();
  }

  reset() {
    this.state = { running: false, paused: false, targetMs: this.state.targetMs, elapsedMs: 0, lastStart: 0 };
    if (!this.active) this._stopTimer();
    this._emit();
  }

  snapshot() {
    const s = this.state;
    if (s.running && !s.paused) {
      const live = s.elapsedMs + (Date.now() - s.lastStart);
      return this._shape(live);
    }
    return this._shape(s.elapsedMs);
  }

  _shape(elapsed) {
    const s = this.state;
    const remainingMs = Math.max(0, s.targetMs - elapsed);
    const cfg = this._cfg().brk;
    const nextBreakMs = this.active && cfg.enabled && this.breakAt ? Math.max(0, this.breakAt - Date.now()) : 0;
    return {
      running: s.running,
      paused: s.paused,
      elapsedMs: elapsed,
      remainingMs,
      targetMs: s.targetMs,
      targetMinutes: Math.round(s.targetMs / 60000),
      progress: s.targetMs ? Math.min(1, elapsed / s.targetMs) : 0,
      doneToday: this.stats.count,
      minutesToday: this.stats.minutes,
      nextBreakMs,
      breakEnabled: !!(this.active && cfg.enabled)
    };
  }

  _tick() {
    const s = this.state;
    if (s.running && !s.paused) {
      this._accumulate();
      if (s.elapsedMs >= s.targetMs) {
        const minutes = Math.round(s.targetMs / 60000);
        this.stats = { day: todayKey(), count: this.stats.count + 1, minutes: this.stats.minutes + minutes };
        this._save();
        this.state = { running: false, paused: false, targetMs: s.targetMs, elapsedMs: 0, lastStart: 0 };
        if (!this.active) this._stopTimer();
        this._emit();
        this.onDone({ minutes, doneToday: this.stats.count });
      }
    }
    this._breakCheck();
    this._emit();
  }

  _breakCheck() {
    const cfg = this._cfg().brk;
    if (!this.active || !cfg.enabled) { this.breakAt = 0; return; }
    const every = clampNum(cfg.everyMinutes, 1, 180, 20) * 60000;
    if (!this.breakAt) { this.breakAt = Date.now() + every; return; }
    if (Date.now() >= this.breakAt) {
      this.breakAt = Date.now() + every;
      this.onBreak({ seconds: clampNum(cfg.lookSeconds, 5, 120, 20) });
    }
  }

  _emit() { this.onTick(this.snapshot()); }
}
