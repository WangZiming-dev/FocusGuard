/** 安全桥接：渲染进程只能通过 window.api 调用白名单能力 */
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,

  getSettings: () => call('app:settings'),
  setSettings: (patch) => call('app:setSettings', patch),
  resetSettings: () => call('app:resetSettings'),
  setBaseline: (baseline) => call('app:setBaseline', baseline),
  paths: () => call('app:paths'),
  openPath: (p) => call('app:openPath', p),
  version: () => call('app:version'),
  assetPath: (name) => call('app:assetUrl', name),
  trayStatus: (text) => call('app:trayStatus', text),

  cameraStatus: () => call('system:cameraStatus'),
  requestCamera: () => call('system:requestCamera'),
  autoStart: (enabled) => call('system:autoStart', enabled),

  datasetList: () => call('dataset:list'),
  datasetSave: (payload) => call('dataset:save', payload),
  datasetImage: (sample) => call('dataset:image', sample),
  datasetRelabel: (id, label) => call('dataset:relabel', id, label),
  datasetDelete: (id) => call('dataset:delete', id),
  datasetClear: () => call('dataset:clear'),

  modelList: () => call('model:list'),
  modelGet: (id) => call('model:get', id),
  modelSave: (model) => call('model:save', model),
  modelDelete: (id) => call('model:delete', id),

  recordList: () => call('record:list'),
  recordAdd: (record) => call('record:add', record),
  recordUpdate: (id, patch) => call('record:update', id, patch),
  recordClear: () => call('record:clear'),
  saveSnapshot: (dataUrl) => call('record:snapshot', dataUrl),
  snapshotUrl: (rel) => call('record:snapshotUrl', rel),
  exportCsv: () => call('record:export'),

  popup: (state, message, opts) => call('alert:popup', state, message, opts),
  notification: (state, message, opts) => call('alert:notification', state, message, opts),

  windowControl: (action) => ipcRenderer.send('window:control', action)
});
