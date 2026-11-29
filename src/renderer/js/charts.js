/** 零依赖 Canvas 图表（浅色主题） */
function setup(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 500;
  const h = canvas.clientHeight || parseInt(canvas.getAttribute('height')) || 220;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '11px -apple-system, "PingFang SC", sans-serif';
  return { ctx, w, h };
}

export function barChart(canvas, { labels, values, colors }) {
  const { ctx, w, h } = setup(canvas);
  const pad = { l: 30, r: 12, t: 12, b: 26 };
  const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
  const max = Math.max(1, ...values);
  ctx.strokeStyle = '#eef2f7'; ctx.fillStyle = '#94a3b8'; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + ch * (i / 4);
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(String(Math.round(max * (1 - i / 4))), pad.l - 6, y + 3);
  }
  const n = Math.max(1, values.length);
  const bw = Math.min(38, cw / n * 0.62);
  values.forEach((v, i) => {
    const x = pad.l + cw * ((i + 0.5) / n);
    const bh = Math.max(v > 0 ? 2 : 0, (v / max) * ch);
    ctx.fillStyle = colors?.[i] || '#3b82f6';
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, pad.t + ch - bh, bw, bh, 4);
    ctx.fill();
    ctx.fillStyle = '#94a3b8'; ctx.textAlign = 'center';
    ctx.fillText(labels[i], x, h - 8);
  });
}

export function lineChart(canvas, { labels, values }) {
  const { ctx, w, h } = setup(canvas);
  const pad = { l: 36, r: 16, t: 14, b: 26 };
  const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
  ctx.strokeStyle = '#eef2f7'; ctx.fillStyle = '#94a3b8';
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + ch * (i / 4);
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(`${100 - i * 25}%`, pad.l - 6, y + 3);
  }
  if (!values.length) return;
  const pts = values.map((v, i) => ({ x: pad.l + cw * (values.length === 1 ? 0.5 : i / (values.length - 1)), y: pad.t + ch * (1 - Math.max(0, Math.min(100, v)) / 100) }));
  const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + ch);
  grad.addColorStop(0, 'rgba(37,99,235,.22)'); grad.addColorStop(1, 'rgba(37,99,235,0)');
  ctx.beginPath(); ctx.moveTo(pts[0].x, pad.t + ch);
  pts.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineTo(pts[pts.length - 1].x, pad.t + ch); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.4; ctx.stroke();
  pts.forEach((p, i) => {
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#64748b'; ctx.textAlign = 'center'; ctx.fillText(labels[i], p.x, h - 8);
  });
}

export function doughnutChart(canvas, { labels, values, colors }) {
  const { ctx, w, h } = setup(canvas);
  const cx = w * 0.34, cy = h / 2;
  const r = Math.min(h * 0.38, w * 0.25);
  const total = values.reduce((a, b) => a + b, 0);
  if (!total) {
    ctx.fillStyle = '#cbd5e1'; ctx.textAlign = 'center';
    ctx.font = '13px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('暂无数据', w / 2, cy); return;
  }
  let start = -Math.PI / 2;
  values.forEach((v, i) => {
    if (!v) return;
    const angle = (v / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, start + angle);
    ctx.arc(cx, cy, r * 0.58, start + angle, start, true);
    ctx.closePath();
    ctx.fillStyle = colors[i] || '#94a3b8'; ctx.fill();
    start += angle;
  });
  ctx.fillStyle = '#1e293b'; ctx.textAlign = 'center';
  ctx.font = 'bold 20px -apple-system, sans-serif'; ctx.fillText(String(total), cx, cy + 3);
  ctx.font = '11px -apple-system, "PingFang SC", sans-serif'; ctx.fillStyle = '#94a3b8'; ctx.fillText('次提醒', cx, cy + 19);

  const lx = w * 0.68;
  let ly = cy - Math.min(labels.length, 8) * 9 + 6;
  labels.forEach((label, i) => {
    if (ly > h - 6) return;
    ctx.fillStyle = colors[i] || '#94a3b8';
    ctx.beginPath(); ctx.roundRect(lx, ly - 7, 9, 9, 2); ctx.fill();
    ctx.fillStyle = '#475569'; ctx.textAlign = 'left';
    ctx.fillText(`${label}  ${values[i]}`, lx + 14, ly + 2);
    ly += 18;
  });
}
