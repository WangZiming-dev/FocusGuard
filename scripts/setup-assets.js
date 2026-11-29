/**
 * 本地资源准备脚本（npm install 时自动执行一次）
 * 1. 把 @mediapipe/tasks-vision 的 WASM / bundle 复制到项目内
 * 2. 下载人脸 / 姿态 landmark 模型到 assets/models（仅此一次，运行时零联网）
 * 资源缺失时应用会进入"引导模式"，不会崩溃。
 *
 * 用 Node 内置 https 下载，不依赖 curl，Windows 也能跑。
 * 自定义模型镜像：设置环境变量 FOCUSGUARD_MODEL_BASE 指向模型根目录。
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const VENDOR_DIR = path.join(ROOT, 'src', 'renderer', 'vendor');
const WASM_DIR = path.join(ROOT, 'assets', 'wasm');
const MODEL_DIR = path.join(ROOT, 'assets', 'models');
const MP_DIR = path.join(ROOT, 'node_modules', '@mediapipe', 'tasks-vision');
const MODEL_BASE = process.env.FOCUSGUARD_MODEL_BASE || 'https://storage.googleapis.com/mediapipe-models';

function ensure(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyVendor() {
  if (!fs.existsSync(MP_DIR)) {
    console.log('[FocusGuard] 未找到 tasks-vision 依赖，跳过 vendor 复制');
    return false;
  }
  const wasmSrc = path.join(MP_DIR, 'wasm');
  if (!fs.existsSync(wasmSrc)) return false;

  ensure(VENDOR_DIR);
  ensure(WASM_DIR);

  for (const name of fs.readdirSync(wasmSrc)) {
    const src = path.join(wasmSrc, name);
    if (!fs.statSync(src).isFile()) continue;
    if (/^vision_bundle\.(mjs|js)$/.test(name)) {
      fs.copyFileSync(src, path.join(VENDOR_DIR, 'vision_bundle.mjs'));
    } else {
      // wasm 二进制和 loader js 都必须留在 assets/wasm，FilesetResolver 会按名字去找
      fs.copyFileSync(src, path.join(WASM_DIR, name));
    }
  }

  // 0.10.x 的 bundle 在包根目录，不在 wasm/ 里
  const alt = path.join(MP_DIR, 'vision_bundle.mjs');
  if (fs.existsSync(alt)) {
    fs.copyFileSync(alt, path.join(VENDOR_DIR, 'vision_bundle.mjs'));
  }

  // 某些版本 bundle 在 web/ 等子目录
  if (!fs.existsSync(path.join(VENDOR_DIR, 'vision_bundle.mjs'))) {
    const walk = (dir) => {
      for (const name of fs.readdirSync(dir)) {
        const p = path.join(dir, name);
        if (!fs.statSync(p).isDirectory()) continue;
        if (name === 'web' || name === 'wasm') {
          for (const f of fs.readdirSync(p)) {
            if (/^vision_bundle\.(mjs|js)$/.test(f)) {
              fs.copyFileSync(path.join(p, f), path.join(VENDOR_DIR, 'vision_bundle.mjs'));
              return;
            }
          }
        }
        walk(p);
      }
    };
    try { walk(MP_DIR); } catch (_) { /* 忽略扫描失败 */ }
  }
  return fs.existsSync(path.join(VENDOR_DIR, 'vision_bundle.mjs'));
}

const MODELS = [
  { file: 'face_landmarker.task', path: '/face_landmarker/face_landmarker/float16/1/face_landmarker.task' },
  { file: 'pose_landmarker_lite.task', path: '/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task' }
];

function downloadTo(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, { headers: { 'User-Agent': 'FocusGuard-setup/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirects <= 0) return reject(new Error('重定向次数过多'));
        const next = new URL(res.headers.location, url).href;
        return resolve(downloadTo(next, dest, redirects - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error('HTTP ' + res.statusCode));
      }
      const tmp = dest + '.part';
      const file = fs.createWriteStream(tmp);
      res.pipe(file);
      file.on('finish', () => {
        file.close(() => {
          try {
            fs.renameSync(tmp, dest);
            resolve();
          } catch (e) { reject(e); }
        });
      });
      file.on('error', (e) => {
        try { fs.unlinkSync(tmp); } catch (_) { /* 忽略 */ }
        reject(e);
      });
    });
    req.on('error', reject);
    req.setTimeout(180000, () => req.destroy(new Error('下载超时')));
  });
}

async function downloadModels() {
  ensure(MODEL_DIR);
  for (const m of MODELS) {
    const dest = path.join(MODEL_DIR, m.file);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 100000) {
      console.log(`[FocusGuard] 已有模型 ${m.file}`);
      continue;
    }
    console.log(`[FocusGuard] 下载模型 ${m.file} ...`);
    try {
      await downloadTo(MODEL_BASE.replace(/\/$/, '') + m.path, dest);
      console.log(`[FocusGuard] 完成 ${m.file} (${(fs.statSync(dest).size / 1048576).toFixed(1)} MB)`);
    } catch (err) {
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
      console.warn(`[FocusGuard] 下载失败 ${m.file}: ${err.message}`);
      console.warn('[FocusGuard] 可设置 FOCUSGUARD_MODEL_BASE 使用镜像，或稍后手动运行 npm run setup:assets');
    }
  }
}

(async () => {
  try {
    const ok = copyVendor();
    console.log(`[FocusGuard] WASM 资源复制${ok ? '完成' : '未完成'}`);
    await downloadModels();
  } catch (err) {
    console.warn('[FocusGuard] 资源准备出现非致命错误：', err.message);
  }
})();
