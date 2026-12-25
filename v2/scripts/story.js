/* =========================================================
   v2 剧情桥接层：只保留接口与数据结构，不接入任何剧本。
   剧情数据后续注入 CHAPTERS / CHAPTER_ORDER 即可，无需重做引擎。
   ========================================================= */
import { CHARACTERS } from '../../scripts/data/characters.js';
import { MATERIALS, getMaterial } from '../../scripts/data/materials.js';
import { STAT_SEED } from '../../scripts/core/stats.js';
import { applyDecision } from '../../scripts/core/decisions.js';
import { decideEnding, ENDINGS } from '../../scripts/core/judge.js';
import { assetUrl } from '../../scripts/config/assets.js';

export const CHAPTER_ORDER = [];
export const CHAPTERS = {};

export function getChapter(id) { return CHAPTERS[id] || { id: id || '', nodes: [] }; }
export function nextChapterId(id) {
  const i = CHAPTER_ORDER.indexOf(id);
  return (i >= 0 && i < CHAPTER_ORDER.length - 1) ? CHAPTER_ORDER[i + 1] : null;
}
export function chapterTitle(id) {
  const c = CHAPTERS[id];
  return c ? `${c.title || ''} · ${c.name || ''}`.trim() : '';
}

const CHAR_MAP = {};
Object.values(CHARACTERS).forEach(c => { CHAR_MAP[c.id] = c; });
// 其余剧情登场角色名补全（zhouyi / 校医 / 语文老师 / 英语老师 / 爸妈等由节点 name 字段提供）
const EXTRA_NAMES = { lin: '林知序', unk: '？？？', mom: '妈妈', dad: '爸爸' };

export function speakerName(node) {
  if (node.name) return node.name;
  const w = node.who || '';
  return CHAR_MAP[w]?.name || EXTRA_NAMES[w] || (w === 'lin' ? '林知序' : w);
}

/** 角色立绘完整 URL（走 assetUrl，自动适配源码 ../assets 与打包 ./assets，且支持主角性别切换） */
export function spriteUrlFor(idOrFile) {
  if (!idOrFile) return '';
  if (/\.webp$/.test(idOrFile) && idOrFile.includes('.')) {
    // 传的是文件名（如 shen_yuan.webp）：反查角色 id
    const hit = Object.values(CHAR_MAP).find(c => assetUrl('sprite', c.id)?.endsWith(idOrFile));
    if (hit) return assetUrl('sprite', hit.id);
    const pref = (typeof window !== 'undefined' && window.__ZB_ASSET_PREFIX) || '../';
    return pref + 'assets/characters/' + idOrFile;
  }
  const u = assetUrl('sprite', idOrFile);
  if (u) return u;
  const pref = (typeof window !== 'undefined' && window.__ZB_ASSET_PREFIX) || '../';
  return pref + 'assets/characters/lin_male.webp';
}

export function bgUrlFor(bgIdOrSrc) {
  const pref = (typeof window !== 'undefined' && window.__ZB_ASSET_PREFIX) || '../';
  if (!bgIdOrSrc) return pref + 'assets/backgrounds/bg_classroom_dusk.webp';
  if (/\.webp$/.test(bgIdOrSrc) && !bgIdOrSrc.includes('/')) return pref + 'assets/backgrounds/' + bgIdOrSrc;
  const u = assetUrl('background', bgIdOrSrc);
  if (u) return u;
  if (bgIdOrSrc.startsWith('assets/')) return pref + bgIdOrSrc;
  return pref + 'assets/backgrounds/bg_classroom_dusk.webp';
}

/** 新建完整剧情状态（与 V1 createState 同构，确保人物档案/材料/六维/结局判定全部读得到） */
export function newStoryState() {
  const stats = {};
  Object.keys(CHAR_MAP).forEach(id => {
    stats[id] = { trust: 25, pressure: 30, stance: 'unclear' };
  });
  // V1 角色初始信赖基准（与 scripts/core/state.js 对齐）
  stats.shen = { trust: 40, pressure: 55, stance: 'unclear' };
  stats.zhou = { trust: 35, pressure: 30, stance: 'support' };
  stats.chen = { trust: 40, pressure: 60, stance: 'unclear' };
  stats.luo = { trust: 30, pressure: 20, stance: 'neutral' };
  stats.he = { trust: 25, pressure: 70, stance: 'resist' };
  return {
    chapterId: 'ch0',
    dayLabel: '九月一日 · 周一',
    ap: 4, apMax: 4,
    flags: {},
    self: { ...STAT_SEED },
    stats,
    materials: [],
    chats: [],
    choices: [],
    visits: {},
    chaptersDone: [],
    notes: [],
    goal: null,
    place: '薄荷中学',
    hubActive: false
  };
}

/** 合并已有存档 state（保留已读进度、材料、送礼信赖），补齐新字段 */
export function hydrateStoryState(rawState) {
  const base = newStoryState();
  if (!rawState || typeof rawState !== 'object') return base;
  const out = { ...base, ...rawState };
  out.flags = { ...base.flags, ...(rawState.flags || {}) };
  out.self = { ...base.self, ...(rawState.self || {}) };
  out.stats = { ...base.stats };
  Object.keys(base.stats).forEach(k => {
    out.stats[k] = { ...base.stats[k], ...(rawState.stats?.[k] || {}) };
  });
  out.materials = Array.isArray(rawState.materials) ? rawState.materials.slice() : [];
  out.notes = Array.isArray(rawState.notes) ? rawState.notes.slice() : [];
  out.choices = Array.isArray(rawState.choices) ? rawState.choices.slice() : [];
  out.visits = { ...(rawState.visits || {}) };
  return out;
}

export function applySelfChange(state, key, delta) {
  if (!key || typeof delta !== 'number') return 0;
  if (key === 'evidence' || key === 'verify') return 0;   // 派生量只由材料算，不存 state.self
  const cur = Number(state.self[key] ?? STAT_SEED[key] ?? 0);
  const next = Math.max(0, Math.min(100, cur + delta));
  state.self[key] = next;
  return next - cur;
}

export function applyMaterialGain(state, id) {
  if (!id) return false;
  state.materials = Array.isArray(state.materials) ? state.materials : [];
  if (state.materials.includes(id)) return false;
  state.materials.push(id);
  return true;
}

export function handleOptionEffects(state, chapterId, opt) {
  if (!opt) return;
  if (Array.isArray(opt.effects)) {
    // V1 契约：effects 是数组 [{mat, flag, value, stat, trust, pressure, stance, self, note}]
    opt.effects.forEach(e => {
      if (!e || typeof e !== 'object') return;
      if (e.mat) applyMaterialGain(state, e.mat);
      if (e.flag) state.flags[e.flag] = e.value === undefined ? true : e.value;
      if (e.stat && state.stats?.[e.stat]) {
        const st = state.stats[e.stat];
        if (typeof e.trust === 'number') st.trust = Math.max(0, Math.min(100, st.trust + e.trust));
        if (typeof e.pressure === 'number') st.pressure = Math.max(0, Math.min(100, st.pressure + e.pressure));
        if (e.stance) st.stance = e.stance;
      }
      if (e.self) {
        if (e.self.id && typeof e.self.v === 'number') applySelfChange(state, e.self.id, e.self.v);
        Object.entries(e.self).forEach(([k, v]) => { if (typeof v === 'number') applySelfChange(state, k, v); });
      }
      if (e.note && !state.notes.includes(e.note)) state.notes.push(e.note);
    });
  } else if (opt.effects && typeof opt.effects === 'object') {
    Object.entries(opt.effects).forEach(([k, v]) => { if (typeof v === 'number') applySelfChange(state, k, v); });
  }
  if (opt.self && typeof opt.self === 'object') {
    if (opt.self.id && typeof opt.self.v === 'number') applySelfChange(state, opt.self.id, opt.self.v);
    Object.entries(opt.self).forEach(([k, v]) => { if (typeof v === 'number') applySelfChange(state, k, v); });
  }
  applyDecision(state, chapterId, opt.text || '', (k, v) => applySelfChange(state, k, v));
}

export function judgeEnding(state) {
  try { return decideEnding(state); } catch (e) { return 'silence'; }
}
export function endingInfo(id) { return ENDINGS[id] || { name: id || '结局', kind: '结局' }; }
export { getMaterial, MATERIALS, CHAR_MAP };

/* ---------- 存档读写（自动槽 0 + 手动槽 1/2/3） ---------- */
export function readSaveSlot(slot) {
  try { return JSON.parse(localStorage.getItem('zbnx.save.' + slot) || 'null'); } catch (e) { return null; }
}
export function writeSaveSlot(slot, payload) {
  try { localStorage.setItem('zbnx.save.' + slot, JSON.stringify(payload)); return true; } catch (e) { return false; }
}
export function writeCurrentSave({ vn, state, dayLabel, manualSlot = null }) {
  const snap = vn.snapshot();
  const last = vn.history?.[vn.history.length - 1];
  const old = readSaveSlot(0) || {};
  const mergedState = { ...state };
  // 把 state.place 同步好供地图/HUD 使用
  mergedState.place = vn.scene?.place || state.place || old.state?.place || '薄荷中学';
  if (dayLabel) { state.dayLabel = dayLabel; }
  const payload = {
    ...old,
    v: 1, ts: Date.now(),
    story: snap.id,
    chapterTitle: chapterTitle(snap.id),
    dayLabel: state.dayLabel || dayLabel || old.dayLabel || '九月一日',
    preview: last ? `${last.who ? last.who + '：' : ''}${last.text}`.slice(0, 40) : '',
    snapshot: snap,
    state: mergedState
  };
  if (manualSlot !== null) writeSaveSlot(manualSlot, payload);
  writeSaveSlot(0, payload);   // 同步自动档，继续游戏始终接最新进度
  return payload;
}
