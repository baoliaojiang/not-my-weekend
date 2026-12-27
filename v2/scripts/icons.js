/* 复用旧版本 hudicons.js + statsui.js 的白线 SVG 图标，不重复造轮子 */
const ICON = {
  /* --- 来自 hudicons.js --- */
  phone: '<rect x="6.8" y="2.8" width="10.4" height="18.4" rx="2.6"/><path d="M10.6 18.4h2.8"/>',
  gov: '<path d="M3.4 9.4 12 4l8.6 5.4"/><path d="M5.8 9.8v8.2M9.9 9.8v8.2M14.1 9.8v8.2M18.2 9.8v8.2"/><path d="M3.2 20.4h17.6"/>',
  materials: '<path d="M4.4 6.2A1.8 1.8 0 0 1 6.2 4.4h3.4l1.8 2h6.4a1.8 1.8 0 0 1 1.8 1.8v9.6a1.8 1.8 0 0 1-1.8 1.8H6.2a1.8 1.8 0 0 1-1.8-1.8z"/><path d="M8.6 12.6h6.8M8.6 15.6h4.2"/>',
  characters: '<circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 19.6a7.2 7.2 0 0 1 14.4 0"/>',
  log: '<path d="M4.2 12a7.8 7.8 0 1 0 2.4-5.6"/><path d="M4 4.4v4.2h4.2"/><path d="M12 8.2V12l2.6 1.6"/>',
  settings: '<circle cx="12" cy="12" r="3.1"/><path d="M12 3.2v2.3M12 18.5v2.3M3.2 12h2.3M18.5 12h2.3M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M5.8 18.2l1.6-1.6M16.6 7.4l1.6-1.6"/>',
  /* --- 来自 statsui.js --- */
  evidence: '<path d="M6.6 8.4h8.2l3 3v8.2H6.6z"/><path d="M14.8 8.4v3h3"/><path d="M9.2 13.6h5.6M9.2 16.4h4"/>',
  verify: '<circle cx="11" cy="11" r="5.6"/><path d="M15.2 15.2 20 20"/><path d="M8.8 11.1l1.7 1.7 3-3.4"/>',
  /* 底部工具钉：照参考图 ref_02 的形状——信封 / 时钟，均白线性 */
  mail: '<rect x="3.2" y="5.4" width="17.6" height="13.2" rx="2"/><path d="M3.6 6.4 12 12.8l8.4-6.4"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7v5.3l3.4 2"/>',
  record: '<path d="M5 19.4h14"/><path d="M7.4 15.6 16.6 6.4a1.9 1.9 0 0 1 2.7 2.7L10.1 18.3l-3.4.7z"/>',
  flag: '<path d="M6.4 20.4V4.2"/><path d="M6.4 5.2h10.2l-1.9 3.1 1.9 3.1H6.4z"/>',
  pack: '<path d="M7.6 7.4V6a2 2 0 0 1 2-2h4.8a2 2 0 0 1 2 2v1.4"/><rect x="4.4" y="7.4" width="15.2" height="12.6" rx="2.4"/><path d="M4.4 12.4h15.2"/>',
  people: '<circle cx="9" cy="8.6" r="2.8"/><path d="M3.8 19.4a5.2 5.2 0 0 1 10.4 0"/><path d="M15.4 6.2a2.8 2.8 0 0 1 0 5.4M17.4 14.6a5.2 5.2 0 0 1 2.8 4.8"/>',
  go: '<path d="M5 12h12"/><path d="M12.6 6.6 18 12l-5.4 5.4"/>',
  back: '<path d="M19 12H7"/><path d="M11.4 6.6 6 12l5.4 5.4"/>',
  /* --- 流程 / VN 控制：全部白线，取代装饰符号 --- */
  play: '<path d="M8.5 5.6 18 12 8.5 18.4z"/>',
  auto: '<path d="M4.6 12a7.4 7.4 0 1 1 2.2 5.3"/><path d="M4.4 6.8v5.4h5.4"/><path d="M11 9v3l2.3 1.4"/>',
  fast: '<path d="M4 7.2 8.6 12 4 16.8z"/><path d="M10 7.2 14.6 12 10 16.8z"/><path d="M17 7.2v9.6"/>',
  logList: '<rect x="5" y="3.6" width="14" height="16.8" rx="2.2"/><path d="M8.4 8.4h7.2M8.4 12h7.2M8.4 15.6h4.6"/>',
  gear: '<circle cx="12" cy="12" r="3.1"/><path d="M12 3.2v2.3M12 18.5v2.3M3.2 12h2.3M18.5 12h2.3M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M5.8 18.2l1.6-1.6M16.6 7.4l1.6-1.6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  view: '<path d="M2.6 12S6 6.4 12 6.4 21.4 12 21.4 12 18 17.6 12 17.6 2.6 12 2.6 12z"/><circle cx="12" cy="12" r="2.6"/>',
  more: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  menu: '<path d="M5.5 7.5h13M5.5 12h13M5.5 16.5h13"/>',
  user: '<circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 19.6a7.2 7.2 0 0 1 14.4 0"/>',
  update: '<path d="M12 4.2a7.8 7.8 0 1 1-7.6 9.6"/><path d="M4.2 5v4h4"/><path d="M12 8v4l2.6 1.6"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  check: '<path d="M5 12.6l4.6 4.6L19 7"/>',
  ticket: '<path d="M4 8.2a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.6a2.2 2.2 0 0 0 0 4.4v1.6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.6a2.2 2.2 0 0 0 0-4.4z"/><path d="M14 7v10" stroke-dasharray="2 2"/>',
  shield: '<path d="M12 3.6 19 6v5.4c0 4.4-2.9 7.4-7 9-4.1-1.6-7-4.6-7-9V6z"/>',
  award: '<circle cx="12" cy="9" r="5.2"/><path d="m8.6 13.4-1.2 6.8 4.6-2.4 4.6 2.4-1.2-6.8"/><path d="m10.2 9 1.3 1.3 2.5-2.6"/>',
  eye: '<path d="M2.6 12S6 6.4 12 6.4 21.4 12 21.4 12 18 17.6 12 17.6 2.6 12 2.6 12z"/><circle cx="12" cy="12" r="2.6"/>',
  calendar: '<rect x="3.6" y="5" width="16.8" height="15.4" rx="2"/><path d="M3.6 9.6h16.8M8 3.4v3.4M16 3.4v3.4"/><path d="M8 13.4h2M14 13.4h2M8 16.8h2M14 16.8h2"/>',
  save: '<path d="M5 4.4h11.2L19.6 7.8V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5.4a1 1 0 0 1 1-1z"/><path d="M8 4.4v5.2h7V4.4"/><rect x="7.4" y="13.4" width="9.2" height="6.6" rx="1"/>'
};

/* 语义别名：只做「旧名 → 真实图标」的等价映射，消除日历=时钟、存档=背包等错误复用 */
export const APP_ICON = {
  calendar:'calendar', map:'go', chars:'characters', redeem:'ticket',
  save:'save', materials:'materials', story:'logList', chat:'eye',
  achieve:'award', notice:'log', mail:'mail', settings:'gear',
  phone:'phone', info:'view', title:'back',
  people:'people', pack:'pack', flag:'flag', record:'record',
  clock:'clock', eye:'eye', gear:'gear', ticket:'ticket', log:'log',
  go:'go', back:'back', award:'award', shield:'shield', play:'play',
  auto:'auto', fast:'fast', close:'close', view:'view', check:'check', update:'update'
};

export function iconSvg(name){
  const body = ICON[name] || ICON.flag || '';
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
}
