/** IPC 封装：统一解包，出错直接抛 */
const raw = window.api;

async function call(name, ...args) {
  const res = await raw[name](...args);
  if (!res || !res.ok) throw new Error((res && res.error) || ('调用失败：' + name));
  return res.data;
}

export const api = {
  platform: raw.platform,

  settings: () => call('getSettings'),
  setSettings: (patch) => call('setSettings', patch),
  resetSettings: () => call('resetSettings'),
  setBaseline: (b) => call('setBaseline', b),
  paths: () => call('paths'),
  openPath: (p) => call('openPath', p),
  version: () => call('version'),
  assetPath: (n) => call('assetPath', n),
  trayStatus: (t) => call('trayStatus', t),

  cameraStatus: () => call('cameraStatus'),
  requestCamera: () => call('requestCamera'),
  autoStart: (v) => call('autoStart', v),

  datasetList: () => call('datasetList'),
  datasetSave: (p) => call('datasetSave', p),
  datasetImage: (s) => call('datasetImage', s),
  datasetRelabel: (id, label) => call('datasetRelabel', id, label),
  datasetDelete: (id) => call('datasetDelete', id),
  datasetClear: () => call('datasetClear'),

  modelList: () => call('modelList'),
  modelGet: (id) => call('modelGet', id),
  modelSave: (m) => call('modelSave', m),
  modelDelete: (id) => call('modelDelete', id),

  recordList: () => call('recordList'),
  recordAdd: (r) => call('recordAdd', r),
  recordUpdate: (id, patch) => call('recordUpdate', id, patch),
  recordClear: () => call('recordClear'),
  saveSnapshot: (d) => call('saveSnapshot', d),
  snapshotUrl: (r) => call('snapshotUrl', r),
  exportCsv: () => call('exportCsv'),

  popup: (s, m, o) => call('popup', s, m, o),
  notification: (s, m, o) => call('notification', s, m, o),
  windowControl: (a) => raw.windowControl(a)
};
