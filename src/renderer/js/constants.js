/** 渲染进程共享常量 */
export const STATES = {
  normal: { label: '姿态良好', color: '#16a34a', icon: '✓', desc: '坐姿端正、视线在屏幕上', advice: '保持住，就是这个姿势！' },
  hunchback: { label: '驼背', color: '#dc2626', icon: '⌒', desc: '背部弯曲，头部明显低于基准', advice: '挺直后背，肩膀向后收一收。' },
  lean: { label: '前倾', color: '#ea580c', icon: '➤', desc: '身体过度靠近屏幕', advice: '往后坐一点，眼睛离屏幕 50～70 厘米。' },
  tilt: { label: '歪斜', color: '#d97706', icon: '◇', desc: '头部或肩膀明显倾斜', advice: '把头摆正，两肩保持水平。' },
  away: { label: '离席', color: '#7c3aed', icon: '⤴', desc: '摄像头前检测不到人', advice: '回到座位上，坐好再继续。' },
  lookdown: { label: '低头', color: '#db2777', icon: '↓', desc: '长时间低头看桌面或手机', advice: '抬起头，看向屏幕。' },
  offscreen: { label: '离屏', color: '#2563eb', icon: '↗', desc: '头部偏离屏幕中心区域', advice: '回到屏幕正前方。' },
  distracted: { label: '开小差', color: '#0891b2', icon: '◌', desc: '长时间视线偏离屏幕', advice: '把注意力拉回到屏幕上。' }
};

export const CLASS_LIST = ['normal', 'hunchback', 'lean', 'tilt', 'away', 'lookdown', 'offscreen', 'distracted'];

export const SIGNAL_DEFS = [
  { key: 'dx', name: '左右偏移', unit: '%', scale: 30 },
  { key: 'dy', name: '上下偏移', unit: '%', scale: 30 },
  { key: 'areaRatio', name: '靠近程度', unit: '%', scale: 40 },
  { key: 'rollDelta', name: '头部歪斜', unit: '°', scale: 0.26 },
  { key: 'pitchDelta', name: '低头程度', unit: '', scale: 0.25 },
  { key: 'yawDelta', name: '侧头程度', unit: '', scale: 0.25 }
];

export const THRESHOLD_DEFS = [
  { key: 'hunchback', name: '驼背敏感度', min: 5, max: 60, unit: '%', tip: '头肩距离下降超过该比例' },
  { key: 'lean', name: '前倾敏感度', min: 5, max: 60, unit: '%', tip: '脸部面积增大超过该比例' },
  { key: 'tilt', name: '歪斜角度', min: 3, max: 40, unit: '°', tip: '头部倾斜超过该角度' },
  { key: 'offscreen', name: '离屏偏移', min: 8, max: 60, unit: '%', tip: '偏离中心超过该比例' },
  { key: 'lookdown', name: '低头幅度', min: 5, max: 50, unit: '', tip: '俯视指数偏离超过该值' },
  { key: 'distracted', name: '走神幅度', min: 5, max: 50, unit: '', tip: '侧视指数偏离超过该值' },
  { key: 'awaySeconds', name: '离席判定秒数', min: 1, max: 30, unit: '秒', tip: '检测不到人的持续时间' },
  { key: 'distractedSeconds', name: '走神判定秒数', min: 3, max: 60, unit: '秒', tip: '长时间不看屏幕的持续时间' }
];
