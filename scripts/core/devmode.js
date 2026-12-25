/* =========================================================
   开发者选项
   ---------------------------------------------------------
   连点版本号七下解锁（两下之间不能隔太久），解锁后「设置」里多一个入口。
   刻意不做任何提示：不弹提示、不写说明、设置里平时也看不到这一项。
   不知道的人不会发现它。

   这里放的是「还没做完 / 不想默认放出去」的内容开关。
   关着的入口对外显示「敬请期待」，打开后才恢复可用。
   ========================================================= */

const KEY = 'zb.dev.v1';
const TAPS = 7;
/* 两下之间超过这么久就重新数 */
const WINDOW_MS = 3000;

let mem = null;

function read() {
  if (mem) return mem;
  let obj = null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) obj = JSON.parse(raw);
  } catch (e) { obj = null; }
  if (!obj || typeof obj !== 'object') obj = {};
  mem = {
    unlocked: obj.unlocked === true,
    flags: (obj.flags && typeof obj.flags === 'object') ? obj.flags : {}
  };
  return mem;
}

function write() {
  const s = read();
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ unlocked: s.unlocked, flags: s.flags }));
  } catch (e) { /* 存储不可用就只在本次运行内生效 */ }
}

/* ---------------- 开关清单 ----------------
   加一项就在这里加一条，界面自动多一行。 */
export const DEV_FLAGS = [
  {
    id: 'sideStories',
    name: '支线剧情',
    desc: '打开后，标题页的「支线」入口恢复可用。'
  }
];

const listeners = new Set();

function emit() {
  listeners.forEach(fn => { try { fn(); } catch (e) { /* 一个监听出错不影响其它 */ } });
}

export function onDevChange(fn) {
  if (typeof fn === 'function') listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isDevUnlocked() { return read().unlocked; }

export function unlockDev() {
  const s = read();
  if (s.unlocked) return false;
  s.unlocked = true;
  write();
  emit();
  return true;
}

export function lockDev() {
  const s = read();
  s.unlocked = false;
  write();
  emit();
}

export function isDevFlag(id) {
  const s = read();
  return s.unlocked === true && s.flags[id] === true;
}

export function setDevFlag(id, on) {
  const s = read();
  if (on) s.flags[id] = true; else delete s.flags[id];
  write();
  emit();
}

/**
 * 把一个元素变成「连点七下解锁」的触发点。
 * 全程没有任何反馈：点不够七下就当没点过。
 */
export function bindVersionTap(el) {
  if (!el || el._devTapBound) return;
  el._devTapBound = true;
  let n = 0;
  let last = 0;
  el.addEventListener('click', () => {
    const now = Date.now();
    if (now - last > WINDOW_MS) n = 0;
    last = now;
    n += 1;
    if (n < TAPS) return;
    n = 0;
    unlockDev();
  });
}
