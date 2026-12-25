/* =========================================================
   数值界面（剧情内常驻）
   ---------------------------------------------------------
   四块：
     · 左下 主角六维（证据 / 核实 / 记录 / 分寸 / 压力 / 立场）
     · 右上 阶段目标卡（没有目标就不显示）+ 关系卡
     · 右下 行动大按钮
     · 左下 材料入口
   只读 core/stats.js 与 state，不自己存状态。

   人物关系一律给质性描述（立场 + 信任描述），不给数字 ——
   故事设计文档第七节：隐藏状态不向玩家显示数值。
   ========================================================= */
import { stats } from '../core/stats.js';
import { describeTrust, STANCE_TEXT } from '../core/state.js';
import { CHARACTERS } from '../data/characters.js';

/* 图标全部自绘：同一套 24 视框、1.7 线宽、圆头圆角，和标题页那套一致 */
const ICON = {
  /* 证据：一叠纸，最上面一张有折角 */
  evidence: '<path d="M6.6 8.4h8.2l3 3v8.2H6.6z"/><path d="M14.8 8.4v3h3"/><path d="M9.2 13.6h5.6M9.2 16.4h4"/>',
  /* 核实：放大镜里一个勾 */
  verify: '<circle cx="11" cy="11" r="5.6"/><path d="M15.2 15.2 20 20"/><path d="M8.8 11.1l1.7 1.7 3-3.4"/>',
  /* 记录：笔在纸上落一笔 */
  record: '<path d="M5 19.4h14"/><path d="M7.4 15.6 16.6 6.4a1.9 1.9 0 0 1 2.7 2.7L10.1 18.3l-3.4.7z"/>',
  /* 分寸：天平 */
  tact: '<path d="M12 5.6v13.2M8 18.8h8M6.4 8.2h11.2"/><path d="M6.4 8.2 4 13.2h4.8zM17.6 8.2 15.2 13.2H20z"/>',
  /* 压力：往下压的箭头压在一根线上 */
  pressure: '<path d="M12 4.2v8.4"/><path d="M8.4 9.4 12 13l3.6-3.6"/><path d="M5 19.6h14"/>',
  /* 立场：一个人站在一条线上 */
  stance: '<circle cx="12" cy="7" r="2.6"/><path d="M12 9.6v6.4M8.2 20.4 12 16l3.8 4.4"/><path d="M5.6 13.4h12.8"/>',
  go: '<path d="M5 12h12"/><path d="M12.6 6.6 18 12l-5.4 5.4"/>',
  /* 阶段目标：一面小旗 */
  flag: '<path d="M6.4 20.4V4.2"/><path d="M6.4 5.2h10.2l-1.9 3.1 1.9 3.1H6.4z"/>',
  pack: '<path d="M7.6 7.4V6a2 2 0 0 1 2-2h4.8a2 2 0 0 1 2 2v1.4"/><rect x="4.4" y="7.4" width="15.2" height="12.6" rx="2.4"/><path d="M4.4 12.4h15.2"/>',
  people: '<circle cx="9" cy="8.6" r="2.8"/><path d="M3.8 19.4a5.2 5.2 0 0 1 10.4 0"/><path d="M15.4 6.2a2.8 2.8 0 0 1 0 5.4M17.4 14.6a5.2 5.2 0 0 1 2.8 4.8"/>'
};

const svg = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ''}</svg>`;

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* 属性条：第一条「证据」带玻璃并强调，其余纯平 */
export function statRailHTML() {
  const rows = stats.list().map((s, i) => `
    <div class="stat-row g${i === 0 ? ' is-key' : ''}${s.inverse ? ' is-inverse' : ''}" data-stat="${s.id}"
         title="${esc(s.name)}：${esc(s.desc)}">
      <i class="stat-ico">${svg(s.id)}</i>
      <span class="stat-name">${esc(s.name)}</span>
      <b class="stat-val">${s.value}</b>
      <em class="stat-grade g-${s.cls}">${s.grade}</em>
    </div>`).join('');
  return rows + `<p class="stat-sub g" id="statSub"></p>`;
}

/* 关系卡：只写质性描述，不写数字 */
const RELATION_ORDER = ['shen', 'zhou', 'chen', 'luo', 'he'];

/* 卡片宽度有限，立场用短词；完整说法在 title 与人物档案里 */
const STANCE_SHORT = {
  support: '支持',
  neutral: '未表态',
  resist: '不想去',
  unclear: '看不出',
  unknown: '不清楚'
};

export function relationCardHTML(state) {
  const st = (state && state.stats) || {};
  const flags = (state && state.flags) || {};
  const rows = RELATION_ORDER.filter(id => {
    const c = CHARACTERS[id];
    return c && (!c.metFlag || flags[c.metFlag]);
  }).map(id => {
    const c = CHARACTERS[id];
    const s = st[id] || {};
    const stance = STANCE_TEXT[s.stance] || STANCE_TEXT.unknown;
    const trust = describeTrust(s.trust || 0);
    return `
      <div class="rel-row" data-who="${id}" title="${esc(c.name)}：${esc(stance)}，${esc(trust)}">
        <span class="rel-name">${esc(c.name)}</span>
        <span class="rel-stance">${esc(STANCE_SHORT[s.stance] || STANCE_SHORT.unknown)}</span>
      </div>`;
  }).join('');
  return `
    <button class="rel-card g" id="relCard" type="button" title="查看人物档案">
      <span class="rel-k">${svg('people')}关系</span>
      <div class="rel-list">${rows || '<p class="rel-empty">还没有和谁说上话</p>'}</div>
    </button>`;
}

/* 阶段目标卡：没有目标就不显示。
   骨架照参考作：一行小标题（旗帜 + 「阶段目标」）、目标正文、进度条、
   底部一整条提示。 */
export function goalCardHTML(goal) {
  if (!goal) return '';
  const pct = Math.max(0, Math.min(1, Number(goal.progress) || 0)) * 100;
  return `
    <div class="goal-card g" id="goalCard">
      <span class="goal-k">${svg('flag')}阶段目标</span>
      <p class="goal-t">${esc(goal.title || '')}</p>
      <div class="goal-bar"><i style="width:${pct}%"></i></div>
      ${goal.note ? `<p class="goal-note">${esc(goal.note)}</p>` : ''}
    </div>`;
}

/* 键位角标：和右上角那排图标钮同一套，真实按键在 core/vn.js 里绑 */
const hk = (k) => `<span class="hk" aria-hidden="true">${k}</span>`;

export function actFabHTML(label) {
  return `
    <button class="act-fab g" id="actFab" type="button" aria-label="行动">
      <span class="act-ico">${svg('go')}${hk('G')}</span>
      <span class="act-t">${esc(label || '行动')}</span>
    </button>`;
}

export function packFabHTML() {
  return `
    <button class="pack-fab g" id="packFab" type="button" aria-label="材料">
      <span class="pack-ico">${svg('pack')}${hk('B')}</span>
      <span class="pack-t">材料</span>
    </button>`;
}

/* 一次性把几块挂进游戏层；之后只更新数字，不重建整棵 DOM */
export function mountStatsUI(root, opts = {}) {
  if (!root) return null;
  const getState = typeof opts.state === 'function' ? opts.state : () => opts.state || null;

  root.innerHTML = `
    <div class="stat-rail" id="statRail">${statRailHTML()}</div>
    <div class="stat-side" id="statSide">
      ${goalCardHTML(opts.goal)}
      ${relationCardHTML(getState())}
    </div>
    ${actFabHTML(opts.actLabel)}
    ${packFabHTML()}`;

  const paint = () => {
    for (const row of root.querySelectorAll('.stat-row')) {
      const id = row.dataset.stat;
      const val = row.querySelector('.stat-val');
      const gr = row.querySelector('.stat-grade');
      const def = stats.list().find(s => s.id === id);
      if (val) val.textContent = stats.get(id);
      if (gr && def) {
        gr.textContent = def.grade;
        gr.className = 'stat-grade g-' + def.cls;
      }
    }
    const sub = root.querySelector('#statSub');
    if (sub) {
      const d = stats.detail || {};
      sub.innerHTML =
        `<span>关键材料 ${d.key || 0}/${d.keyTotal || 8}</span><span>材料 ${d.total || 0} 份</span>`;
    }
  };
  const off = stats.on(paint);

  const api = {
    refresh: paint,
    /* 关系卡跟着 state 走：人物状态变了就重画 */
    refreshRelations() {
      const old = root.querySelector('#relCard');
      const html = relationCardHTML(getState()).trim();
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      if (old) old.replaceWith(tmp.firstElementChild);
      else {
        const side = root.querySelector('#statSide');
        if (side) side.insertAdjacentHTML('beforeend', html);
      }
    },
    setGoal(goal) {
      const old = root.querySelector('#goalCard');
      const html = goalCardHTML(goal);
      const side = root.querySelector('#statSide') || root;
      if (old && !html) { old.remove(); return; }
      if (!old && html) side.insertAdjacentHTML('afterbegin', html);
      else if (old) {
        const tmp = document.createElement('div');
        tmp.innerHTML = html.trim();
        old.replaceWith(tmp.firstElementChild);
      }
    },
    destroy() { off(); root.innerHTML = ''; }
  };
  paint();
  return api;
}
