/**
 * 本地检测引擎：MediaPipe Landmarker 抽取特征 → 规则引擎 / 本地 MLP 判定状态
 * 视频帧只在内存里处理，不上传、不落盘（除非用户主动点采集/抓拍）。
 */
import { FaceLandmarker, PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { api } from './api.js';
import { sleep, clamp } from './utils.js';
import { INPUT_SIZE, TinyMLP } from './mlp.js';

const P = (x) => Math.PI / 180;
const D = (r) => r / P(1);

const DEFAULT_BASELINE = {
  cx: 0.5, cy: 0.45, w: 0.25, h: 0.32, area: 0.08,
  roll: 0, pitch: 0.34, yaw: 0, shRoll: 0, shWidth: 0.32, headShoulder: 0.22, eyeOpen: 0.28
};

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function avg(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

/** 把特征对象转成 14 维向量（与训练时完全一致） */
export function toVector(f, b = DEFAULT_BASELINE) {
  if (!f || !f.facePresent) {
    return [0, 0, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  const base = { ...DEFAULT_BASELINE, ...(b || {}) };
  return [
    1,
    (f.cx - base.cx) / 0.3,
    (f.cy - base.cy) / 0.3,
    (f.area / Math.max(base.area, 1e-4) - 1) / 0.4,
    (f.roll - base.roll) / 0.26,
    (f.pitch - base.pitch) / 0.25,
    (f.yaw - base.yaw) / 0.25,
    (f.shRoll - base.shRoll) / 0.26,
    (f.shWidth / Math.max(base.shWidth, 1e-4) - 1) / 0.4,
    (f.headShoulder / Math.max(base.headShoulder, 1e-4) - 1) / 0.3,
    (f.eyeOpen - base.eyeOpen) / 0.3,
    f.w / Math.max(base.w, 1e-4) - 1,
    f.h / Math.max(base.h, 1e-4) - 1,
    f.cy
  ];
}

export class PostureDetector {
  constructor({ video, canvas, settings, onFrame, onStatus }) {
    this.video = video;
    this.canvas = canvas;
    this.settings = settings;
    this.onFrame = onFrame || (() => {});
    this.onStatus = onStatus || (() => {});
    this.running = false;
    this.face = null;
    this.pose = null;
    this.stream = null;
    this.baseline = settings.detection?.baseline || null;
    this.model = null;
    this.modelId = 'rule';
    this.lastFeatures = null;
    this.lastVector = new Array(INPUT_SIZE).fill(0);
    this.lastState = 'normal';
    this.lastConfidence = 0;
    this.counters = {};
    this.pending = { state: 'normal', frames: 0 };
    this.fps = 0;
    this._lastTs = 0;
    this._calibration = null;
  }

  async init() {
    this.onStatus('正在加载本地模型…');
    const wasm = 'focusguard://local/assets/wasm';
    let fileset;
    try {
      fileset = await FilesetResolver.forVisionTasks(wasm);
    } catch (err) {
      throw new Error('WASM 资源不可用，请在项目目录运行 npm run setup-assets。' + err.message);
    }
    const common = { baseOptions: { delegate: 'GPU' }, runningMode: 'VIDEO' };
    try {
      this.face = await FaceLandmarker.createFromOptions(fileset, {
        ...common,
        baseOptions: { modelAssetPath: 'focusguard://local/assets/models/face_landmarker.task', delegate: 'GPU' },
        numFaces: 1
      });
      this.pose = await PoseLandmarker.createFromOptions(fileset, {
        ...common,
        baseOptions: { modelAssetPath: 'focusguard://local/assets/models/pose_landmarker_lite.task', delegate: 'GPU' },
        numPoses: 1
      });
    } catch {
      // 没有 GPU 时退回 CPU
      this.face = await FaceLandmarker.createFromOptions(fileset, {
        ...common,
        baseOptions: { modelAssetPath: 'focusguard://local/assets/models/face_landmarker.task', delegate: 'CPU' },
        numFaces: 1
      });
      this.pose = await PoseLandmarker.createFromOptions(fileset, {
        ...common,
        baseOptions: { modelAssetPath: 'focusguard://local/assets/models/pose_landmarker_lite.task', delegate: 'CPU' },
        numPoses: 1
      });
    }
    this.onStatus('本地模型已就绪');
    await this.refreshCameras();
    await this.loadActiveModel();
  }

  async refreshCameras() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'videoinput');
    } catch { return []; }
  }

  async loadActiveModel() {
    const id = this.settings.model?.active || 'rule';
    if (id === 'rule') {
      this.model = null;
      this.modelId = 'rule';
      return;
    }
    const data = await api.modelGet(id);
    if (!data) throw new Error('所选模型不存在，已切回规则引擎');
    this.model = TinyMLP.fromJSON(data.net);
    this.modelId = id;
  }

  updateSettings(s) {
    this.settings = s;
  }

  async start() {
    if (this.running) return;
    if (!this.face || !this.pose) await this.init();
    const cam = this.settings.camera || {};
    const constraints = {
      audio: false,
      video: {
        ...(cam.deviceId ? { deviceId: { exact: cam.deviceId } } : {}),
        width: { ideal: Number(cam.width) || 640 },
        height: { ideal: Number(cam.height) || 480 },
        frameRate: { ideal: Number(cam.fps) || 15 }
      }
    };
    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.video.srcObject = this.stream;
    await this.video.play();
    this.running = true;
    this.counters = {};
    this.pending = { state: 'normal', frames: 0 };
    this._loop();
  }

  stop() {
    this.running = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.lastFeatures = null;
    this.lastState = 'normal';
    this.lastConfidence = 0;
    this.onStatus('已停止');
  }

  /** 采集基准坐姿：连续 15 帧取平均 */
  async calibrate(onProgress) {
    if (!this.running) throw new Error('请先开始监测');
    return new Promise((resolve, reject) => {
      this._calibration = {
        samples: [],
        resolve: (b) => { this.baseline = b; api.setBaseline(b); resolve(b); },
        reject,
        onProgress
      };
    });
  }

  /** 抓拍当前帧（仅用于用户主动采集） */
  captureFrame(w = 320, h = 240) {
    if (!this.stream || this.video.readyState < 2) return '';
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(this.video, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.72);
  }

  _extract(faceRes, poseRes) {
    const fl = faceRes?.faceLandmarks?.[0];
    if (!fl || fl.length < 400) return null;
    const pts = fl;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const w = maxX - minX, h = maxY - minY;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;

    const le = pts[33], re = pts[263];
    const eyeMid = avg(le, re);
    const roll = Math.atan2(re.y - le.y, re.x - le.x);
    const nose = pts[4] || pts[1];
    const pitch = (nose.y - eyeMid.y) / Math.max(h, 1e-4);
    const yaw = (nose.x - cx) / Math.max(w, 1e-4);
    const earL = dist(pts[159], pts[145]) / Math.max(dist(pts[33], pts[133]), 1e-4);
    const earR = dist(pts[386], pts[374]) / Math.max(dist(pts[362], pts[263]), 1e-4);
    const eyeOpen = (earL + earR) / 2;

    const pl = poseRes?.landmarks?.[0];
    let shRoll = 0, shWidth = 0.32, headShoulder = 0.22;
    if (pl && pl.length > 24) {
      const ls = pl[11], rs = pl[12];
      shRoll = Math.atan2(rs.y - ls.y, rs.x - ls.x);
      shWidth = dist(ls, rs);
      headShoulder = dist(eyeMid, avg(ls, rs));
    }
    return { facePresent: true, cx, cy, w, h, area: w * h, roll, pitch, yaw, eyeOpen, shRoll, shWidth, headShoulder };
  }

  _ruleEvaluate(f, b, th) {
    if (!f || !f.facePresent) return null;
    const base = { ...DEFAULT_BASELINE, ...(b || {}) };
    const hunchPct = Math.max(0, (1 - f.headShoulder / Math.max(base.headShoulder, 1e-4)) * 100);
    const leanPct = Math.max(0, (f.area / Math.max(base.area, 1e-4) - 1) * 100);
    const tiltDeg = Math.abs(D(f.roll - base.roll));
    const offPct = Math.max(Math.abs(f.cx - base.cx), Math.abs(f.cy - base.cy)) * 100;
    const lookScore = Math.max(0, (f.pitch - base.pitch) * 200);
    const yawScore = Math.max(0, Math.abs(f.yaw - base.yaw) * 200);
    const scores = {
      hunchback: hunchPct / Math.max(th.hunchback, 1),
      lean: leanPct / Math.max(th.lean, 1),
      tilt: tiltDeg / Math.max(th.tilt, 1),
      offscreen: offPct / Math.max(th.offscreen, 1),
      lookdown: lookScore / Math.max(th.lookdown, 1),
      distracted: yawScore / Math.max(th.distracted, 1)
    };
    let best = null;
    for (const [k, v] of Object.entries(scores)) {
      if (!this.baseline && ['hunchback', 'lean', 'offscreen', 'lookdown', 'distracted'].includes(k)) continue;
      if (v > 1 && (!best || v > best.score)) best = { state: k, score: v };
    }
    if (!best) return null;
    return { state: best.state, confidence: clamp(0.55 + (best.score - 1) * 0.3, 0.55, 0.99) };
  }

  _evaluate(f, vector) {
    const th = this.settings.detection.thresholds;
    const fps = Math.max(1, this.settings.camera.fps || 15);
    const inc = (key) => (this.counters[key] = (this.counters[key] || 0) + 1);
    const reset = (...keys) => keys.forEach((k) => { this.counters[k] = 0; });

    if (!f || !f.facePresent) {
      inc('away');
      const need = Math.max(2, Math.round(th.awaySeconds * fps));
      if (this.counters.away >= need) return { state: 'away', confidence: clamp(0.7 + this.counters.away / (need * 3), 0.7, 0.99) };
      return null;
    }
    reset('away');

    let result = null;
    if (this.model && this.modelId !== 'rule') {
      const p = this.model.predict(vector);
      if (p.label !== 'normal' && p.confidence >= 0.5) result = { state: p.label, confidence: p.confidence };
      if (p.label === 'distracted' || p.label === 'lookdown') {
        inc('longLook');
        const need = Math.max(3, Math.round(th.distractedSeconds * fps));
        if (this.counters.longLook < need) result = null;
      } else reset('longLook');
    } else {
      result = this._ruleEvaluate(f, this.baseline, th);
      const yawHigh = Math.abs(f.yaw - (this.baseline?.yaw ?? DEFAULT_BASELINE.yaw)) * 200 > th.distracted;
      const pitchHigh = (f.pitch - (this.baseline?.pitch ?? DEFAULT_BASELINE.pitch)) * 200 > th.lookdown;
      if (yawHigh || pitchHigh) {
        inc('longLook');
        const need = Math.max(3, Math.round(th.distractedSeconds * fps));
        if (this.counters.longLook >= need) {
          result = { state: yawHigh ? 'distracted' : 'lookdown', confidence: 0.72 };
        }
      } else reset('longLook');
    }

    // 稳定帧过滤
    const candidate = result ? result.state : 'normal';
    if (candidate === this.pending.state) this.pending.frames++;
    else this.pending = { state: candidate, frames: 1 };
    const need = Math.max(1, this.settings.detection.minFrames || 5);
    if (this.pending.frames >= need) {
      const finalState = candidate;
      const conf = result ? result.confidence : 0.98;
      this.lastState = finalState;
      this.lastConfidence = conf;
      return { state: finalState, confidence: conf };
    }
    return { state: this.lastState, confidence: this.lastConfidence };
  }

  _drawOverlay(faceRes, poseRes) {
    const c = this.canvas;
    if (!c) return;
    const ctx = c.getContext('2d');
    const vw = this.video.videoWidth || 640, vh = this.video.videoHeight || 480;
    if (c.width !== vw || c.height !== vh) { c.width = vw; c.height = vh; }
    ctx.clearRect(0, 0, vw, vh);
    if (!this.settings.camera.showLandmarks) return;
    const fl = faceRes?.faceLandmarks?.[0];
    if (fl) {
      ctx.strokeStyle = '#38bdf8'; ctx.fillStyle = '#0ea5e9'; ctx.lineWidth = Math.max(1, vw / 500);
      ctx.beginPath();
      ctx.moveTo(fl[33].x * vw, fl[33].y * vh);
      ctx.lineTo(fl[263].x * vw, fl[263].y * vh);
      ctx.stroke();
      [33, 263, 4, 159, 145, 386, 374].forEach((i) => {
        ctx.beginPath(); ctx.arc(fl[i].x * vw, fl[i].y * vh, Math.max(2, vw / 260), 0, Math.PI * 2); ctx.fill();
      });
    }
    const pl = poseRes?.landmarks?.[0];
    if (pl && pl.length > 12) {
      ctx.strokeStyle = '#a3e635'; ctx.lineWidth = Math.max(2, vw / 260);
      ctx.beginPath();
      ctx.moveTo(pl[11].x * vw, pl[11].y * vh);
      ctx.lineTo(pl[12].x * vw, pl[12].y * vh);
      ctx.stroke();
    }
  }

  async _loop() {
    // MediaPipe VIDEO 模式要求时间戳严格递增。landmarker 实例在 stop/start 之间复用，
    // 所以时间戳必须存在实例上持续累加，不能是每次 _loop 都从 0 开始的局部变量，
    // 否则重启监测后会收到 "Packet timestamp mismatch ... received 1000"。
    while (this.running) {
      const t0 = performance.now();
      if (this.video.readyState >= 2 && this.face && this.pose) {
        this._lastTs += 1;
        try {
          const faceRes = this.face.detectForVideo(this.video, this._lastTs);
          const poseRes = this.pose.detectForVideo(this.video, this._lastTs);
          const f = this._extract(faceRes, poseRes);
          this.lastFeatures = f;
          this.lastVector = toVector(f, this.baseline);

          if (this._calibration) {
            if (f) {
              this._calibration.samples.push({ ...f });
              const p = this._calibration.samples.length / 15;
              this._calibration.onProgress?.(Math.min(p, 1));
              if (this._calibration.samples.length >= 15) {
                const s = this._calibration.samples;
                const mean = {};
                Object.keys(s[0]).forEach((k) => { mean[k] = s.reduce((a, x) => a + x[k], 0) / s.length; });
                const cb = this._calibration;
                this._calibration = null;
                cb.resolve(mean);
              }
            }
          } else {
            const judged = this._evaluate(f, this.lastVector);
            if (judged) this.lastState = judged.state;
            this._drawOverlay(faceRes, poseRes);
            this.onFrame({
              features: f, vector: this.lastVector,
              state: this.lastState, confidence: this.lastConfidence,
              faceRes, poseRes
            });
          }
        } catch (err) {
          this.onStatus('检测异常：' + err.message);
        }
      }
      const inst = 1000 / Math.max(5, this.settings.camera.fps || 15);
      const elapsed = performance.now() - t0;
      this.fps = this.fps ? this.fps * 0.85 + (1000 / Math.max(elapsed, 1)) * 0.15 : 1000 / Math.max(elapsed, 1);
      await sleep(Math.max(4, inst - elapsed));
    }
  }

  destroy() {
    this.stop();
    try { this.face?.close(); } catch {}
    try { this.pose?.close(); } catch {}
  }
}
