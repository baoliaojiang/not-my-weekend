/* =========================================================
   地点表（地图界面用）
   ---------------------------------------------------------
   地图就是调查中枢：看地图 → 点地点 → 花 1 点行动点 → 换场景。
   地点不止学校 —— 家里、外面都要有，所以分三个区，顶部页签切换。

   每个地点：
     · name  显示名
     · zone  所属区：campus 学校 / home 家里 / town 外面
     · x / y 图钉位置（该区画布内的百分比，x 向右、y 向下）
     · icon  图标名（自绘，24 视框 / 1.7 线宽 / 圆头圆角）
     · links 连到哪些地点（画小路用）

   剧情脚本里的 hub 行动项写 place: 'classroom' 就能落到地图上；
   没写 place 的会排进「其它」那一排，一个都不丢。
   ========================================================= */

const ICON = {
  gate: '<path d="M4.6 20.4V9.2l7.4-4.6 7.4 4.6v11.2"/><path d="M9.4 20.4v-6.2h5.2v6.2"/><path d="M4.6 12.4h14.8"/>',
  classroom: '<path d="M3.6 5.2h16.8v10.4H3.6z"/><path d="M6.4 9.4h7.4M6.4 12.2h4.6"/><path d="M7.4 15.6v3.2M16.6 15.6v3.2"/>',
  corridor: '<path d="M3.4 18.6 9 6.2M20.6 18.6 15 6.2"/><path d="M9 6.2h6"/><path d="M6.4 12.6h11.2"/>',
  hallwayEnd: '<path d="M3.4 18.6 9 6.2M20.6 18.6 15 6.2"/><path d="M9 6.2h6"/><circle cx="12" cy="13.4" r="2.2"/>',
  commons: '<path d="M4.4 7.4h15.2v11.2H4.4z"/><path d="M8.2 7.4V5.2M15.8 7.4V5.2"/><path d="M7.6 12.6h8.8"/>',
  clubroom: '<circle cx="12" cy="9.4" r="4.2"/><path d="M8.6 9.4h6.8M12 5.4v8"/><path d="M6.4 19.6a5.6 5.6 0 0 1 11.2 0"/>',
  studio: '<path d="M4.6 19.6 9.4 8.4l4.2 6.2 2.2-3.4 3.6 8.4z"/><circle cx="17.4" cy="7.4" r="1.8"/>',
  shop: '<path d="M4.4 9.6h15.2v10.2H4.4z"/><path d="M3.6 9.6 5.4 5.2h13.2l1.8 4.4"/><path d="M9.6 19.8v-5.4h4.8v5.4"/>',
  canteen: '<path d="M5.2 4.6v7.2a2.6 2.6 0 0 0 5.2 0V4.6"/><path d="M7.8 4.6v15.2"/><path d="M16.4 4.6c2 0 3.2 2 3.2 4.6s-1.2 4.2-3.2 4.2v6.4"/>',
  infirmary: '<path d="M4.4 6.4h15.2v12.4H4.4z"/><path d="M12 9.6v6M9 12.6h6"/><path d="M8.6 6.4V4.8h6.8v1.6"/>',
  auditorium: '<path d="M3.4 9.6 12 4.4l8.6 5.2"/><path d="M5.6 9.8v8.2M9.8 9.8v8.2M14.2 9.8v8.2M18.4 9.8v8.2"/><path d="M3.2 20.2h17.6"/>',
  roof: '<path d="M3.6 11.4 12 4.6l8.4 6.8"/><path d="M5.6 10.2v9.2h12.8v-9.2"/><path d="M9.6 19.4v-5.2h4.8v5.2"/>',
  living: '<path d="M4.4 11.4h15.2v6.4H4.4z"/><path d="M6.4 11.4V8.6a2 2 0 0 1 2-2h7.2a2 2 0 0 1 2 2v2.8"/><path d="M4.4 17.8v2.2M19.6 17.8v2.2"/>',
  bedroom: '<path d="M3.6 18.4v-7a2 2 0 0 1 2-2h12.8a2 2 0 0 1 2 2v7"/><path d="M3.6 14.6h16.8"/><path d="M6.6 9.4V7.2h4.2v2.2"/>',
  street: '<path d="M3.4 20.4 9.6 4.6M20.6 20.4 14.4 4.6"/><path d="M12 6.4v2.4M12 11v2.4M12 15.6v2.4"/>',
  town: '<path d="M3.6 20.4V10.2l4.4-3.2 4.4 3.2v10.2"/><path d="M12.4 20.4V6.6l4.4-3 3.6 3v13.8"/><path d="M6.4 12.6h2.4M6.4 15.6h2.4M15.2 9.6h2.4M15.2 12.6h2.4"/>',
  other: '<circle cx="12" cy="12" r="7.6"/><path d="M12 8.4v3.8l2.6 1.6"/>'
};

/** 三个区，页签按这个顺序 */
export const ZONES = [
  { id: 'campus', label: '学校' },
  { id: 'home', label: '家里' },
  { id: 'town', label: '外面' }
];

export const PLACES = {
  /* —— 学校 —— */
  roof:       { name: '楼顶',         zone: 'campus', x: 47, y: 13, icon: 'roof',       links: ['corridor'] },
  auditorium: { name: '礼堂',         zone: 'campus', x: 68, y: 18, icon: 'auditorium', links: ['commons'] },
  hallwayEnd: { name: '走廊尽头',     zone: 'campus', x: 24, y: 20, icon: 'hallwayEnd', links: ['classroom'] },
  classroom:  { name: '高一（二）班', zone: 'campus', x: 29, y: 37, icon: 'classroom',  links: ['corridor', 'infirmary', 'hallwayEnd'] },
  corridor:   { name: '教学楼走廊',   zone: 'campus', x: 47, y: 38, icon: 'corridor',   links: ['classroom', 'commons', 'gate', 'roof'] },
  commons:    { name: '空教室',       zone: 'campus', x: 65, y: 39, icon: 'commons',    links: ['corridor', 'clubroom', 'auditorium', 'studio'] },
  studio:     { name: '活动室',       zone: 'campus', x: 80, y: 44, icon: 'studio',     links: ['commons'] },
  infirmary:  { name: '保健室',       zone: 'campus', x: 23, y: 60, icon: 'infirmary',  links: ['classroom', 'canteen'] },
  clubroom:   { name: '社团活动室',   zone: 'campus', x: 72, y: 62, icon: 'clubroom',   links: ['commons', 'shop'] },
  canteen:    { name: '食堂',         zone: 'campus', x: 34, y: 79, icon: 'canteen',    links: ['infirmary', 'gate'] },
  shop:       { name: '小卖部',       zone: 'campus', x: 58, y: 79, icon: 'shop',       links: ['clubroom', 'gate'] },
  gate:       { name: '校门',         zone: 'campus', x: 47, y: 91, icon: 'gate',       links: ['corridor', 'canteen', 'shop'] },

  /* —— 家里 —— */
  living:     { name: '客厅',         zone: 'home',   x: 36, y: 46, icon: 'living',     links: ['bedroom'] },
  bedroom:    { name: '我的房间',     zone: 'home',   x: 66, y: 38, icon: 'bedroom',    links: ['living'] },

  /* —— 外面 —— */
  street:     { name: '街',           zone: 'town',   x: 34, y: 54, icon: 'street',     links: ['town'] },
  town:       { name: '街区',         zone: 'town',   x: 68, y: 42, icon: 'town',       links: ['street'] }
};

export const placeIcon = (id) => ICON[PLACES[id] ? PLACES[id].icon : 'other'] || ICON.other;

export const svg = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${name}</svg>`;

/** 把一个 hub 行动项落到地点上：没写 place 的返回 null，由调用方排进「其它」 */
export function placeOf(action) {
  if (!action) return null;
  const id = action.place || action.where || action.loc;
  return id && PLACES[id] ? id : null;
}

/** 某个区里的小路：去重后的连线表 [[a, b], ...] */
export function mapLinks(zone) {
  const seen = new Set();
  const out = [];
  for (const [id, p] of Object.entries(PLACES)) {
    if (zone && p.zone !== zone) continue;
    for (const to of p.links || []) {
      const t = PLACES[to];
      if (!t || (zone && t.zone !== zone)) continue;
      const key = [id, to].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([id, to]);
    }
  }
  return out;
}

/** 某个区里的地点 id 列表 */
export function placesOfZone(zone) {
  return Object.keys(PLACES).filter(id => PLACES[id].zone === zone);
}

/** 某个地点属于哪个区（没这个地点就回 campus） */
export function zoneOf(placeId) {
  return PLACES[placeId] ? PLACES[placeId].zone : 'campus';
}

/* =========================================================
   地图底图：每个区一张示意底图（100×100 视框，和图钉同一套坐标）
   ---------------------------------------------------------
   纯 SVG 形状，不依赖任何图片素材 —— 地点位置必须和图钉严丝合缝，
   手绘底图对不上，生成图也对不上。
   形状一律圆角，没有直角。
   ========================================================= */
export function mapBackdrop(zone) {
  if (zone === 'home') {
    return `
      <rect x="8" y="14" width="84" height="72" rx="9" class="mb-ground"/>
      <rect x="14" y="22" width="34" height="44" rx="6" class="mb-block"/>
      <rect x="52" y="22" width="34" height="26" rx="6" class="mb-block"/>
      <rect x="52" y="54" width="34" height="18" rx="6" class="mb-block"/>
      <circle cx="24" cy="76" r="5" class="mb-tree"/>
      <circle cx="76" cy="80" r="4" class="mb-tree"/>`;
  }
  if (zone === 'town') {
    return `
      <rect x="6" y="12" width="88" height="76" rx="9" class="mb-ground"/>
      <path d="M10 40h80M10 66h80M36 14v72M66 14v72" class="mb-road"/>
      <rect x="12" y="18" width="20" height="18" rx="5" class="mb-block"/>
      <rect x="42" y="46" width="20" height="16" rx="5" class="mb-block"/>
      <rect x="72" y="20" width="16" height="16" rx="5" class="mb-block"/>
      <rect x="72" y="72" width="16" height="12" rx="5" class="mb-block"/>
      <circle cx="30" cy="56" r="4" class="mb-tree"/>
      <circle cx="58" cy="26" r="4" class="mb-tree"/>`;
  }
  return `
    <rect x="6" y="8" width="88" height="84" rx="10" class="mb-ground"/>
    <rect x="16" y="14" width="24" height="16" rx="5" class="mb-block"/>
    <rect x="44" y="12" width="18" height="14" rx="5" class="mb-block"/>
    <rect x="66" y="12" width="20" height="16" rx="5" class="mb-block"/>
    <rect x="18" y="34" width="22" height="18" rx="5" class="mb-block"/>
    <rect x="44" y="32" width="16" height="18" rx="5" class="mb-block"/>
    <rect x="64" y="34" width="20" height="18" rx="5" class="mb-block"/>
    <rect x="12" y="58" width="20" height="16" rx="5" class="mb-block"/>
    <rect x="68" y="58" width="22" height="16" rx="5" class="mb-block"/>
    <rect x="22" y="78" width="22" height="12" rx="5" class="mb-block"/>
    <rect x="50" y="78" width="22" height="12" rx="5" class="mb-block"/>
    <ellipse cx="86" cy="80" rx="6" ry="10" class="mb-field"/>
    <circle cx="36" cy="56" r="4" class="mb-tree"/>
    <circle cx="62" cy="58" r="4" class="mb-tree"/>
    <circle cx="30" cy="72" r="3.5" class="mb-tree"/>`;
}
