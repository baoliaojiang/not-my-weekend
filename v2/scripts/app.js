/* v2 游戏本体：加载 → 主界面HUD →（系统菜单 / 行动 → 地图 → 对话 → 信件）。数值接真实数据源。 */
import { loadVersion, getProgress, getResources, getSelfStats, getMails, redeem,
         grantReward, saveMails,
         getSettings, setSetting, applySettings, getCharacters, SETTINGS_DEFAULTS,
         getPlayerIdentity, getMenuAvatar, setMenuAvatar, markNoticeRead } from './data.js';
import { APP_TITLES, RENDERERS, renderMail, renderNotice, renderMaterials, renderSchedule, renderAchieve, renderStory, renderShop, renderMap, mails, setVersionNotes, renderSettings, setSettingsGroup } from './views.js';
import { APP_ICON, iconSvg } from './icons.js';
import { VNEngine } from './engine.js';
import { runBoot, runPreload, runCgLoad } from './boot.js';
import { UpdateService } from './services.js';
import { AudioManager } from '../../scripts/core/audio.js';
import { setAssetPrefix, assetUrl, setProtagonist } from '../../scripts/config/assets.js';
import { CHAPTERS, CHAPTER_ORDER, getChapter, nextChapterId, chapterTitle, spriteUrlFor, bgUrlFor,
         newStoryState, hydrateStoryState, applySelfChange, applyMaterialGain, handleOptionEffects,
         judgeEnding, endingInfo, readSaveSlot, writeSaveSlot, writeCurrentSave } from './story.js';
setAssetPrefix(window.__ZB_ASSET_PREFIX || '../');
/* 问薄荷：复用 V1 现成的 AI 接口 + 薄荷人格 + 知识库，不自己发明人格/协议。
   AI 未开启或未配置时明确提示，绝不假装能用。 */
import { aiChat, aiConfigured } from '../../scripts/core/ai.js';
import { getMaterial } from '../../scripts/data/materials.js';
import { buildAssistantSystem, ASSISTANT_NAME } from '../../scripts/data/assistant.js';

/* v2 真实音频：接 V1 同款 AudioManager，设置页音量改动即时生效。
   资源路径按 V1 约定（assetUrl 从 scripts 层解析）。 */
const v2Audio = new AudioManager(getSettings());
/* 前后台音乐：启动器/外壳（Android onPause、Electron blur）会调 __ZB_appPause/__ZB_appResume，
   浏览器切标签/最小化走 visibilitychange/pagehide。退到后台必须真的挂起音频，回前台接着放。 */
const v2EnterBackground = () => { try { v2Audio.suspendAll(); } catch (e) {} };
const v2LeaveBackground = () => { try { v2Audio.resumeAll(); } catch (e) {} };
document.addEventListener('visibilitychange', () => { if (document.hidden) v2EnterBackground(); else v2LeaveBackground(); });
window.addEventListener('pagehide', v2EnterBackground);
window.__ZB_appPause = () => { v2EnterBackground(); return 'paused'; };
window.__ZB_appResume = () => { v2LeaveBackground(); return 'resumed'; };
window.__v2Audio = v2Audio;

/* ============ 诊断日志环形缓冲（仅内存，最多 200 条；写入与导出均自动脱敏凭据） ============
   用途：测试阶段反馈定位，不上传、不落盘。只捕获告警/报错的类型、状态与堆栈，
   不记录剧情台词、AI 对话正文、请求体或存档内容；本机已填 Key 与通用凭据一律打码。 */
const RUNTIME_LOG = [];
const MAX_RUNTIME_LOG = 200;
const runtimeSecrets = () => {
  const out = [];
  try {
    const ai = JSON.parse(localStorage.getItem('zbnx.settings') || '{}')?.ai || {};
    for (const k of ['apiKey', 'searchKey']) if (typeof ai[k] === 'string' && ai[k].length >= 6) out.push(ai[k]);
  } catch (e) {}
  return out;
};
const redactLogText = s => {
  let t = String(s ?? '');
  for (const secret of runtimeSecrets()) if (secret) t = t.split(secret).join('[REDACTED]');
  return t
    .replace(/([?&](?:key|api_key|apikey|token|access_token|secret)=)[^&#\s]*/gi, '$1[REDACTED]')
    .replace(/(Authorization\s*[:=]\s*)(Bearer\s+)?[^\s,;"']+/gi, '$1[REDACTED]')
    .replace(/((?:api[_-]?key|apikey|search[_-]?key|access[_-]?token|token|secret|password)\s*[:=]\s*)[^\s,;"'&]+/gi, '$1[REDACTED]')
    .replace(/("(?:prompt|messages|content|system|query|answer|text)"\s*:\s*)(?:"(?:\\.|[^"\\])*"|\[[\s\S]{0,400}\]|\{[\s\S]{0,400}\})/gi, '$1"[REDACTED]"')
    .replace(/\b(sk-[A-Za-z0-9_-]{8,})\b/g, '[REDACTED]')
    .replace(/(https?:\/\/)[^/\s:@]+:[^@\s]+@/gi, '$1[REDACTED]@')
    .replace(/((?:[A-Za-z]:\\Users\\|file:\/\/\/[A-Za-z]:\/Users\/))[^/\s\\)]+/gi, '$1[USER]');
};
const pushRuntimeLog = (level, msg, extra='') => {
  RUNTIME_LOG.push({ ts:new Date().toISOString(), level,
    msg:redactLogText(msg).slice(0,600), extra:extra ? redactLogText(extra).slice(0,800) : '' });
  if (RUNTIME_LOG.length > MAX_RUNTIME_LOG) RUNTIME_LOG.splice(0, RUNTIME_LOG.length - MAX_RUNTIME_LOG);
};
window.__v2RuntimeLog = RUNTIME_LOG;
const _origConsoleErr = console.error.bind(console), _origConsoleWarn = console.warn.bind(console);
console.error = (...a) => { pushRuntimeLog('error', a.map(x => x instanceof Error ? (x.stack||x.message) : String(x)).join(' ')); _origConsoleErr(...a); };
console.warn  = (...a) => { pushRuntimeLog('warn',  a.map(x => x instanceof Error ? (x.message) : String(x)).join(' ')); _origConsoleWarn(...a); };
window.addEventListener('error', e => pushRuntimeLog('error', e.message || 'unknown error', `${e.filename||''}:${e.lineno||0}`));
window.addEventListener('unhandledrejection', e => pushRuntimeLog('error', 'unhandledrejection', e.reason?.stack || String(e.reason)));

/* ============ 立绘舞台 ============
   主角按当前选择的性别显示主角立绘并贴在对话框旁；其余说话人按名字稳定散列到
   我方现成立绘，保证同场不同人不会长得一样（不引入任何外部作品角色名）。 */
/* 立绘舞台（2026-12-15 修多人同台）：
   - 普通角色：同台累积，按「本场景段内后面还有没有台词」退场（retireUnused），
     同台最多 4 个（超过先撤最久没说话的），避免台上堆七八个互相遮挡。
   - 主角(is-self)：只在他说话时出现（贴在对话框旁），说完即收起。
   - 位置/高度由 JS 按人数给每个普通角色算内联 left/height（1人居中 / 2人左右 /
     3人左中右 / 4人均分），data-count 只数普通角色——主角不参与缩放与排布。
   - DOM 增量更新：已在上台的角色复用节点，只有新上台的才播入场动画，不整块重建。 */
const MAX_ON_STAGE = 4;
const SPRITE_FALLBACK = [
  'shen_yuan.webp', 'zhou_yuqing.webp', 'teacher_chen.webp', 'classmate_xu.webp',
  'classmate_zheng.webp', 'luo_yizhou.webp', 'he_yu.webp', 'sun_peng.webp',
  'ma_wenjie.webp', 'wu_jianguo.webp', 'zhou_yi.webp', 'fu_yisheng.webp'
];
const SpriteStage = {
  onStage: [],  // [{ id, self, last }] 当前在场，按上场顺序
  clear() { this.onStage = []; const box = $('#vnSprites'); if (box) { box.dataset.sig = ''; box.innerHTML = ''; } },
  ensure(id, self, idx) {
    if (!id) return;
    let it = this.onStage.find(x => x.id === id);
    if (!it) { it = { id, self: !!self, last: idx ?? 0 }; this.onStage.push(it); }
    else { if (self) it.self = true; if (idx != null) it.last = idx; }
    // 同台普通角色最多 MAX_ON_STAGE 个：超了先撤最久没说话的
    const others = this.onStage.filter(x => !x.self);
    if (others.length > MAX_ON_STAGE) {
      const drop = others.slice().sort((a, b) => a.last - b.last)[0];
      this.onStage = this.onStage.filter(x => x !== drop);
    }
  },
  remove(id) { this.onStage = this.onStage.filter(x => x.id !== id); },
  /* 旁白/退场：只保留「本场景段内后面还会说话」的人（扫描到下一个 bg/date/mark 为止，
     不再看 120 个节点把整段里 11 个说话人全留住）。主角由 speakingId 单独控制。 */
  retireUnused() {
    const nodes = vn?.nodes || [];
    const idx = vn?.index ?? 0;
    const upcoming = new Set();
    for (let i = idx + 1; i < nodes.length; i++) {
      const n = nodes[i]; if (!n) continue;
      if (n.t === 'bg' || n.t === 'date' || n.t === 'mark') break;  // 场景分段边界
      if (n.t === 'hide' && n.all) break;
      if (n.t === 'say' && n.who) upcoming.add(n.who);
      if (n.t === 'show' && n.id) upcoming.add(n.id);
    }
    this.onStage = this.onStage.filter(x => x.self || upcoming.has(x.id));
  },
  /* 立绘 URL：主角 id='lin' 或 isSelf 走 assetUrl('sprite','lin') 自动按性别分流；其余按角色 id 查 SPRITES */
  urlOf(id, self) {
    if (self || id === 'lin') return assetUrl('sprite', 'lin');
    const u = assetUrl('sprite', id);
    if (u) return u;
    const pre = (typeof window !== 'undefined' && window.__ZB_ASSET_PREFIX) || '../';
    return pre + 'assets/characters/' + SPRITE_FALLBACK[0];
  },
  fileOf(id, self) {
    const u = this.urlOf(id, self);
    return u.split('/').pop();
  },
  layoutOf(n) {
    const table = {
      1: { h: 66, xs: [50] },
      2: { h: 64, xs: [30, 70] },
      3: { h: 60, xs: [19, 50, 81] },
      4: { h: 54, xs: [14, 38, 62, 86] }
    };
    return table[Math.min(MAX_ON_STAGE, Math.max(1, n))] || table[MAX_ON_STAGE];
  },
  /* closeupId：展示物出现时，当前说话人改用「贴对话框左边的半身特写」
     （与主角 is-self 同一套位置，但用说话人自己的立绘；展示结束自动恢复场景站位）。 */
  render(box, speakingId, closeupId) {
    if (!box) return 0;
    const list = this.onStage;
    const isClose = id => !!closeupId && id === closeupId;
    const selfOf = x => !!x.self || isClose(x.id);
    const others = list.filter(x => !selfOf(x));
    const n = others.length;
    const sig = list.map(x => x.id + (selfOf(x) ? 's' : '')).join('|');
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      const keyOf = (id, self) => id + (self ? 's' : '');
      const keep = new Set(list.map(x => keyOf(x.id, selfOf(x))));
      // 移除已下场的节点（保留仍在台上的 DOM，避免重播动画、避免主角闪动）
      [...box.children].forEach(el => {
        if (!keep.has(keyOf(el.dataset.id || '', el.classList.contains('is-self')))) el.remove();
      });
      const { h, xs } = this.layoutOf(n);
      list.forEach(x => {
        const self = selfOf(x);
        const key = keyOf(x.id, self);
        let el = [...box.children].find(c => keyOf(c.dataset.id || '', c.classList.contains('is-self')) === key);
        if (!el) {
          el = document.createElement('img');
          el.className = 'vn-sprite' + (self ? ' is-self' : ' is-in');
          el.alt = ''; el.draggable = false;
          el.dataset.id = x.id;
          el.src = this.urlOf(x.id, self);
          box.appendChild(el);
        }
        if (!self) {
          const idx = others.findIndex(y => y.id === x.id);
          el.style.left = (xs[idx] ?? 50) + '%';
          el.style.height = h + '%';
        }
      });
      box.querySelectorAll('.vn-sprite').forEach(im => { im.onerror = () => { im.style.opacity = '0'; }; });
      box.dataset.count = String(n);   // 只数普通角色：主角不参与 height 缩放（此前主角被放大）
    }
    // 主角只在自己说话时可见；普通角色永远可见
    box.querySelectorAll('.vn-sprite.is-self').forEach(el =>
      el.classList.toggle('is-off', el.dataset.id !== speakingId));
    return list.filter(x => !selfOf(x) || x.id === speakingId).length;
  }
};
let vn = null;
/* 剧情对话页左下数值 HUD：跟数值页同款，数据来自存档真实 state.self。 */
function fillVNStats() {
  const rail = $('#vnStatRail'); if (!rail) return;
  const s = getSelfStats();
  rail.innerHTML = s.rows.map(x =>
    `<div class="sr-row${x.key ? ' is-key' : ''}${x.inverse ? ' is-inverse' : ''}">
       <span class="sr-ico">${x.icon}</span><span class="sr-name">${x.name}</span>
       <span class="sr-val">${x.val}</span><em class="sr-g g-${x.grade.cls}">${x.grade.g}</em>
     </div>`).join('');
}

/* ---------- 剧情驱动数值：self 节点 → 存档 state.self（照 V1 ch1.js / stats.js） ----------
   累积量 record/tact/pressure/stance 由剧情改；证据/核实是派生量，剧情改不了（忽略）。
   数值真正写进 zbnx.save.0，回主界面数值页会看到变化，不是飘字假动画。 */
const SELF_LABELS = { record:'记录', tact:'分寸', pressure:'压力', stance:'立场' };
const SELF_SEED   = { record:0, tact:50, pressure:35, stance:15 };
function readSelf() {
  try { return JSON.parse(localStorage.getItem('zbnx.save.0') || 'null')?.state?.self || {}; }
  catch (e) { return {}; }
}
function persistStory(extra = {}) {
  if (!storyState) return;
  try { writeCurrentSave({ vn, state: storyState, dayLabel: extra.dayLabel }); } catch (e) {}
}
function applyStorySelf(node) {
  if (!node || !storyState) return;
  const parts = [];
  const KEYS = ['record', 'tact', 'pressure', 'stance'];
  KEYS.forEach(k => {
    if (typeof node[k] === 'number' && node[k] !== 0) {
      const applied = applySelfChange(storyState, k, node[k]);
      if (applied) parts.push(`${SELF_LABELS[k]} ${applied > 0 ? '+' : ''}${applied}`);
    }
  });
  if (node.id && typeof node.v === 'number') {
    if (node.id === 'evidence' || node.id === 'verify') {
      parts.push(node.hint || (node.id === 'evidence' ? '证据线索 +1' : '核实线索 +1'));
    } else if (SELF_LABELS[node.id]) {
      const applied = applySelfChange(storyState, node.id, node.v);
      if (applied) parts.push(`${SELF_LABELS[node.id]} ${applied > 0 ? '+' : ''}${applied}`);
    }
  }
  if (parts.length) {
    persistStory();
    showStatPop('状态变化', 1, parts.join(' · '));
    fillVNStats();
  } else if (node.hint) {
    showStatPop('线索', 1, node.hint);
  }
}
/* 剧情材料节点由引擎 onMat(node, done) 调用；展示「获得物品」后点确定再继续剧情 */
let _itemGetCloseCb = null;
function applyStoryMat(node, done) {
  const id = node?.id; if (!id) { done && done(); return; }
  const mats = storyState ? storyState.materials : (readSaveSafe()?.state?.materials || []);
  const fresh = !mats.includes(id);
  if (storyState) { applyMaterialGain(storyState, id); persistStory(); }
  fillVNStats();
  if (fresh) {
    _itemGetCloseCb = () => { done && done(); };
    showMaterialGet(id);
  } else {
    showStatPop('材料', 1, '材料已在手中');
    done && done();
  }
}

/* 剧情里数值变化的即时反馈（右上角飘一下，不挡对话）。 */
function showStatPop(name, diff, hint) {
  const host = $('#vnLayer'); if (!host || !diff) return;
  let pop = $('#vnStatPop');
  if (!pop) {
    pop = document.createElement('div'); pop.id = 'vnStatPop'; pop.className = 'vn-stat-pop';
    host.appendChild(pop);
  }
  const up = diff > 0;
  pop.textContent = hint || `${name} ${up ? '+' : ''}${diff}`;
  pop.classList.toggle('is-down', !up);
  pop.classList.remove('is-show');
  void pop.offsetWidth;               // 重启动画
  pop.classList.add('is-show');
  clearTimeout(pop._t);
  pop._t = setTimeout(() => pop.classList.remove('is-show'), 1900);
}

/* 剧情开头男女主选择窗口（照 V1 pickProtagonist）：两张脸卡 + 选完才开始。
   写 V1 真字段 zbnx.settings.protagonist，同时打标记避免每次都弹；设置里仍可随时改。 */
function openHeroPick() {
  const layer = $('#heroPick'); if (!layer) return;
  const cur = getPlayerIdentity()?.gender || 'male';
  $$('#heroPick .hero-card').forEach(c => c.classList.toggle('is-on', c.dataset.pick === cur));
  show('#heroPick');
}
let _heroPickDone = null;
function bindHeroPick() {
  $$('#heroPick .hero-card').forEach(card => card.addEventListener('click', () => {
    $$('#heroPick .hero-card').forEach(c => c.classList.toggle('is-on', c === card));
  }));
  $('#heroGo')?.addEventListener('click', () => {
    const on = $('#heroPick .hero-card.is-on') || $('#heroPick .hero-card');
    const gender = on?.dataset.pick || 'male';
    setSetting('protagonist', gender);
    setProtagonist(gender);
    try { localStorage.setItem('zbnx.heroPicked', '1'); } catch (e) {}
    hide('#heroPick');
    applyPlayerSprite();
    const cb = _heroPickDone; _heroPickDone = null;
    if (cb) cb();
    else if (vn) { vn.start(0); }
    maybeResumeVN();
  });
}

/* 场景配乐：剧情节点没有 music 节点，按 bg 场景 id 映射我方现成 BGM（V1 素材，不自己发明）。
   只在本作已有曲目里挑，缺曲目的场景沿用上一首，不制造 404。 */
const SCENE_BGM = {
  // 原 9 个
  bg_street_day:'city', bg_shop:'daily', bg_classroom:'classroom',
  bg_canteen:'canteen', bg_gate:'morning', bg_classroom_dusk:'sunset',
  bg_sky_dusk:'sunset', bg_bedroom:'room', bg_street_night:'night_street',
  // 补：新增场景 → 现有曲库（不发明新曲）
  bg_street_dusk:'sunset', bg_city_night:'night_street',
  bg_classroom_night:'night_street', bg_corridor:'classroom',
  bg_corridor_dawn:'morning', bg_corridor_dusk:'sunset', bg_corridor_night:'night_street',
  bg_gate_dusk:'sunset', bg_gate_night:'night_street', bg_hallway_end:'classroom',
  bg_home_living:'home', bg_commons:'daily', bg_commons_dusk:'sunset',
  bg_clubroom:'daydream', bg_studio:'office', bg_auditorium:'hall',
  bg_infirmary:'calm', bg_loading_couple:'playground', bg_town_day:'city'
};
function playSceneBgm(src) {
  const id = SCENE_BGM[String(src||'').replace(/\.webp$/, '')];
  if (id) { try { v2Audio.play(id); } catch (e) {} }
}

let storyState = null;
window.__storyState = null;   // 视图层（小卖部/调查）共享当前真实状态

/* 统一清掉所有覆盖层（场景切换/读档/回标题/新开剧情前必调） */
function closeAllOverlays() {
  layerStack.length = 0;
  document.body.classList.remove('page-open');
  const ids = ['#subLayer','#terminal','#charArchive','#sideLayer','#avatarLayer','#quitLayer',
    '#sysDialog','#itemGet','#affUp','#event','#actLayer','#choiceLayer','#dlgLayer','#letterLayer',
    '#mapLayer','#charIntro','#vnLogPanel','#heroPick','#vnChoices','#vnRestLayer','#vnCardLayer'];
  ids.forEach(sel => {
    const el = $(sel);
    if (!el) return;
    el._openToken = {};       // 作废所有在途 closeLayer 动画回调
    el.getAnimations?.().forEach(a => a.cancel());
    el.hidden = true;
    el.style.opacity = '';
    el.style.transform = '';
  });
  document.body.classList.remove('vn-clean');
  window.__syncUidTone?.();
}

function enterVNChrome() {
  closeAllOverlays();
  hide('#titleScreen'); hide('#startScreen'); hide('#loading'); hide('#boot2'); hide('#cgLoad');
  hide('#game'); hide('#event');
  show('#vnLayer');
  const hint = $('#vnHint'); if (hint) hint.textContent = '点击继续 · 空格推进 · 数字键选项';
}

function makeEngineHooks() {
  return {
    onNode: (n) => renderVNNode(n),
    onChoice: (n, sel) => renderVNChoice(n, sel),
    onChoiceDone: (i, text) => { hide('#vnChoices'); },
    onOption: (opt, node) => {
      if (storyState) { handleOptionEffects(storyState, vn?.chapter?.id, opt); persistStory(); }
    },
    onDate: (t) => { showVNDate(t); persistStory({ dayLabel: t }); },
    onSelf: (node) => applyStorySelf(node),
    onMat: (node, done) => applyStoryMat(node, done),
    onMusic: (id) => { if (id) { try { v2Audio.play(id); } catch (e) {} } },
    onSfx: (id) => { try { v2Audio.sfx?.(id); } catch (e) {} },
    onGoal: (node) => {
      if (storyState) {
        storyState.goal = { title: node.title || '', progress: Number(node.progress) || 0, note: node.note || '' };
        persistStory();
      }
    },
    onChatMsg: (node) => {
      try {
        const log = chatRead();
        log.push({ who: node.who || node.from || '同学', text: node.text || '', me: false, time: Date.now(), t: node.text || '' });
        chatWrite(log);
      } catch (e) {}
    },
    onAsk: (what, done) => {
      if (what === 'protagonist') {
        _heroPickDone = done;
        openHeroPick();
      } else done();
    },
    onCard: (node, done) => {
      showVNCard(node.text || '', done);
    },
    onRest: (node, done) => {
      // 段落休息：自动存档（合并完整 state）+ 剧情内小结卡，点「继续」推进，不碰 V1 数值页
      persistStory({ dayLabel: storyState?.dayLabel });
      flashSaved();
      showVNRest(node, done);
    },
    onHub: (node, done) => {
      if (!storyState || storyState.ap <= 0 || !vn?.chapter?.hubActions?.length) {
        if (storyState) storyState.hubActive = false;
        done && done({ leave: true });
        return;
      }
      storyState.hubActive = true;
      openHubUI(done);
    },
    onJudge: (st) => judgeEnding(st),
    onEnd: (chapter) => {
      hide('#vnChoices');
      if (storyState && vn) {
        storyState.chapterId = chapter?.id || storyState.chapterId;
        persistStory();
      }
      const nx = chapter?.id ? nextChapterId(chapter.id) : null;
      showVNChapterEnd(chapter, nx);
    },
    onState: (s) => {
      const a = $('#vnAuto'), k = $('#vnFast'), ex = $('#vnExit');
      if (a) a.classList.toggle('is-on', s.auto);
      if (k) { k.classList.toggle('is-on', s.skip); k.setAttribute?.('aria-pressed', String(!!s.skip)); }
      if (ex) { ex.classList.toggle('is-on', !!s.skip); ex.setAttribute?.('aria-pressed', String(!!s.skip)); }
      const tip = $('#vnAutoTip');
      if (tip) tip.hidden = !s.auto;
    }
  };
}

function mountChapter(chapterId, at = 0, snap = null, keepState = true) {
  const chapter = getChapter(chapterId);
  enterVNChrome();
  if (!keepState || !storyState) storyState = newStoryState();
  storyState.chapterId = chapter.id;
  window.__storyState = storyState;
  if (vn) vn.destroy();
  hideShowcase();
  SpriteStage.clear();
  hide('#vnChoices');
  hide('#vnLogPanel');
  hide('#vnDate');

  vn = new VNEngine(makeEngineHooks());
  vn.storyState = storyState;
  vn.loadData(chapter, at);

  // 恢复舞台快照（背景/地点/立绘/音乐）
  if (snap?.scene) {
    const sc = snap.scene;
    if (sc.bgId || sc.bgSrc) {
      $('#vnBg').src = bgUrlFor(sc.bgSrc || sc.bgId);
      if (vn.scene) { vn.scene.bgId = sc.bgId; vn.scene.bgSrc = sc.bgSrc; }
    }
    if (sc.place) { vn._placeLabel = sc.place; }
    SpriteStage.clear();
    (sc.sprites || []).forEach(sp => SpriteStage.ensure(sp.id, false, 0));
    SpriteStage.render($('#vnSprites'), '');
  }
  if (snap?.history?.length && chapter.id !== 'ch0') { /* 跨章 history 由存档携带 */ }

  if (snap) {
    const ok = vn.restore(snap);
    if (ok) {
      // 读档直接显示整句，不让玩家重打一遍字
      if (vn.state.typing) vn.finishTyping();
      // 恢复最近一个日期牌
      for (let i = Math.min(vn.index, vn.nodes.length - 1); i >= 0; i--) {
        if (vn.nodes[i]?.t === 'date') { showVNDate(vn.nodes[i].text); break; }
      }
      if (vn.scene?.music) { try { v2Audio.play(vn.scene.music); } catch (e) {} }
      toastVN('已读取存档');
      persistStory();
      return;
    }
  }
  vn.start(at);
  persistStory({ dayLabel: chapter.dayLabel || storyState.dayLabel });
}

function startNewGame() {
  try { localStorage.removeItem('zbnx.heroPicked'); } catch (e) {}
  storyState = newStoryState();
  window.__storyState = storyState;
  mountChapter('ch0', 0, null, false);
}

function continueGame(slot = 0) {
  const sv = readSaveSlot(slot);
  if (!sv || !sv.state) { sysAlert('这个槽位还没有存档。', '读取存档'); return false; }
  if (!CHAPTERS[sv.story || 'ch0']?.nodes?.length) { sysAlert('剧情还没放进来。', '继续游戏'); return false; }
  storyState = hydrateStoryState(sv.state);
  window.__storyState = storyState;
  mountChapter(sv.story || storyState.chapterId || 'ch0', sv.snapshot?.index || 0, sv.snapshot || null, true);
  return true;
}

/* 兼容原调试/测试入口：startStoryTest(at, storyId)。无 storyId 默认序章 ch0 */
function startStoryTest(at = 0, storyId) {
  if (!storyId || storyId === 'story-placeholder') storyId = 'ch0';
  if (!CHAPTERS[storyId]) storyId = 'ch0';
  // 定点测试入口：从指定节点起新局，不带旧舞台快照，避免覆盖调用方指定的 at
  storyState = newStoryState();
  storyState.chapterId = storyId;
  window.__storyState = storyState;
  mountChapter(storyId, at, null, false);
}

/* 剧情内轻量文字卡（序章开头警示语）：自动 1.5s 或点击立即继续 */
let _cardTimer = null;
function showVNCard(text, done) {
  let el = $('#vnCardLayer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'vnCardLayer'; el.className = 'vn-card-layer';
    el.innerHTML = '<div class="vn-card-box"><p id="vnCardText"></p><small>点击继续</small></div>';
    $('#vnLayer')?.appendChild(el);
  }
  $('#vnCardText').textContent = text;
  el.hidden = false;
  let finished = false;
  const finish = () => {
    if (finished) return; finished = true;
    clearTimeout(_cardTimer);
    el.hidden = true;
    el.onclick = null;
    done && done();
  };
  el.onclick = () => finish();
  _cardTimer = setTimeout(finish, 1700);
}

/* 段落过场小结卡（与 V1 .rest-layer 无关，仅在剧情层内轻提示并自动存档） */
function showVNRest(node, done) {
  let el = $('#vnRestLayer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'vnRestLayer'; el.className = 'vn-rest-layer';
    $('#vnLayer')?.appendChild(el);
  }
  const rows = storyState ? Object.entries({ record:'记录', tact:'分寸', pressure:'压力', stance:'立场' }).map(([k, label]) =>
    `<div class="vr-stat"><span>${label}</span><b>${storyState.self[k] ?? 0}</b></div>`).join('') : '';
  el.innerHTML = `<div class="vr-box">
      <span class="vr-k">${escapeHtml(node.chip || '这一段结束了 · 已自动存档')}</span>
      <div class="vr-stats">${rows}</div>
      <div class="vr-btns">
        <button class="vr-menu" type="button" id="vrSaveBtn">手动存档</button>
        <button class="vr-go" type="button" id="vrGoBtn">${escapeHtml(node.go || '继续')}</button>
      </div>
    </div>`;
  el.hidden = false;
  $('#vrGoBtn')?.addEventListener('click', () => { el.hidden = true; done && done(); }, { once: true });
  $('#vrSaveBtn')?.addEventListener('click', () => { openSub('save'); });
}

function toastVN(msg) {
  const h = $('#vnHint');
  if (!h) return;
  h.textContent = msg;
  clearTimeout(h._t);
  h._t = setTimeout(() => { h.textContent = '点击继续 · 空格推进 · 数字键选项'; }, 2600);
}

/* 章节结束结算卡：进入下一章或回标题（玩完一章不再是死胡同） */
function showVNChapterEnd(chapter, nxId) {
  let el = $('#vnRestLayer');
  if (!el) { el = document.createElement('div'); el.id = 'vnRestLayer'; $('#vnLayer')?.appendChild(el); }
  el.className = 'vn-rest-layer is-chapter-end';
  const isLast = !nxId;
  const endId = storyState?.ending;
  const endInfo = endId ? endingInfo(endId) : null;
  el.innerHTML = `<div class="vr-box chapter-end-box">
      <span class="vr-k">${endInfo ? '达成结局 · ' + escapeHtml(endInfo.kind) : escapeHtml(chapter?.title || '本章完')}</span>
      <h2>${endInfo ? escapeHtml(endInfo.name) : escapeHtml(chapterTitle(chapter?.id))}</h2>
      <p>${isLast ? '七段故事已经走完。谢谢你把这个周末看完。' : '已自动保存进度，下一章从新的日子接着讲。'}</p>
      <div class="vr-btns">
        <button class="vr-menu" type="button" id="ceTitle">回标题</button>
        ${nxId ? `<button class="vr-go" type="button" id="ceNext">进入${escapeHtml(CHAPTERS[nxId].title || '下一章')}</button>` : `<button class="vr-go" type="button" id="ceHome">查看人物与档案</button>`}
      </div>
    </div>`;
  el.hidden = false;
  $('#ceTitle')?.addEventListener('click', () => { el.hidden = true; vn?.destroy(); vn = null; goTitle(); });
  $('#ceNext')?.addEventListener('click', () => {
    el.hidden = true; el.className = 'vn-rest-layer';
    if (storyState) {
      storyState.chaptersDone = storyState.chaptersDone || [];
      if (!storyState.chaptersDone.includes(chapter.id)) storyState.chaptersDone.push(chapter.id);
      storyState.ap = storyState.apMax || 4;
      persistStory();
    }
    try { localStorage.setItem('zbnx.progress', JSON.stringify({ chapters: storyState?.chaptersDone || [], sides: {} })); } catch (e) {}
    mountChapter(nxId, 0, null, true);
  });
  $('#ceHome')?.addEventListener('click', () => { el.hidden = true; el.className = 'vn-rest-layer'; openArchive(0); });
}

/* 调查中枢（hub）UI 与 frame 栈联动 */
function openHubUI(done) {
  if (vn) { vn.setPaused(true); vn.state.blocked = true; }
  window.__hubDone = done;
  openSub('hub');   // openSub 内已统一调用 bindHub，切勿重复绑定（否则一次点击扣两份 AP、压两份子剧本帧）
}
function leaveHubContinue() {
  const cb = window.__hubDone;
  if (!cb) { closeLayer('#subLayer'); return; }   // 防重入：重复触发不二次推进主线
  window.__hubDone = null;
  closeLayer('#subLayer');
  if (storyState) { storyState.hubActive = false; persistStory(); }
  if (vn) { vn._deferred = false; vn.setPaused(false); vn._deferred = false; }
  cb && cb({ leave: true });
}
function bindHub() {
  $$('#subBody [data-hub-act]').forEach(b => {
    if (b._hubBound) return;
    b._hubBound = true;
    b.addEventListener('click', () => {
    const id = b.dataset.hubAct;
    const action = (vn?.chapter?.hubActions || []).find(a => a.id === id);
    if (!action || !storyState) return;
    if (action.once && (storyState.visits[action.id] || 0) > 0) { sysAlert('这一处已经调查过了。', '外出调查'); return; }
    if (typeof action.cond === 'function') { try { if (!action.cond(storyState, vn)) { sysAlert('现在还去不了这一处。', '外出调查'); return; } } catch (e) {} }
    const cost = action.ap || 1;
    if (storyState.ap < cost) { sysAlert('行动点不够了，结束调查继续主线吧。', '外出调查'); return; }
    storyState.ap -= cost;
    storyState.visits[action.id] = (storyState.visits[action.id] || 0) + 1;
    if (storyState.hubActive !== undefined) storyState.hubActive = true;
    persistStory();
    closeLayer('#subLayer');
    // 把行动子剧本压栈：跑完自动 pop 回主线 hub 的返回点
    if (vn && action.script?.length) {
      const hubCb = window.__hubDone;
      vn.frames.push({ nodes: action.script, index: 0, labels: vn._makeLabels(action.script), tag: 'act',
        onDone: () => {
          if (vn && vn._destroyed) return;
          // 必须同步重开调查面板：openHubUI 会立刻 paused=true，引擎 pop 分支据此停住，不会偷跑进主线
          if (storyState && storyState.ap > 0 && window.__hubDone) openHubUI(window.__hubDone);
          else leaveHubContinue();
        }
      });
      vn._deferred = false;
      vn.state.blocked = false;
      vn.setPaused(false);
      vn.step();
    }
  });
  });
  const lv = $('#hubLeave');
  if (lv && !lv._hubBound) { lv._hubBound = true; lv.addEventListener('click', () => leaveHubContinue()); }
}

function renderVNNode(n) {
  const who = $('#vnWho'), txt = $('#vnText'), box = $('#vnBox');
  if (!txt) return;
  if (n.t === 'bg') {
    const bg = $('#vnBg');
    const url = bgUrlFor(n.src || n.id);
    if (bg) bg.src = url;
    if (vn) vn._bgSrc = url;
    SpriteStage.clear();
    hideShowcase();
    if (vn && (n.place || n.label)) vn._placeLabel = n.place || n.label;
    return;
  }
  if (n.t === 'date' || n.t === 'mark') { SpriteStage.clear(); hideShowcase(); if (n.text) showVNDate(n.text); return; }
  if (n.t === 'cg') { showShowcase(n); return; }
  if (n.t === 'show') {
    if (n.id) SpriteStage.ensure(n.id, false, vn?.index ?? 0);
    SpriteStage.render($('#vnSprites'), '');
    return;
  }
  if (n.t === 'hide') {
    if (n.all) SpriteStage.clear(); else if (n.id) SpriteStage.remove(n.id);
    SpriteStage.render($('#vnSprites'), '');
    return;
  }
  if (n.t !== 'say' && n.t !== 'narr') return;

  const speaker = n.who || '';
  const rawId = n.whoId || (n.sprite ? n.sprite : '');
  const isSelf = n.t === 'say' && (rawId === 'lin' || speaker === '林知序' || speaker === '我');
  if (who) { who.textContent = n.t === 'say' ? speaker : ''; who.hidden = !(n.t === 'say' && speaker); }
  txt.textContent = n.text || '';
  box?.classList.toggle('is-narr', n.t === 'narr' || !speaker);
  const closeup = !!vn?._showcase && !!speaker;
  box?.classList.toggle('is-self', isSelf || closeup);
  // 说话人立绘（主角贴对话框；其余人若引擎已入 scene.sprites 则已由舞台渲染，不在此重复堆叠）
  const showSelfSprite = getSettings().showPlayerSprite !== false;
  if (n.t === 'say' && speaker) {
    const stageId = rawId || speaker;
    if ((isSelf && showSelfSprite) || closeup || n.sprite) SpriteStage.ensure(stageId, isSelf || closeup, vn?.index ?? 0);
  }
  if (n.t === 'narr') SpriteStage.retireUnused();
  SpriteStage.render($('#vnSprites'), ((isSelf && showSelfSprite) || closeup) ? (rawId || speaker) : '', closeup ? (rawId || speaker) : '');
  const bar = $('#vnProgress');
  if (bar && vn) bar.style.width = (vn.index / Math.max(1, vn.nodes.length) * 100) + '%';
}
/* ============ 剧情展示物（拍立得卡）============
   {t:'cg', src:'背景图或物品图', title:'标题', text:'说明'} 显示；
   {t:'cg', clear:true} 收起。展示期间说话人立绘贴对话框左边做半身特写。 */
function showShowcase(n) {
  if (n?.clear || (!n?.src && !n?.material)) { hideShowcase(); return; }
  const layer = $('#vnShowcase'); if (!layer) return;
  layer.classList.toggle('is-material', !!n.material);
  layer.classList.toggle('is-image', !n.material);
  const img = $('#vshImg'), t = $('#vshTitle'), x = $('#vshText');
  // 材料展示：{t:'cg', material:'M203'} → 从真实材料表取名与说明，图标走现有 evidence SVG
  if (n.material) {
    const m = getMaterial ? getMaterial(n.material) : null;
    if (t) t.textContent = n.title || (m?.title || m?.name || n.material);
    if (x) x.textContent = n.text || (m?.content || '').replace(/\s+/g, ' ').slice(0, 70) || '一份材料。';
    if (img) {
      const svg = iconSvg('evidence');
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 135"><rect width="240" height="135" rx="6" fill="#eef2f5"/><g transform="translate(84 32) scale(3)" stroke="#3f7896" fill="none" stroke-width="1.6">${svg.replace(/<svg[^>]*>/,'').replace(/<\/svg>/,'')}</g></svg>`);
    }
  } else {
    if (img) img.src = /^https?:|^\.\.\//.test(n.src) ? n.src : `../assets/backgrounds/${n.src}`;
    if (t) t.textContent = n.title || '';
    if (x) x.textContent = n.text || '';
  }
  layer.hidden = false;
  if (vn) vn._showcase = true;
  if (!document.body.classList.contains('motion-off') && layer.animate) {
    try { $('.vsh-card', layer).animate(
      [{ opacity: 0, transform: 'translateY(10px) rotate(-1.5deg) scale(.96)' },
       { opacity: 1, transform: 'translateY(0) rotate(-1deg) scale(1)' }],
      { duration: 320, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' }); } catch (e) {}
  }
}
function hideShowcase() {
  const layer = $('#vnShowcase'); if (layer) layer.hidden = true;
  if (vn) vn._showcase = false;
}

/* 剧情顶栏图标注入：复用 V1 hudicons.js 的「圆形图标钮 + 右下角键位角标」规范。
   图标走 v2 icons.js 的白线 SVG，键位是真能按的（照 V1 core/vn.js 的键位）。 */
function injectVNTopIcons() {
  const nav = $('#vnTools'); if (!nav) return;
  const map = [
    ['vnAuto', 'auto', 'E'], ['vnView', 'view', 'Tab'], ['vnLog', 'log', 'C'],
    ['vnSetting', 'gear', 'Esc'], ['vnExit', 'fast', 'R'], ['vnMenu', 'menu', 'M']
  ];
  for (const [id, ico, key] of map) {
    const b = document.getElementById(id); if (!b) continue;
    const label = (b.getAttribute('title') || b.textContent || '').trim();
    b.innerHTML = iconSvg(ico) + `<span class="hk" aria-hidden="true">${key}</span>`;
    if (label) { b.setAttribute('aria-label', label); b.setAttribute('title', label); }
  }
  nav.classList.add('has-ico');
}
/* 日期牌：照 V1 .hud-island（章节 + 日期 + 三个圆点）。
   剧本日期文本形如 "03/15周五"，拆成日牌与星期；月份牌 "4月" 只显示章节。 */
function showVNDate(t) {
  const el = $('#vnDate'); if (!el) return;
  const raw = String(t || '').trim();
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\s*(周[一二三四五六日末]?)?$/);
  const chapter = $('#vnChapter'), day = $('#vnDay');
  if (m) {
    if (chapter) { chapter.textContent = `${Number(m[1])}月`; chapter.hidden = false; }
    if (day) { day.textContent = `${Number(m[2])}日${m[3] ? '　' + m[3] : ''}`; day.hidden = false; }
  } else {
    if (chapter) { chapter.textContent = raw; chapter.hidden = false; }
    if (day) day.hidden = true;
  }
  /* 日期牌常驻（照 V1：.hud-island 一直在顶栏显示章节+日期），不闪完就隐藏。
     只有「隐藏界面」干净模式才整体收起顶栏。 */
  el.hidden = false;
}
function renderVNChoice(n, sel) {
  const list = $('#vnChoices');
  if (!list) return;
  const opts = n.options || [];
  const prompt = n.prompt || n.text || '';
  const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h12"/><path d="M11 6l6 6-6 6"/></svg>';
  list.innerHTML = (prompt ? `<div class="vn-choice-head">${escapeHtml(prompt)}</div>` : '')
    + opts.map((o, i) => {
      const label = typeof o === 'string' ? o : (o.text || o.label || '');
      return `<button class="vn-choice${i===sel?' is-on':''}" data-i="${i}" type="button">
         <span class="vn-choice-ico">${arrow}</span>
         <span class="vn-choice-t">${escapeHtml(label)}</span>
         <span class="vn-choice-key">${i+1}</span>
       </button>`;
    }).join('');
  list.hidden = false;
  $$('.vn-choice').forEach(b => b.addEventListener('click', () => {
    list.hidden = true; vn?.choose(Number(b.dataset.i));
  }));
}
/* 右上角跳过：确认后开启引擎快速跳过（真功能，不假按钮）。松开/再点恢复。 */
function skipStory() {
  if (!vn) return;
  const next = !vn.state.skip;
  vn.setSkip(next);
  toastVN(next ? '跳过中 · 遇到选项/材料/事件会自动停' : '已停止跳过');
}
function exitStoryTest() {
  // 主人：菜单/退出无任何确认直接回主界面太恐怖 → 必须二次确认（游戏内面板，不用原生）
  sysConfirm('确定结束剧情、返回标题？本次未存档的进度将丢失。', '结束剧情').then(yes => {
    if (!yes) return;
    vn?.destroy(); vn = null;
    goTitle();   // 剧情配乐 → 回标题曲（音乐流程闭合）
  });
}
/* —— 回看面板：读引擎真实 history —— */
function openVNLog() {
  const panel = $('#vnLogPanel'), list = $('#vnLogList');
  if (!panel || !list || !vn) return;
  list.innerHTML = vn.history.map((h, i) =>
    `<div class="vlog-row${h.who ? '' : ' is-narr'}"><span class="vlog-i">${i + 1}</span>${
      h.who ? `<b>${h.who}</b>` : ''}<span class="vlog-t">${h.text}</span></div>`).join('');
  panel.hidden = false;
  setTimeout(() => { list.scrollTop = list.scrollHeight; }, 0);
}
/* —— 视图切换：主人要求「点眼睛直接去掉剧情按键，纯看背景+角色」= 干净模式 —— */
function toggleVNView() {
  const layer = $('#vnLayer'); if (!layer) return;
  const on = layer.classList.toggle('clean-mode');
  $('#vnView')?.classList.toggle('is-on', on);
  const exit = $('#vnCleanExit'); if (exit) exit.hidden = !on;
}
/* 干净模式下点画面任意处退出（不推进剧情） */
function exitCleanMode(e) {
  const layer = $('#vnLayer');
  if (!layer || !layer.classList.contains('clean-mode')) return false;
  e?.stopPropagation();
  layer.classList.remove('clean-mode');
  $('#vnView')?.classList.remove('is-on');
  const exit = $('#vnCleanExit'); if (exit) exit.hidden = true;
  return true;
}

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
/* 统一「回到标题页」出口：所有回标题路径都走这里，保证自动切回标题曲（主人 12-13）。
   之前菜单「回标题」只 show('#titleScreen')，剧情配乐一直放着不切歌。 */
function fillTitleInfo() {
  const sv = readSaveSlot(0);
  const has = !!(sv && sv.state && sv.snapshot);
  const btnC = $('#titleContinue');
  if (btnC) {
    btnC.disabled = !has;
    const sub = btnC.querySelector('.tact-d');
    if (sub) sub.textContent = has ? `${sv.dayLabel || ''} · ${sv.chapterTitle || chapterTitle(sv.story || 'ch0')}` : '暂无存档 · 开始游戏后自动记录';
  }
  const note = $('#titleSaveNote');
  if (note) note.textContent = has ? `自动存档：${sv.dayLabel || ''}${sv.preview ? ' · ' + sv.preview : ''}` : '';
}
function goTitle() {
  vn?.setPaused(false);
  closeAllOverlays();
  hide('#game'); hide('#vnLayer'); hide('#vnLogPanel'); hide('#startScreen'); hide('#cgLoad'); hide('#loading');
  show('#titleScreen');
  fillTitleInfo();
  try { v2Audio.play('title'); } catch (e) {}
  window.__syncUidTone?.();
}
/* 动态渲染后注入图标（邮件行等 innerHTML 重绘的节点不会走 bind() 那一次） */
const paintIcons = (root = document) => {
  (root.querySelectorAll ? root.querySelectorAll('[data-icon]') : []).forEach(el => {
    el.innerHTML = iconSvg(APP_ICON[el.dataset.icon] || el.dataset.icon || 'flag');
  });
};
const show = s => { const el = $(s); if (el) el.hidden = false; };
const hide = s => { const el = $(s); if (el) el.hidden = true; };

/* ---------- 覆盖层返回栈：从哪来回哪去（规则闭合） ----------
   每个可关闭覆盖层打开时压入「来源层」，关闭时 hide 自己 + 弹栈 + 恢复来源。
   游戏剧情流程层（act/dlg/map/event 等）走各自的线性流程，不进此栈。 */
const layerStack = [];                       // [{ id, from }]
const topLayer = () => layerStack.length ? layerStack[layerStack.length - 1].id : null;
/* 弹层开关动画（主人 12-13：之前只有打开没有关闭，各种页面关闭太生硬）。
   用 Web Animations 显式驱动淡入/淡出，尊重 motion-off；关闭动画放完才 hidden。 */
/* 页面/弹层开关动画：全屏页用「上浮淡入」，确认框用「轻弹」，关闭反向淡出后置 hidden。
   同时给页面里的条目做错峰入场（staggerIn），不再硬跳。尊重 motion-off。 */
const PAGE_LAYERS = ['#subLayer', '#terminal', '#charArchive', '#sideLayer', '#avatarLayer'];
function layerAnim(el, show) {
  if (!el || document.body.classList.contains('motion-off') || !el.animate) return null;
  const isPage = PAGE_LAYERS.includes('#' + el.id);
  const kf = isPage
    ? (show
        ? [{ opacity: 0, transform: 'translateY(14px) scale(.992)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(.995)' }])
    : (show
        ? [{ opacity: 0, transform: 'translateY(8px) scale(.95)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(4px) scale(.97)' }]);
  try {
    return el.animate(kf, { duration: show ? (isPage ? 280 : 200) : 180,
      easing: show ? 'cubic-bezier(.2,.7,.25,1)' : 'cubic-bezier(.4,0,.8,.3)', fill: 'forwards' });
  } catch (e) { return null; }
}
/* 页面内条目错峰入场（最多 12 条，单条 320ms，间隔 22ms） */
function staggerIn(el) {
  if (!el || document.body.classList.contains('motion-off') || !el.animate) return;
  const sel = '[data-stagger], .sub-body > *, .sub-body .nt-row, .sub-body .mail-row, .sub-body .set-item,'
    + ' .sub-body .sub-card, .sub-body .goal-row, .sub-body .cal-cell, .sub-body .av-opt,'
    + ' #terminal .sg-item, #terminal .sys-pins .pin';
  const items = [...el.querySelectorAll(sel)].slice(0, 12);
  items.forEach((n, i) => {
    try {
      n.animate(
        [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
        { duration: 300, delay: i * 22, easing: 'cubic-bezier(.2,.7,.25,1)', fill: 'backwards' });
    } catch (e) {}
  });
}
function visibleHostSel() {
  const cand = ['#vnLogPanel', '#sideLayer', '#avatarLayer', '#charArchive', '#subLayer', '#terminal', '#vnLayer', '#titleScreen', '#game'];
  for (const sel of cand) { const el = $(sel); if (el && !el.hidden) return sel; }
  return '#titleScreen';
}
const OVERLAY_SELS = ['#subLayer','#terminal','#charArchive','#sideLayer','#avatarLayer','#quitLayer'];
function anyOverlayOpen() {
  if (OVERLAY_SELS.some(s => { const el = $(s); return el && !el.hidden; })) return true;
  if ($('#sysDialog') && !$('#sysDialog').hidden) return true;
  return false;
}
function maybeResumeVN() {
  setTimeout(() => {
    if (!vn || $('#vnLayer')?.hidden) return;
    // 只按「系统/菜单覆盖层是否还开着」恢复 paused；剧情内弹层（选项/材料/休息/男女主）自有 blocked=true 保护，
    // 引擎 setPaused(false) 在 blocked 时会安全早退，绝不能因为弹层未关就把 paused 留成 true 卡死后续 done 回调。
    if (!anyOverlayOpen()) vn.setPaused(false);
    window.__syncUidTone?.();
  }, 40);
}
function openLayer(id, fromSel) {
  const el = $(id); if (!el) return;
  const from = fromSel || (layerStack.length ? topLayer() : visibleHostSel());
  const host = $(from);
  const hostWasVisible = host ? !host.hidden : false;
  const i = layerStack.findIndex(e => e.id === id);
  if (i >= 0) layerStack.splice(i, 1);
  layerStack.push({ id, from, hostWasVisible });
  el._openToken = {};                 // 新 token 作废上一次未完成的 close 回调
  document.body.classList.add('page-open');
  el.getAnimations?.().forEach(a => a.cancel());
  el.hidden = false;
  el.style.opacity = '';
  el.style.transform = '';
  // 在剧情中打开覆盖层：暂停引擎（菜单/设置/子页关闭后由 maybeResumeVN 恢复）
  if (vn && $('#vnLayer') && !$('#vnLayer').hidden && id !== '#itemGet' && id !== '#affUp') vn.setPaused(true);
  staggerIn(el);
  if (layerAnim(el, true)) el.style.opacity = '';
  window.__syncUidTone?.();
}
function closeLayer(id) {
  const el = $(id); if (!el) return;
  const i = layerStack.findIndex(e => e.id === id);
  let from = null, hostWasVisible = false;
  if (i >= 0) { from = layerStack[i].from; hostWasVisible = layerStack[i].hostWasVisible; }
  else if (layerStack.length) { from = topLayer(); }
  layerStack.length = i >= 0 ? i : layerStack.length;   // 只移除自己及更晚入栈的层
  const tok = el._openToken || (el._openToken = {});
  const finish = () => {
    if (el._openToken !== tok) return;                  // 已重新打开，旧关闭回调作废
    el.hidden = true;
    if (hostWasVisible) { const host = $(from); if (host && host !== el) host.hidden = false; }
    if (!layerStack.length) document.body.classList.remove('page-open');
    maybeResumeVN();
    window.__syncUidTone?.();
  };
  el.getAnimations?.().forEach(a => a.cancel());
  const anim = layerAnim(el, false);
  if (anim) anim.finished.then(finish).catch(finish);
  else finish();
}

/* ---------- CG 加载页（点开始/继续游戏后） ----------
   左下是固定的世界观介绍（README 权威文案），与玩家进度无关——加载时无从得知玩家在第几章。
   不发明新剧情、不搬任何外部作品专名。 */
function fillCgStory() {
  const set = (s, t) => { const el = $(s); if (el) el.textContent = t; };
  set('#cgChapter', '不属于我的周末');
  const lines = [
    '一款个人制作的测试阶段 Demo，校园调查题材的视觉小说。',
    '当所有人都说一件事是自愿的，',
    '一个人是否真的拥有说不的自由？'
  ];
  ['#cgLine1', '#cgLine2', '#cgLine3'].forEach((s, i) => set(s, lines[i]));
}
async function runCgLoading(after) {
  hide('#titleScreen');
  fillCgStory();
  show('#cgLoad');
  const els = { bar: $('#cgBarFill'), pct: $('#cgPct') };
  try { await runCgLoad({ els }); } catch (e) { /* 前置逻辑自带超时总闸，不会卡死 */ }
  hide('#cgLoad');
  await after();
}

/* ---------- 主界面 HUD 接真实数据（v1 六维骨架） ---------- */
async function fillHud() {
  const ver = await loadVersion();
  setVersionNotes(ver);
  const p = getProgress(), r = getResources(), s = getSelfStats();
  const set = (s, t) => { const el = $(s); if (el) el.textContent = t; };
  // 左上日期牌：09/01 + 周一 + 第一章
  set('#hudChapter', `第${['一','二','三','四','五'][Math.min(p.chapters,4)] || '一'}章`);
  set('#hudDateBig', p.dayShort || '09/01');
  set('#hudWeek', p.week || '周一');
  // 右上今日行动：圆点 + 分数
  set('#hudAp', `${p.ap} / ${p.apMax}`);
  const dots = $('#apDots');
  if (dots) dots.innerHTML = Array.from({length:p.apMax}, (_,i) => `<i class="${i < p.ap ? 'is-on' : ''}"></i>`).join('');
  // 左下六条数值（证据/核实/记录/分寸/压力/立场）——新壳子 .ui-s-row
  const statIcon = { evidence:'evidence', verify:'verify', record:'record', tact:'shield', pressure:'update', stance:'flag' };
  const rail = $('#statRail');
  if (rail) {
    rail.innerHTML = s.rows.map((x, i) =>
      `<div class="ui-s-row${i === 0 ? ' first' : ''}" title="${x.inverse ? '越低越好' : '越高越好'}">
         <span class="ui-s-ico"><span data-icon="${statIcon[x.id] || 'record'}"></span></span>
         <span class="ui-s-name">${x.name}</span>
         <span class="ui-s-num">${x.val}</span><em class="ui-s-grade">${x.grade.g}</em>
       </div>`).join('');
    paintIcons(rail);
  }
  set('#hudKeyMat', `${s.keyMats}/${s.keyMax}`);
  set('#hudMat', s.materials);
  // 右上阶段目标（真实 state.goal；无则占位说明）
  set('#hudGoalTitle', p.goalTitle || '弄清周末上课是怎么定下来的');
  set('#hudGoalNote', p.goalNote || '把事实查清楚，把纸留好');
  set('#hudGoalPctTxt', (p.goalProgress || 0) + '%');
  const gb = $('#hudGoalBar'); if (gb) gb.style.width = (p.goalProgress || 0) + '%';
  set('#hudRel', p.hasSave ? '已与几位同学说过话，详见人物档案。' : '还没有和谁说上话');
  // 保留 v2 的进度/证据小钉子
  set('#hudEvidence', r.evidence);
  const pct = Math.min(100, Math.round(p.xp / p.xpMax * 100));
  set('#hudPct', pct + '%');
  const bar = $('#hudProgBar'); if (bar) bar.style.width = pct + '%';
}

/* ---------- 系统菜单接真实数据 ---------- */
/* ---------- 设置头像：从游戏现有角色里选（不支持自定义） ---------- */
/* 头像一律用 V1 现成的正脸方图 assets/faces/（tools/make-faces.py 从立绘裁的头部特写），
   跟男主一样只有头，不自己裁、不上传自定义。faces 与 characters 文件名一一对应。 */
function avatarSrc(name) { return `../assets/faces/${name}`; }
function currentAvatar() {
  const picked = getMenuAvatar();                 // 玩家选的角色（faces 文件名）
  if (picked) return picked;
  const ident = getPlayerIdentity();              // 没选 → 回退主角身份
  if (ident) return ident.gender === 'female' ? 'lin_female.webp' : 'lin_male.webp';
  return 'lin_male.webp';                         // 从未玩过 → 默认男主（可被身份覆盖）
}
function refreshMenuAvatar() {
  const img = $('.pf-avatar img');
  if (img) img.src = avatarSrc(currentAvatar());
}
function openAvatarLayer() {
  const grid = $('#avGrid'); if (!grid) return;
  // 候选 = 游戏里全部角色（真实角色数据）+ 主角男女两版，不让自定义
  const chars = getCharacters();
  const opts = [
    { sprite: 'lin_male.webp',   name: '我（男主）' },
    { sprite: 'lin_female.webp', name: '她（女主）' },
    ...chars.map(c => ({ sprite: c.sprite, name: c.name }))
  ];
  const now = currentAvatar();
  grid.innerHTML = opts.map(o => `
    <button class="av-opt${o.sprite === now ? ' is-on' : ''}" data-sprite="${o.sprite}" aria-label="设为头像：${o.name}">
      <img src="${avatarSrc(o.sprite)}" alt="${o.name}">
      <span>${o.name}</span>
    </button>`).join('');
  grid.querySelectorAll('.av-opt').forEach(b => b.addEventListener('click', () => {
    setMenuAvatar(b.dataset.sprite);
    refreshMenuAvatar();
    closeLayer('#avatarLayer');
  }));
  openLayer('#avatarLayer');
}

async function fillTerminal() {
  const p = getProgress();
  const set = (sel, t) => { const el = $(sel); if (el) el.textContent = t; };
  refreshMenuAvatar();                            // 头像按真实选择渲染，不写死
  set('#uiMenuName', '林知序');
  set('#uiMenuCode', `档案号 ${p.code || '0928001'}`);
  set('#tpStage', p.dayShort ? `${(p.dayLabel || '').split('·')[0].trim()} · ${p.week}` : p.dayLabel);
  const name = $('.pf-name');
  if (name) name.firstChild.textContent = `我 `;
  const lvl = $('.pf-title');
  if (lvl) lvl.textContent = p.hasSave ? `第 ${p.level} 级` : '旁观者';
  const xp = $('.pf-xp');
  if (xp) xp.innerHTML = `<span>调查经验</span><span>${p.xp} / ${p.xpMax}</span>`;
  const bar = $('#tpBar');
  if (bar) bar.style.width = (p.xp / p.xpMax * 100) + '%';
}

/* ---------- 子界面 ---------- */
const PAPER_APPS = new Set(['calendar','goal','materials','shop','schedule','monthly','achieve','notice','update','save','story','redeem']);
let subHistory = [];
function openSub(app, noPush) {
  // 回标题：全场景可用的状态出口（主界面/终端/剧情都走同一个二次确认+清理）。
  // 之前缺确认，一按就丢未存档进度；确认后关掉所有弹层再跳，避免盖在标题页上。
  if (app === 'title') {
    sysConfirm('确定返回标题？本次未存档的进度将不会保留；如需保留，请先进入「存档」手动保存。', '返回标题').then(yes => {
      if (!yes) return;
      const inVN = !$('#vnLayer').hidden;
      closeLayer('#subLayer'); closeLayer('#terminal'); closeLayer('#sideLayer');
      if (inVN) { try { vn?.destroy(); vn = null; } catch (e) {} }
      goTitle();   // 统一切回标题曲
    });
    return;
  }
  // 人物入口 → 全屏档案层（ref_05/06/07），不再走弹窗
  if (app === 'chars') { openArchive(0); return; }
  // 支线入口 → 全屏占位层（后续替换为独立活动界面）
  if (app === 'side') { openLayer('#sideLayer'); return; }
  const layer = $('#subLayer');
  const title = $('#subTitle'), body = $('#subBody');
  if (!layer) return;
  if (!noPush && !layer.hidden && layer.dataset.app && layer.dataset.app !== app) subHistory.push(layer.dataset.app);
  layer.dataset.app = app;
  layer.dataset.pmode = PAPER_APPS.has(app) ? 'paper' : 'dark';
  const back = $('#subBack'); if (back) back.hidden = subHistory.length === 0;
  title.textContent = APP_TITLES[app] || '界面';
  // 邮件首屏前先同步 localStorage 奖励信，否则第一次渲染漏掉兑换码邮件
  const isMail = app === 'mail';
  $$('.mail-only').forEach(el => { el.hidden = !isMail; });
  $('#subLayer')?.classList.remove('is-full');
  if (isMail) syncMails();
  const fn = RENDERERS[app] || (() => '<p>敬请期待</p>');
  body.innerHTML = fn();
  body.scrollTop = 0;
  paintIcons(body);
  openLayer('#subLayer');
  if (app === 'mail') bindMailRows();
  if (app === 'redeem') bindRedeem();
  if (app === 'chars') bindCharRows();
  if (app === 'settings') bindSettings();
  if (app === 'goal') bindGoal();
  if (app === 'materials') bindBag();
  if (app === 'schedule') bindSchedule();
  if (app === 'shop') bindShop();
  if (app === 'monthly') bindMonthly();
  if (app === 'notice' || app === 'update') bindNotice(app);
  // 问薄荷与薄聊共用同一套发送/渲染逻辑，两者都必须绑定，否则发送按钮点了没反应
  if (app === 'chat' || app === 'phonechat') bindChat();
  if (app === 'phone') {
    $$('#subBody [data-phone-app]').forEach(b => b.addEventListener('click', () => openSub(b.dataset.phoneApp)));
  }
  if (app === 'save') bindSave();
  if (app === 'achieve') bindAchieve();
  if (app === 'story') bindStory();
  if (app === 'map') bindMap();
  if (app === 'hub') bindHub();
}
function closeSub() { subHistory = []; closeLayer('#subLayer'); maybeResumeVN(); }
function subBack() { const prev = subHistory.pop(); if (prev) openSub(prev, true); else closeSub(); }

/* 地点页（全屏地图）：整幅底图 + 「实景缩略图 + 地点名」节点。
   点节点 → 左上角当前状态与左下信息卡切换成该地点（贴图 + 名字），不改存档；
   当前所在节点有金色描边与「当前」角标；无存档时如实标「尚未开始」。 */
function bindMap() {
  const pick = (i) => {
    renderMap.sel = i;
    const body = $('#subBody');
    if (body) { body.innerHTML = RENDERERS.map(); paintIcons(body); bindMap(); }
  };
  $$('#subBody [data-mpick]').forEach(b => b.addEventListener('click', () => pick(Number(b.dataset.mpick))));
  $$('#subBody [data-mp-go]').forEach(b => b.addEventListener('click', () => openSub(b.dataset.mpGo)));
  $$('#subBody [data-mp-travel]').forEach(b => b.addEventListener('click', () => {
    const idx = Number(b.dataset.mpTravel);
    const place = (getPlaces()[idx] || {}).name || '校园';
    const sv = readSaveSafe();
    if (!sv || !sv.state) { sysAlert('先开始游戏后，才能在校园里移动。', '外出'); return; }
    const ap = sv.state.ap ?? 0;
    if (ap < 1) { sysAlert('今天的行动点用完了。', '外出'); return; }
    sv.state.ap = ap - 1; sv.state.place = place;
    writeSaveSafe(sv);
    if (storyState) { storyState.ap = ap - 1; storyState.place = place; }
    fillHud();
    renderMap.sel = idx;
    const body = $('#subBody');
    if (body) { body.innerHTML = RENDERERS.map(); paintIcons(body); bindMap(); }
    sysAlert('已来到「' + place + '」，剩余行动点 ' + (ap - 1) + ' 点。', '外出');
  }));
}

/* 问薄荷：真接 V1 AI（薄荷人格 + 知识库），消息持久化到 zbnx.chat。
   未开启/未配置 AI 时，回一条诚实的系统提示，不假装薄荷在回答。 */
const CHAT_KEY = 'zbnx.chat';
function chatRead(){ try { const a=JSON.parse(localStorage.getItem(CHAT_KEY)||'[]'); return Array.isArray(a)?a:[]; } catch(e){ return []; } }
function chatWrite(log){ try { localStorage.setItem(CHAT_KEY, JSON.stringify(log)); } catch(e){} }
function renderChatLog(){
  const box = $('#chatLog'); if (!box) return;
  const log = chatRead();
  box.innerHTML = log.length
    ? log.map(m=>`<div class="bubble ${m.role==='user'?'me':'them'}">${escapeHtml(m.content||'')}</div>`).join('')
    : '<div class="bubble them">有什么想问的？剧情、人物、卡关都能问我～</div>';
  box.scrollTop = box.scrollHeight;
}
async function doChatSend(){
  const input = $('#chatInput'), send = $('#chatSend');
  const text = (input?.value||'').trim(); if (!text) return;
  const settings = getSettings();
  const log = chatRead();
  log.push({ role:'user', content:text, t:Date.now() }); chatWrite(log);
  if (input) input.value = ''; renderChatLog();

  if (!aiConfigured(settings)) {
    log.push({ role:'assistant', content:'（薄荷还没连上 AI：请到「设置 → AI 接口」开启并填写接口地址与模型。你的消息已记下，连上后就能聊了。）', t:Date.now(), err:true });
    chatWrite(log); renderChatLog(); return;
  }
  if (send) { send.disabled = true; send.textContent = '…'; }
  // 历史只发给模型最近 20 条，role 对齐 OpenAI（user/assistant）
  const messages = log.filter(m=>m.content && !m.err).slice(-20).map(m=>({ role:m.role==='user'?'user':'assistant', content:m.content }));
  const system = buildAssistantSystem({ custom: settings.ai?.systemPrompt || '' });
  try {
    const out = await aiChat({ settings, system, messages });
    log.push({ role:'assistant', content: out.ok ? out.text : `（${out.error||'连接失败'}）`, t:Date.now(), err:!out.ok });
  } catch (e) {
    log.push({ role:'assistant', content:`（连接出错：${e?.message||e}）`, t:Date.now(), err:true });
  }
  chatWrite(log); renderChatLog();
  if (send) { send.disabled = false; send.textContent = '发送'; }
}
function bindChat() {
  renderChatLog();
  $('#chatSend')?.addEventListener('click', doChatSend);
  $('#chatInput')?.addEventListener('keydown', e => { if (e.key === 'Enter') doChatSend(); });
}
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* ============ 游戏内对话框：禁用安卓原生 alert/confirm（主人 2026-12-12 要求）============
   原生 alert/confirm 在 Android WebView 里弹系统控件，跟深墨 UI 割裂。
   全部改成游戏内面板；confirm 返回 Promise<boolean>，调用处用 .then 处理。 */
let _sysDlgCleanup = null;
function _sysDlgCloseCleanup() {
  if (_sysDlgCleanup) { const c = _sysDlgCleanup; _sysDlgCleanup = null; c(); }
}
function sysAlert(msg, title = '提示') {
  return new Promise(resolve => {
    const layer = $('#sysDialog'); if (!layer) { resolve(); return; }
    _sysDlgCloseCleanup();
    $('#sysDlgTitle').textContent = title;
    $('#sysDlgMsg').textContent = String(msg || '');
    layer.classList.add('only-ok');
    layer.hidden = false;
    if (vn && $('#vnLayer') && !$('#vnLayer').hidden) vn.setPaused(true);
    const done = () => {
      hide('#sysDialog');
      $('#sysDlgOk').removeEventListener('click', done);
      document.removeEventListener('keydown', onKey, true);
      _sysDlgCleanup = null;
      maybeResumeVN();
      resolve();
    };
    const onKey = e => {
      if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); done(); }
    };
    _sysDlgCleanup = () => {
      $('#sysDlgOk').removeEventListener('click', done);
      document.removeEventListener('keydown', onKey, true);
    };
    $('#sysDlgOk').addEventListener('click', done);
    document.addEventListener('keydown', onKey, true);
  });
}
function sysConfirm(msg, title = '确认') {
  return new Promise(resolve => {
    const layer = $('#sysDialog'); if (!layer) { resolve(false); return; }
    _sysDlgCloseCleanup();
    $('#sysDlgTitle').textContent = title;
    $('#sysDlgMsg').textContent = String(msg || '');
    layer.classList.remove('only-ok');
    layer.hidden = false;
    if (vn && $('#vnLayer') && !$('#vnLayer').hidden) vn.setPaused(true);
    const finish = v => {
      hide('#sysDialog');
      $('#sysDlgOk').removeEventListener('click', yes);
      $('#sysDlgCancel').removeEventListener('click', no);
      document.removeEventListener('keydown', onKey, true);
      _sysDlgCleanup = null;
      maybeResumeVN();
      resolve(v);
    };
    const yes = () => finish(true), no = () => finish(false);
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); no(); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); yes(); }
    };
    _sysDlgCleanup = () => {
      $('#sysDlgOk').removeEventListener('click', yes);
      $('#sysDlgCancel').removeEventListener('click', no);
      document.removeEventListener('keydown', onKey, true);
    };
    $('#sysDlgOk').addEventListener('click', yes);
    $('#sysDlgCancel').addEventListener('click', no);
    document.addEventListener('keydown', onKey, true);
  });
}

/* ============ 获得物品页（照参考：票据卡） ============
   全屏暗幕 + 左物品票卡 + 右说明纸条 + 底部确定；可被剧情发材料 / 邮件奖励 / 调试直接调用。
   window.__v2ItemGet({name, desc, note, count, icon}) 或 window.__v2MaterialGet(id)。 */
let igHideTimer = null;
function showItemGet({ name, desc, note = '【珍藏道具】：持有该道具即可获得对应效果，可继承至下一周目', count = 1, icon = 'evidence' } = {}) {
  const layer = $('#itemGet'); if (!layer) return;
  if (igHideTimer) { clearTimeout(igHideTimer); igHideTimer = null; }
  $('#igName').textContent = name || '未知道具';
  $('#igDesc').textContent = desc || '';
  const noteEl = $('#igNote');
  if (noteEl) {
    const m = /^【(.+?)】[：:]?(.*)$/.exec(String(note));
    noteEl.innerHTML = m ? `<b>【${m[1]}】</b><span>${m[2]}</span>` : `<span>${note}</span>`;
  }
  $('#igCount').textContent = `×${count}`;
  const ic = $('#igIcon'); if (ic) ic.innerHTML = iconSvg(icon || 'evidence');
  layer.hidden = false;
  if (document.body.classList.contains('motion-off') || !layer.animate) return;
  try {
    $('#igTicket').animate(
      [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.9) rotate(-2deg)' },
       { opacity: 1, transform: 'translate(-50%,-50%) scale(1) rotate(0deg)' }],
      { duration: 320, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
    $('#igClose').animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }],
      { duration: 240, delay: 180, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
    $('#igOk').animate([{ opacity: 0, transform: 'translate(-50%, 10px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }],
      { duration: 240, delay: 120, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
  } catch (e) {}
}
function hideItemGet() {
  const layer = $('#itemGet'); if (!layer || layer.hidden) return;
  const cb = _itemGetCloseCb; _itemGetCloseCb = null;
  setTimeout(() => { cb && cb(); maybeResumeVN(); }, 190);
  const finish = () => { layer.hidden = true; };
  if (document.body.classList.contains('motion-off') || !layer.animate) { finish(); return; }
  let a = null;
  try {
    a = $('#igTicket').animate(
      [{ opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.94)' }],
      { duration: 170, easing: 'cubic-bezier(.4,0,.8,.3)', fill: 'forwards' });
  } catch (e) {}
  if (a) a.finished.then(finish).catch(finish); else finish();
}
function showMaterialGet(id, extra = {}) {
  const m = getMaterial ? getMaterial(id) : null;
  if (!m) { showItemGet({ name: String(id || '未知道具'), ...extra }); return; }
  showItemGet({
    name: m.title || m.id,
    desc: (m.content || '').replace(/\s+/g, ' ').slice(0, 120) + ((m.content || '').length > 120 ? '…' : ''),
    note: '【关键材料】：' + (m.type || '材料') + ' · 来源：' + (m.source || '剧情中获得'),
    icon: 'evidence',
    ...extra
  });
}
window.__v2ItemGet = showItemGet;
window.__v2MaterialGet = showMaterialGet;

/* ============ 好感度提升页（照 ref-好感度提升.jpg）============
   接口：window.__v2AffUp({ name:'沈予安', sprite:'shen_yuan.webp', rank:'初识', benefit:'之后可以单独找 沈予安 说上话' })
   确定 / 回车 / 空格 / Esc / 点空白 关闭。 */
let affHideTimer = null;
function showAffUp({ name = '', sprite = 'shen_yuan.webp', rank = '初识', benefit } = {}) {
  const layer = $('#affUp'); if (!layer) return;
  if (affHideTimer) { clearTimeout(affHideTimer); affHideTimer = null; }
  $('#affName').textContent = name || '';
  $('#affRank').textContent = rank || '初识';
  $('#affBenefit').textContent = benefit || (name ? `之后可以单独找 ${name} 说上话` : '之后可以单独找 TA 说上话');
  const sp = $('#affSprite'); if (sp) sp.src = String(sprite).includes('/') ? sprite : `${(typeof window!=='undefined'&&window.__ZB_ASSET_PREFIX)||'../'}assets/characters/${sprite}`;
  layer.hidden = false;
  if (document.body.classList.contains('motion-off') || !layer.animate) return;
  try {
    $('#affCard').animate(
      [{ opacity: 0, transform: 'translate(-50%,-46%) scale(.94)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }],
      { duration: 320, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
    $('#affOk').animate([{ opacity: 0, transform: 'translate(-50%, 10px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }],
      { duration: 240, delay: 140, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
  } catch (e) {}
}
function hideAffUp() {
  const layer = $('#affUp'); if (!layer || layer.hidden) return;
  const finish = () => { layer.hidden = true; };
  if (document.body.classList.contains('motion-off') || !layer.animate) { finish(); return; }
  let a = null;
  try {
    a = $('#affCard').animate(
      [{ opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.96)' }],
      { duration: 170, easing: 'cubic-bezier(.4,0,.8,.3)', fill: 'forwards' });
  } catch (e) {}
  if (a) a.finished.then(finish).catch(finish); else finish();
}
window.__v2AffUp = showAffUp;

/* 「已自动存档」胶囊闪现：移除类强制 reflow 再加回，保证每次触发都能重放动画。 */
function flashSaved() {
  const el = $('#hudSaved'); if (!el) return;
  el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash');
}

/* 剧情真·自动存档：写 zbnx.save.0，格式与 V1/v2 存档读取端兼容。
   snapshot 来自引擎真状态（id/index/history），dayLabel 来自 date 节点文本。 */
function saveStoryAuto(dateText) {
  if (!vn?.chapter) return;
  const snap = vn.snapshot();
  const raw = String(dateText || '').trim();
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\s*(周[一二三四五六日末]?)?$/);
  const dayLabel = m ? `${Number(m[1])}月${Number(m[2])}日${m[3] ? ' · ' + m[3] : ''}` : raw;
  const last = vn.history?.[vn.history.length - 1];
  // 旧存档的 state 里可能有 self / stats / materials / flags / goal —— 必须合并，
  // 不能整包重写成空壳（此前每次过日期节点都会把数值和材料全部冲掉）。
  let old = null; try { old = JSON.parse(localStorage.getItem('zbnx.save.0') || 'null'); } catch (e) {}
  const oldState = (old && typeof old.state === 'object' && old.state) ? old.state : {};
  const state = {
    ...oldState,
    place: vn._placeLabel || oldState.place || '薄荷中学 · 高一（2）班',
    ap: oldState.ap ?? 4,
    apMax: oldState.apMax ?? 4,
    goal: oldState.goal || { title: '', progress: 0, note: '' }
  };
  const payload = {
    ...(old && typeof old === 'object' ? old : {}),
    v: 1, ts: Date.now(),
    story: vn.chapter.id,
    dayLabel,
    preview: last ? `${last.who ? last.who + '：' : ''}${last.text}`.slice(0, 26) : '',
    snapshot: snap,                       // { id, index, history }
    state
  };
  try { localStorage.setItem('zbnx.save.0', JSON.stringify(payload)); } catch (e) {}
  flashSaved();                          // 真存档了才闪，不再是无脑假提示
}

/* 存档：读取真把槽位内容写进当前存档位；保存把当前进度写入空槽（复制自动存档）。 */
function bindSave() {
  $$('#subBody [data-save-act]').forEach(b => b.addEventListener('click', () => {
    const slot = Number(b.dataset.slot) || 0;
    const act = b.dataset.saveAct;
    if (act === 'save') {
      if (slot === 0) return;
      // 内存有进行中的剧情直接存当前进度；不在剧情但已有自动档则把自动档 state 合并存档
      if (vn && storyState && vn.chapter) {
        writeCurrentSave({ vn, state: storyState, manualSlot: slot });
      } else {
        const auto = readSaveSlot(0);
        if (!auto) { sysAlert('还没有可保存的进度。先点「开始游戏」进入序章吧。', '保存'); return; }
        const curDay = auto.dayLabel || '九月一日';
        const payload = { ...auto, ts: Date.now(), manual: true };
        writeSaveSlot(slot, payload);
        writeSaveSlot(0, { ...auto, ts: auto.ts });
      }
      const body = $('#subBody'); if (body) { body.innerHTML = RENDERERS.save(); paintIcons(body); bindSave(); }
      sysAlert('进度已保存到「存档槽 ' + slot + '」。', '保存成功');
    } else {
      const sv = readSaveSlot(slot);
      if (!sv) return;
      sysConfirm(`读取「${sv.chapterTitle || chapterTitle(sv.story || 'ch0')} · ${sv.dayLabel || ''}」这份存档？当前未保存的进度会被覆盖。`, '读取存档').then(yes => {
        if (!yes) return;
        // 读手动槽时同时写回自动档，方便下次“继续游戏”
        writeSaveSlot(0, sv);
        continueGame(slot);
      });
    }
  }));
}
/* 成就：左侧分组切换 + 搜索框真筛选（重渲染后重新绑定）。 */
function bindAchieve() {
  const redraw = () => { const b = $('#subBody'); if (b) { b.innerHTML = RENDERERS.achieve(); paintIcons(b); bindAchieve(); } };
  $$('[data-achgrp]').forEach(btn => btn.addEventListener('click', () => {
    renderAchieve.grp = Number(btn.dataset.achgrp) || 0; renderAchieve.q = ''; redraw();
  }));
  const input = $('#achSearch');
  input?.addEventListener('input', () => {
    renderAchieve.q = input.value || '';
    const pos = input.selectionStart;
    redraw();
    const el = $('#achSearch'); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} }
  });
}
/* 剧情回顾：左侧章节切换（重渲染后重新绑定）。 */
function bindStory() {
  const redraw = () => { const b = $('#subBody'); if (b) { b.innerHTML = RENDERERS.story(); paintIcons(b); bindStory(); } };
  $$('[data-story-book]').forEach(btn => btn.addEventListener('click', () => {
    renderStory.sel = Number(btn.dataset.storyBook) || 0; redraw();
  }));
  $('#storySearch')?.addEventListener('input', e => {
    const q = String(e.target.value || '').trim();
    $$('#subBody .st-rows .st-row').forEach(r => { r.style.display = (!q || r.textContent.includes(q)) ? '' : 'none'; });
  });
}
// 任务目标窗口：双胶囊 tab 切换（目标演进 / 当前目标）
function bindGoal() {
  const tabs = $$('.goal-tab'), panes = $$('.goal-pane');
  tabs.forEach(t => t.addEventListener('click', () => {
    tabs.forEach(x => x.classList.toggle('is-on', x === t));
    panes.forEach(p => { p.hidden = p.dataset.gpane !== t.dataset.gtab; });
  }));
}
/* 日程安排：左时段 + 右事项 + 保存/沿用，真读写 zbnx.schedule（此前只有渲染、按钮是死的） */
function bindSchedule(){
  const redraw=()=>{const b=$('#subBody');if(b){b.innerHTML=RENDERERS.schedule();paintIcons(b);bindSchedule();}};
  $$('[data-schslot-tab]').forEach(t=>t.addEventListener('click',()=>{renderSchedule.slot=Number(t.dataset.schslottab)||0;redraw();}));
  $$('[data-schslot]').forEach(t=>t.addEventListener('click',()=>{
    const [d,sl]=(t.dataset.schslot||'').split('-').map(Number);
    renderSchedule.day=d||0;renderSchedule.slot=sl||0;redraw();
  }));
  $$('[data-schpick]').forEach(t=>t.addEventListener('click',()=>{renderSchedule.item=t.dataset.schpick;redraw();}));
  $$('[data-schact]').forEach(t=>t.addEventListener('click',()=>{
    const act=t.dataset.schact;
    const sched=(()=>{try{return JSON.parse(localStorage.getItem('zbnx.schedule')||'{}');}catch(e){return {};}})();
    if(act==='copy'){
      const out={};for(let d=0;d<5;d++)for(let sl=0;sl<2;sl++){const v=sched[d+'-'+sl];if(v)out[d+'-'+(1-sl)]=v;}
      try{localStorage.setItem('zbnx.schedule',JSON.stringify(out));}catch(e){}
      sysAlert('已把当前安排复制到另一时段','沿用日程');
    }else{
      sched[renderSchedule.day+'-'+renderSchedule.slot]=renderSchedule.item;
      try{localStorage.setItem('zbnx.schedule',JSON.stringify(sched));}catch(e){}
      sysAlert('日程已保存到本机','保存日程');
    }
    redraw();
  }));
}

/* 小卖部：选礼物 → 送给选定对象（只加信赖度，不动材料与剧情标记）；月度总结：进入下一月提示 */
function bindShop() {
  const redraw = () => { const b = $('#subBody'); if (b) { b.innerHTML = RENDERERS.shop(); paintIcons(b); bindShop(); } };
  $$('.shop-cell').forEach(c => c.addEventListener('click', () => {
    if (c.dataset.shopId) { renderShop.sel = c.dataset.shopId; redraw(); }
  }));
  $$('[data-shop-char]').forEach(b => b.addEventListener('click', () => {
    renderShop.charIdx = ((renderShop.charIdx || 0) + Number(b.dataset.shopChar) + 5) % 5;
    redraw();
  }));
  $('[data-shop-give]')?.addEventListener('click', () => {
    const id = renderShop.sel; if (!id) { sysAlert('先选一份礼物'); return; }
    const gift = (renderShop.gifts || []).find(g => g.id === id);
    if (!gift) return;
    const people = ['shen','zhou','chen','xu','zheng'];
    const pid = people[Math.max(0, renderShop.charIdx || 0) % people.length];
    const chObj = getCharacters().find(c => c.id === pid) || getCharacters()[0];
    const d = Number(gift.trust) || 0;
    sysConfirm(`把「${gift.name || gift.id}」送给 ${chObj.name}？`, '小卖部').then(yes => {
      if (!yes) return;
      const trust = bumpTrust(chObj, d);
      if (storyState) persistStory();
      renderShop.sel = null;
      showAffUp({ name: chObj.name, sprite: chObj.sprite,
        rank: trust >= 85 ? '可信' : trust >= 60 ? '相知' : trust >= 30 ? '熟识' : '初识',
        benefit: `信赖 +${d}` });
      redraw();
    });
  });
}
function bindMonthly(){
  $('#moNext')?.addEventListener('click',()=>sysAlert('这个月的记录已经整理好。下一月的日程，在「日程安排」里继续排。','月度总结'));
}

/* 个人背包：三 tab + 左物品格点选 + 查看原文（用游戏内 sysAlert，不弹系统框） */
function bindBag() {
  const redraw = () => { const b = $('#subBody'); if (b) b.innerHTML = RENDERERS.materials(); paintIcons(b); bindBag(); };
  $$('.bag-tab').forEach(t => t.addEventListener('click', () => {
    renderMaterials.tab = t.dataset.bagtab;
    renderMaterials.sel = '';
    redraw();
  }));
  $$('.bag-cell').forEach(c => c.addEventListener('click', () => {
    renderMaterials.sel = c.dataset.mid;
    redraw();
  }));
  const use = $('[data-use]');
  use?.addEventListener('click', () => {
    const m = getMaterial ? getMaterial(use.dataset.use) : null;
    if (!m) { sysAlert('这份材料暂无原文'); return; }
    sysAlert((m.content || m.title || '').replace(/\s+/g, ' ').slice(0, 400), m.title || '材料原文');
  });
}

// 公告页：页签切换 + 左列表点选，全部基于 version.json 真数据重绘
function bindNotice(app) {
  const redraw = () => { const b = $('#subBody'); b.innerHTML = RENDERERS[app](); paintIcons(b); bindNotice(app); };
  $$('.nt-tabs button').forEach(btn => btn.addEventListener('click', () => {
    renderNotice.tab = btn.dataset.ntab;
    renderNotice.sel = 0;
    redraw();
  }));
  $$('.nt-row').forEach(row => row.addEventListener('click', () => {
    const i = Number(row.dataset.nrow);
    renderNotice.sel = i;
    // 点开即已读：写本地记录，红点下次重绘消失（真实状态，不是假 UI）
    const item = (renderNotice._list || [])[i];
    if (item) markNoticeRead(item.id);
    redraw();
  }));
}

function bindSettings() {
  const s = getSettings();
  window.__v2Settings = s;
  applySettings(s);
  // 分组导航：切换真分组（重绘内容，不是只切高亮）
  $$('.set-nav-btn').forEach(b => b.addEventListener('click', () => {
    setSettingsGroup(b.dataset.setgroup);
    const body = $('#subBody'); if (body) body.innerHTML = renderSettings();
    paintIcons(body);
    bindSettings();
  }));
  // 分段选择（文字速度/主角性别）：写 V1 真实字段
  $$('.set-seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    setSetting(seg.dataset.setseg, b.dataset.val);
    window.__v2Settings = getSettings();
    if (seg.dataset.setseg === 'protagonist') applyPlayerSprite();
  })));
  // 滑杆：音量是 0-100，音频内核要 0-1；比例类(字号/透明度/边距)按字段原样写
  $$('.set-range').forEach(el => el.addEventListener('input', () => {
    const key = el.dataset.setrange, raw = Number(el.value);
    const pct = Math.round((raw - Number(el.min)) / (Number(el.max) - Number(el.min)) * 100);
    el.style.setProperty('--fill-pct', pct + '%');
    const out = el.parentElement.querySelector('.set-num');
    if (out) out.textContent = raw + (out.textContent.replace(/[0-9.]/g,'') || '');
    let val = (key === 'bgmVolume' || key === 'sfxVolume') ? raw / 100
      : key === 'dlgScale' ? raw / 100 : key === 'autoSpeed' ? raw : raw;
    if (key === 'aiTimeout') val = raw * 1000;   // 文本框秒 → V1 timeout 毫秒
    setAIField(key, val) || setSetting(key, val);
    window.__v2Settings = getSettings();
  }));
  // 开关：读当前值取反写回
  $$('.set-toggle').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.settoggle, cur = settingBool(key, getSettings()), next = !cur;
    b.classList.toggle('is-on', next);
    if (key === 'aiSearchMode') setAIField(key, next);
    else setSettingBool(key, next);
    window.__v2Settings = getSettings();
    if (key === 'motion') applySettings(getSettings());
  }));
  // 文本框（AI 配置）：统一去 ai 前缀写进 s.ai 的 V1 真字段
  $$('[data-setinput]').forEach(el => el.addEventListener('input', () => {
    setAIField(el.dataset.setinput, el.value);
    window.__v2Settings = getSettings();
  }));
  // 按钮动作：能做的真做，不能做的诚实提示（不装样子）
  $$('[data-setact]').forEach(b => b.addEventListener('click', () => handleSetAct(b.dataset.setact)));
  // V1 同款试读：文字速度/字号改完当场看效果（逐字 interval，用真实设置值）
  const pvText = $('#pvText'), pvMeta = $('#pvMeta');
  const PV_LINE = '早自习的铃刚响过，走廊里还飘着食堂的味道。';
  const speedMs = () => ({ slow: 90, normal: 45, fast: 18 })[getSettings().textSpeed || 'normal'] ?? 45;
  const syncMeta = () => { if (pvMeta) pvMeta.textContent = speedMs() + 'ms / 字'; };
  syncMeta();
  let pvTimer = null;
  const playPv = () => {
    if (!pvText) return;
    clearInterval(pvTimer);
    const line = PV_LINE;
    pvText.textContent = '';
    let i = 0;
    pvTimer = setInterval(() => {
      if (!pvText.isConnected) { clearInterval(pvTimer); return; }
      i += 1; pvText.textContent = line.slice(0, i);
      if (i >= line.length) clearInterval(pvTimer);
    }, speedMs());
  };
  $('#pvPlay')?.addEventListener('click', playPv);
  // 速度切换后同步试读标注；字号滑杆同步试读字号
  const segForSpeed = $('.set-seg[data-setseg="textSpeed"]');
  if (segForSpeed) segForSpeed.addEventListener('click', () => { syncMeta(); playPv(); });
  $$('.set-range[data-setrange="dlgScale"]').forEach(el => el.addEventListener('input', () => {
    if (pvText) pvText.style.fontSize = Math.round(14 * Number(el.value) / 100) + 'px';
  }));
}
/* 主角性别切换：全局换装（主人 2026-12-12 要求：数值页/各页面背景都要跟着换）。
   只换主角专属资源，不动剧情 bg 节点（那些是剧本指定的场景）。 */
function applyPlayerSprite() {
  const s = getSettings();
  setProtagonist(s.protagonist || 'male');
  const me = getPlayerIdentity();
  const female = me?.gender === 'female';
  const sprite = female ? 'lin_female.webp' : 'lin_male.webp';
  const bg = female ? 'bg_scene_female.webp' : 'bg_scene_male.webp';
  const pre = (typeof window !== 'undefined' && window.__ZB_ASSET_PREFIX) || '../';
  $$('.vn-sprite.is-self, .dlg-sprite.is-self').forEach(img => { img.src = pre + 'assets/characters/' + sprite; });
  // 主界面背景照鸣潮参考图：主角专属沙发场景，随主角性别切换（16db1c6 曾强行改空教室，已纠正）
  $$('.game-bg, .event-bg').forEach(img => { img.src = pre + 'assets/backgrounds/' + bg; });
}
/* AI 字段统一写入：data-set* 上的 aiXxx 前缀 → V1 s.ai.xxx 真字段。
   V1 aiChat/薄荷人格读的就是这些字段名，写错前缀就等于没配。返回是否命中。 */
function setAIField(key, value) {
  const map = {
    aiOn:'on', aiBaseUrl:'baseUrl', aiModel:'model', aiApiKey:'apiKey',
    aiTemperature:'temperature', aiMaxTokens:'maxTokens', aiTimeout:'timeout',
    aiSystemPrompt:'systemPrompt', aiChatPrompt:'chatPrompt',
    aiSearchMode:'searchMode', aiSearchApi:'searchApi', aiSearchKey:'searchKey'
  };
  const field = map[key]; if (!field) return false;
  const s = getSettings();
  setSetting('ai', { ...(s.ai||{}), [field]: value });
  return true;
}
/* 布尔设置统一读：V1 字段默认 true 的取反语义 + v2 字段默认 false 的直读 */
function settingBool(key, s) {
  return key === 'nightMode' ? !!s.nightMode
    : key === 'motion' ? s.motion !== 'reduced'
    : key === 'aiOn' ? !!s.ai?.on
    : key === 'aiSearchMode' ? !!s.ai?.searchMode
    : s[key] !== false;
}
function setSettingBool(key, val) {
  if (key === 'motion') setSetting('motion', val ? 'full' : 'reduced');
  else if (key === 'aiOn') { const s = getSettings(); setSetting('ai', { ...(s.ai||{}), on: val }); }
  else setSetting(key, val);
}
const EXPORT_TOAST_MS = 5200;
function fallbackHtmlDownload(json, fname, label='文件') {
  const blob = new Blob([json], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = fname;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  v2Toast(label + '已保存到「下载」文件夹：' + fname, EXPORT_TOAST_MS);
}
function v2Toast(t, ms=2400) {
  const h = $('#uiToast') || $('#vnHint') || $('#gameHint');
  if (h) { h.textContent = t; h.hidden = false; clearTimeout(h._t); h._t = setTimeout(()=>{ h.hidden = true; }, ms); }
}
/* 三端统一的文本导出：Android 写「下载」目录 → Electron 保存对话框默认「下载」→ 浏览器 Blob 下载；
   三端导出后都明确提示文件保存位置。 */
function saveTextFile(fname, text, label='文件') {
  const bridge = window.ZBApp || window.zbApp;
  if (bridge && typeof bridge.saveText === 'function') {
    const path = bridge.saveText(fname, text);
    if (path) {
      const where = path.startsWith('下载/') ? '已保存到「下载」文件夹：' + path.slice(3) : '已保存到：' + path;
      v2Toast(label + where, EXPORT_TOAST_MS);
      return;
    }
  }
  if (window.zbUpdate && typeof window.zbUpdate.saveText === 'function') {
    window.zbUpdate.saveText(fname, text).then(r => {
      if (r && r.canceled) { v2Toast('已取消保存', 2400); return; }
      if (r && r.ok) v2Toast(label + '已保存到：' + (r.path || fname), EXPORT_TOAST_MS);
      else fallbackHtmlDownload(text, fname, label);
    }).catch(() => fallbackHtmlDownload(text, fname, label));
    return;
  }
  fallbackHtmlDownload(text, fname, label);
}
/* 脱敏：导出文件与日志绝不携带 API Key / 搜索 Key / URL 查询凭据明文 */
function redactSettingsForExport(s, { forLog = false } = {}) {
  const clone = JSON.parse(JSON.stringify(s || {}));
  const scrubUrl = u => {
    if (typeof u !== 'string' || !u.trim()) return u;
    try { const url = new URL(u); url.search = ''; url.hash = ''; url.username = ''; url.password = ''; return url.toString(); }
    catch (e) { return '[已脱敏地址]'; }
  };
  if (clone.ai) {
    if (clone.ai.apiKey) clone.ai.apiKey = '';
    if (clone.ai.searchKey) clone.ai.searchKey = '';
    if (clone.ai.apiBaseUrl) clone.ai.apiBaseUrl = scrubUrl(clone.ai.apiBaseUrl);
    if (clone.ai.searchApi) clone.ai.searchApi = scrubUrl(clone.ai.searchApi);
    if (forLog) {
      if (clone.ai.systemPrompt) clone.ai.systemPrompt = '（已自定义，内容不导出）';
      if (clone.ai.chatPrompt) clone.ai.chatPrompt = '（已自定义，内容不导出）';
    }
  }
  return clone;
}
function handleSetAct(act) {
  const toast = v2Toast;
  if (act === 'resetSettings') {
    Object.keys(SETTINGS_DEFAULTS).forEach(k => setSetting(k, SETTINGS_DEFAULTS[k]));
    window.__v2Settings = getSettings(); applySettings(getSettings()); toast('已恢复默认设置');
  } else if (act === 'clearRead') {
    try { localStorage.removeItem('zbnx.read'); } catch(e){} toast('已读记录已清除');
  } else if (act === 'wipeSave') {
    sysConfirm('确定一键清档？将删除全部存档与进度，不可恢复（设置与 Key 保留）。', '清空存档').then(a =>
      a ? sysConfirm('真的要清？这一操作没有回收站。', '再次确认') : Promise.resolve(false)
    ).then(done => {
      if (!done) return;
      try { ['zbnx.save.0','zbnx.save.auto','zbnx.side','zbnx.read'].forEach(k=>localStorage.removeItem(k)); } catch(e){}
      toast('存档已清空');
    });
  } else if (act === 'exportLog') {
    const ver = window.__ZB_VERSION__ || {};
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('zbnx.')) keys.push(k);
    }
    const lines = [
      '《不属于我的周末》运行日志（仅本机生成，未上传）',
      `导出时间：${new Date().toISOString()}`,
      `版本：content=${ver.content || 'n/a'} shell=${ver.shell || 'n/a'}`,
      `环境：平台 ${navigator.platform || '-'} ｜ 语言 ${navigator.language || '-'} ｜ 屏幕 ${screen.width}x${screen.height} ｜ 视口 ${innerWidth}x${innerHeight} ｜ DPR ${devicePixelRatio}`,
      `日志条数：${RUNTIME_LOG.length} / ${MAX_RUNTIME_LOG}`,
      '',
      '--- 本地键清单（仅键名，不含键值与内容）---',
      ...keys,
      '',
      '--- 设置摘要（API Key / 搜索 Key / 接口地址凭据与自定义提示词正文已脱敏）---',
      redactLogText(JSON.stringify(redactSettingsForExport(getSettings(), { forLog:true }), null, 2)),
      '',
      '--- 最近告警 / 报错（仅类型、状态与堆栈，不含对话正文、请求体与存档内容）---',
      ...(RUNTIME_LOG.length ? RUNTIME_LOG.map(r =>
        `[${r.ts}] ${r.level.toUpperCase()} ${redactLogText(r.msg)}${r.extra ? ' | ' + redactLogText(r.extra) : ''}`) : ['（本次运行暂无告警或报错）'])
    ];
    saveTextFile(`不属于我的周末-运行日志-${new Date().toISOString().slice(0,10)}.txt`, lines.join('\n'), '运行日志');
  } else if (act === 'exportSettings') {
    const json = JSON.stringify({ app:'不属于我的周末', kind:'settings', exportedAt:new Date().toISOString(),
      data:{ 'zbnx.settings': redactSettingsForExport(getSettings()) } }, null, 2);
    saveTextFile(`不属于我的周末-设置-${new Date().toISOString().slice(0,10)}.json`, json, '设置');
  } else if (act === 'importSettings') {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => {
      const f = inp.files?.[0]; if (!f) return;
      f.text().then(t => {
        let d; try { d = JSON.parse(t); } catch (e) { toast('文件不是有效 JSON'); return; }
        const payload = d && d.data && typeof d.data === 'object' ? d.data : d;
        const raw = payload['zbnx.settings'];
        if (!raw || typeof raw !== 'object') { toast('这不是本作的设置备份'); return; }
        const next = redactSettingsForExport(getSettings());
        const keys = Object.keys(SETTINGS_DEFAULTS);
        keys.forEach(k => { if (raw[k] !== undefined) next[k] = raw[k]; });
        sysConfirm(`将用备份覆盖 ${keys.length} 项设置（API Key 保留本机原值），确定导入？`, '导入设置').then(yes => {
          if (!yes) return;
          try { localStorage.setItem('zbnx.settings', JSON.stringify(next));
            applySettings(next); window.__v2Settings = getSettings(); toast('设置已导入'); }
          catch (e) { toast('导入失败：' + e.message); }
        });
      });
    };
    inp.click();
  } else if (act === 'exportSave') {
    // 只导本作数据（zbnx.*），脱敏 Key，不把浏览器里别的站点数据打包进去
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('zbnx.')) data[k] = localStorage.getItem(k);
    }
    if (data['zbnx.settings']) {
      try { data['zbnx.settings'] = JSON.stringify(redactSettingsForExport(JSON.parse(data['zbnx.settings']))); } catch(e){}
    }
    if (!Object.keys(data).length) { toast('还没有可导出的存档'); return; }
    try {
      const json = JSON.stringify({ app:'不属于我的周末', version:1, exportedAt:new Date().toISOString(), data }, null, 2);
      saveTextFile(`不属于我的周末-存档-${new Date().toISOString().slice(0,10)}.json`, json, '存档');
    } catch(e){ toast('导出失败：'+e.message); }
  } else if (act === 'importSave') {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => {
      const f = inp.files?.[0]; if (!f) return;
      f.text().then(t => {
        let d;
        try { d = JSON.parse(t); } catch (e) { toast('文件不是有效 JSON'); return; }
        const payload = d && d.data && typeof d.data === 'object' ? d.data : d;
        const keys = Object.keys(payload).filter(k => k.startsWith('zbnx.'));
        if (!keys.length) { toast('这不是本作的存档备份'); return; }
        sysConfirm(`将用备份覆盖 ${keys.length} 项本地数据（含当前进度；API Key 保留本机原值），确定导入？`, '导入存档').then(yes => {
          if (!yes) return;
          try {
            const oldKey = JSON.parse(localStorage.getItem('zbnx.settings') || '{}').ai?.apiKey || '';
            keys.forEach(k => localStorage.setItem(k, String(payload[k])));
            if (keys.includes('zbnx.settings')) {
              const s = JSON.parse(localStorage.getItem('zbnx.settings') || '{}');
              s.ai = s.ai || {}; if (oldKey && !s.ai.apiKey) s.ai.apiKey = oldKey;
              localStorage.setItem('zbnx.settings', JSON.stringify(s));
            }
            toast('存档已导入，正在刷新');
            setTimeout(() => location.reload(), 700);
          } catch (e) { toast('导入失败：' + e.message); }
        });
      });
    };
    inp.click();
  } else if (act === 'checkUpdate') {
    toast('正在检查更新…');
    UpdateService.check().then(r => {
      if (r?.noSource) toast('尚未配置更新源，当前为内测版，已跳过检查');
      else if (r?.kind === 'none' || !r?.ok) toast(`已是最新版本 v${r?.current || '0.7.3.0'}`);
      else toast(`发现新版本 v${r.latest}，请到发布页下载`);
    }).catch(() => toast('检查失败，已跳过（不影响游玩）'));
  } else if (act === 'openNotice') {
    openSub('notice');
  } else if (act.startsWith('about')) {
    const ABOUT = {
      aboutTerms: ['使用许可协议要点', '当前为测试阶段：限个人非商业使用，不排除未来小额收费，测试阶段用户及有资格用户可继续免费；不分发、反编译或公开未公开内容。完整条款（重要须知 + 19 章）见启动器首页与游戏官网。'],
      aboutPrivacy: ['隐私政策要点', '所有游戏进度与设置保存在本机 localStorage，不上传作者；「问薄荷」仅在你主动启用并填入自有接口时把你的输入发往该接口，API Key 只存本机。可随时导出或一键清除。完整条款见启动器首页与游戏官网。'],
      aboutNda: ['测试保密协议要点', '内测安装包、内测码、未公开剧情/美术/音乐与 BUG 信息属于保密范围；不得外传安装包或码值、不得未经许可直播上传或剧透、不得转让内测资格。通过官方渠道向作者或仓库提交反馈截图不算违约；保密期至正式公开发布之日止，届时仍未公开的后续内容单独延续。违约将终止测试资格并赔偿全部实际损失及合理维权费用。启动器首页可单独勾选确认。'],
      aboutLicense: ['许可与音乐署名', '代码与原创文本按 LicenseRef-MITNC-1.1（source-available，非 OSI 开源）；23 段场景配乐为 Kevin MacLeod CC BY 4.0（详见 README 曲目表），title.mp3 为 AI 生成，home.mp3 为程序合成，UI 音效程序合成。'],
      aboutFeedback: ['问题反馈渠道', '测试阶段通过官方 GitHub Issues 提交问题；反馈时建议先到「数据与日志 → 导出运行日志」，日志会自动打码 API Key、搜索 Key 与接口地址凭据，不记录对话正文与存档内容。']
    };
    const item = ABOUT[act]; if (item) sysAlert(item[1], item[0]);
  }
}

/* 邮件列表 = 内置系统通知 + localStorage 里兑换码奖励信（保留已读/已领状态） */
function syncMails() {
  const saved = getMails();
  saved.forEach(m => {
    const key = m.id || 'r_' + m.date + '_' + m.title;
    if (!mails.some(x => x.id === key)) mails.push({ ...m, id: key });
  });
}
function redrawMail() {
  $('#subBody').innerHTML = renderMail();
  paintIcons($('#subBody'));
  bindMailRows();
}
function bindMailRows() {
  syncMails();
  $$('.mail-row').forEach(row => {
    row.addEventListener('click', () => {
      renderMail.sel = row.dataset.mail;
      const cur = mails.find(m => m.id === renderMail.sel);
      if (cur) { cur.read = true; saveMails(mails); }
      redrawMail();
    });
  });
  // 领取当前邮件奖励：真实写存档进账 + 标记已领
  $('#mailClaim')?.addEventListener('click', () => {
    const cur = mails.find(m => m.id === renderMail.sel);
    if (!cur?.reward || cur.claimed) return;
    const ok = grantReward(cur.reward);
    cur.claimed = true; saveMails(mails);
    redrawMail();
    if (ok) showItemGet({ name: cur.reward, desc: '兑换码奖励已发放到账，可在「手机 / 材料」中查看。', note: '【奖励道具】：已计入当前存档，可在材料页查看。', icon: 'pack' });
    else sysAlert('该奖励暂无可入账的数值', '领取结果');
  });
  // 全部领取：所有未领且有奖励的系统信
  $('#mailClaimAll')?.addEventListener('click', () => {
    const pending = mails.filter(m => m.reward && !m.claimed);
    if (!pending.length) { sysAlert('没有可领取的奖励', '全部领取'); return; }
    let n = 0;
    pending.forEach(m => { if (grantReward(m.reward)) n++; m.claimed = true; });
    saveMails(mails); redrawMail();
    sysAlert(n ? `已领取 ${n} 封奖励` : '这些奖励暂无可入账的数值', '全部领取');
  });
  // 删除已读：真实从列表移除并写回（星标保留）
  $('#mailDelRead')?.addEventListener('click', () => {
    const before = mails.length;
    const keep = mails.filter(m => !m.read || m.star || (m.reward && !m.claimed));
    if (keep.length === before) { sysAlert('没有可删除的已读邮件', '删除已读'); return; }
    mails.length = 0; mails.push(...keep);
    if (!mails.some(m => m.id === renderMail.sel)) renderMail.sel = mails[0]?.id || 'm1';
    saveMails(mails); redrawMail();
  });
}
function bindRedeem() {
  $('#redeemCancel')?.addEventListener('click', closeSub);
  $('#redeemInput')?.addEventListener('keydown', e => { if (e.key === 'Enter') $('#redeemOk')?.click(); });
  $('#redeemOk')?.addEventListener('click', () => {
    const res = redeem($('#redeemInput')?.value || '');
    if (res.ok) {
      syncMails();
      // 兑换成功后打开邮件（欢迎码的邮件在列表最前），再给游戏内提示，不用原生 alert
      const fresh = mails.find(m => m.title === '欢迎来到《不属于我的周末》') || mails[0];
      renderMail.sel = fresh?.id || 'm1';
      openSub('mail');
      sysAlert(res.msg + '\n已为你打开邮件，去读一读吧。', '兑换成功');
    } else sysAlert(res.msg, '兑换失败');
  });
}
function bindCharRows() {
  $$('.char-row').forEach(row => row.addEventListener('click', () => {
    $$('.char-row').forEach(r => r.classList.remove('is-on'));
    row.classList.add('is-on');
    // 点人物 → 打开角色介绍 HUD（照 k_145s）
    const i = Number(row.dataset.char || 0);
    const people = PEOPLE_COPY();
    const d = DIALOGUES[i % DIALOGUES.length];
    const set = (s, t) => { const el = $(s); if (el) el.textContent = t; };
    set('#ciName', people[i]?.[0] || d.who);
    set('#ciDesc', people[i]?.[3] || d.lines?.[0] || '');
    const sp = $('#ciSprite'); if (sp) sp.src = `../assets/characters/${people[i]?.[1] || d.sprite}`;
    hide('#subLayer'); hide('#terminal'); show('#charIntro');
  }));
}
function PEOPLE_COPY() {
  return [
    ['沈予安','shen_yuan.webp','','还算谈得来。对报名表的事，他知道得比说出来的多。'],
    ['周予晴','zhou_yuqing.webp','','客气，但留着距离。'],
    ['陈老师','teacher_chen.webp','','看不出来。'],
    ['林知序','lin_male.webp','','（主角）'],
    ['何宇','he_yu.webp','','几乎不开口。']
  ];
}

/* ============ 角色档案全屏层 ============
   照 ref-学生证.jpg / ref-好友簿.jpg / ref-课题清单.jpg 重做：
   浅蓝白纸底 + 白色面板 + 左侧竖导航（学生证 / 好友簿 / 记录）+ 中间大立绘 +
   左卡（学生证卡 / 好友头像列）+ 右面板（六维条 + 组织 + 成绩 / 好感等级条）。
   数据全部来自真实存档：getSelfStats / getCharacters / getProgress，无编造数值。 */
let arcWho = 0, arcPage = 'stats';
const ARC_TITLES = { stats:'学生证', friends:'好友簿', story:'记录' };
const ARC_LOCK_SVG = '<svg viewBox="0 0 24 24" class="rt-lock" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
function openArchive(idx) {
  arcWho = Number(idx) || 0; arcPage = 'stats';
  const list = getCharacters();
  if (!list.length) return;
  arcWho = Math.min(arcWho, list.length - 1);
  $$('.arc-rail-btn').forEach(b => b.classList.toggle('is-on', b.dataset.page === arcPage));
  renderArchivePage();
  hide('#subLayer'); hide('#terminal'); hide('#charIntro');
  openLayer('#charArchive');
}
function renderArchivePage() {
  const list = getCharacters();
  const c = list[arcWho] || list[0];
  if (!c) return;
  const t = $('#arcTitle'); if (t) t.textContent = ARC_TITLES[arcPage] || '角色档案';
  const arch = $('#charArchive'); if (arch) arch.dataset.page = arcPage;
  const sp = $('#arcSprite');
  const left = $('#arcLeft'), right = $('#arcRight'), foot = $('#arcFoot');
  if (!left || !right) return;

  if (arcPage === 'stats') {
    /* —— 学生证：主角林知序自己的证 + 六维（真实 state.self）+ 所属组织 + 个人成绩 —— */
    const id = getPlayerIdentity();
    const p = getProgress(), s = getSelfStats();
    const meFile = id?.gender === 'female' ? 'lin_female.webp' : 'lin_male.webp';
    if (sp) sp.src = '../assets/characters/' + meFile;
    const metCount = list.filter(x => x.met).length;
    left.innerHTML = `<div class="stu-card">
      <div class="stu-head"><span>学生证</span><i class="stu-head-r">薄荷中学</i></div>
      <div class="stu-photo"><img src="../assets/faces/${meFile}" alt=""><span class="stu-stamp" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-4 9 4-9 4-9-4z"/><path d="M7 11.2V15c0 1.5 2.2 2.8 5 2.8s5-1.3 5-2.8v-3.8"/></svg></span></div>
      <div class="stu-name">林知序</div>
      <div class="stu-line"><span class="stu-k">学校</span><span class="stu-v">薄荷中学 · 高一（2）班</span></div>
      <div class="stu-line"><span class="stu-k">发证时间</span><span class="stu-v">${p.hasSave ? (p.dayLabel || '九月一日') : '九月一日'}</span></div>
      <div class="stu-line"><span class="stu-k">档案号</span><span class="stu-v">${p.code}</span></div>
      <div class="stu-watermark" aria-hidden="true">MINT · 09</div>
    </div>`;
    right.innerHTML = `<div class="arc-h">自己的状态</div>
      <div class="st-list">${s.rows.map(x => `
        <div class="st-row${x.key ? ' is-key' : ''}">
          <span class="st-ico" aria-hidden="true"></span><span class="st-n">${x.name}</span>
          <i class="st-bar"><b style="width:${Math.max(0, Math.min(100, Number(x.val) || 0))}%"></b></i>
          <b class="st-v">${x.val}</b><em class="st-g">${x.grade.g}</em>
        </div>`).join('')}</div>
      <div class="arc-h">身份</div>
      <div class="st-org">
        <div class="org-card"><span class="org-ico">学</span><div><b>高一（2）班</b><small>薄荷中学</small></div><span class="org-state is-on">在籍</span></div>
        <div class="org-card"><span class="org-ico">社</span><div><b>社团</b><small>暂未加入</small></div><span class="org-state">未加入</span></div>
      </div>
      <div class="arc-h">调查进度</div>
      <div class="st-score">
        <div class="score-card"><span class="sc-ico">材</span><div><b>关键材料</b><small>已收集</small></div><span class="sc-val">${s.keyMats} / ${s.keyMax}</span></div>
        <div class="score-card"><span class="sc-ico">识</span><div><b>已结识</b><small>人物档案</small></div><span class="sc-val">${metCount} / ${list.length}</span></div>
      </div>`;
    foot.innerHTML = `<span class="arc-tag">档案号 ${p.code}</span>
      <span class="arc-tag">行动点 ${p.ap}/${p.apMax}</span>
      <button class="arc-act" id="arcToFriends">查看好友簿</button>`;
    $('#arcToFriends')?.addEventListener('click', () => { arcPage = 'friends'; switchArcPage(); });
    return;
  }

  if (arcPage === 'friends') {
    /* —— 好友簿：左头像列 + 中立绘 + 在意的东西（未收录就如实写未收录）+ 右关系等级条 —— */
    if (sp) sp.src = '../assets/characters/' + c.sprite;
    left.innerHTML = `<div class="fb-list">${list.map((it, i) => `
        <button class="arc-face${i === arcWho ? ' is-on' : ''}" data-i="${i}" type="button" title="${it.name}">
          <img src="../assets/characters/${it.sprite}" alt="${it.name}">
          <span class="fb-n">${it.name}</span>
        </button>`).join('')}</div>
      <div class="fb-meta"><span class="fb-meta-t">人物近况</span>
        <div class="fb-meta-row"><em>身份</em><b>${escapeHtml(c.role)}</b></div>
        <div class="fb-meta-row"><em>立场</em><b>${escapeHtml(c.stance)}</b></div>
        <div class="fb-meta-row"><em>信赖</em><b>${Number(c.trust) || 0}</b></div>
      </div>`;
    $$('.arc-face').forEach(b => b.addEventListener('click', () => {
      arcWho = Number(b.dataset.i) || 0;
      renderArchivePage();
    }));
    const TIERS = [
      { name:'初识', need:0 },
      { name:'熟识', need:30 },
      { name:'相知', need:60 },
      { name:'可信', need:85 }
    ];
    const trust = Math.max(0, Math.min(100, Number(c.trust) || 0));
    const tiers = TIERS.map((tier, i) => {
      const reached = !!c.met && trust >= tier.need;
      if (reached && (i === TIERS.length - 1 || trust < TIERS[i + 1].need)) {
        const next = TIERS[i + 1];
        return `<div class="rel-tier is-on"><span class="rt-ico"></span><b>${tier.name}</b>
          <span class="rt-cond">✓ ${i === 0 ? `已与 ${c.name} 认识` : `与 ${c.name} 的关系已到「${tier.name}」`}</span></div>`;
      }
      const prevName = i > 0 ? TIERS[i - 1].name : '';
      const cond = i === 0 ? '认识对方后解锁' : `达到 ${prevName} 后解锁`;
      const pct = i > 0 ? Math.min(100, Math.round(trust / tier.need * 100)) : 0;
      return `<div class="rel-tier is-lock">${ARC_LOCK_SVG}<b>${tier.name}</b>
        <span class="rt-cond">${cond}</span>
        ${i > 0 ? `<i class="rt-bar"><b style="width:${pct}%"></b></i><em class="rt-num">${Math.min(trust, tier.need)}/${tier.need}</em>` : ''}</div>`;
    }).join('');
    right.innerHTML = `<div class="arc-h">${escapeHtml(c.name)} <small>· ${escapeHtml(c.role)}</small></div>
      <div class="rel-list">${tiers}</div>
      <div class="arc-h">当前关系</div>
      <div class="rel-now">${escapeHtml(c.met ? c.now : '尚未接触 · 还没和这个人说上话')}</div>
      <div class="rel-now-sub">立场 · ${escapeHtml(c.stance)}　|　已知线索 ${c.notes.length} 条　|　信赖 ${trust}</div>`;
    foot.innerHTML = `<button class="arc-soc" id="arcGift" type="button">赠送礼物</button>
      <button class="arc-soc" id="arcAsk" type="button">发起邀约</button>
      <button class="arc-act" id="arcToStory">查看记录</button>`;
    $('#arcToStory')?.addEventListener('click', () => { arcPage = 'story'; switchArcPage(); });
    $('#arcGift')?.addEventListener('click', () => socialGift(c));
    $('#arcAsk')?.addEventListener('click', () => socialAsk(c));
    return;
  }

  /* —— 记录：线索笔记（真实 notes，随章节解锁）+ 初识印象 —— */
  if (sp) sp.src = '../assets/characters/' + c.sprite;
  left.innerHTML = `<div class="arc-h">${escapeHtml(c.name)} <small>· ${escapeHtml(c.role)}</small></div>
    <div class="note-list">${c.notes.length ? c.notes.map((n, i) => `
      <div class="note-card"><span class="note-i">${String(i + 1).padStart(2, '0')}</span><p>${escapeHtml(n)}</p></div>`).join('')
      : '<div class="note-card"><p>暂无线索记录。</p></div>'}${c.notes.length < 4 ? '<p class="note-tip">之后的相处和对话，会按进度记在这里。</p>' : ''}</div>`;
  right.innerHTML = `<div class="arc-h">初识印象</div>
    <div class="rel-now">${escapeHtml(c.intro || '暂无记录')}</div>
    <div class="arc-h">当前关系</div>
    <div class="rel-now">${escapeHtml(c.met ? c.now : '尚未接触')}</div>
    <div class="rel-now-sub">立场 · ${escapeHtml(c.stance)}　|　压力 ${c.pressure}　|　信赖 ${c.trust}</div>`;
  foot.innerHTML = `<span class="arc-tag">线索 ${c.notes.length} 条</span>
    <button class="arc-act" id="arcToStats">返回学生证</button>`;
  $('#arcToStats')?.addEventListener('click', () => { arcPage = 'stats'; switchArcPage(); });
}
function switchArcPage() {
  $$('.arc-rail-btn').forEach(b => b.classList.toggle('is-on', b.dataset.page === arcPage));
  renderArchivePage();
}

/* ============ 轻社交：赠送礼物 / 发起邀约 ============
   赠送礼物走小卖部货架（renderShop.gifts），只调信赖度；
   邀约：两个选项，选完 +5 信赖。 */
function readSaveSafe(){ try { return JSON.parse(localStorage.getItem('zbnx.save.0') || 'null'); } catch (e) { return null; } }
function writeSaveSafe(save){ try { localStorage.setItem('zbnx.save.0', JSON.stringify(save)); return true; } catch (e) { return false; } }
function bumpTrust(ch, delta) {
  const save = readSaveSafe() || { v:1, state:{} };
  if (!save.state || typeof save.state !== 'object') save.state = {};
  if (!save.state.stats || typeof save.state.stats !== 'object') save.state.stats = {};
  const st = save.state.stats[ch.id] || { trust: 25 };
  st.trust = Math.max(0, Math.min(100, (Number(st.trust) || 0) + delta));
  save.state.stats[ch.id] = st;
  writeSaveSafe(save);
  if (storyState) {
    storyState.stats = storyState.stats || {};
    const mst = storyState.stats[ch.id] || { trust: 25 };
    mst.trust = Math.max(0, Math.min(100, (Number(mst.trust) || 0) + delta));
    storyState.stats[ch.id] = mst;
  }
  return st.trust;
}
function socialGift(ch) {
  const people = ['shen','zhou','chen','xu','zheng'];
  const i = people.indexOf(ch.id);
  if (i >= 0) renderShop.charIdx = i;
  closeLayer('#charArchive');
  openSub('shop');
}
function socialAsk(ch) {
  const opts = [
    { t: '课间一起走一段', d: '不提表的事，只说今天的课。' },
    { t: '放学在校门口等一下', d: '把那张通知的事问清楚。' }
  ];
  sysConfirm(`放学后找 ${ch.name} 说几句话？只是问问今天的事。`, '发起邀约').then(yes => {
    if (!yes) return;
    openChoice(`和 ${ch.name} 说点什么？`, opts, i => {
      const trust = bumpTrust(ch, 5);
      showAffUp({ name: ch.name, sprite: ch.sprite,
        rank: trust >= 85 ? '可信' : trust >= 60 ? '相知' : trust >= 30 ? '熟识' : '初识',
        benefit: opts[i].d });
      renderArchivePage();
    }, { sprite: ch.sprite });
  });
}

/* ============ 游戏流程：行动选择 → 地图 → 对话 → 信件 ============ */

/* —— 行动选择（照 tu_12：轮播卡 + 圆点 + 左右箭头） —— */
const ACTIONS = [
  { ico:'➤', name:'外出',      desc:'去校内各处走走，寻找与那张表有关的线索。', cost:'消耗 1 行动点', to:'map' },
  { ico:'▤', name:'整理材料',  desc:'把今天拿到的通知、表格与记录摊开来看。', cost:'不消耗行动点', to:'materials' },
  { ico:'✎', name:'写调查笔记',desc:'把已经确认的事实写下来，理出头绪。', cost:'不消耗行动点', to:'story' },
  { ico:'☕', name:'休息',      desc:'疲劳较高时，休息可以降低压力。', cost:'恢复行动点', to:'dialogue' }
];
let actIdx = 0;
function renderAct() {
  const carousel = $('#actCarousel'), dots = $('#actDots');
  if (!carousel) return;
  carousel.innerHTML = ACTIONS.map((a, i) => `
    <button class="act-card${i === actIdx ? ' is-on' : ''}" data-i="${i}">
      <span class="ac-ico">${a.ico}</span><span class="ac-name">${a.name}</span>
      <span class="ac-desc">${a.desc}</span><span class="ac-cost">${a.cost}</span>
    </button>`).join('');
  if (dots) dots.innerHTML = ACTIONS.map((_, i) => `<i class="${i === actIdx ? 'is-on' : ''}"></i>`).join('');
  $$('.act-card').forEach(c => c.addEventListener('click', () => {
    actIdx = Number(c.dataset.i); renderAct();
  }));
}
function openAct() { actIdx = 0; renderAct(); show('#actLayer'); }
function confirmAct() {
  const a = ACTIONS[actIdx];
  hide('#actLayer');
  if (a.to === 'map') openSub('map');
  else if (a.to === 'dialogue') { openDialogue(0); }
  else openSub(a.to);
}

/* —— 调查中枢地图（v1 骨架：分区 + 俯视图 + 地点节点）—— */
const ZONES = {
  school:{ label:'学校', count:3, places:[
    { name:'高一（二）班', ico:'▤', x:20, y:21, badge:'核实' },
    { name:'教学楼走廊', ico:'⌕', x:50, y:21, badge:'' },
    { name:'空教室',     ico:'▯', x:80, y:21, badge:'' },
    { name:'保健室',     ico:'✚', x:20, y:50, badge:'' },
    { name:'小卖部',     ico:'▣', x:50, y:50, badge:'记录' },
    { name:'社团活动室', ico:'◈', x:80, y:50, badge:'' },
    { name:'食堂',       ico:'☕', x:20, y:79, badge:'' },
    { name:'校门',       ico:'➤', x:50, y:79, badge:'走访' }
  ]},
  home:{ label:'家里', count:1, places:[
    { name:'卧室', ico:'▤', x:30, y:34, badge:'' },
    { name:'书房', ico:'⌕', x:66, y:58, badge:'记录' }
  ]},
  out:{ label:'外面', count:1, places:[
    { name:'书店', ico:'▣', x:32, y:40, badge:'' },
    { name:'车站', ico:'➤', x:68, y:64, badge:'' }
  ]}
};
let mapZone = 'school';
function renderMapZone() {
  const tabs = $('#mapTabs'), pins = $('#mapPins'), sub = $('#hubSub');
  const z = ZONES[mapZone], p = getProgress();
  if (tabs) tabs.innerHTML = Object.entries(ZONES).map(([k,v]) =>
    `<button class="${k===mapZone?'is-on':''}" data-zone="${k}">${v.label} ${v.count}</button>`).join('');
  if (pins) pins.innerHTML = z.places.map((pl, i) => `
    <button class="map-pin is-live" data-i="${i}" style="left:${pl.x}%;top:${pl.y}%">
      ${pl.badge?`<span class="map-pin-badge">${pl.badge}</span>`:''}
      <span class="map-pin-ico">${pl.ico}</span><span class="map-pin-t">${pl.name}</span>
    </button>`).join('');
  if (sub) sub.textContent = `剩余行动点 ${p.ap}。点一个地点就去那里，每项调查消耗 1 点。`;
  $$('.map-tabs button').forEach(b => b.addEventListener('click', () => { mapZone = b.dataset.zone; renderMapZone(); }));
  $$('.map-pin').forEach(pin => pin.addEventListener('click', () => {
    const i = Number(pin.dataset.i);
    openDialogue(i, z.places[i]?.name);
  }));
}
function openMap() { openSub('map'); }   // 旧 v1 地图层已退役：统一走全屏「外出 · 地点」页

/* —— 序章流程测试台词（中性文本：不写死我方未重写的剧情，也不搬任何外部作品专名）——
   每处地点取一段；place 由地图节点名填入。letter:true 的场景结束才弹信件。 */
const DIALOGUES = [
  { who:'同学', sprite:'shen_yuan.webp', lines:['你来得很早。','走廊那边刚才有点动静。','要不要一起过去看看？'], choice:true },
  { who:'同学', sprite:'zhou_yuqing.webp', lines:['这里的灯刚换过。','比平时亮一些。'] },
  { who:'旁白', sprite:'lin_male.webp', lines:['墙上贴着一张新的通知。','有人在上面添了一行小字。'], letter:true },
  { who:'旁白', sprite:'lin_male.webp', lines:['门半开着。','里面没有人。'] },
  { who:'同学', sprite:'shen_yuan.webp', lines:['那件事，你听说了多少？'] },
  { who:'旁白', sprite:'lin_male.webp', lines:['柜台上摆着一叠表。','最上面那张空白着。'] },
  { who:'旁白', sprite:'lin_male.webp', lines:['活动室的钥匙挂在门边。'] },
  { who:'旁白', sprite:'lin_male.webp', lines:['校门口的风比里面大。'] }
];
let dlgScene = 0, dlgLine = 0, autoPlay = false, autoTimer = null;
const dlgAutoDelay = () => {
  const s = getSettings();
  const ms = ({ slow:90, normal:45, fast:18, instant:8 })[s.textSpeed] ?? 45;
  return Math.round(Math.max(600, ms * 18 + 700) * Math.max(0.4, Math.min(3, Number(s.autoSpeed) || 1)));
};
function openDialogue(i, placeName) {
  dlgScene = Math.min(i, DIALOGUES.length - 1);
  dlgLine = 0;
  hide('#mapLayer');
  const d = DIALOGUES[dlgScene], p = getProgress();
  const set = (s, t) => { const el = $(s); if (el) el.textContent = t; };
  set('#dlgDate', p.dayShort); set('#dlgWeek', p.week);
  set('#dlgPlace', placeName || ZONES[mapZone]?.places?.[i]?.name || '校内');
  set('#dlgChapter', `第${['一','二','三','四','五','六'][Math.min(p.chapters,5)] || '一'}章`);
  set('#dlgAp', `今日行动 ${p.ap} / ${p.apMax}`);
  /* 立绘规则（主人定）：
     · 主角说话 → 本人立绘贴最左、就在对话框那边（照参考图）；名牌用真实称谓
     · 其他角色说话 → 该角色立绘在屏幕正中；主角立绘收起（不显示）
     剧情未写，台词只走现成 DIALOGUES，不写死我方剧情。 */
  const selfSpeaking = d.who === '旁白' || d.who === '我' || d.who === '你';
  const me = getPlayerIdentity();
  const name = selfSpeaking ? (me ? me.name : '我') : d.who;
  const sprite = selfSpeaking
    ? (me?.gender === 'female' ? 'lin_female.webp' : 'lin_male.webp')
    : d.sprite;
  set('#dlgName', name);
  const box = $('#dlgSprites');
  if (box) box.innerHTML = `<img class="dlg-sprite${selfSpeaking ? ' is-self' : ''}" src="../assets/characters/${sprite}" alt="">`;
  set('#dlgText', d.lines[0]);
  show('#dlgLayer');
  if (autoPlay) autoTimer = setTimeout(nextDialogue, dlgAutoDelay());
}
function nextDialogue() {
  clearTimeout(autoTimer);
  const d = DIALOGUES[dlgScene];
  dlgLine++;
  if (dlgLine < d.lines.length) {
    $('#dlgText').textContent = d.lines[dlgLine];
    if (autoPlay) autoTimer = setTimeout(nextDialogue, dlgAutoDelay());
  } else {
    hide('#dlgLayer');
    if (d.choice) openChoice('接下来怎么做？');
    else if (d.letter) openLetter();
    else { hide('#transLayer'); closeFlow(); }
  }
}

/* —— 选项选择（照 k_168/182s：浮层 + 选项卡列 + 圆点导航） —— */
const CHOICES = [
  { t:'先看看周围，别出声', d:'不急着表态，先把看见的记下来。' },
  { t:'上前打一声招呼', d:'直接一点，也许能问到更多。' },
  { t:'找同学问几句', d:'他好像知道一些没说出口的事。' },
  { t:'先回教室整理思路', d:'把已知的事实排一排，再决定。' }
];
let choiceIdx = 0;
function renderChoice() {
  const list = $('#choiceList');
  if (!list) return;
  const listData = CHOICES_OVERRIDE || CHOICES;
  list.innerHTML = listData.map((c, i) => `
    <button class="choice-item${i === choiceIdx ? ' is-on' : ''}" data-i="${i}">
      <span class="ci-num">${i + 1}</span><span>${c.t}</span>
    </button>`).join('');
  const hint = $('#choiceHint'); if (hint) hint.textContent = listData[choiceIdx]?.d || '';
  $$('.choice-item').forEach(el => el.addEventListener('click', () => {
    const idx = Number(el.dataset.i);
    if (choiceIdx === idx && el.dataset.touched === '1') { confirmChoice(); return; }
    choiceIdx = idx; renderChoice();
    const cur = $$('.choice-item')[idx]; if (cur) cur.dataset.touched = '1';
  }));
  $('#choiceHint').textContent = (listData[choiceIdx]?.d ? listData[choiceIdx].d + ' · ' : '') + '再次点击或按 Enter 确认';
}
function openChoice(title, opts, onPick, meta = {}) {
  choiceIdx = 0;
  const t = $('#choiceTitle'); if (t && title) t.textContent = title;
  /* 2026-12-18：不再用内联深色遮罩写死背景 —— 那会盖掉 CSS 里照 ref-答题界面
     重做的「浅青灰底 + 深墨字 + 金标」（曾导致黑底黑字/选项叠字看不清）。
     背景底图仍按场景取，但只作为一层很淡的纹理，配色完全交给 CSS。 */
  const layer = $('#choiceLayer');
  if (layer) {
    const rawBg = meta.bg || (vn && vn._bgSrc) || bgUrlFor('classroom');
    layer.style.backgroundImage = `url('${/^https?:|^\.|^\//.test(rawBg) ? rawBg : bgUrlFor(rawBg)}')`;
    layer.style.backgroundSize = 'cover';
    layer.style.backgroundPosition = 'center';
  }
  if (opts) CHOICES_OVERRIDE = opts; else CHOICES_OVERRIDE = null;
  CHOICES_ONPICK = onPick || null;
  if (vn && !$('#vnLayer')?.hidden) vn.setPaused(true);
  const sp = $('#choiceSprite');
  if (sp) {
    if (meta.sprite) { sp.src = spriteUrlFor(meta.sprite); sp.hidden = false; }
    else sp.src = spriteUrlFor('lin');
  }
  const mat = $('#choiceMaterial');
  if (mat) {
    mat.hidden = !meta.material;
    if (meta.material) {
      const m = getMaterial ? getMaterial(meta.material) : null;
      const mi = $('#choiceMatImg'), mt = $('#choiceMatText');
      if (mi) {
        const pool = ['bg_classroom.webp','bg_corridor.webp','bg_commons.webp','bg_canteen.webp','bg_auditorium.webp','bg_corridor_dusk.webp','bg_classroom_dusk.webp','bg_street_day.webp'];
        let h = 0; for (const ch of String(meta.material)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
        mi.src = `../assets/backgrounds/${pool[h % pool.length]}`;
      }
      if (mt) mt.textContent = m?.title || meta.material;
    }
  }
  renderChoice(); show('#choiceLayer');
}
let CHOICES_OVERRIDE = null, CHOICES_ONPICK = null;
function confirmChoice() {
  const picked = (CHOICES_OVERRIDE || CHOICES)[choiceIdx];
  hide('#choiceLayer');
  const done = () => {
    hide('#transLayer'); closeFlow();
    if (CHOICES_ONPICK) { const cb = CHOICES_ONPICK; CHOICES_OVERRIDE = null; CHOICES_ONPICK = null; cb(choiceIdx); maybeResumeVN(); }
  };
  openTrans('已记下', picked?.t || '', done);
}

/* —— 转场卡（照 k_110/155s：手册/箭头） —— */
let transTimer = null;
function openTrans(text, sub, after) {
  const t = $('#transText'), s = $('#transSub');
  if (t) t.textContent = text;
  if (s) s.textContent = sub || '';
  show('#transLayer');
  clearTimeout(transTimer);
  transTimer = setTimeout(() => { hide('#transLayer'); if (after) after(); }, 1200);
}

/* —— 活动主界面（照 k_80s） —— */
function openEvent() {
  const days = $('#eventDays'); if (days) days.textContent = '9 天';
  hide('#terminal'); hide('#subLayer'); show('#event');
}

/* —— 角色介绍 HUD（照 k_145s） —— */
function openCharIntro() {
  const d = DIALOGUES[0];
  const set = (s, t) => { const el = $(s); if (el) el.textContent = t; };
  set('#ciName', d.who);
  const sp = $('#ciSprite'); if (sp) sp.src = `../assets/characters/${d.sprite}`;
  show('#charIntro');
}

/* —— 信件（照 tu_11：信纸 + 羽毛笔 + 页码 + 结束勾） —— */
function openLetter() {
  const body = $('#letterBody');
  if (body) body.textContent =
    '同学你好：\n\n周六课后服务的申请表已下发，请于周三前交至班主任处。\n\n表格上写着「自愿」。而通知里，没有这两个字。\n\n如果你想知道它到底是怎么定下来的，就从今天开始，把每一张纸都留好。';
  show('#letterLayer');
}
function closeFlow() {
  CHOICES_OVERRIDE = null;
  hide('#actLayer'); hide('#dlgLayer'); hide('#letterLayer'); hide('#mapLayer');
  hide('#choiceLayer'); hide('#transLayer'); hide('#charIntro'); hide('#event');

  maybeResumeVN();
}

/* ---------- 事件绑定 ---------- */
function bind() {
  $('#subClose')?.addEventListener('click', closeSub);
  $('#subBack')?.addEventListener('click', subBack);
  // 获得物品页：确定 / 右上 ✕ / 点空白处 都关闭；回车空格也能确定
  $('#igOk')?.addEventListener('click', hideItemGet);
  $('#igClose')?.addEventListener('click', hideItemGet);
  $('#itemGet')?.addEventListener('click', e => {
    if (e.target.id === 'itemGet' || e.target.classList.contains('ig-scrim') || e.target.classList.contains('ig-bg')) hideItemGet();
  });
  $('#affOk')?.addEventListener('click', hideAffUp);
  $('#affUp')?.addEventListener('click', e => {
    if (e.target.id === 'affUp' || e.target.classList.contains('aff-scrim') || e.target.classList.contains('aff-bg')) hideAffUp();
  });
  // 邮件顶部图标：信息说明 / 全屏开关（真交互）
  $('#mailInfo')?.addEventListener('click', () => sysAlert('邮件为游戏系统通知，兑换码奖励会发送至此处。已读邮件可删除，带星标的通知会保留。', '关于邮件'));
  $('#mailExpand')?.addEventListener('click', () => {
    const layer = $('#subLayer');
    const full = layer.classList.toggle('is-full');
    $('#mailExpand').textContent = full ? '⛶' : '⛶';
    $('#mailExpand').setAttribute('aria-label', full ? '退出全屏' : '全屏显示');
  });
  $$('[data-app]').forEach(b => b.addEventListener('click', () => openSub(b.dataset.app)));
  paintIcons();

  // 档案层：关闭 / 竖导航
  $('#arcClose')?.addEventListener('click', () => closeLayer('#charArchive'));
  $$('.arc-rail-btn').forEach(b => b.addEventListener('click', () => {
    arcPage = b.dataset.page; switchArcPage();
  }));

  // 系统菜单：进入 / 返回（来源由 openLayer 自动记录，关闭回原地）
  $('#btnSystem')?.addEventListener('click', async () => { await fillTerminal(); openLayer('#terminal'); });
  $('.sys-close')?.addEventListener('click', () => {
    closeLayer('#terminal');
    // 剧情里打开过菜单 → 关掉终端后引擎继续（主界面时为 no-op）
    if (!$('#vnLayer').hidden && vn) vn.setPaused(false);
  });
  // 关机键 = 退出游戏：先弹二次确认，确认后才返回启动器
  $('.pf-power')?.addEventListener('click', () => openLayer('#quitLayer'));
  $('#quitCancel')?.addEventListener('click', () => closeLayer('#quitLayer'));
  // 退出游戏 → 回启动器。打包版启动器是 index.html；源码版是 launcher.html。
  // 用 url() 适配：检测哪个是启动器（有 #btnEnter 的页面）。
  $('#quitYes')?.addEventListener('click', () => {
    location.href = (location.pathname.endsWith('game.html') || location.pathname.endsWith('/www/'))
      ? './index.html' : './launcher.html';
  });
  // 头像旁三点 = 设置头像（从游戏现有角色里选，不支持自定义）
  $('.pf-menu')?.addEventListener('click', openAvatarLayer);
  $('#avatarClose')?.addEventListener('click', () => closeLayer('#avatarLayer'));

  // 活动主界面 / 角色介绍 / 选项 入口
  $('#btnEvent')?.addEventListener('click', openEvent);
  $('#evNew')?.addEventListener('click', () => { hide('#event'); openAct(); });
  $('#evContinue')?.addEventListener('click', () => { hide('#event'); show('#game'); });
  $('#evArchive')?.addEventListener('click', () => openSub('chars'));
  $('#eventClose')?.addEventListener('click', () => { hide('#event'); show('#game'); });
  $('#ciBack')?.addEventListener('click', () => { hide('#charIntro'); show('#game'); });
  $('#ciFast')?.addEventListener('click', () => nextDialogue());
  $('#ciSet')?.addEventListener('click', () => openSub('settings'));
  $('#choicePrev')?.addEventListener('click', () => { choiceIdx = (choiceIdx - 1 + (CHOICES_OVERRIDE || CHOICES).length) % (CHOICES_OVERRIDE || CHOICES).length; renderChoice(); });
  $('#choiceNext')?.addEventListener('click', () => { const list = CHOICES_OVERRIDE || CHOICES; choiceIdx = (choiceIdx + 1) % list.length; renderChoice(); });
  $('#transLayer')?.addEventListener('click', () => { hide('#transLayer'); });

  $('#btnGoOut')?.addEventListener('click', () => openSub('map'));
  $('#actPrev')?.addEventListener('click', () => { actIdx = (actIdx - 1 + ACTIONS.length) % ACTIONS.length; renderAct(); });
  $('#actNext')?.addEventListener('click', () => { actIdx = (actIdx + 1) % ACTIONS.length; renderAct(); });
  // 双击选中的卡 = 确认
  $('#actLayer')?.addEventListener('dblclick', confirmAct);
  $('#dlgNext')?.addEventListener('click', nextDialogue);
  $('#dlgLayer')?.addEventListener('click', e => { if (e.target.closest('.dlg-box')) nextDialogue(); });
  $$('[data-flow-close]').forEach(b => b.addEventListener('click', closeFlow));

  // 键盘流程：← → 选卡，Enter 确认，空格/Enter 推进对话
  document.addEventListener('keydown', e => {
    // 获得物品页打开时：回车/空格/Esc = 确定，不再触发下层页面
    if ($('#itemGet') && !$('#itemGet').hidden) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { hideItemGet(); e.preventDefault(); }
      return;
    }
    if ($('#affUp') && !$('#affUp').hidden) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { hideAffUp(); e.preventDefault(); }
      return;
    }
    if ($('#sysDialog') && !$('#sysDialog').hidden) return;
    // 输入框聚焦时：不触发任何全局快捷键（B/P/G/M/空格等）
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    // 1) 最上层覆盖页（设置/存档/菜单/档案/支线/历史）优先响应 Esc 关闭，不能被下层剧情内弹窗拦截
    const topOpenSel = ['#subLayer','#terminal','#charArchive','#sideLayer','#avatarLayer','#quitLayer','#vnLogPanel'].find(s => { const el = $(s); return el && !el.hidden; });
    if (topOpenSel) {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'm') {
        e.preventDefault(); e.stopImmediatePropagation();
        if (topOpenSel === '#vnLogPanel') hide('#vnLogPanel');
        else if (topOpenSel === '#terminal') { $('.sys-close')?.click(); }
        else if (topOpenSel === '#subLayer') closeSub();
        else if (topOpenSel === '#charArchive') closeLayer('#charArchive');
        else if (topOpenSel === '#sideLayer') closeLayer('#sideLayer');
        else closeLayer(topOpenSel);
      }
      return;
    }
    // 2) 通用答题选择层
    if ($('#choiceLayer') && !$('#choiceLayer').hidden) {
      const list = CHOICES_OVERRIDE || CHOICES;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { choiceIdx = (choiceIdx - 1 + list.length) % list.length; renderChoice(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { choiceIdx = (choiceIdx + 1) % list.length; renderChoice(); }
      else if (/^[1-9]$/.test(e.key)) { choiceIdx = Math.min(list.length - 1, Number(e.key) - 1); confirmChoice(); }
      else if (e.key === 'Enter') confirmChoice();
      else if (e.key === 'Escape') closeFlow();
      e.preventDefault(); return;
    }
    // 3) 男女主弹窗（仅在没有上层覆盖页时接管键盘）
    if ($('#heroPick') && !$('#heroPick').hidden) {
      const cards = $$('#heroPick .hero-card');
      const onIdx = Math.max(0, cards.findIndex(c => c.classList.contains('is-on')));
      if (e.key === 'Escape') { $('#vnSetting')?.click(); e.preventDefault(); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { cards[(onIdx + (e.key === 'ArrowRight' ? 1 : -1) + cards.length) % cards.length]?.click(); e.preventDefault(); }
      if (e.key === 'Enter') $('#heroGo')?.click();
      e.preventDefault(); return;
    }
    // 数值页键位角标要真能按：B=个人背包(材料) P=手机 G=外出（只在游戏主界面、无子层时生效）
    if ($('#game') && !$('#game').hidden && $('#vnLayer').hidden
        && $('#subLayer')?.hidden && $('#terminal')?.hidden && $('#actLayer')?.hidden) {
      const k = e.key.toLowerCase();
      if (k === 'b') { $('#game [data-app="materials"]')?.click(); e.preventDefault(); return; }
      if (k === 'p') { $('#game [data-app="phone"]')?.click(); e.preventDefault(); return; }
      if (k === 'g') { $('#btnGoOut')?.click(); e.preventDefault(); return; }
    }
    // 引擎层优先：数字键选项 / 空格Enter推进 / Esc退出
    if (!$('#vnLayer').hidden) {
      if (!$('#vnChoices').hidden && /^[1-9]$/.test(e.key)) { vn?.choose(Number(e.key) - 1); return; }
      const kl = e.key.toLowerCase();
      if (e.key === 'Escape') { $('#vnSetting')?.click(); return; }
      if ((kl === 'm') && !e.repeat) { $('#vnMenu')?.click(); return; }
      if ((kl === 'e' || kl === 'a') && !e.repeat) { $('#vnAuto')?.click(); return; }
      if (kl === 'r' && !e.repeat) { skipStory(); return; }
      if (kl === 'c' && !e.repeat) { $('#vnLog')?.click(); return; }
      if (e.key === 'Tab' && !e.repeat) { e.preventDefault(); toggleVNView(); return; }
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); vn?.tap(); return; }
      return;
    }
    if (!$('#actLayer').hidden) {
      if (e.key === 'ArrowLeft') { actIdx = (actIdx - 1 + ACTIONS.length) % ACTIONS.length; renderAct(); }
      if (e.key === 'ArrowRight') { actIdx = (actIdx + 1) % ACTIONS.length; renderAct(); }
      if (e.key === 'Enter') confirmAct();
    } else if (!$('#dlgLayer').hidden) {
      if (e.key === 'Enter' || e.key === ' ') nextDialogue();
    } else if (!$('#letterLayer').hidden) {
      if (e.key === 'Enter') closeFlow();
    }
  });

  // ===== 引擎（剧情对话）：所有按钮接真功能，零假控件 =====
  injectVNTopIcons();   // 顶栏圆形图标钮 + 键位角标（复用 V1 hudicons 规范）
  bindHeroPick();
  // 剧情对话页：进剧情时把数值 HUD 填一次（测引擎时能看状态，数据来自真存档）
  // 主人 14:19：剧情引擎入口也要走同一套 CG 加载页，再进剧情
  $('#titleTestBattle')?.addEventListener('click', () => openBattle(false));
  /* ===== 开发者测试：独立页面 dev.html → 这里只保留调用入口 =====
     页面在 v2/dev.html，所有按钮跳回本页 ?dev=<key> 并调用现有入口，
     不复制各页渲染逻辑（见 docs/V2界面触发端口文档.md）。 */
  const openBattle = (fromStory = false) => {
    try {
      const u = new URL(location.href);
      u.search = ''; u.hash = '';                       // 去掉 ?stage=intro，否则返回会重播加载页
      if (fromStory) u.searchParams.set('resumeStory', '1');
      else u.searchParams.set('view', 'title');           // 标题页直达，不播启动动画
      sessionStorage.setItem('zbnx.battle.return', u.toString());
    } catch (e) {}
    location.href = 'battle.html';
  };
  const devOpen = async (key) => {
    try {
      if (key === 'battle') { openBattle(false); return; }
      if (!$('#game') || $('#game').hidden) { try { await enterGame(); } catch (e) {} await new Promise(r => setTimeout(r, 60)); }
      if (key === 'hud') { closeAllOverlays(); show('#game'); fillHud(); return; }
      if (key === 'terminal') { $('#btnSystem')?.click(); return; }
      if (key === 'choice') { window.__v2ChoiceTest?.(); return; }
      if (key === 'itemget') { showItemGet({ name: '旧通知单', desc: '一张被折过的通知单。', note: '【剧情道具】：已计入材料。', count: 1, icon: 'pack' }); return; }
      if (key === 'affup') { showAffUp({ name: '沈予安', sprite: 'shen_yuan.webp', rank: '初识', benefit: '之后可以单独找沈予安说上话' }); return; }
      openSub(key);
    } catch (e) { console.warn('dev open failed:', key, e); }
  };
  $('#titleDev')?.addEventListener('click', () => { location.href = 'dev.html'; });
  window.__v2DevOpen = devOpen;   // 调试：控制台/自动化直接 __v2DevOpen('goal') 也能开
  window.__v2OpenBattle = openBattle; // 剧情里要开战斗：__v2OpenBattle(true) → 返回时回剧情
  /* dev.html 跳过来：跳过启动动画，直接把目标界面打开 */
  const devKey = new URLSearchParams(location.search).get('dev');
  if (devKey) {
    hide('#boot2'); hide('#loading'); hide('#startScreen'); show('#titleScreen');
    setTimeout(() => devOpen(devKey), 80);
  }
  $('#vnAuto')?.addEventListener('click', () => vn?.toggleAuto());
  $('#vnView')?.addEventListener('click', toggleVNView);
  $('#vnLog')?.addEventListener('click', openVNLog);
  $('#vnLogClose')?.addEventListener('click', () => hide('#vnLogPanel'));
  $('#vnSetting')?.addEventListener('click', () => { if (vn && !$('#vnLayer').hidden) vn.setPaused(true); openSub('settings'); });
  // 右上角「跳过」= 跳过当前剧情，要先确认再真跳到末尾。
  // 退出游戏是另一回事：由系统菜单/键盘 Esc 走 exitStoryTest（也有确认）。
  $('#vnExit')?.addEventListener('click', skipStory);
  // 剧情「菜单」= 主界面同一套终端面板，不是另造的小菜单。
  // 关终端时 openLayer 自动回到剧情层；引擎在菜单打开期间暂停，关闭后恢复。
  $('#vnMenu')?.addEventListener('click', async () => {
    if (vn) vn.setPaused(true);
    await fillTerminal();
    openLayer('#terminal', '#vnLayer');
  });
  $('#vnBox')?.addEventListener('click', (e) => { if (exitCleanMode(e)) return; vn?.tap(); });
  // 干净模式：点整个剧情层任意处都能退出（不只是对话框）
  $('#vnLayer')?.addEventListener('click', (e) => {
    if (e.target.closest('.vn-tools, .vn-box, .vn-logpanel, .vn-choice, .vn-fast')) return;
    exitCleanMode(e);
  });
  $('#vnNext')?.addEventListener('click', e => { e.stopPropagation(); vn?.tap(); });
  /* 加速：独立按钮 + 原生长按手感（按住加速、松开恢复）。
     主人被复制文字坑过：按钮里不放可选中文字（纯 SVG）+ user-select:none +
     touch-callout:none + pointerdown 阻止默认 + 指针捕获，长按只会加速，不会选中/复制文本。 */
  const fast = $('#vnFast');
  if (fast) {
    let holding = false;
    const stop = () => {
      if (!holding) return;
      holding = false; fast.classList.remove('is-on');
      fast.setAttribute('aria-pressed', 'false');
      vn?.setSkip(false);
    };
    fast.addEventListener('contextmenu', e => e.preventDefault());
    fast.addEventListener('pointerdown', e => {
      e.preventDefault();               // 关键：阻止浏览器把长按当成文本选择
      if (!vn) return;
      holding = true;
      try { fast.setPointerCapture?.(e.pointerId); } catch (_) {}
      vn.setSkip(true);
      fast.classList.add('is-on');
      fast.setAttribute('aria-pressed', 'true');
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => fast.addEventListener(ev, stop));
    // 纯点击（桌面短按）给一次瞬时推进，别让人以为按钮坏了
    fast.addEventListener('click', () => { if (!holding) vn?.tap(); });
  }
  $('#ciFast')?.addEventListener('click', () => nextDialogue());

  // 标题页按钮 → CG 加载页 → 主界面
  // 点「开始/继续游戏」→ 再加载 → 作者信息→警告→logo → 主界面（主人 2026-12-12 定）
  // 标题页「开始游戏」→ 直接进主界面：CG 加载已在上一页「进入游戏」时播过，
  // 不能再播一次（主人：CG 加载 100% 后不能又出一个 CG 加载页）。
  const enterGame = async () => {
    hide('#titleScreen'); hide('#startScreen');
    show('#game'); await fillHud();
    try { v2Audio.play('home'); } catch (e) {}
  };
  // 主人 14:33 权威终版：异环加载 → 独立「进入游戏」页 → 点它走 CG 转圈加载 → 标题页
  // → 标题页点「开始游戏」才进主界面（剩下和之前一样）。
  $('#startEnter')?.addEventListener('click', () =>
    runCgLoading(async () => {
      hide('#startScreen'); show('#titleScreen');
      const tv = $('#titleVer'); try { const v = await loadVersion(); if (tv) tv.textContent = `v${v.content}`; } catch (e) {}
      try { v2Audio.play('title'); } catch (e) {}
    }));
  window.__v2FillTitleInfo = fillTitleInfo;
  fillTitleInfo();
  $('#titleNew')?.addEventListener('click', () => {
    const has = !!(readSaveSlot(0)?.snapshot);
    const go = () => { enterGame(); };
    if (has) sysConfirm('开始新游戏将从序章重新出发，并覆盖当前自动存档。确定开始吗？', '开始新游戏').then(yes => { if (yes) go(); });
    else go();
  });
  $('#titleContinue')?.addEventListener('click', () => { continueGame(0); });
  // 主界面只保留「外出」大主行动（0.7.2.9 权威版式）；剧情接通期间塞进来的「继续剧情」大钮已撤回
  // 标题页「菜单」→ 直接复用游戏内菜单页（存档/剧情/手机/设置/关于/更新日志都在里面）
  $('#titleMenuBtn')?.addEventListener('click', async () => { await fillTerminal(); openLayer('#terminal', '#titleScreen'); });
  $('#sideClose')?.addEventListener('click', () => closeLayer('#sideLayer'));

  // 把真实邮件注入视图
  const saved = getMails();
  saved.forEach(m => { if (!mails.some(x => x.title === m.title)) mails.unshift({ ...m, id: 'r_' + m.date + '_' + m.title }); });

  // 启动时应用真实设置
  const st = getSettings();
  window.__v2Settings = st;
  applySettings(st);
  applyPlayerSprite();   // 初次加载就按主角性别换背景/立绘（存档是女主时不能先显示男主）
  autoPlay = !!st.auto;

  // 全局 UID 角标：当前无玩家账号数据源（那是将来服务器账号的字段），先占位 1。
  // 接入账号系统后，把这里改为读登录态 uid 即可。注意不是角色档案特征码 getProgress().code。
  const uidEl = $('#globalUid'); if (uidEl) uidEl.textContent = '1';

  /* 全局 UID 明暗自适应（主人定）：黑底白字 / 亮底深灰，不加蒙版、不加粗、不溢出。
     UID 是挂在 body 上的常驻角标，不在任何页面里；配色按「当前最上层可见界面」判断：
       · 亮底纸面：浅色主题下的终端（#terminal）与全屏子页面（#subLayer），以及旧版浅色地图层（#mapLayer）
       · 其上若盖了深色浮层（选项 / 对话框 / 档案 / 支线 / 退出 / 角色选择 / 启动与加载链），回白字
       · 深色模式（body.night）所有纸面页本身就是深色 → 一律白字 */
  /* 2026-12-19：参考图里 UID（特征码）是右下角小字、无底色；亮天蓝的全屏子页用深藏青字，
     深色终端/场景/深色浮层用暖白字（body.uid-on-light 由这里维护）。 */
  const UID_LIGHT_LAYERS = ['#subLayer', '#terminal'];
  const UID_ALWAYS_LIGHT = [];
  const UID_DARK_LAYERS = ['#sysDialog', '#quitLayer', '#avatarLayer', '#heroPick', '#boot2', '#cgLoad',
    '#charArchive', '#sideLayer', '#choiceLayer', '#letterLayer', '#charIntro'];
  const syncUidTone = () => {
    const vis = sel => { const el = document.querySelector(sel); return !!el && !el.hidden; };
    const night = document.body.classList.contains('night');
    let light = UID_ALWAYS_LIGHT.some(vis) || (!night && UID_LIGHT_LAYERS.some(vis));
    if (light && UID_DARK_LAYERS.some(vis)) light = false;
    document.body.classList.toggle('uid-on-light', light);
  };
  window.__syncUidTone = syncUidTone;
  syncUidTone();
  // 任何图层显隐都会改 hidden 属性 → 观察 body 直接子节点 + body 自身的 class（主题切换）
  try {
    [...document.body.children].forEach(el => {
      if (el.classList && el.classList.contains('global-code')) return;
      new MutationObserver(syncUidTone).observe(el, { attributes: true, attributeFilter: ['hidden', 'class'] });
    });
    new MutationObserver(syncUidTone).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(syncUidTone).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  } catch (e) {}

  /* 启动链（主人 2026-12-12 14:33 权威终版）：
     黑屏转圈 → 作者→警告→logo → 异环加载四步（检查更新/资源完整/编译着色器/解包）
       → 独立「进入游戏」页面 → 点它走 CG 转圈加载 → 标题页（开始/继续/验证引擎）
       → 点开始游戏 → 主界面（剩下和之前一样）。 */
  /* 加载页四步序贯进度条（主人定的流程）：
     1 检查更新 → 2 检查资源完整性 → 3 编译着色器 → 4 解包。
     同一条进度条，依次 0→100%，满 100% 停一小会儿再换下一步。 */
  const runLoadSteps = async () => {
    // 版本号用真实版本填（此前没填 → 加载页一直显示 HTML 写死的 0.7.1）
    try {
      const v = await loadVersion();
      const se = document.querySelector('#loadShell'), ce = document.querySelector('#loadContent');
      if (se) se.textContent = v?.shell || v?.content || '';
      if (ce) ce.textContent = v?.content || '';
    } catch (e) {}
    const nameEl = document.querySelector('#lsName');
    const barEl = document.querySelector('#lsBar');
    const pctEl = document.querySelector('#lsPct');
    const msgEl = document.querySelector('#loadMsg');
    const pctEl2 = document.querySelector('#loadPct');
    const steps = [['检查更新', 1100], ['检查资源完整性', 1100], ['编译着色器', 1100], ['解包', 900]];
    // 进度条铺满整行；百分比只在右下角 #loadPct 显示一处
    const setP = (v) => { if (barEl) barEl.style.width = v + '%'; if (pctEl2) pctEl2.textContent = v + '%'; };
    for (let i = 0; i < steps.length; i++) {
      const [name, dur] = steps[i];
      if (nameEl) nameEl.textContent = name;      // 步骤名只显示在这里（左下进度条上方）
      if (msgEl) msgEl.textContent = '请稍候';     // 右下只写状态，不再重复步骤名
      setP(0);
      await new Promise(res => {
        const t0 = performance.now();
        const tick = () => {
          const t = Math.min(1, (performance.now() - t0) / dur);
          setP(Math.round(t * 100));
          if (t < 1) requestAnimationFrame(tick); else res();
        };
        requestAnimationFrame(tick);
      });
      if (pctEl2) pctEl2.textContent = '100%';
      await new Promise(r => setTimeout(r, 240));   // 满 100% 停一下再换下一步
    }
  };
  const showTitle = async () => {
    const ver = await loadVersion(); setVersionNotes(ver);
    const tv = $('#titleVer'); if (tv) tv.textContent = `v${ver.content}`;
    const note = $('#titleSaveNote');
    if (note && getProgress().hasSave) note.textContent = `检测到存档：${getProgress().dayLabel}`;
    hide('#loading'); hide('#boot2'); hide('#titleScreen'); show('#startScreen');
    // 主人：音乐要加进去（音效不要）。这一页播 title.mp3，走真实 AudioManager（受 bgmOn/bgmVolume 控制）。
    try { v2Audio.play('title'); } catch (e) {}
  };
  // 先跑异环加载页，再进标题界面（不再一进游戏就播作者信息）
  window.__v2ShowTitle = showTitle;   // 退出剧情时可回标题
  window.__v2FillHud = fillHud;       // 数值页刷新入口（调试/热更/截图验证用）
  window.__v2StartStory = startStoryTest;
  window.__v2OpenSub = openSub;
  window.__v2GoTitle = goTitle;
  window.__v2Continue = continueGame;  // 剧情测试入口（存档/流程回归验证用）
  window.__v2VN = () => vn;                // 引擎实例（回归验证用）
  /* 月度总结 / 小卖部：剧情可调用的调试入口（不挂常驻 UI，手机是独立系统不塞这些） */
  window.__v2Monthly = () => openSub('monthly');
  /* 小卖部从地图地点节点进入（见 bindMap）；调试可直接 openSub('shop') */
  window.__v2Shop = () => openSub('shop');
  /* 展示物回归验证：同步注入一段「展示 + 说话人特写」的临时剧本，不改正式剧本。
     用 __ZB_PROLOGUE__ 走 inline 分支，避免 fetch 异步回写把测试节点冲掉。 */
  window.__v2ChoiceTest = () => openChoice('这张表上的「自愿」，是谁填的？', [
    { t:'先看通知原文里有没有「自愿」', d:'把两份纸摊开对照一遍。' },
    { t:'问同桌他填的时候在想什么', d:'直接一点，也许能问到更多。' },
    { t:'先记下来，放学再查', d:'不急着表态，把能看到的先留下。' }
  ], null, { sprite:'shen_yuan.webp', material:'M203' });
  window.__v2ShowcaseTest = () => {
    const prev = window.__ZB_PROLOGUE__;
    window.__ZB_PROLOGUE__ = { id:'showcase-test', nodes:[
      { t:'bg', src:'bg_classroom_dusk.webp', label:'教室' },
      { t:'cg', material:'M203', title:'关于周六课后服务安排的通知' },
      { t:'say', who:'沈予安', name:'沈予安', whoId:'shen', sprite:'shen', text:'这张通知……我好像在哪见过。' }
    ]};
    startStoryTest();
    window.__ZB_PROLOGUE__ = prev;
  };
  const params = new URLSearchParams(location.search);
  const directTitle = async () => {
    hide('#loading'); hide('#boot2'); hide('#startScreen'); hide('#game'); hide('#vnLayer');
    closeAllOverlays();
    fillTitleInfo();
    const ver = await loadVersion(); setVersionNotes(ver);
    const tv = $('#titleVer'); if (tv) tv.textContent = `v${ver.content || ver.shell || '0.7.3.0'}`;
    show('#titleScreen');
    try { v2Audio.play('title'); } catch (e) {}
    window.__syncUidTone?.();
  };
  const stage = params.get('stage');
  (async () => {
    hide('#boot2');
    /* 战斗页返回标题：跳过启动动画，直接显示标题页并播标题曲 */
    if (params.get('view') === 'title') { await directTitle(); return; }
    /* 从战斗页「返回上一步」回到剧情：直接恢复剧情存档点，不再重播启动动画 */
    if (params.get('resumeStory') === '1') {
      try { await continueGame(0); } catch (e) { await directTitle(); }
      return;
    }
    /* dev.html 跳过来时由 bind() 直接打开目标界面，这里不播启动动画、也不覆盖已打开的界面 */
    if (params.has('dev')) return;
    if (stage === 'intro') {
      /* 启动器点「进入游戏」过来的第一段（0.7.2.8 权威启动链）：
         黑屏纯转圈 → 作者署名 → 警告 → logo → 异环加载四步 → 独立「进入游戏」页
         → 点它走 CG 加载 → 标题页 → 点开始游戏 → 主界面。 */
      show('#loading');
      document.body.classList.add('intro-black');
      await new Promise(r => setTimeout(r, 3000 + Math.floor(Math.random() * 7001)));
      document.body.classList.remove('intro-black');
      hide('#loading');
      show('#boot2');
      await new Promise(res => runBoot({ root: $('#boot2'), onDone: res }));
      show('#loading');
      try { await runLoadSteps(); } catch (e) { console.error('loadSteps', e); }
      await showTitle();
    } else {
      // 直接打开游戏本体（无 stage）：作者 → 警告 → logo → 异环加载页 → 开始界面
      show('#boot2');
      await new Promise(res => runBoot({ root: $('#boot2'), onDone: res }));
      show('#loading');
      try { await runLoadSteps(); } catch (e) { console.error('loadSteps', e); }
      await showTitle();
    }
  })();
}
bind();