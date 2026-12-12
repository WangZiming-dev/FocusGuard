/** 零依赖 Canvas 图表：颜色取自主题变量，浅色/深色自动适配 */
function tokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, f) => (cs.getPropertyValue(n) || '').trim() || f;
  return {
    ink: v('--ink', '#16181D'),
    ink2: v('--ink-2', '#4E545E'),
    ink3: v('--ink-3', '#8A9099'),
    line: v('--line', 'rgba(22,24,29,.09)'),
    panel: v('--panel', '#ffffff')
  };
}

function setup(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 500;
  const h = canvas.clientHeight || parseInt(canvas.getAttribute('height')) || 220;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '11px -apple-system, "PingFang SC", sans-serif';
  return { ctx, w, h };
}

function grid(ctx, pad, w, h, labels, t) {
  ctx.strokeStyle = t.line;
  ctx.fillStyle = t.ink3;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(pad.t + (h - pad.t - pad.b) * (i / 4)) + 0.5;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(labels[i], pad.l - 8, y + 3);
  }
}

export function barChart(canvas, { labels, values, colors }) {
  const { ctx, w, h } = setup(canvas);
  const t = tokens();
  const pad = { l: 30, r: 10, t: 12, b: 24 };
  const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
  const max = Math.max(1, ...values);
  grid(ctx, pad, w, h, [4, 3, 2, 1, 0].map((i) => String(Math.round(max * (1 - i / 4)))), t);

  const n = Math.max(1, values.length);
  const bw = Math.min(30, (cw / n) * 0.56);
  values.forEach((v, i) => {
    const x = pad.l + cw * ((i + 0.5) / n);
    const bh = Math.max(v > 0 ? 3 : 0, (v / max) * ch);
    ctx.fillStyle = colors?.[i] || t.ink;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, pad.t + ch - bh, bw, bh, 3);
    ctx.fill();
    ctx.fillStyle = t.ink3;
    ctx.textAlign = 'center';
    ctx.fillText(labels[i], x, h - 8);
  });
}

export function lineChart(canvas, { labels, values }) {
  const { ctx, w, h } = setup(canvas);
  const t = tokens();
  const pad = { l: 38, r: 14, t: 14, b: 24 };
  const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
  grid(ctx, pad, w, h, ['100%', '75%', '50%', '25%', '0%'], t);
  if (!values.length) return;

  const pts = values.map((v, i) => ({
    x: pad.l + cw * (values.length === 1 ? 0.5 : i / (values.length - 1)),
    y: pad.t + ch * (1 - Math.max(0, Math.min(100, v)) / 100)
  }));

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pad.t + ch);
  pts.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineTo(pts[pts.length - 1].x, pad.t + ch);
  ctx.closePath();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = t.ink;
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.strokeStyle = t.ink;
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.stroke();

  pts.forEach((p, i) => {
    ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = t.panel; ctx.fill();
    ctx.strokeStyle = t.ink; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = t.ink3; ctx.textAlign = 'center';
    ctx.fillText(labels[i], p.x, h - 8);
  });
}

export function doughnutChart(canvas, { labels, values, colors }) {
  const { ctx, w, h } = setup(canvas);
  const t = tokens();
  const cx = Math.min(w * 0.3, h * 0.5), cy = h / 2;
  const r = Math.min(h * 0.36, w * 0.24);
  const total = values.reduce((a, b) => a + b, 0);
  if (!total) {
    ctx.fillStyle = t.ink3;
    ctx.textAlign = 'center';
    ctx.font = '12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('今天还没有提醒', w / 2, cy + 4);
    return;
  }
  let start = -Math.PI / 2;
  values.forEach((v, i) => {
    if (!v) return;
    const angle = (v / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, start + angle);
    ctx.arc(cx, cy, r * 0.66, start + angle, start, true);
    ctx.closePath();
    ctx.fillStyle = colors[i] || t.ink3;
    ctx.fill();
    start += angle;
  });

  ctx.fillStyle = t.ink;
  ctx.textAlign = 'center';
  ctx.font = '600 20px -apple-system, sans-serif';
  ctx.fillText(String(total), cx, cy + 3);
  ctx.fillStyle = t.ink3;
  ctx.font = '10.5px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText('次提醒', cx, cy + 19);

  const lx = cx + r + 26;
  let ly = cy - Math.min(labels.length, 8) * 9 + 4;
  labels.forEach((label, i) => {
    if (ly > h - 4) return;
    if (!values[i]) { ly += 18; return; }
    ctx.fillStyle = colors[i] || t.ink3;
    ctx.beginPath(); ctx.roundRect(lx, ly - 7, 8, 8, 2); ctx.fill();
    ctx.fillStyle = t.ink2;
    ctx.textAlign = 'left';
    ctx.fillText(label, lx + 14, ly + 2);
    ctx.fillStyle = t.ink3;
    ctx.textAlign = 'right';
    ctx.fillText(String(values[i]), w - 6, ly + 2);
    ly += 18;
  });
}
