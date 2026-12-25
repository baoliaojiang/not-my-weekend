/* =========================================================
   顶栏图标与键位角标
   ---------------------------------------------------------
   右上角照参考作那排来：圆形深色钮 + 白图标 + 右下角一枚键位小方块。
   图标全部自绘：同一套 24 视框、1.7 线宽、圆头圆角，
   和标题页、数值界面那两套是同一份手感。

   键位是真的能按的（见 core/vn.js 的 keydown）：
     E 自动 · Tab 隐藏界面 · C 历史 · Esc 设置 · R 跳过 · M 菜单
   没有键位的入口（手机 / 政务 / 材料 / 人物）只放图标。
   ========================================================= */

const ICON = {
  /* 手机 */
  phone: '<rect x="6.8" y="2.8" width="10.4" height="18.4" rx="2.6"/><path d="M10.6 18.4h2.8"/>',
  /* 政务：带柱子的楼 */
  gov: '<path d="M3.4 9.4 12 4l8.6 5.4"/><path d="M5.8 9.8v8.2M9.9 9.8v8.2M14.1 9.8v8.2M18.2 9.8v8.2"/><path d="M3.2 20.4h17.6"/>',
  /* 材料：文件夹 */
  materials: '<path d="M4.4 6.2A1.8 1.8 0 0 1 6.2 4.4h3.4l1.8 2h6.4a1.8 1.8 0 0 1 1.8 1.8v9.6a1.8 1.8 0 0 1-1.8 1.8H6.2a1.8 1.8 0 0 1-1.8-1.8z"/><path d="M8.6 12.6h6.8M8.6 15.6h4.2"/>',
  /* 人物 */
  characters: '<circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 19.6a7.2 7.2 0 0 1 14.4 0"/>',
  /* 自动：圆里一个播放三角 */
  auto: '<circle cx="12" cy="12" r="8.4"/><path d="M10.2 8.6v6.8l5.2-3.4z"/>',
  /* 隐藏界面：眼睛 */
  hide: '<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
  /* 历史：回转的钟 */
  log: '<path d="M4.2 12a7.8 7.8 0 1 0 2.4-5.6"/><path d="M4 4.4v4.2h4.2"/><path d="M12 8.2V12l2.6 1.6"/>',
  /* 设置：齿轮 */
  settings: '<circle cx="12" cy="12" r="3.1"/><path d="M12 3.2v2.3M12 18.5v2.3M3.2 12h2.3M18.5 12h2.3M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M5.8 18.2l1.6-1.6M16.6 7.4l1.6-1.6"/>',
  /* 跳过：两个三角 */
  skip: '<path d="M5 6.6v10.8l6.4-5.4z"/><path d="M12.6 6.6v10.8L19 12z"/>',
  /* 菜单：三横 */
  menu: '<path d="M4.4 7h15.2M4.4 12h15.2M4.4 17h15.2"/>'
};

/* 按钮 id → 图标名 / 键位 */
const NAMES = {
  btnPhone: 'phone', btnGov: 'gov', btnMaterials: 'materials', btnCharacters: 'characters',
  btnAuto: 'auto', btnHide: 'hide', btnLog: 'log', btnSettings: 'settings',
  btnSkip: 'skip', btnMenu: 'menu'
};
const KEYS = {
  btnAuto: 'E', btnHide: 'Tab', btnLog: 'C', btnSettings: 'Esc', btnSkip: 'R', btnMenu: 'M'
};

const svg = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ''}</svg>`;

/**
 * 把图标与键位角标注进顶栏按钮。
 * 文字收进 aria-label / title（图标钮必须有可读的名字）。
 * @returns {number} 实际注入的按钮数
 */
export function injectHudIcons(root = document) {
  const nav = root.querySelector('#hudNav');
  if (!nav) return 0;
  let n = 0;
  for (const [id, name] of Object.entries(NAMES)) {
    const b = nav.querySelector('#' + id);
    if (!b) continue;
    const label = (b.getAttribute('title') || b.textContent || '').trim();
    b.innerHTML = svg(name) + (KEYS[id] ? `<span class="hk" aria-hidden="true">${KEYS[id]}</span>` : '');
    if (label) { b.setAttribute('aria-label', label); b.setAttribute('title', label); }
    n++;
  }
  if (n) nav.classList.add('has-ico');
  return n;
}
