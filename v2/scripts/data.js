/* =========================================================
   v2 共享数据源
   启动器与游戏本体读同一份数据，杜绝写死数值。
   · 版本号 / 更新说明 → ../dist/version.json（fetch，失败回退内置）
   · 进度 / 资源 / 特征码 → localStorage 真实存档
   ========================================================= */

const K = {
  save: 'zbnx.save.0',          // 自动存档槽
  progress: 'zbnx.progress',
  settings: 'zbnx.settings',
  identity: 'zbnx.identity',    // 特征码等（新）
  rewards: 'zbnx.rewards',      // 邮件领取奖励账本（跨存档累计，进游戏后 getResources 叠加）
  noticeRead: 'zbnx.notice.read' // 公告已读 id 集合：只有未读的才显示红点
};

/* ---------- 公告已读状态（真实本地记录） ---------- */
export function getNoticeRead() {
  const arr = readJSON(K.noticeRead, []);
  return new Set(Array.isArray(arr) ? arr : []);
}
export function markNoticeRead(id) {
  if (!id) return;
  const set = getNoticeRead();
  if (set.has(id)) return;
  set.add(id);
  try { localStorage.setItem(K.noticeRead, JSON.stringify([...set])); } catch (e) {}
}

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) { return fallback; }
}

/* ---------- 版本信息（异步，从 version.json 读） ---------- */
let _version = null;
export async function loadVersion() {
  if (_version) return _version;
  /* 真机（APK）里页面跑在 file:// 下：Android WebView 会拒绝 fetch(file://…)，
     就算 WebSettings 开了 allowFileAccessFromFileURLs 也一样（MuMu 实机日志抓到）。
     打包时 build/make-www.mjs 会把 dist/version.json 内联成 window.__ZB_VERSION__，
     这里优先读它；源码版（http 或本地开发服务器）仍走 fetch。 */
  const inline = (typeof window !== 'undefined' && window.__ZB_VERSION__) || null;
  const fallback = inline || { content: '0.7.3.0', shell: '0.7.3.0', notes: [] };
  if (typeof location === 'undefined' || location.protocol !== 'file:') {
    try {
      // 打包版 www 根直接读 ./version.json；源码版在 v2/ 下先读 ../dist/version.json。
      const packaged = (typeof window !== 'undefined' && window.__ZB_ASSET_PREFIX === './')
        || /game\.html|\/www\/$/.test(location.pathname);
      const paths = packaged ? ['./version.json'] : ['../dist/version.json', './version.json'];
      for (const p of paths) {
        try {
          const r = await fetch(p, { cache: 'no-store' });
          if (r.ok) { _version = await r.json(); return _version; }
        } catch (e) { /* 试下一个 */ }
      }
    } catch (e) {}
  }
  _version = fallback;
  return _version;
}

/* ---------- 玩家进度（真实存档） ---------- */
/* ---------- 任务目标演进时间线（真实数据源：V1 剧情里的 goal 节点） ----------
   直接读 V1 第一章 nodes 里所有 {t:'goal'} 节点，按 progress 排序。
   剧情脚本一旦改动，这里自动跟着变，不维护第二份手写清单。 */
import ch1 from '../../scripts/data/ch1.js';

export function getGoalTimeline() {
  const steps = [];
  // 通用深遍历：goal 节点散落在 nodes、hubActions 等多个数组里，不能只走 nodes/actions
  const walk = x => {
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (x && typeof x === 'object') {
      if (x.t === 'goal') {
        steps.push({
          title: x.title || '',
          progress: Math.round((Number(x.progress) || 0) * 100),
          note: x.note || ''
        });
      }
      Object.values(x).forEach(walk);
    }
  };
  walk(ch1);
  steps.sort((a, b) => a.progress - b.progress);
  return steps;
}

export function getProgress() {
  const save = readJSON(K.save, null);
  const prog = readJSON(K.progress, { chapters: [], sides: {} });
  const id = readJSON(K.identity, { code: '0928001' });
  return {
    code: id.code || '0928001',
    level: 1 + (prog.chapters || []).length,
    levelMax: 100,
    xp: save ? Math.min(2400, (prog.chapters || []).length * 400) : 0,
    xpMax: 2400,
    chaptersDone: (prog.chapters || []).slice(),
    hasSave: !!save,
    dayLabel: save?.dayLabel || '九月一日 · 周一',
    dayShort: (() => { const m = /(\d+)月(\d+)日/.exec(save?.dayLabel || ''); return m ? `${m[1].padStart(2,'0')}/${m[2].padStart(2,'0')}` : '09/01'; })(),
    week: /周[一二三四五六日]/.exec(save?.dayLabel || '')?.[0] || '周一',
    chapters: Math.max(0, ['ch0','ch1','ch2','ch3','ch4','ch5','ch6'].indexOf(save?.story || 'ch0')),
    place: save?.state?.place || '教室',
    ap: save?.state?.ap ?? 4,
    apMax: save?.state?.apMax ?? 4,
    // 阶段目标：V1 剧情把 {title, progress(0-1), note} 写进 state.goal，V2 读同一存档。
    // 无存档/剧情未写入时留空串，界面走占位说明；progress 转成 0-100 百分比供 width 用。
    goalTitle: save?.state?.goal?.title || '',
    goalProgress: Math.round((save?.state?.goal?.progress ?? 0) * 100),
    goalNote: save?.state?.goal?.note || ''
  };
}

/* ---------- 玩家身份（真实来源：zbnx.settings.protagonist，与游戏本体同一字段） ----------
   男主 female? 由玩家在设置里选；首次未选=没有数据 → 明确返回 null，界面走问号占位。
   绝不写死「我 + 女主头像」。 */
export function getPlayerIdentity() {
  const settings = readJSON(K.settings, null);
  if (!settings || !settings.protagonist) return null; // 从未玩过 / 没选过 → 无数据
  return settings.protagonist === 'female'
    ? { gender: 'female', name: '她', avatar: '../assets/characters/lin_female.webp' }
    : { gender: 'male',   name: '我', avatar: '../assets/characters/lin_male_avatar.webp' };
}

/* ---------- 菜单头像（真实字段 zbnx.settings.menuAvatar） ----------
   游戏内菜单卡展示的头像：玩家从现有角色里挑，不支持自定义上传。
   未选过 → 回退到主角身份头像；不破坏游戏本体 protagonist 字段。 */
export function getMenuAvatar() {
  const s = readJSON(K.settings, {});
  return s.menuAvatar || null; // 存的是角色 sprite 文件名
}
export function setMenuAvatar(sprite) {
  const s = readJSON(K.settings, {});
  if (sprite) s.menuAvatar = sprite; else delete s.menuAvatar;
  try { localStorage.setItem(K.settings, JSON.stringify(s)); } catch (e) {}
  return s;
}

/* ---------- 六维自身数值（照 stats.js：证据/核实/记录/分寸/压力/立场） ----------
   真实来源：存档 state.self；无存档时用 STAT_SEED 开局值。
   等级刻度也走 stats.js 的 GRADES / PRESSURE_GRADES，界面不自己造档位。 */
import { STAT_SEED, GRADES, PRESSURE_GRADES } from '../../scripts/core/stats.js';
import { getMaterial } from '../../scripts/data/materials.js';
import { setProtagonist } from '../../scripts/config/assets.js';
import { KEY_MATERIALS } from '../../scripts/core/judge.js';

function grade(v, inverse) {
  const n = Number(v) || 0;
  if (inverse) {
    for (const x of PRESSURE_GRADES) if (n >= x.min) return { g: x.g, cls: x.cls };
    return { g: '稳', cls: 'calm' };
  }
  for (const x of GRADES) if (n >= x.min) return { g: x.g, cls: x.g.toLowerCase() };
  return { g: 'D', cls: 'd' };
}

export function getSelfStats() {
  const save = readJSON(K.save, null);
  const self = save?.state?.self || {};
  const mats = save?.state?.materials || [];
  const defs = [
    { id:'evidence', name:'证据', icon:'◈', key:true },
    { id:'verify',   name:'核实', icon:'⌕' },
    { id:'record',   name:'记录', icon:'✎' },
    { id:'tact',     name:'分寸', icon:'◇' },
    { id:'pressure', name:'压力', icon:'↗', inverse:true },
    { id:'stance',   name:'立场', icon:'◆' }
  ];
  // 证据 / 核实是派生量（与 scripts/core/stats.js derive() 完全同公式），由手里材料算出
  const STATUS_WEIGHT = { verified: 1, corroborated: 0.75, pending: 0.35, hearsay: 0.2, conflict: 0 };
  const keyCount = KEY_MATERIALS.filter(id => mats.includes(id)).length;
  let weight = 0;
  mats.forEach(id => { const m = getMaterial ? getMaterial(id) : null; if (m) weight += STATUS_WEIGHT[m.status] || 0; });
  const clamp100 = n => Math.max(0, Math.min(100, Math.round(n)));
  const derived = {
    evidence: clamp100(100 * (0.7 * (keyCount / (KEY_MATERIALS.length || 1)) + 0.3 * Math.min(1, mats.length / 8))),
    verify: clamp100(100 * Math.min(1, weight / 4))
  };
  const rows = defs.map(d => {
    const v = d.derived || derived[d.id] !== undefined ? derived[d.id] : (self[d.id] ?? STAT_SEED[d.id] ?? 0);
    return { ...d, val:v, grade:grade(v, !!d.inverse) };
  });
  return {
    rows,
    keyMats: KEY_MATERIALS.filter(id => mats.includes(id)).length,
    keyMax: KEY_MATERIALS.length,
    materials: mats.length
  };
}

/* ---------- 人物档案（真实 CHARACTERS + 存档 state.stats，章节解锁笔记） ----------
   ref_05/06/07 三套界面的数据源：信赖/压力/立场走真实存档，不给假数值。
   中间 3D 换我方 2D 立绘；语音/CG 预留字段，无资源时明确标注「未收录」。 */
import { CHARACTERS, chapterIndex, charNowLine, charNotes } from '../../scripts/data/characters.js';

const SPRITE_FILE = {
  shen:'shen_yuan.webp', zhou:'zhou_yuqing.webp', chen:'teacher_chen.webp',
  xu:'classmate_xu.webp', zheng:'classmate_zheng.webp', luo:'luo_yizhou.webp',
  he:'he_yu.webp', sun:'sun_peng.webp', ma:'ma_wenjie.webp',
  wu:'wu_jianguo.webp', zyi:'zhou_yi.webp', fu:'fu_yisheng.webp'
};
const STANCE_LABEL = { unclear:'尚不明朗', support:'偏向支持', neutral:'中立', resist:'抵触' };

export function getCharacters() {
  const save = readJSON(K.save, null);
  const state = save?.state || {};
  const ci = chapterIndex(state);
  return Object.values(CHARACTERS).map(c => {
    const st = state.stats?.[c.id] || {};
    return {
      id: c.id, name: c.name, role: c.role, intro: c.intro,
      sprite: SPRITE_FILE[c.id] || 'lin_male.webp',
      met: !!(state.flags?.[c.metFlag] || ci > 0),
      now: charNowLine(state),
      notes: charNotes(c, state),
      trust: st.trust ?? 0, pressure: st.pressure ?? 0,
      stance: STANCE_LABEL[st.stance] || st.stance || '未接触'
    };
  });
}

/* ---------- 资源数值（我方游戏设定：证据 / 线索） ---------- */
export function getResources() {
  const save = readJSON(K.save, null);
  const st = save?.state || {};
  const rw = readJSON(K.rewards, { evidence: 0, clues: 0 });
  return {
    evidence: (st.self?.evidence ?? 0) + (rw.evidence ?? 0),
    clues: (st.materials || []).length + (rw.clues ?? 0)
  };
}

/* ---------- 邮件领奖真实进账（独立账本，不是假按钮） ----------
   reward 文案来自兑换码表（"线索 ×3"/"证据 ×2"），解析数量累加到 zbnx.rewards。
   独立账本：不依赖存档是否已存在，领取即时生效且跨存档保留；
   getResources 会叠加它，进游戏 HUD 立刻反映。不污染 materials 数组。 */
export function grantReward(text) {
  const n = Number(/[×x]\s*(\d+)/i.exec(text || '')?.[1] || 0);
  if (!n) return false;
  const rw = readJSON(K.rewards, { evidence: 0, clues: 0 });
  if (/证据/.test(text)) rw.evidence = (rw.evidence ?? 0) + n;
  else if (/线索/.test(text)) rw.clues = (rw.clues ?? 0) + n;
  else return false;
  try { localStorage.setItem(K.rewards, JSON.stringify(rw)); } catch (e) { return false; }
  return true;
}

/* ---------- 邮件列表持久化：已读 / 已领取 / 删除 ---------- */
export function saveMails(list) {
  try { localStorage.setItem('zbnx.mails', JSON.stringify(list)); } catch (e) {}
}

/* ---------- 设置（真实读写 localStorage，不造假控件） ---------- */
const SETTINGS_DEFAULT = {
  // V1 真实字段（与 CONFIG.defaultSettings 对齐，设置页读写同一份）
  textSpeed:'normal', autoSpeed:1, bgmVolume:0.55, sfxVolume:0.5, bgmOn:true,
  skipUnreadAsk:true, showPlaceTag:true, dlgScale:1, motion:'full', nightMode:false,
  glassMode:true, glassAlpha:0, screenMode:'landscape', safePad:0, protagonist:'male', showPlayerSprite:true,
  muteOnBg:true,
  // v2 引擎仍用到的兼容字段（打字速度 0-100）
  textSpeedNum:50, reduceMotion:false, auto:false,
  fontFamily:'misans'  // 2026-12-27 主人定：正文 100% MiSans，H7GBK 已移除
};
export const SETTINGS_DEFAULTS = SETTINGS_DEFAULT;
export function getSettings() { return { ...SETTINGS_DEFAULT, ...readJSON(K.settings, {}) }; }
export function setSetting(key, value) {
  const s = getSettings(); s[key] = value;
  try { localStorage.setItem(K.settings, JSON.stringify(s)); } catch (e) {}
  applySettings(s);
  // 设置与 V1 共用同一份 zbnx.settings 字段（bgmVolume/sfxVolume/bgmOn…），
  // 直接推给真实 AudioManager 即可，无需二次换算（那会把真值覆盖成 0）。
  window.__v2Audio?.setSettings?.(s);
  return s;
}
export function applySettings(s) {
  const root = document.documentElement;
  // 深色：night 类；v1/v2 都认这个类名
  root.classList.toggle('night', !!s.nightMode);
  document.body?.classList.toggle('night', !!s.nightMode);
  // 减弱动效（设置页「界面动画」开关存 motion:'reduced'|'full'，与 motion-off 类同步）
  const motionOff = s.motion === 'reduced' || !!s.reduceMotion;
  root.classList.toggle('reduce-motion', motionOff);
  document.body?.classList.toggle('motion-off', motionOff);
  // 主角性别同步给素材表，assetUrl('sprite','lin') 才能切对男女立绘
  setProtagonist(s.protagonist || 'male');
  // 音量与文字速度写进 CSS 变量，供音频/打字机消费。
  // textSpeed：V1 是 'slow'|'normal'|'fast'，v2 引擎按 0-100 读——统一换算。
  const speedNum = (typeof s.textSpeed === 'number') ? s.textSpeed
    : ({slow:10, normal:50, fast:80, instant:100}[s.textSpeed] ?? 50);
  root.style.setProperty('--text-speed', `${Math.max(40, 260 - speedNum * 2.2)}ms`);
  root.style.setProperty('--bgm-vol', String(Number(s.bgmVolume ?? 0.55)));
  root.style.setProperty('--sfx-vol', String(Number(s.sfxVolume ?? 0.5)));
  document.body?.classList.toggle('bg-muted', !!s.muteOnBg);
  // V1 真实界面字段：玻璃透明度、屏幕边距、动效、字号，全部落到 CSS 变量即时生效
  // 液态玻璃透明度：V1 的 applyGlassMode 用 --lg-alpha 控制玻璃底色（tokens.css 里 rgb(... / calc(var(--lg-alpha) * …))），
  // 这里此前只写了模糊倍率 --lg-blur-k、根本没写 --lg-alpha → 滑块拖动不生效。
  const ga = Number(s.glassAlpha ?? 0);
  root.style.setProperty('--lg-alpha', String(Math.max(0.35, 1 - ga / 100)));
  document.body?.classList.toggle('glass-loose', ga > 0);
  root.style.setProperty('--lg-blur-k', String(1 + ga / 100));
  root.style.setProperty('--safe-pad', `${Number(s.safePad ?? 0)}px`);
  root.style.setProperty('--dlg-size', String(Number(s.dlgScale ?? 1)));
  // 字体唯一母版：MiSans（标题展示适量钉钉进步体由 game-ui.css 定义），不再提供 H7GBK 切换
  root.style.setProperty('--font-main', '"MiSans",-apple-system,"PingFang SC","Microsoft YaHei",sans-serif');
  // 真实生效的界面开关：地点标签显隐
  const dlgPlace = document.querySelector('#dlgPlace');
  if (dlgPlace) dlgPlace.hidden = s.showPlaceTag === false;
}

/* ---------- 写回（兑换码奖励等） ---------- */
export function pushMail(mail) {
  const key = 'zbnx.mails';
  const list = readJSON(key, []);
  list.unshift(mail);
  try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) {}
  return list;
}
export function getMails() {
  return readJSON('zbnx.mails', []);
}

/* ---------- 兑换码表（真实校验，不写死在界面） ---------- */
const CODES = {
  /* 内测欢迎码（主人指定）：兑换后收到一封欢迎邮件，零数值奖励，纯系统通知 */
  'ZHOUMOBUBUKE': {
    reward: null,
    mail: {
      from: '周报编辑部',
      title: '欢迎来到《不属于我的周末》',
      body: '你好，\n\n欢迎来到高一（2）班。这是一段关于"周末为什么要上课"的调查。\n这里的每一条线索都要自己去找、自己去核实；你留下的每一份材料，都会在最后派上用场。\n\n先从通知和报名表开始吧。它们看起来一样，但仔细看并不一样。\n\n—— 周报编辑部'
    }
  },
  'WEEKEND2026': { reward: '线索 ×3', mail: { from: '系统', title: '兑换码奖励', body: '兑换成功，奖励已发放。' } },
  'MINT0421':    { reward: '证据 ×2', mail: { from: '系统', title: '兑换码奖励', body: '兑换成功，奖励已发放。' } }
};
/* ---------- 内测码表（真实校验，不写死在界面） ----------
   改这里即可增删/更换内测码；启动器进入游戏前按此表校验。 */
export const BETA_CODES = ['MINT2027'];   // 校验时不区分大小写，统一转大写比对

export function redeem(code) {
  const key = 'zbnx.redeemed';
  const done = readJSON(key, []);
  const c = String(code || '').trim().toUpperCase();
  if (!c) return { ok: false, msg: '请输入兑换码' };
  if (done.includes(c)) return { ok: false, msg: '该兑换码已使用' };
  const def = CODES[c];
  if (!def) return { ok: false, msg: '兑换码无效' };
  done.push(c);
  try { localStorage.setItem(key, JSON.stringify(done)); } catch (e) {}
  pushMail({ ...def.mail, date: new Date().toISOString().slice(0, 10), reward: def.reward, star: false });
  return { ok: true, msg: `兑换成功：${def.reward} 已发送至邮件` };
}
