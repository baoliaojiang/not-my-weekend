/* =========================================================
   数值系统（主角自身状态）
   ---------------------------------------------------------
   这套数值只描述「林知序自己」，不是通用养成游戏的六维：

     · 证据 / 核实 —— 派生量，由手里材料的数量与核实状态算出来，
       剧情脚本改不了，只能靠调查和核实去推。
     · 记录 / 分寸 / 压力 / 立场 —— 累积量，剧情脚本用 self 节点改。

   为什么是这六项：本作的结局判定（core/judge.js）看的是
   「材料够不够扎实、有没有留下书面痕迹、有没有把话说满、
   关系付出了多少代价」，所以数值必须长在这些机制上，
   而不是「人气 / 知识 / 体魄」那种和故事无关的通用属性。

   人物的信任 / 压力 / 立场仍然是隐藏数值（state.stats），
   界面只给质性描述，不给数字 —— 这是故事设计文档第七节的红线。
   ========================================================= */

import { MATERIALS } from '../data/materials.js';
import { KEY_MATERIALS } from './judge.js';

/* 主线材料总数：证据项里「材料总量」那一段的满分线。
   重写后的主线实际只发 5 份（M203/M305/M404/M502/M504），留到 8 是给支线材料留余量。 */
const MATERIAL_TARGET = 8;
/* 核实项的满分线：4 分「站得住」的材料（已核实 1 分 / 有印证 .75 分）。
   主线那 5 份都是「有其他材料印证」，正好 3.75 分，接近满值。 */
const VERIFY_TARGET = 4;

export const STAT_DEFS = [
  { id: 'evidence', name: '证据', derived: true,
    desc: '手里的材料能不能撑住你要说的那句话。关键材料占七成。' },
  { id: 'verify', name: '核实', derived: true,
    desc: '材料里有多少是核实过、互相印证的；只有单方陈述的不算。' },
  { id: 'record', name: '记录',
    desc: '你留下了多少书面痕迹：反映、回执、收悉、交接记录。' },
  { id: 'tact', name: '分寸',
    desc: '话有没有说满，有没有碰到别人的私事。把话说满会掉。' },
  { id: 'pressure', name: '压力', inverse: true,
    desc: '你自己身上的压力：被点名、被约谈、关系紧张。太高会撑不住。' },
  { id: 'stance', name: '立场',
    desc: '你有多清楚自己要站在哪一边。含糊其辞不会让它涨。' }
];

/* 累积量的开局值。分寸从 50 起（普通人），压力 35，立场 15。 */
export const STAT_SEED = { record: 0, tact: 50, pressure: 35, stance: 15 };

export const STAT_MAX = 100;

/* 等级刻度：只是显示用，判定一律用原始数值 */
export const GRADES = [
  { g: 'S', min: 90 },
  { g: 'A', min: 75 },
  { g: 'B', min: 55 },
  { g: 'C', min: 35 },
  { g: 'D', min: 0 }
];

/* 压力是反向项：数字越大越危险，所以刻度也反过来 */
export const PRESSURE_GRADES = [
  { g: '绷', cls: 'over', min: 75 },
  { g: '紧', cls: 'tight', min: 55 },
  { g: '常', cls: 'normal', min: 35 },
  { g: '稳', cls: 'calm', min: 0 }
];

/* 核实状态 → 权重。只有单方陈述几乎不算证据，存在矛盾直接算 0。 */
const STATUS_WEIGHT = {
  verified: 1,
  corroborated: 0.75,
  pending: 0.35,
  hearsay: 0.2,
  conflict: 0
};

export function gradeOf(v) {
  const n = Number(v) || 0;
  for (const x of GRADES) if (n >= x.min) return x.g;
  return 'D';
}

export function pressureGradeOf(v) {
  const n = Number(v) || 0;
  for (const x of PRESSURE_GRADES) if (n >= x.min) return x;
  return PRESSURE_GRADES[PRESSURE_GRADES.length - 1];
}

const clamp = (n) => Math.max(0, Math.min(STAT_MAX, Math.round(n)));

const defOf = (id) => STAT_DEFS.find(d => d.id === id);

/* 从 state.materials 算派生量。state 不传就只重算不取值。 */
function derive(materials) {
  const mats = Array.isArray(materials) ? materials : [];
  const key = KEY_MATERIALS.filter(id => mats.includes(id)).length;
  const total = mats.length;

  let weight = 0;
  for (const id of mats) {
    const m = MATERIALS[id];
    if (!m) continue;
    weight += STATUS_WEIGHT[m.status] || 0;
  }

  const evidence = clamp(100 * (0.7 * (key / KEY_MATERIALS.length)
    + 0.3 * Math.min(1, total / MATERIAL_TARGET)));
  const verify = clamp(100 * Math.min(1, weight / VERIFY_TARGET));

  return { evidence, verify, key, total, weight };
}

export const stats = {
  values: {},
  listeners: new Set(),
  detail: { key: 0, keyTotal: KEY_MATERIALS.length, total: 0, weight: 0 },

  init(seed) {
    const src = seed || {};
    for (const d of STAT_DEFS) {
      const v = src[d.id] != null ? src[d.id] : (STAT_SEED[d.id] || 0);
      this.values[d.id] = clamp(v);
    }
    return this;
  },

  get(id) {
    return this.values[id] || 0;
  },

  grade(id) {
    const d = defOf(id);
    if (d && d.inverse) return pressureGradeOf(this.get(id)).g;
    return gradeOf(this.get(id));
  },

  /* 全部属性一次给齐，方便界面渲染 */
  list() {
    return STAT_DEFS.map(d => {
      const value = this.get(d.id);
      if (d.inverse) {
        const p = pressureGradeOf(value);
        return { ...d, value, grade: p.g, cls: p.cls };
      }
      const g = gradeOf(value);
      return { ...d, value, grade: g, cls: g };
    });
  },

  /* 派生量重算：材料变了就调它。返回值是这一轮的变化。 */
  sync(state) {
    const d = derive(state && state.materials);
    this.detail = {
      key: d.key, keyTotal: KEY_MATERIALS.length,
      total: d.total, weight: d.weight
    };
    const changed = [];
    for (const id of ['evidence', 'verify']) {
      const before = this.values[id] || 0;
      const after = d[id];
      if (before !== after) {
        this.values[id] = after;
        changed.push({ id, before, after, diff: after - before, source: 'derive' });
      }
    }
    for (const c of changed) this.emit(c);
    return changed;
  },

  /* 改数值。source 记下来是为了排查「这个数是从哪来的」。
     派生量不接受 add —— 想涨证据只能去拿材料。返回实际变化量。 */
  add(id, delta, source) {
    const d = defOf(id);
    if (!d || d.derived) return 0;
    const before = this.values[id];
    const after = clamp(before + (Number(delta) || 0));
    this.values[id] = after;
    const diff = after - before;
    if (diff !== 0) this.emit({ id, before, after, diff, source: source || '' });
    return diff;
  },

  set(id, value, source) {
    const d = defOf(id);
    if (!d || d.derived) return 0;
    return this.add(id, (Number(value) || 0) - this.values[id], source);
  },

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  },

  emit(detail) {
    for (const fn of [...this.listeners]) {
      try { fn(detail); } catch (e) { /* 界面回调出错不该影响剧情推进 */ }
    }
  },

  /* 存档用：只存数值，不存监听器 */
  serialize() {
    return { ...this.values };
  },

  restore(data) {
    return this.init(data || {});
  }
};
