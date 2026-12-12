/** 数据统计页：目标进度、连续达标、趋势与周小结 */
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

function avgOf(days, daily) {
  const active = days.filter((k) => daily[k]?.monitored);
  if (!active.length) return null;
  return active.reduce((a, k) => a + ratioOf(daily[k]), 0) / active.length;
}

export function createStatsPage() {
  return {
    onShow() {
      const daily = dailyStats();
      const today = dayKey(Date.now());
      const todayItem = daily[today] || { monitored: 0, normal: 0 };
      const todayRecords = appState.records.filter((r) => dayKey(r.startedAt) === today);
      const live = appState.session.frames ? focusRatio() : ratioOf(todayItem);
      const goal = Math.max(10, Math.min(100, Number(appState.settings.goals?.focusRatio ?? 80)));

      /* 目标 */
      const pct = Math.round(live * 100);
      $('#goalText').textContent = `今日专注度 ${pct}% · 目标 ${goal}%`;
      $('#goalValue').textContent = pct + '%';
      $('#goalBar').style.width = Math.min(100, pct) + '%';
      $('#goalMark').style.left = goal + '%';

      $('#sFocus').textContent = pct + '%';
      $('#sAlerts').textContent = todayRecords.length;
      const abnormalSec = todayRecords.reduce((a, r) => a + (r.duration || 0), 0);
      const streak = Math.max(0, Math.floor(todayItem.monitored - abnormalSec));
      $('#sStreak').textContent = Math.floor(streak / 60) + ' 分';

      /* 连续达标天数 */
      let goalDays = 0;
      for (let i = 0; i < 90; i++) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const item = daily[dayKey(d.getTime())];
        if (!item || !item.monitored) continue;
        if (ratioOf(item) * 100 >= goal) goalDays++;
        else if (i > 0) break;
      }
      $('#sDays').textContent = goalDays + ' 天';

      const days = lastDays(7);
      const weekRatio = days.map((k) => ratioOf(daily[k]));
      const avg = avgOf(days, daily);
      $('#sWeek').textContent = avg === null ? '--' : Math.round(avg * 100) + '%';

      /* 图表 */
      const hours = Array.from({ length: 24 }, (_, h) => todayRecords.filter((r) => new Date(r.startedAt).getHours() === h).length);
      const buckets = [0, 3, 6, 9, 12, 15, 18, 21];
      barChart($('#hourChart'), {
        labels: buckets.map((h) => String(h).padStart(2, '0')),
        values: buckets.map((h) => hours.slice(h, h + 3).reduce((a, b) => a + b, 0))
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

      /* 周小结 */
      const lines = [];
      if (avg === null) {
        lines.push('最近 7 天还没有监测数据，开始一次监测就能看到趋势。');
      } else {
        const prevAvg = avgOf(lastDays(14).slice(0, 7), daily);
        const diff = prevAvg === null ? '' : (() => {
          const d = Math.round((avg - prevAvg) * 100);
          if (d === 0) return '，与上一周持平';
          return d > 0 ? `，比上一周高 ${d} 个百分点` : `，比上一周低 ${Math.abs(d)} 个百分点`;
        })();
        lines.push(`近 7 天平均专注度 ${Math.round(avg * 100)}%${diff}。`);

        const weekRecords = appState.records.filter((r) => r.startedAt >= Date.now() - 7 * 86400000);
        const counts = {};
        weekRecords.forEach((r) => { counts[r.state] = (counts[r.state] || 0) + 1; });
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        if (top) {
          lines.push(`最常见的问题是「${STATES[top[0]]?.label || top[0]}」，共 ${top[1]} 次。`);
        } else {
          lines.push('这一周没有触发提醒，坐姿保持得不错。');
        }
        if (goalDays > 0) lines.push(`已连续 ${goalDays} 天达到 ${goal}% 目标。`);
      }
      $('#weekSummary').textContent = lines.join(' ');
    }
  };
}
