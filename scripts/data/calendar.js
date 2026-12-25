/* =========================================================
   学期日历（新流程骨架）
   ---------------------------------------------------------
   参考参考作 2D 校园流程：
   日期 → 时段行动 → 结算 → 推日 → 学期末结算 → 结局分支。

   这里只定义"日历怎么走"，不含剧情文本。
   剧情（ch0–ch6）原样保留，由 term.js 挂到具体日期。
   ========================================================= */

export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/* 一天的时段。对应视频里的「外出 / 休息」行动卡。 */
export const SLOTS = [
  { id: 'morning', label: '上午', icon: '☀' },
  { id: 'afternoon', label: '下午', icon: '◐' },
  { id: 'evening', label: '晚上', icon: '☾' }
];

/* 学期配置：起始日期与总天数。起始日用 JS Date 的月/日（0 基月份）。 */
export const TERM = {
  startMonth: 8,      // 九月
  startDay: 1,
  totalDays: 30,      // 一学期 30 天，学期末进结算
  grade: '高一（二）班'
};

/** 第 n 天（0 基）的日期对象 */
export function dateOf(dayIndex) {
  return new Date(2026, TERM.startMonth, TERM.startDay + dayIndex);
}

/** 第 n 天的中文标签：'九月一日 · 周二' */
const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
function cnDay(d) {
  if (d <= 10) return CN_NUM[d];
  if (d < 20) return '十' + CN_NUM[d - 10];
  if (d === 20) return '二十';
  if (d < 30) return '二十' + CN_NUM[d - 20];
  return '三十' + (d > 30 ? CN_NUM[d - 30] : '');
}
const CN_MONTH = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

export function labelOf(dayIndex) {
  const d = dateOf(dayIndex);
  return `${CN_MONTH[d.getMonth()]}月${cnDay(d.getDate())}日 · ${WEEKDAYS[d.getDay()]}`;
}

/** 是否周末（周末安排不同——视频里周末叫"周末"活动） */
export function isWeekend(dayIndex) {
  const w = dateOf(dayIndex).getDay();
  return w === 0 || w === 6;
}

/** 学期是否结束 */
export function isTermEnd(dayIndex) {
  return dayIndex >= TERM.totalDays;
}

/** 进度百分比（0–100），用于主界面 HUD 顶部那条 */
export function progressOf(dayIndex) {
  return Math.min(100, Math.round(dayIndex / TERM.totalDays * 100));
}
