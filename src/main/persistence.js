/** 纯本地文件存储：设置 / 数据集 / 模型 / 记录 / 快照 */
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const Store = require('electron-store');
const { DEFAULT_SETTINGS } = require('./constants');

// 默认放系统用户数据目录；设置 FOCUSGUARD_DATA_DIR 可改成便携模式（数据跟着项目走）
const ROOT = process.env.FOCUSGUARD_DATA_DIR || app.getPath('userData');
const CONFIG_DIR = path.join(ROOT, 'config');
fs.mkdirSync(CONFIG_DIR, { recursive: true });

const store = new Store({ name: 'settings', defaults: DEFAULT_SETTINGS, cwd: CONFIG_DIR });
const DIRS = {
  root: ROOT,
  dataset: path.join(ROOT, 'dataset'),
  images: path.join(ROOT, 'dataset', 'images'),
  models: path.join(ROOT, 'models'),
  snapshots: path.join(ROOT, 'snapshots')
};
Object.values(DIRS).forEach((d) => fs.mkdirSync(d, { recursive: true }));

const RECORDS_FILE = path.join(ROOT, 'records.json');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/* ---------- 设置 ---------- */
/** 用默认值深合并已存设置：老版本升级后新增的字段也能拿到默认值 */
function mergeDefaults(defaults, stored) {
  const out = Array.isArray(defaults) ? [] : { ...defaults };
  for (const [k, v] of Object.entries(stored || {})) {
    const d = defaults ? defaults[k] : undefined;
    if (v && typeof v === 'object' && !Array.isArray(v) && d && typeof d === 'object' && !Array.isArray(d)) {
      out[k] = mergeDefaults(d, v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function getSettings() {
  return mergeDefaults(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), store.store);
}

function deepMerge(target, patch) {
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') {
      deepMerge(target[k], v);
    } else {
      target[k] = v;
    }
  }
  return target;
}

function setSettings(patch) {
  const next = deepMerge(getSettings(), patch);
  store.store = next;
  return getSettings();
}

function resetSettings() {
  store.store = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  return getSettings();
}

function setBaseline(baseline) {
  store.set('detection.baseline', baseline);
  return baseline;
}

/* ---------- 数据集 ---------- */
function listSamples() {
  const out = [];
  for (const name of fs.readdirSync(DIRS.dataset)) {
    if (!name.endsWith('.json')) continue;
    const item = readJson(path.join(DIRS.dataset, name), null);
    if (item && item.id) out.push(item);
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

function saveSample({ label, features, imageDataUrl, note }) {
  const id = uid('s');
  let imageFile = '';
  if (imageDataUrl && imageDataUrl.startsWith('data:image')) {
    const b64 = imageDataUrl.split(',')[1];
    imageFile = path.join(DIRS.images, `${id}.jpg`);
    fs.writeFileSync(imageFile, Buffer.from(b64, 'base64'));
  }
  const item = {
    id,
    label,
    features,
    image: imageFile ? path.relative(ROOT, imageFile) : '',
    note: note || '',
    createdAt: Date.now()
  };
  writeJson(path.join(DIRS.dataset, `${id}.json`), item);
  return item;
}

function sampleImageUrl(sample) {
  if (!sample.image) return '';
  const file = path.join(ROOT, sample.image);
  if (!fs.existsSync(file)) return '';
  return 'data:image/jpeg;base64,' + fs.readFileSync(file).toString('base64');
}

function relabelSample(id, label) {
  const file = path.join(DIRS.dataset, `${id}.json`);
  const item = readJson(file, null);
  if (!item) return null;
  item.label = label;
  writeJson(file, item);
  return item;
}

function deleteSample(id) {
  const file = path.join(DIRS.dataset, `${id}.json`);
  const item = readJson(file, null);
  if (item && item.image) {
    const img = path.join(ROOT, item.image);
    if (fs.existsSync(img)) fs.unlinkSync(img);
  }
  if (fs.existsSync(file)) fs.unlinkSync(file);
  return true;
}

function clearDataset() {
  for (const name of fs.readdirSync(DIRS.dataset)) {
    const p = path.join(DIRS.dataset, name);
    if (fs.statSync(p).isFile()) fs.unlinkSync(p);
  }
  for (const name of fs.readdirSync(DIRS.images)) fs.unlinkSync(path.join(DIRS.images, name));
  return true;
}

/* ---------- 模型 ---------- */
function listModels() {
  const out = [];
  for (const name of fs.readdirSync(DIRS.models)) {
    if (!name.endsWith('.json')) continue;
    const m = readJson(path.join(DIRS.models, name), null);
    if (m && m.id) out.push(m);
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

function getModel(id) {
  if (!id || id === 'rule') return null;
  return readJson(path.join(DIRS.models, `${id}.json`), null);
}

function saveModel(model) {
  writeJson(path.join(DIRS.models, `${model.id}.json`), model);
  return model;
}

function deleteModel(id) {
  const file = path.join(DIRS.models, `${id}.json`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  if (store.get('model.active') === id) store.set('model.active', 'rule');
  return true;
}

/* ---------- 记录 ---------- */
function listRecords() {
  return readJson(RECORDS_FILE, []);
}

function addRecord(record) {
  const all = listRecords();
  all.unshift(record);
  const max = store.get('general.maxRecords', 3000);
  writeJson(RECORDS_FILE, all.slice(0, max));
  return record;
}

function updateRecord(id, patch) {
  const all = listRecords();
  const idx = all.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  all[idx] = { ...all[idx], ...patch };
  writeJson(RECORDS_FILE, all);
  return all[idx];
}

function clearRecords() {
  writeJson(RECORDS_FILE, []);
  return true;
}

function saveSnapshot(dataUrl) {
  if (!dataUrl || !dataUrl.startsWith('data:image')) return '';
  const id = uid('shot');
  const file = path.join(DIRS.snapshots, `${id}.jpg`);
  fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return path.relative(ROOT, file);
}

function snapshotUrl(rel) {
  if (!rel) return '';
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) return '';
  return 'data:image/jpeg;base64,' + fs.readFileSync(file).toString('base64');
}

function exportCsv() {
  const rows = listRecords();
  const head = '时间,状态,持续秒数,严重度,备注\n';
  const body = rows
    .map((r) => {
      const t = new Date(r.startedAt).toLocaleString('zh-CN');
      return [t, r.label, r.duration || 0, r.severity || '', r.note || '']
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',');
    })
    .join('\n');
  return '\uFEFF' + head + body;
}

function cleanup() {
  const days = store.get('general.retentionDays', 30);
  const cutoff = Date.now() - days * 86400000;
  const records = listRecords().filter((r) => r.startedAt >= cutoff);
  writeJson(RECORDS_FILE, records);
  for (const name of fs.readdirSync(DIRS.snapshots)) {
    const file = path.join(DIRS.snapshots, name);
    if (fs.statSync(file).mtimeMs < cutoff) fs.unlinkSync(file);
  }
}

module.exports = {
  DIRS,
  getSettings,
  setSettings,
  resetSettings,
  setBaseline,
  listSamples,
  saveSample,
  sampleImageUrl,
  relabelSample,
  deleteSample,
  clearDataset,
  listModels,
  getModel,
  saveModel,
  deleteModel,
  listRecords,
  addRecord,
  updateRecord,
  clearRecords,
  saveSnapshot,
  snapshotUrl,
  exportCsv,
  cleanup
};
