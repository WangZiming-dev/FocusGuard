/** 全局常量：状态定义、默认设置 */
const STATES = {
  normal: { label: '姿态良好', color: '#0E7C5A', desc: '坐姿端正、视线在屏幕上' },
  hunchback: { label: '驼背', color: '#B3261E', desc: '背部弯曲，头部明显低于基准' },
  lean: { label: '前倾', color: '#C2410C', desc: '身体过度靠近屏幕' },
  tilt: { label: '歪斜', color: '#A16207', desc: '头部或肩膀明显倾斜' },
  away: { label: '离席', color: '#5B6B7A', desc: '摄像头前检测不到人' },
  lookdown: { label: '低头', color: '#8B3A62', desc: '长时间低头看桌面或手机' },
  offscreen: { label: '离屏', color: '#1F5FA8', desc: '头部偏离屏幕中心区域' },
  distracted: { label: '开小差', color: '#0E7490', desc: '长时间视线偏离屏幕' }
};

const CLASS_LIST = ['normal', 'hunchback', 'lean', 'tilt', 'away', 'lookdown', 'offscreen', 'distracted'];

const DEFAULT_SETTINGS = {
  general: {
    startMinimized: false,
    closeToTray: false,
    retentionDays: 30,
    autoStart: false,
    maxRecords: 3000
  },
  appearance: {
    theme: 'system' // system | light | dark
  },
  camera: {
    deviceId: '',
    width: 640,
    height: 480,
    fps: 15,
    mirror: true,
    showLandmarks: false
  },
  privacy: {
    blurPreview: false
  },
  detection: {
    minFrames: 5,
    thresholds: {
      hunchback: 22,
      lean: 24,
      tilt: 12,
      offscreen: 28,
      lookdown: 20,
      distracted: 16,
      awaySeconds: 5,
      distractedSeconds: 10
    }
  },
  alerts: {
    popup: true,
    sound: true,
    notification: true,
    cooldownSeconds: 20,
    maxPerHour: 20,
    snoozeMinutes: 5,
    soundType: 'chime'
  },
  focus: {
    minutes: 25,
    autoBreak: true,
    breakMinutes: 5
  },
  breakReminder: {
    enabled: true,
    everyMinutes: 20,
    lookSeconds: 20
  },
  goals: {
    focusRatio: 80
  },
  model: {
    active: 'rule'
  }
};

module.exports = { STATES, CLASS_LIST, DEFAULT_SETTINGS };
