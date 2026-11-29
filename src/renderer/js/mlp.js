/**
 * 纯 JavaScript 小型神经网络（2 层全连接 + Softmax + Adam）
 * 训练、评估、推理全部在渲染进程本地完成，不依赖任何在线服务。
 */
import { CLASS_LIST } from './constants.js';

export const INPUT_SIZE = 14;

const EPS = 1e-8;

export function softmax(logits) {
  const max = Math.max(...logits);
  const ex = logits.map((v) => Math.exp(v - max));
  const sum = ex.reduce((a, b) => a + b, 0) || EPS;
  return ex.map((v) => v / sum);
}

export class TinyMLP {
  constructor(inputSize = INPUT_SIZE, hiddenSize = 24, outputSize = CLASS_LIST.length) {
    this.inputSize = inputSize;
    this.hiddenSize = hiddenSize;
    this.outputSize = outputSize;
    this.norm = { mean: new Array(inputSize).fill(0), std: new Array(inputSize).fill(1) };

    const rand = (n, scale) => Float64Array.from({ length: n }, () => (Math.random() * 2 - 1) * scale);
    this.W1 = rand(hiddenSize * inputSize, Math.sqrt(2 / inputSize));
    this.b1 = new Float64Array(hiddenSize);
    this.W2 = rand(outputSize * hiddenSize, Math.sqrt(2 / hiddenSize));
    this.b2 = new Float64Array(outputSize);
    this._initAdam();
  }

  _initAdam() {
    const z = (n) => new Float64Array(n);
    this.m = { W1: z(this.W1.length), b1: z(this.b1.length), W2: z(this.W2.length), b2: z(this.b2.length) };
    this.v = { W1: z(this.W1.length), b1: z(this.b1.length), W2: z(this.W2.length), b2: z(this.b2.length) };
    this.t = 0;
  }

  setNorm(norm) {
    this.norm = {
      mean: Array.from(norm.mean || this.norm.mean),
      std: Array.from(norm.std || this.norm.std).map((s) => Math.max(Math.abs(s), 1e-4))
    };
  }

  _normalize(x) {
    const out = new Float64Array(this.inputSize);
    for (let i = 0; i < this.inputSize; i++) {
      out[i] = (x[i] - this.norm.mean[i]) / this.norm.std[i];
    }
    return out;
  }

  forward(rawX) {
    const x = this._normalize(rawX);
    const h = new Float64Array(this.hiddenSize);
    for (let j = 0; j < this.hiddenSize; j++) {
      let s = this.b1[j];
      const base = j * this.inputSize;
      for (let i = 0; i < this.inputSize; i++) s += this.W1[base + i] * x[i];
      h[j] = s > 0 ? s : 0; // ReLU
    }
    const logits = new Float64Array(this.outputSize);
    for (let k = 0; k < this.outputSize; k++) {
      let s = this.b2[k];
      const base = k * this.hiddenSize;
      for (let j = 0; j < this.hiddenSize; j++) s += this.W2[base + j] * h[j];
      logits[k] = s;
    }
    return { logits: Array.from(logits), probs: softmax(Array.from(logits)), hidden: h, x };
  }

  predict(vector) {
    const { probs } = this.forward(vector);
    let best = 0;
    for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
    return { label: CLASS_LIST[best], labelIndex: best, confidence: probs[best], probs };
  }

  _adamStep(key, arr, grad, lr, b1 = 0.9, b2 = 0.999) {
    for (let i = 0; i < arr.length; i++) {
      this.m[key][i] = b1 * this.m[key][i] + (1 - b1) * grad[i];
      this.v[key][i] = b2 * this.v[key][i] + (1 - b2) * grad[i] * grad[i];
      const mh = this.m[key][i] / (1 - Math.pow(b1, this.t));
      const vh = this.v[key][i] / (1 - Math.pow(b2, this.t));
      arr[i] -= lr * mh / (Math.sqrt(vh) + EPS);
    }
  }

  /** samples: [{vector:number[], labelIndex:number}] */
  async train(samples, opts = {}) {
    const { epochs = 120, lr = 0.02, batchSize = 16, onProgress } = opts;
    if (samples.length < 4) throw new Error('样本太少，至少需要 4 条（建议每个类别 10 条以上）');

    // 归一化统计
    this.norm = {
      mean: new Array(this.inputSize).fill(0),
      std: new Array(this.inputSize).fill(1)
    };
    for (let i = 0; i < this.inputSize; i++) {
      let sum = 0;
      for (const s of samples) sum += s.vector[i];
      this.norm.mean[i] = sum / samples.length;
    }
    for (let i = 0; i < this.inputSize; i++) {
      let sum = 0;
      for (const s of samples) sum += Math.pow(s.vector[i] - this.norm.mean[i], 2);
      this.norm.std[i] = Math.max(Math.sqrt(sum / samples.length), 1e-3);
    }
    this._initAdam();

    const history = [];
    for (let epoch = 1; epoch <= epochs; epoch++) {
      const order = samples.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      let epochLoss = 0;

      for (let start = 0; start < order.length; start += batchSize) {
        const batch = order.slice(start, start + batchSize);
        const gW1 = new Float64Array(this.W1.length);
        const gb1 = new Float64Array(this.b1.length);
        const gW2 = new Float64Array(this.W2.length);
        const gb2 = new Float64Array(this.b2.length);

        for (const idx of batch) {
          const sample = samples[idx];
          const { probs, hidden, x } = this.forward(sample.vector);
          const target = sample.labelIndex;
          epochLoss += -Math.log(Math.max(probs[target], EPS));

          const dLogits = new Float64Array(this.outputSize);
          for (let k = 0; k < this.outputSize; k++) dLogits[k] = probs[k] - (k === target ? 1 : 0);

          for (let k = 0; k < this.outputSize; k++) {
            gb2[k] += dLogits[k];
            const base = k * this.hiddenSize;
            for (let j = 0; j < this.hiddenSize; j++) gW2[base + j] += dLogits[k] * hidden[j];
          }
          for (let j = 0; j < this.hiddenSize; j++) {
            let dh = 0;
            for (let k = 0; k < this.outputSize; k++) dh += this.W2[k * this.hiddenSize + j] * dLogits[k];
            if (hidden[j] <= 0) continue; // ReLU 导数
            gb1[j] += dh;
            const base = j * this.inputSize;
            for (let i = 0; i < this.inputSize; i++) gW1[base + i] += dh * x[i];
          }
        }

        const n = batch.length;
        for (let i = 0; i < gW1.length; i++) gW1[i] /= n;
        for (let i = 0; i < gb1.length; i++) gb1[i] /= n;
        for (let i = 0; i < gW2.length; i++) gW2[i] /= n;
        for (let i = 0; i < gb2.length; i++) gb2[i] /= n;

        this.t++;
        this._adamStep('W1', this.W1, gW1, lr);
        this._adamStep('b1', this.b1, gb1, lr);
        this._adamStep('W2', this.W2, gW2, lr);
        this._adamStep('b2', this.b2, gb2, lr);
      }

      history.push(epochLoss / samples.length);
      if (onProgress && (epoch % 5 === 0 || epoch === epochs)) onProgress(epoch, epochs, history[history.length - 1]);
      if (epoch % 5 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return history;
  }

  evaluate(samples) {
    const confusion = CLASS_LIST.map(() => CLASS_LIST.map(() => 0));
    const correct = CLASS_LIST.map(() => 0);
    const total = CLASS_LIST.map(() => 0);
    let hit = 0;

    for (const s of samples) {
      const pred = this.predict(s.vector).labelIndex;
      const truth = s.labelIndex;
      confusion[truth][pred]++;
      total[truth]++;
      if (pred === truth) { hit++; correct[truth]++; }
    }
    return {
      accuracy: samples.length ? hit / samples.length : 0,
      perClass: CLASS_LIST.map((c, i) => ({ label: c, accuracy: total[i] ? correct[i] / total[i] : 0, count: total[i] })),
      confusion
    };
  }

  toJSON() {
    const r = (arr) => Array.from(arr, (v) => Math.round(v * 1e5) / 1e5);
    return {
      format: 'focusguard-mlp-1',
      inputSize: this.inputSize,
      hiddenSize: this.hiddenSize,
      outputSize: this.outputSize,
      norm: { mean: r(this.norm.mean), std: r(this.norm.std) },
      W1: r(this.W1), b1: r(this.b1), W2: r(this.W2), b2: r(this.b2)
    };
  }

  static fromJSON(obj) {
    if (!obj || obj.format !== 'focusguard-mlp-1') throw new Error('模型格式不兼容');
    const m = new TinyMLP(obj.inputSize, obj.hiddenSize, obj.outputSize);
    m.W1 = Float64Array.from(obj.W1);
    m.b1 = Float64Array.from(obj.b1);
    m.W2 = Float64Array.from(obj.W2);
    m.b2 = Float64Array.from(obj.b2);
    m.setNorm(obj.norm);
    m._initAdam();
    return m;
  }
}
