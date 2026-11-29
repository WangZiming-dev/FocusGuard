/** 数据统计页 */
import { $, dayKey } from '../utils.js';
import { barChart, lineChart, doughnutChart } from '../charts.js';
import { STATES, CLASS_LIST } from '../constants.js';
import { appState, dailyStats, focusRatio } from '../state.js';

function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(dayKey(d.getTime()));
  }
  return out;
}

function ratioOf(item) {
  return item && item.monitored ? item.normal / item.monitored : 0;
}

export function createStatsPage() {
  return {
    onShow() {
      const daily = dailyStats();
      const today = dayKey(Date.now());
      const todayItem = daily[today] || { monitored: 0, normal: 0 };
      const todayRecords = appState.records.filter((r) => dayKey(r.startedAt) === today);
      const live = appState.session.frames ? focusRatio() : ratioOf(todayItem);

      $('#sFocus').textContent = Math.round(live * 100) + '%';
      $('#sAlerts').textContent = todayRecords.length;
      const abnormalSec = todayRecords.reduce((a, r) => a + (r.duration || 0), 0);
      const streak = Math.max(0, Math.floor(todayItem.monitored - abnormalSec));
      $('#sStreak').textContent = Math.floor(streak / 60) + ' 分';

      const days = lastDays(7);
      const weekRatio = days.map((k) => ratioOf(daily[k]));
      const activeDays = days.filter((k) => daily[k]?.monitored);
      const avg = activeDays.length ? activeDays.reduce((a, k) => a + ratioOf(daily[k]), 0) / activeDays.length : 0;
      $('#sWeek').textContent = activeDays.length ? Math.round(avg * 100) + '%' : '--';

      const hours = Array.from({ length: 24 }, (_, h) => todayRecords.filter((r) => new Date(r.startedAt).getHours() === h).length);
      const showHours = hours.map((_, h) => h);
      barChart($('#hourChart'), {
        labels: showHours.filter((h) => h % 3 === 0).map((h) => String(h).padStart(2, '0')),
        values: showHours.filter((h) => h % 3 === 0).map((h) => hours.slice(h, h + 3).reduce((a, b) => a + b, 0)),
        colors: showHours.filter((h) => h % 3 === 0).map(() => '#60a5fa')
      });

      const typeCounts = CLASS_LIST.slice(1).map((c) => todayRecords.filter((r) => r.state === c).length);
      doughnutChart($('#typeChart'), {
        labels: CLASS_LIST.slice(1).map((c) => STATES[c].label),
        values: typeCounts,
        colors: CLASS_LIST.slice(1).map((c) => STATES[c].color)
      });

      lineChart($('#weekChart'), {
        labels: days.map((k) => k.slice(5)),
        values: weekRatio.map((v) => Math.round(v * 100))
      });
    }
  };
}
