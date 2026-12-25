/* =========================================================
   v2 子界面内容生成器
   骨架照 ref_03..13，内容换成我方游戏数据（先占位，剧情文本不动）
   ========================================================= */
import { getProgress, getSelfStats, getGoalTimeline, getNoticeRead, getSettings } from './data.js';
/* 公告源与启动器共用同一份（notice-source.js）：NOTICES + CHANGELOG + V1 md 渲染器。
   之前两边各写一份 allNotices，改一边漏一边；现在只有这一处数据源。 */
import { allNotices, md } from './notice-source.js';
import { getMaterial } from '../../scripts/data/materials.js';
import { CHAPTERS, CHAPTER_ORDER, chapterTitle, CHAR_MAP } from './story.js';

export function assetP(rel = '') {
  const pre = (typeof window !== 'undefined' && window.__ZB_ASSET_PREFIX) || '../';
  return pre + rel;
}
const escHtmlSafe = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const APP_TITLES = {
  calendar:'学期日历', map:'外出 · 地点', chars:'人物档案', materials:'材料',
  chat:'问薄荷', mail:'邮件', redeem:'兑换码', save:'存档', story:'剧情回顾',
  achieve:'成就', notice:'公告', settings:'设置', goal:'课题清单', schedule:'日程安排', monthly:'月度总结', shop:'小卖部',
  info:'说明', update:'更新日志', phone:'手机 · MintOS', phonechat:'薄聊（手机内）', hub:'外出调查'
};

/* 公告源全部接 V1：NOTICES（作者通知）+ CHANGELOG（全部版本更新日志）。
   app.js 仍会注入 version.json 的完整对象，仅用于标题页版本号，不参与公告内容。 */
let _version = null;
export function setVersionNotes(ver) { if (ver && typeof ver === 'object') _version = ver; }
/* 邮件数据：全部是游戏系统功能通知，与剧情无关，绝不塞剧情文本/场景台词。
   兑换码成功后 pushMail 一封带 reward 的系统信，领取走真实存档进账。 */
export const mails = [
  { id:'m0', from:'系统', title:'重要：重置引擎版 · 存档不兼容', date:'2026/12/12', star:true, read:false,
    body:'各位用户：\n\n本次更新为「重置引擎版」——剧情引擎与界面框架已重构。\n\n请务必注意：本版本与此前版本的存档不兼容，旧存档无法在新版中读取，也无法回迁。安装后请从头开始游戏。\n\n旧版与新版使用不同包名，可以并存安装；若想保留旧进度，请不要卸载旧版。\n\n完整说明请查看公告中的「重要：重置引擎版说明」。', reward:null },
  { id:'m1', from:'系统', title:'邮件功能说明', date:'2026/12/11', star:true, read:true,
    body:'本邮箱用于接收游戏系统通知与兑换码奖励。\n在「兑换码」界面输入有效码后，奖励会以系统信发送至此，可在邮件中领取。\n带星标的通知会一直保留。', reward:null },
  { id:'m2', from:'系统', title:'v0.7.2.5 内测更新说明', date:'2026/12/12', star:false, read:false,
    body:'当前为测试版本，不代表游戏最终品质。\n本次更新：启动器与加载流程补齐；界面统一深色；剧情回顾改为全屏；修复数值页文字溢出与剧情空白页问题。\n完整内容请查看菜单中的「更新日志」。', reward:null },
  { id:'m3', from:'系统', title:'欢迎游玩', date:'2026/12/12', star:true, read:true,
    body:'欢迎来到《不属于我的周末》。\n这是一段关于校园日常与调查的剧情。所有学校、人物与事件均为虚构。\n游戏不会自动保存，重要进度请前往「存档」手动保存。', reward:null }
];

export function renderMail(){
  const list = mails.map(m=>`
    <div class="mail-row${m.id===renderMail.sel?' is-on':''}${m.read?' is-read':''}" data-mail="${m.id}">
      <span class="mail-ico" data-icon="mail"></span>
      <div class="mail-meta"><b>${m.title}</b><small>${m.from} · ${m.date.slice(5)}</small></div>
      ${m.star?'<span class="mail-star">★</span>':''}
    </div>`).join('');
  const cur = mails.find(m=>m.id===renderMail.sel) || mails[0];
  const hasReward = !!(cur && cur.reward && !cur.claimed);
  const detail = cur ? `
    <div class="mail-detail">
      <h3 class="mail-title">${cur.title}</h3>
      <div class="mail-from"><span class="mail-from-tag" data-icon="mail"></span><span>${cur.from}</span></div>
      <div class="mail-time"><span>${cur.date}　${cur.time||'09:00'}</span><span class="mail-expire">${cur.expire||'30 天后自动删除'}</span></div>
      <div class="mail-body">${(cur.body||'').split('\n').map(s=>`<span>${s||'&nbsp;'}</span>`).join('')}</div>
      ${cur.reward?`      <div class="mail-reward-box${cur.claimed?' is-claimed':''}">
        <span class="mail-reward-ico" data-icon="pack"></span>
        <span class="mail-reward-txt">${cur.reward}</span>
        <span class="mail-reward-state">${cur.claimed?'已领取':'可领取'}</span>
      </div>`:''}
    </div>` : '<p>选择一封邮件查看</p>';
  return `<div class="mail-wrap">
    <div class="mail-list">
      <div class="mail-filter"><span data-icon="mail"></span><span>全部邮件　${mails.length}/200</span><span class="mail-filter-arrow">▾</span></div>
      <div class="mail-rows">${list}</div>
    </div>
    ${detail}
  </div>
  <div class="mail-ft">
    <button class="sub-pill" id="mailClaimAll">全部领取</button>
    <button class="sub-pill" id="mailDelRead">删除已读</button>
    <button class="sub-pill primary" id="mailClaim"${hasReward?'':' disabled'}>领取</button>
  </div>`;
}
renderMail.sel = 'm1';

export function renderRedeem(){
  return `<div class="redeem-box">
    <p class="redeem-lead">输入你获得的兑换码，奖励会以邮件的形式寄到你的邮箱。</p>
    <input class="redeem-input" id="redeemInput" placeholder="请输入兑换码" autocomplete="off" spellcheck="false">
    <div class="redeem-btns"><button class="cancel" id="redeemCancel" type="button">返回</button><button class="ok" id="redeemOk" type="button">确认兑换</button></div>
    <p class="redeem-tip">兑换成功后，奖励将发送至邮件，请前往邮件领取。</p>
  </div>`;
}

export function renderCalendar(){
  const days = ['一','二','三','四','五','六','日'];
  const p = getProgress();
  const m = /(\d+)月/.exec(p.dayLabel || '');
  const month = m ? Number(m[1]) : 9;
  const dim = new Date(2026, month, 0).getDate();
  const curDay = Number(/(\d+)日/.exec(p.dayLabel || '')?.[1] || 0);
  // 有存档才点亮「已到当天」；无存档不点亮，不造进度
  const goalLine = getGoalTimeline().find(g => g.progress > 0) || getGoalTimeline()[0];
  return `<h3>${p.hasSave ? '第一学期 · ' + month + '月' : '第一学期'}</h3>
    <div class="week-grid">${days.map(d=>`<span>${d}</span>`).join('')}</div>
    <div class="cal-days">${Array.from({length:dim},(_,i)=>{
      const d=i+1, reached=p.hasSave && d<=curDay;
      return `<div class="cal-cell${reached?' is-on':''}">${d}${d===curDay&&p.hasSave?'<i></i>':''}</div>`;
    }).join('')}</div>
    <div class="sub-card" style="margin-top:4%"><b>当前目标</b>
      <p>${p.goalTitle || (p.hasSave ? '暂无阶段目标' : '尚无存档 · 开始游戏后显示真实进度')}</p>
      <div class="sub-row"><span class="sub-pill">进度 ${p.hasSave?p.goalProgress:0}%</span>${goalLine&&p.hasSave?'<span class="sub-pill">'+ (goalLine.note||'进行中') +'</span>':''}</div>
    </div>`;
}

/* 真实地点：深遍历 V1 ch1.js 的 bg 节点（id + place），地点与贴图一一对应。
   贴图走 scripts/config/assets.js 的 BACKGROUNDS 注册表（单一数据源），
   不再手写第二份图片路径；剧情脚本一改地图自动跟着变。
   时间变体（「· 16:50」这类同场景不同时刻）合并到同一地点，避免一屏重复。 */
import ch1Map from '../../scripts/data/ch1.js';
import { BACKGROUNDS, assetUrl } from '../../scripts/config/assets.js';
const _MAIN_PLACES = [
  { key:'gate', name:'薄荷中学 · 校门', bgId:'gate', match:'校门', desc:'铁门、传达室和公告栏都在这儿，进出学校第一眼看到的地方。' },
  { key:'classroom', name:'高一（2）班教室', bgId:'classroom', match:'高一（2）班', desc:'我的座位在靠窗第三排。早自习、课间和回执表都发生在这里。' },
  { key:'corridor', name:'教学楼 · 三楼走廊', bgId:'corridor', match:'走廊', desc:'课间十分钟最热闹的地方，同学小声说话，风从楼梯口灌进来。' },
  { key:'board', name:'教学楼 · 一楼公告栏', bgId:'hallwayEnd', match:'公告栏', desc:'一楼大厅尽头的公告栏，教务处通知贴在最外面一层，纸角被风翻得卷起来。' },
  { key:'office', name:'教师办公室', bgId:'office' in BACKGROUNDS ? 'office' : 'classroomDusk', match:'办公室', desc:'班主任和年级主任办公的地方，被单独叫去谈话时最安静。' },
  { key:'shop', name:'小卖部', bgId:'shop', match:'小卖部', desc:'课间最热闹的小柜台，卖些小东西。', enter:{ app:'shop', label:'进去看看' } },
  { key:'infirmary', name:'保健室', bgId:'infirmary', match:'保健室', desc:'药味和安静的白床单，压力大的时候来这里坐一会儿。' },
  { key:'auditorium', name:'学校礼堂', bgId:'auditorium', match:'礼堂', desc:'开学典礼和全年级大会都在这里开。' },
  { key:'room', name:'家 · 我的房间', bgId:'bedroom', match:'我的房间', desc:'书桌、台灯和抽屉，回到家唯一能自己待着的角落。' },
  { key:'living', name:'家 · 客厅', bgId:'homeLiving', match:'客厅', desc:'晚饭后的客厅，爸妈谈事和签字都在这里。' },
  { key:'street', name:'放学路上 · 街道', bgId:'streetDay', match:'街道', desc:'梧桐树影和人行道，出校门不用排队的那一段路。' },
  { key:'commons', name:'校园公共活动区', bgId:'commons', match:'活动区', desc:'社团和活动集合的地方，平时人不多。' }
];
const _placeBg = (it) => assetUrl('background', it.bgId) || assetP('assets/backgrounds/' + it.bgId + '.webp');
export function getPlaces() { return _MAIN_PLACES.map(p => ({ ...p, bg: _placeBg(p) })); }

export function renderMap(){
  const p = getProgress();
  const list = _MAIN_PLACES.map(x => ({ ...x, bg: _placeBg(x) }));
  const save = readSaveRaw();
  const placeNow = save?.state?.place || '';
  const curIdx = (() => {
    const found = list.findIndex(it => placeNow && (placeNow.includes(it.match) || it.name === placeNow));
    return found >= 0 ? found : 0;
  })();
  const sel = (renderMap.sel != null && renderMap.sel >= 0 && renderMap.sel < list.length) ? renderMap.sel : curIdx;
  const selItem = list[sel];
  const hasCur = !!placeNow && curIdx === sel;
  const cards = list.map((it, i) => `
    <button class="mp-card${i === sel ? ' is-on' : ''}${i === curIdx && placeNow ? ' is-here' : ''}" data-mpick="${i}" type="button">
      <span class="mp-thumb"><img src="${escHtmlSafe(it.bg)}" alt="" loading="lazy">${i === curIdx && placeNow ? '<em>当前</em>' : ''}</span>
      <b>${escHtmlSafe(it.name)}</b>
    </button>`).join('');
  const enterBtn = selItem.enter
    ? `<button class="mp-go primary" id="placeEnter" data-mp-go="${selItem.enter.app}" type="button">${selItem.enter.label}</button>`
    : `<button class="mp-go" id="placeTravel" data-mp-travel="${sel}" type="button" ${p.hasSave && hasCur ? 'disabled' : ''}>${hasCur ? '你就在这里' : (p.hasSave ? '前往这里（行动点 1）' : '先开始游戏后可移动')}</button>`;
  return `<div class="mp-wrap">
    <div class="mp-left">
      <div class="mp-bar"><span>校园导览 · 共 ${list.length} 处地点</span><span>今日行动 <b>${p.ap} / ${p.apMax}</b></span></div>
      <div class="mp-grid">${cards}</div>
    </div>
    <aside class="mp-side">
      <img class="mp-side-img" id="placeInfoImg" src="${escHtmlSafe(selItem.bg)}" alt="">
      <div class="mp-side-body">
        <span class="mp-k" id="placeInfoK">${hasCur ? '当前所在' : (placeNow ? '地点详情' : '地点预览')}</span>
        <b class="mp-name" id="placeInfoName">${escHtmlSafe(selItem.name)}</b>
        <p class="mp-desc">${escHtmlSafe(selItem.desc)}</p>
        <div class="mp-actions">${enterBtn}</div>
      </div>
    </aside>
  </div>`;
}
renderMap.sel = null;

const PEOPLE = [
  ['沈予安','shen_yuan.webp','同班同学 · 好友','还算谈得来'],
  ['周予晴','zhou_yuqing.webp','同班同学','客气，但留着距离'],
  ['陈老师','teacher_chen.webp','班主任','看不出来'],
  ['林知序','lin_female.webp','（主角）','—'],
  ['何宇','he_yu.webp','同学','几乎不开口']
];
export function renderChars(){
  // 主角立绘跟着设置走：选男主用男主、选女主用女主，不混用
  const female = getSettings()?.protagonist === 'female';
  const people = PEOPLE.map((p, i) => i === 3 ? [p[0], female ? 'lin_female.webp' : 'lin_male.webp', p[2], p[3]] : p);
  return `<div class="chars-wrap"><div class="chars-list">${people.map((p,i)=>`
    <div class="char-row${i===0?' is-on':''}" data-char="${i}"><img src="../assets/characters/${p[1]}"><div><b>${p[0]}</b><small>${p[2]}</small></div></div>`).join('')}</div>
    <div class="char-detail"><img class="char-big" src="../assets/characters/${people[0][1]}"><h3>${people[0][0]}</h3>
    <p>${people[0][2]}</p><div class="sub-card"><b>信赖</b><p>${people[0][3]}</p></div></div></div>`;
}

/* 聊天（问薄荷）：消息是真实本地记录，不是写死的剧情台词。发送写入 zbnx.chat，可持久化。 */
const CHAT_KEY='zbnx.chat';
function readChat(){ try { return JSON.parse(localStorage.getItem(CHAT_KEY)||'[]'); } catch(e){ return []; } }
export function renderChat(){
  const log = readChat();
  return `<div class="chat-wrap"><div class="chat-log" id="chatLog">
    ${log.length ? log.map(m=>`<div class="bubble ${(m.me || m.role==='user')?'me':'them'}">${escapeHtml(m.text ?? m.content ?? '')}</div>`).join('')
      : '<div class="bubble them">暂无对话 · 发送消息开始</div>'}
    </div>
    <div class="chat-compose"><input class="redeem-input" id="chatInput" placeholder="问薄荷…" autocomplete="off"><button class="sub-pill primary" id="chatSend">发送</button></div></div>`;
}
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* 存档：槽位接真实 zbnx.save.*，自动存档读 zbnx.save.0；无档明确空态，按钮真绑定在 app.js。 */
export function renderSave(){
  const fmt = s => {
    if (!s) return '空槽位 · 暂无记录';
    const d = s.ts ? new Date(s.ts) : null;
    const tm = d ? `${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}` : '';
    const shortCh = s.story ? (['序章','第一章','第二章','第三章','第四章','第五章','第六章'][CHAPTER_ORDER.indexOf(s.story)] || s.chapterTitle || '') : (s.chapterTitle || '');
    const day = s.dayLabel || '';
    const label = day && !shortCh.includes(day) ? `${shortCh} · ${day}` : (shortCh || day || '九月一日');
    return label;
  };
  const sub = s => s?.preview ? String(s.preview).slice(0, 34) : (s ? '继续你的调查' : '在这里存一份当前进度，随时回来接着读');
  const auto = readSaveRaw();
  const card = (slot, title, sv, isAuto) => `
    <div class="sub-card save-card${isAuto ? ' is-auto' : ''}">
      <div class="sc-top"><b>${title}</b>${isAuto ? '<em>自动</em>' : ''}</div>
      <p class="sc-line">${sv ? escHtmlSafe(fmt(sv)) : '空槽位 · 暂无记录'}</p>
      <small class="sc-sub">${escHtmlSafe(sub(sv))}</small>
      <div class="sc-acts">
        ${!isAuto ? `<button class="sub-pill ghost" data-save-act="save" data-slot="${slot}" type="button">${sv ? '覆盖' : '保存'}</button>` : ''}
        <button class="sub-pill primary" data-save-act="load" data-slot="${slot}" type="button" ${sv ? '' : 'disabled'}>读取</button>
      </div>
    </div>`;
  const cards = [card(0, '自动存档', auto, true)];
  for (let i = 1; i <= 4; i++) {
    let sv = null; try { sv = JSON.parse(localStorage.getItem('zbnx.save.' + i) || 'null'); } catch (e) {}
    cards.push(card(i, '存档槽 ' + i, sv, false));
  }
  return `<div class="save-grid">${cards.join('')}</div>`;
}

/* ============ 剧情回顾（参照档案页版式：左章节目录 + 右记录列表）============
   左侧章节完成度来自真实 zbnx.progress.chapters；右侧优先读引擎本次 history，
   没有记录时就显示本章的流程节点（未解锁的明确标「未记录」），不编造台词。 */
/* 剧情回顾：真实章节 ch0~ch6 + 存档/引擎真实对话记录，不编造台词 */
const STORY_BOOKS = CHAPTER_ORDER.map(id => {
  const c = CHAPTERS[id];
  return { id, name: id === 'ch0' ? '序章' : (c.title || id), sub: c.name || c.dayLabel || '', desc: c.summary?.subtitle || chapterTitle(id), quote: c.summary?.quote || '' };
});
export function renderStory(){
  if (!STORY_BOOKS.length) {
    return `<div class="st-wrap">
      <div class="st-side">
        <input class="st-search-input set-input" id="storySearch" type="search" placeholder="搜索本章台词" value="" aria-label="搜索本章台词">
        <div class="st-books"></div>
      </div>
      <div class="st-main-pane">
        <div class="st-head"><b>剧情回顾</b></div>
        <div class="st-rows"><div class="sub-card st-summary"><b>暂无记录</b><small>推进剧情时，说过的话会自动记在这里，可搜索。</small></div></div>
      </div>
    </div>`;
  }
  const save = readSaveRaw();
  const done = save?.state?.chaptersDone || [];
  const curChId = window.__v2VN?.chapter?.id || save?.story || 'ch0';
  const curIdx = Math.max(0, CHAPTER_ORDER.indexOf(curChId));
  const sel = Math.min(STORY_BOOKS.length - 1, Math.max(0, renderStory.sel || 0));
  const book = STORY_BOOKS[sel];
  const query = String(renderStory.q || '').trim();
  const engine = window.__v2VN ? window.__v2VN() : null;
  const hist = engine?.history || [];
  const stateLog = save?.state?.log || [];
  // 当前章优先用引擎实时历史；回顾已玩过但未在引擎里的章，用摘要与选项记录呈现
  const isCurrentBook = book.id === curChId;
  const src = isCurrentBook ? (hist.length ? hist : stateLog) : [];
  const lines = src.filter(h => h && h.text).filter(h => !query || h.text.includes(query) || (h.who || '').includes(query));
  let rows = '';
  if (lines.length) {
    const tail = lines.slice(-40);
    rows = tail.map(h => `<div class="st-row sub-card">
      <div class="st-main"><b>${escHtmlSafe(h.who || '旁白')}</b><small>${escHtmlSafe(h.text)}</small></div>
    </div>`).join('');
  } else {
    const known = isCurrentBook || (sel <= curIdx);
    const infoLines = [book.desc, book.quote ? '「' + book.quote.replace(/^「|」$/g, '') + '」' : ''].filter(Boolean);
    rows = `<div class="sub-card st-summary"><b>${escHtmlSafe(known ? book.name + ' · ' + book.sub : book.name + '（未解锁）')}</b>
      ${infoLines.map(t => `<p>${escHtmlSafe(t)}</p>`).join('')}
      <small>${query ? '本章已记录对话里没有匹配这句的内容。' : (known ? '推进剧情时，说过的话会自动记在这里，可搜索。' : '本章尚未解锁。')}</small></div>`;
  }
  const list = STORY_BOOKS.map((b, i) => {
    const unlocked = i <= curIdx;
    const pct = done.includes(b.id) || i < curIdx ? 100 : (i === curIdx ? 35 : 0);
    return `<button class="st-book${i === sel ? ' is-on' : ''}" type="button" data-story-book="${i}">
      <span class="st-book-meta"><b>${escHtmlSafe(b.name)} · ${escHtmlSafe(b.sub)}</b><small>${unlocked ? (pct === 100 ? '已读完' : '进行中') : '未解锁'}</small></span>
    </button>`;
  }).join('');
  return `<div class="st-wrap">
    <div class="st-side">
      <input class="st-search-input set-input" id="storySearch" type="search" placeholder="搜索本章台词" value="${escHtmlSafe(query)}" aria-label="搜索本章台词">
      <div class="st-books">${list}</div>
    </div>
    <div class="st-main-pane">
      <div class="st-head"><b>${escHtmlSafe(book.name)} · ${escHtmlSafe(book.sub)}</b><small>${lines.length ? '最近 ' + Math.min(lines.length, 40) + ' 条记录' : ''}</small></div>
      <div class="st-rows">${rows}</div>
    </div>
  </div>`;
}
renderStory.sel = 0;
renderStory.q = '';

/* ============ 成就（参照成就页版式：左分组目录 + 右成就条目）============
   进度全部来自真实存档：章节进度 / 材料数量 / 阶段目标 / 角色信赖 / 结算次数。 */
function _achData(){
  const p = getProgress(), save = readSaveRaw();
  const mats = Array.isArray(save?.state?.materials) ? save.state.materials : [];
  const statsObj = save?.state?.stats || {};
  const maxTrust = Math.max(0, ...Object.values(statsObj).map(s => Number(s?.trust) || 0));
  const battles = Number(save?.state?.battlesWon || 0);
  const g = [
    { name:'学期主线', logo:'旗', rows:[
      { t:'开学第一天', d:'完成序章', cur: p.chapters > 0 ? 1 : 0, max:1, rw:5 },
      { t:'期中之前', d:'完成 3 段主线', cur: Math.min(3, p.chapters), max:3, rw:10 },
      { t:'学期末', d:'完成全部主线章节', cur: p.chapters, max: STORY_BOOKS.length, rw:20 }
    ]},
    { name:'材料收集', logo:'卷', rows:[
      { t:'手里的纸', d:'收集剧情材料', cur: mats.length, max:4, rw:5 },
      { t:'关键材料', d:'集齐关键材料', cur: Math.min(mats.length, 5), max:5, rw:10 },
      { t:'不落一张', d:'把通知、回执、截图都留下来', cur: mats.length, max:8, rw:10 }
    ]},
    { name:'阶段目标', logo:'标', rows:[
      { t:'调查推进', d:'把当前阶段目标推进到 100%', cur: Math.round(p.goalProgress / 10), max:10, rw:10 },
      { t:'把事弄清', d:'阶段目标达成', cur: p.goalProgress >= 100 ? 1 : 0, max:1, rw:20 }
    ]},
    { name:'人物信赖', logo:'心', rows:[
      { t:'说得上话', d:'任一角色信赖达到 30', cur: Math.min(30, maxTrust), max:30, rw:5 },
      { t:'愿意听你讲', d:'任一角色信赖达到 60', cur: Math.min(60, maxTrust), max:60, rw:10 },
      { t:'完全信任', d:'任一角色信赖达到 85', cur: Math.min(85, maxTrust), max:85, rw:20 }
    ]},
    { name:'对质记录', logo:'辩', rows:[
      { t:'第一次说服', d:'赢下一场对质', cur: Math.min(1, battles), max:1, rw:5 },
      { t:'两场都赢', d:'连续说服两位老师', cur: Math.min(2, battles), max:2, rw:15 }
    ]}
  ];
  return g.map(gr => {
    const sum = gr.rows.reduce((a, r) => a + Math.min(r.cur, r.max), 0);
    const tot = gr.rows.reduce((a, r) => a + r.max, 0);
    return { ...gr, pct: Math.round(sum / tot * 100) };
  });
}
export function renderAchieve(){
  const groups = _achData();
  const sel = Math.min(renderAchieve.grp || 0, groups.length - 1);
  const cur = groups[sel];
  const q = (renderAchieve.q || '').trim();
  const side = groups.map((g, i) => `<button class="ach-group${i === sel ? ' is-on' : ''}" type="button" data-achgrp="${i}">
      <span class="ach-group-ico">${g.logo}</span>
      <span class="ach-group-meta"><b>${g.name}</b><small>${g.pct}%</small></span>
      <i class="ach-group-bar"><em style="width:${g.pct}%"></em></i>
    </button>`).join('');
  const rows = groups.flatMap((g, gi) => g.rows.map(r => ({ ...r, gname: g.name, gi })))
    .filter(r => gi => true);
  const shown = q ? rows.filter(r => (r.t + r.d + r.gname).includes(q)) : cur.rows.map(r => ({ ...r, gname: cur.name }));
  const grid = shown.length ? shown.map(r => {
    const ok = r.cur >= r.max;
    const pct = Math.min(100, Math.round(r.cur / r.max * 100));
    return `<div class="ach-row sub-card${ok ? ' is-done' : ''}">
      <span class="ach-badge">${ok ? '★' : '☆'}</span>
      <div class="ach-row-main"><b>${escapeHtml(r.t)}</b><small>${escapeHtml(r.d)}</small>
        <div class="ach-row-prog"><i style="width:${pct}%"></i><span>${Math.min(r.cur, r.max)}/${r.max}</span></div></div>
      <span class="ach-rw"><i>✦</i>${r.rw}</span>
      <span class="ach-state">${ok ? '已完成' : '进行中'}</span>
    </div>`;
  }).join('') : '<div class="ach-row sub-card"><div class="ach-row-main"><b>没有找到相关成就</b><small>换个词试试。</small></div></div>';
  return `<div class="ach-wrap">
    <div class="ach-side">
      <div class="ach-search"><input id="achSearch" placeholder="输入搜索内容" value="${escapeHtml(q)}"><span>⌕</span></div>
      <div class="ach-groups">${side}</div>
    </div>
    <div class="ach-pane">
      <div class="ach-head"><span class="ach-emblem">✦</span>
        <div><b>${q ? '搜索结果' : cur.name}</b><small>${q ? `包含「${escapeHtml(q)}」的成就 ${shown.length} 条` : '已完成 ' + cur.rows.filter(r => r.cur >= r.max).length + ' / ' + cur.rows.length}</small></div>
        <span class="ach-pct">${q ? '' : cur.pct + '%'}</span></div>
      <div class="ach-grid" id="achGrid">${grid}</div>
    </div>
  </div>`;
}
renderAchieve.grp = 0; renderAchieve.q = '';

/* 公告页（照 ref_09：页签 + 左通知列表 + 右详情长文）。
   与启动器公告统一同一数据源：NOTICES（V1 作者公告）+ version.json notes（更新日志）。
   页签=真实分类，切换真筛选；正文逐字照录 md / notes，零写死剧情。 */
const NOTICE_ICON = { '版本调整':'view', '剧情':'flag', '使用说明':'log', '更新日志':'clock' };
renderNotice.sel = 0;
renderNotice.tab = '全部';
export function renderNotice(){
  const all = allNotices();
  // 页签来自真实 kind：全部 + 各通知分类 + 更新日志
  const kinds = ['全部', ...new Set(all.map(n => n.kind))];
  const list = renderNotice.tab === '全部' ? all : all.filter(n => n.kind === renderNotice.tab);
  renderNotice._list = list;   // 供点击时取 id 标记已读
  renderNotice.sel = Math.max(0, Math.min(renderNotice.sel, list.length - 1));
  const cur = list[renderNotice.sel] || { title:'暂无公告', kind:'', body:'', date:'' };
  const read = getNoticeRead();
  const rows = list.map((n, i) => `
    <button class="nt-row${i === renderNotice.sel ? ' is-on' : ''}" data-nrow="${i}">
      <span class="nt-ico" data-icon="${NOTICE_ICON[n.kind] || 'log'}"></span>
      <span class="nt-meta"><b>${n.title}</b><small>${n.kind}${n.date ? ' · ' + n.date : ''}</small></span>
      ${read.has(n.id) ? '' : '<span class="nt-dot" aria-label="未读"></span>'}
    </button>`).join('');
  const tabs = kinds.map(t => `<button class="${t === renderNotice.tab ? 'is-on' : ''}" data-ntab="${t}">${t}</button>`).join('');
  // md 正文按换行拆段，逐字保留
  // 走启动器同款 md 渲染器，公告正文支持 标题/加粗/列表/引用，先转义再白名单替换
  const paras = md(cur.body || '暂无内容');
  return `<div class="notice-wrap">
    <div class="nt-tabs">${tabs}</div>
    <div class="nt-main">
      <div class="nt-list">${rows}</div>
      <div class="nt-detail">
        <div class="nt-banner"><b>《不属于我的周末》</b><span>${cur.kind}</span></div>
        <div class="nt-art"><h3>${cur.title}</h3><i></i></div>
        <div class="nt-date">${cur.date ? '发布于 ' + cur.date : ''}</div>
        <div class="nt-content">${paras}</div>
      </div>
    </div>
  </div>`;
}
/* 手机（MintOS）：独立系统，和「问薄荷」以及薄聊窗口都分开。
   首页只放真实能点开的「薄聊」，不摆一堆假 app 充数。 */
export function renderPhone(){
  return `<div class="phone-os">
    <div class="phone-status"><b>MintOS</b><span>薄荷的手机 · 内测</span></div>
    <div class="phone-home">
      <button class="phone-app" type="button" data-phone-app="phonechat">
        <span class="phone-app-ico">聊</span><b>薄聊</b><small>点开看消息</small>
      </button>
      <p class="phone-empty">其他应用后续接入。</p>
    </div>
    <div class="phone-dock">MintOS · 独立系统，不塞游戏功能</div>
  </div>`;
}
/* 薄聊：手机里的聊天应用，只有从手机首页点进来才显示，不再混进手机首页。 */
export function renderPhoneChat(){
  return `<div class="fx-window">
    <div class="fx-side">
      <div class="fx-side-t">薄聊</div>
      <button class="fx-contact is-on" type="button">
        <span class="fx-ava"><img src="${assetP('assets/ui/mint-avatar.png')}" alt="薄荷"></span>
        <span class="fx-meta"><b>薄荷</b><small>在线 · 什么都能问</small></span>
      </button>
      <div class="fx-hint">其他会话陆续开通中。</div>
    </div>
    <div class="fx-main">
      <div class="fx-main-h"><b>薄荷</b><small>● 在线</small></div>
      <div class="chat-log" id="chatLog"></div>
      <div class="chat-compose">
        <input class="redeem-input" id="chatInput" placeholder="问薄荷…" autocomplete="off">
        <button class="sub-pill primary" id="chatSend" type="button">发送</button>
      </div>
    </div>
  </div>`;
}

/* 设置页（照 ref_10 竖导航骨架 + V1 真实设置项）：7 组 = 阅读/声音/界面/AI接口/数据/存档与设置/更新。
   glisse EP37：导航与控件层用玻璃(.g-inner/.g-filled)，内容条目层纯平(.flat)；面板本身是 .g.g-float 压在主界面 backdrop 上。
   所有值来自 window.__v2Settings（localStorage 的 zbnx.settings，与 V1 同一份）；能操作的真操作，无实现的诚实标注。 */
const SET_NAV = [
  ['read','阅读','log'], ['sound','声音','play'], ['ui','界面','view'],
  ['ai','AI 接口','auto'], ['data','数据','save'], ['save','存档与设置','calendar'], ['update','更新','update']
];
const VAL = {
  textSpeed:{slow:0.45,normal:1,fast:1.5},   // 与 CONFIG.textSpeeds 同口径
  speedLabel:{slow:'慢',normal:'标准',fast:'快'}
};
/* 一行设置：左标签+说明，右控件。控件全部带 data-set 键，由 bindSettings 统一写回。 */
function setRow(label, hint, ctl){ return `<div class="set-item flat">
  <div class="set-copy"><b>${label}</b>${hint?`<small>${hint}</small>`:''}</div>
  <div class="set-ctl">${ctl}</div></div>`; }
const segSet = (key, opts, cur) => `<div class="seg set-seg" data-setseg="${key}">${opts.map(([v,l])=>
  `<button data-val="${v}" class="${cur===v?'on':''}">${l}</button>`).join('')}</div>`;
const rangeSet = (key, min, max, step, cur, unit='') => {
  const pct = Math.round((Number(cur)-min)/(max-min)*100);
  return `<input type="range" class="set-range" data-setrange="${key}" min="${min}" max="${max}" step="${step}" value="${cur}" style="--fill-pct:${pct}%" aria-label="${key}"><span class="set-num">${cur}${unit}</span>`;
};
const toggleSet = (key, on) => `<button class="set-toggle g-inner${on?' is-on':''}" data-settoggle="${key}" aria-label="${key}"><i></i></button>`;
/* V1 同款试读框：文字速度/字号改完当场能看效果。试读句逐字照录 V1（screens.js）。 */
const PV_LINE = '早自习的铃刚响过，走廊里还飘着食堂的味道。';
function previewBox(s) {
  const pct = Math.round((s.dlgScale || 1) * 100);
  return `<div class="pv-box">
    <span class="pv-name">试读</span>
    <p class="pv-text" id="pvText" style="font-size:${Math.round(14 * pct / 100)}px">${PV_LINE}</p>
    <div class="pv-bar"><button class="btn btn-sm" type="button" id="pvPlay">按当前速度试读</button>
      <span class="pv-meta" id="pvMeta"></span></div>
  </div>`;
}

export function renderSettings(){
  const s = window.__v2Settings || {};
  const cur = renderSettings.group || SET_NAV[0][0];   // 默认打开左侧导航第一项
  const g = {
    read: () => `
      <h4 class="set-gt">阅读</h4>
      ${previewBox(s)}
      ${setRow('文字显示速度','点对话框可立刻显示整句；改完点上方试读当场看效果',segSet('textSpeed',[['slow','慢'],['normal','标准'],['fast','快']],s.textSpeed||'normal'))}
      ${setRow('对话字号','只影响对话正文，界面字号不动',rangeSet('dlgScale',80,160,1,Math.round((s.dlgScale||1)*100),'%'))}
      ${setRow('自动播放速度','整句显示完后的停顿',rangeSet('autoSpeed',0.5,2.5,0.25,s.autoSpeed||1,'x'))}`,
    sound: () => `
      <h4 class="set-gt">声音</h4>
      ${setRow('音乐','切换场景时不会重头播放同一首曲子',toggleSet('bgmOn',s.bgmOn!==false))}
      ${setRow('背景音乐音量','',rangeSet('bgmVolume',0,100,1,Math.round((s.bgmVolume??0.55)*100),'%'))}
      ${setRow('音效音量','',rangeSet('sfxVolume',0,100,1,Math.round((s.sfxVolume??0.5)*100),'%'))}
      ${setRow('后台运行自动静音','切到后台时挂起音频',toggleSet('muteOnBg',s.muteOnBg!==false))}`,
    ui: () => `
      <h4 class="set-gt">界面</h4>
      ${setRow('深色模式','默认白色；开启后同一套界面换成深墨配色',toggleSet('nightMode',!!s.nightMode))}
      ${setRow('字体','测试阶段默认新字体；可切回 MiSans',segSet('fontFamily',[['h7gbk','测试字体'],['misans','MiSans']],s.fontFamily||'h7gbk'))}
      ${setRow('液态玻璃透明度','调高玻璃更透，字会变难读',rangeSet('glassAlpha',0,100,1,s.glassAlpha||0,'%'))}
      ${setRow('界面动画','晕动症或旧机器可关',toggleSet('motion',s.motion!=='reduced'))}
      ${setRow('屏幕边距','刘海屏之上再加一圈留白',rangeSet('safePad',0,48,1,s.safePad||0,'px'))}
      ${setRow('主角性别','只换立绘，剧情不变',segSet('protagonist',[['male','男主'],['female','女主']],s.protagonist||'male'))}
      ${setRow('显示主角立绘','第一人称也画出「我」',toggleSet('showPlayerSprite',s.showPlayerSprite!==false))}
      ${setRow('显示地点标签','',toggleSet('showPlaceTag',s.showPlaceTag!==false))}
      ${setRow('跳过前先看本节摘要','',toggleSet('skipUnreadAsk',s.skipUnreadAsk!==false))}`,
    ai: () => `
      <h4 class="set-gt">AI 接口（可选）</h4>
      ${setRow('启用 AI 接口','用于「问薄荷」与政务答复；剧情不依赖它',toggleSet('aiOn',!!s.ai?.on))}
      ${setRow('接口地址','OpenAI 兼容 Base URL',`<input class="set-input" data-setinput="aiBaseUrl" value="${s.ai?.baseUrl||'https://api.deepseek.com/v1'}" aria-label="接口地址">`)}
      ${setRow('模型名','',`<input class="set-input" data-setinput="aiModel" value="${s.ai?.model||'deepseek-chat'}" aria-label="模型名">`)}
      ${setRow('API Key','只存本机，不上传。发出截图前请打码',`<input class="set-input" type="password" data-setinput="aiApiKey" value="${s.ai?.apiKey||''}" aria-label="API Key">`)}
      ${setRow('温度','0 稳定，越高越发散',rangeSet('aiTemperature',0,1.5,0.05,Number(s.ai?.temperature??0.9),''))}
      ${setRow('最大回复长度','单次回复的 token 上限',rangeSet('aiMaxTokens',64,4096,64,Number(s.ai?.maxTokens??1000),''))}
      ${setRow('超时','请求超过这个秒数就放弃',rangeSet('aiTimeout',2000,30000,1000,Number(s.ai?.timeout??8000)/1000,'s'))}
      ${setRow('全局补充提示词','追加在所有 AI 请求的 system 末尾',`<input class="set-input" data-setinput="aiSystemPrompt" value="${s.ai?.systemPrompt||''}" aria-label="全局补充提示词">`)}
      ${setRow('薄荷自定义提示词','只影响「问薄荷」的人设',`<input class="set-input" data-setinput="aiChatPrompt" value="${s.ai?.chatPrompt||''}" aria-label="薄荷自定义提示词">`)}
      ${setRow('搜索模式','先检索再回答（需填搜索接口）',toggleSet('aiSearchMode',!!s.ai?.searchMode))}
      ${setRow('搜索接口地址','地址里用 {q} 占位',`<input class="set-input" data-setinput="aiSearchApi" value="${s.ai?.searchApi||''}" aria-label="搜索接口地址">`)}
      ${setRow('搜索接口 Key','只存本机',`<input class="set-input" type="password" data-setinput="aiSearchKey" value="${s.ai?.searchKey||''}" aria-label="搜索接口 Key">`)}
      <p class="set-footnote">不填也能玩：所有答复走内置文案，失败自动回退。V1 的 AI 设置全部通用。</p>`,
    data: () => `
      <h4 class="set-gt">数据</h4>
      ${setRow('恢复默认设置','只重置设置，不动存档与已读',`<button class="btn btn-sm g-inner" data-setact="resetSettings">恢复默认</button>`)}
      ${setRow('清除已读记录','所有剧情重新标为未读',`<button class="btn btn-sm g-inner" data-setact="clearRead">清除已读</button>`)}
      ${setRow('一键清档','删全部存档/进度/已读，不可恢复；设置与 Key 保留',`<button class="btn btn-sm g-inner danger" data-setact="wipeSave">一键清档</button>`)}
      <p class="set-footnote">清档前建议先导出存档备份。删除会经过二次确认。</p>`,
    save: () => `
      <h4 class="set-gt">存档与设置</h4>
      ${setRow('导出存档','下载一份备份到本地',`<button class="btn btn-sm g-inner" data-setact="exportSave">导出</button>`)}
      ${setRow('导入存档','从备份文件恢复',`<button class="btn btn-sm g-inner" data-setact="importSave">导入</button>`)}
      <p class="set-footnote">主线与支线各用一套槽位，导入不会互相顶掉。</p>`,
    update: () => `
      <h4 class="set-gt">更新</h4>
      ${setRow('检查更新',`当前版本 v${window.__ZB_VERSION__?.content || window.__ZB_VERSION__?.shell || '0.7.3.0'}`,`<button class="btn btn-sm g-inner" data-setact="checkUpdate">检查更新</button>`)}
      <p class="set-footnote">公告页可查看全部历史版本更新日志。</p>`
  };
  return `<div class="set-wrap">
    <nav class="set-nav g-inner">${SET_NAV.map(([k,l,ico])=>`<button class="set-nav-btn${k===cur?' is-on':''}" data-setgroup="${k}" aria-label="${l}" title="${l}"><span class="sn-ico" data-icon="${ico}"></span><span class="sn-label">${l}</span></button>`).join('')}</nav>
    <div class="set-main">${g[cur]()}</div>
  </div>`;
}
export function setSettingsGroup(k){ renderSettings.group = k; }

/* ============ 课题清单（任务目标）============
   版式照 ref-课题清单.jpg：左角色+对话气泡、右票据任务条、底部凭证条。
   文案与数据全部来自本作：getGoalTimeline() 的 8 个真实 goal 节点 + 存档 state.goal。 */
const GOAL_STEPS = () => {
  const raw = getGoalTimeline();
  const seen = new Set();
  // data.js 的 getGoalTimeline 已把 0-1 转成 0-100，这里不再乘 100
  return raw.filter(x => { const k = x.title + '|' + x.note; if (seen.has(k)) return false; seen.add(k); return true; })
            .map(x => ({ ...x, pct: Math.max(0, Math.min(100, Math.round(Number(x.progress) || 0))) }))
            .sort((a, b) => a.pct - b.pct);
};
export function renderGoal() {
  const p = getProgress();
  const steps = GOAL_STEPS();
  const gp = Math.max(0, Math.min(100, p.goalProgress || 0));
  const cur = steps.reduce((acc, x, i) => (x.pct <= gp ? i : acc), -1);
  const target = p.goalTitle || steps[0]?.title || '弄清周末上课是怎么定下来的';
  const win = (typeof innerHeight === 'number' && innerHeight < 480) ? 4 : 5;
  const maxStart = Math.max(0, steps.length - win);
  const start = Math.max(0, Math.min(maxStart, cur <= 1 ? 0 : cur - 1));
  const shown = steps.slice(start, start + win);
  const rows = shown.map((x, k) => {
    const idx = start + k;
    const st = idx <= cur ? 'done' : (idx === cur + 1 ? 'now' : 'lock');
    const label = st === 'done' ? '已达成' : st === 'now' ? '当前目标' : '待推进';
    const pctLabel = st === 'done' ? '100%' : st === 'now' ? `${gp}%` : `目标 ${x.pct}%`;
    const sub = st === 'done' ? `记录达成线 ${x.pct}%` : st === 'now' ? `达成线 ${x.pct}% · 正在推进` : `达成线 ${x.pct}% 时解锁`;
    return `<div class="task-ticket${st === 'now' ? ' is-now' : ''}${st === 'done' ? ' is-done' : ''}">
      <div class="tk-ico" aria-hidden="true">${st === 'done' ? '✓' : String(idx + 1).padStart(2, '0')}</div>
      <div class="tk-body"><b>${escapeHtml(x.note || target)}</b><small>${escapeHtml(sub)}</small></div>
      <div class="tk-pct">${pctLabel}</div>
      <div class="tk-state">${label}</div>
    </div>`;
  }).join('');
  const save = readSaveRaw();
  const mats = Array.isArray(save?.state?.materials) ? save.state.materials.length : 0;
  const need = Math.max(0, 100 - gp);
  return `<div class="task-board">
    <aside class="task-overview">
      <span class="to-k">当前阶段目标</span>
      <h3>${escapeHtml(target)}</h3>
      <p class="to-note">${escapeHtml(p.goalNote || '把事实查清楚，把纸留好。')}</p>
      <div class="to-big"><b>${gp}</b><span>%</span></div>
      <div class="to-bar"><i style="width:${gp}%"></i></div>
      <div class="to-facts">
        <div><span>已收集材料</span><b>${mats} 份</b></div>
        <div><span>今日行动点</span><b>${p.ap} / ${p.apMax}</b></div>
        <div><span>当前日期</span><b>${escapeHtml(p.dayLabel || '九月一日')}</b></div>
      </div>
    </aside>
    <div class="task-right">
      <div class="task-head"><b>调查里程碑</b><small>按剧情推进自动记录，共 ${steps.length} 个记录节点</small></div>
      <div class="task-list">${rows}</div>
      <div class="task-award">
        <div class="ta-ico" aria-hidden="true">◆</div>
        <div class="ta-main"><b>继续推进调查</b><small>${need ? `距离完整厘清还差 ${need}%，进度随剧情与调查自动更新` : '这条线已经全部走完'}</small>
          <div class="ta-bar"><i style="width:${gp}%"></i></div></div>
        <div class="ta-state">${gp >= 100 ? '已达成' : '推进中'}</div>
      </div>
    </div>
  </div>`;
}

/* ============ 个人背包（材料）============
   版式照 ref-个人背包.jpg：三 tab + 左物品格 + 右详情 + 使用按钮。
   物品来自真实存档 state.materials（materials.js），无存档明确空态，不造物品。 */
function readSaveRaw(){ try { return JSON.parse(localStorage.getItem('zbnx.save.0') || 'null'); } catch(e) { return null; } }
export function renderMaterials(){
  const save = readSaveRaw();
  const held = Array.isArray(save?.state?.materials) ? save.state.materials : [];
  const tab = renderMaterials.tab || 'all';
  const tabs = [['all','随身材料'],['gift','可送出的东西'],['key','关键材料']];
  const defs = held.map(id => ({ id, m: getMaterial ? getMaterial(id) : null }))
    .filter(x => tab !== 'key' || /关键|M203|M305|M404|M502|M504/.test(x.id + (x.m?.type || '')))
    .filter(x => tab !== 'gift' || (x.m && !/公告|名单|表/.test(x.m.type || '')));
  const curId = renderMaterials.sel && defs.some(x => x.id === renderMaterials.sel) ? renderMaterials.sel : defs[0]?.id;
  const cur = defs.find(x => x.id === curId);
  const grid = defs.length ? defs.map(x => `
    <button class="bag-cell${x.id === curId ? ' is-on' : ''}" data-mid="${escapeHtml(x.id)}" type="button">
      <span class="bag-cell-ico" aria-hidden="true">▤</span>
      <span class="bag-cell-n">${escapeHtml((x.m?.title || x.id).replace(/^关于/, '').replace(/的通知$/, '').slice(0, 8))}</span>
      <span class="bag-cell-num">×1</span>
    </button>`).join('')
    : '<div class="bag-empty bag-empty-state"><i>▤</i><b>这里还空着</b><span>剧情里拿到的通知、表格和记录会放在这里。</span></div>';
  const detail = cur && cur.m ? `
    <h3 class="bag-title">${escapeHtml(cur.m.title || cur.id)}</h3>
    <div class="bag-meta"><span>${escapeHtml(cur.m.type || '材料')}</span><span>${escapeHtml(cur.m.time || '')}</span></div>
    <div class="bag-stats">
      <div><span>来源</span><b>${escapeHtml(cur.m.source || '剧情中获得')}</b></div>
      <div><span>核实</span><b>${escapeHtml(({verified:'已核实',corroborated:'有印证',hearsay:'单方陈述',conflict:'存在矛盾',pending:'待核实'})[cur.m.status] || cur.m.status || '待核实')}</b></div>
    </div>
    <div class="bag-desc">${escapeHtml((cur.m.content || '').replace(/\s+/g, ' ').slice(0, 120))}${((cur.m.content || '').length > 120 ? '…' : '')}</div>
    <div class="bag-own">已拥有 ×1</div>
    <button class="bag-use" data-use="${escapeHtml(cur.id)}" type="button">查看原文</button>`
    : '<div class="bag-detail-empty bag-empty-state"><i>✎</i><b>选择一份材料</b><span>看看它说明了什么、又不能证明什么。</span></div>';
  return `<div class="bag-wrap">
    <div class="bag-tabs">${tabs.map(([k, l]) => `<button class="bag-tab${k === tab ? ' is-on' : ''}" data-bagtab="${k}" type="button">${l}</button>`).join('')}</div>
    <div class="bag-main"><div class="bag-grid">${grid}</div><div class="bag-detail">${detail}</div></div>
    <div class="bag-foot"><span>薄荷中学 · 高一（2）班</span><span>材料 ${held.length} 份</span></div>
  </div>`;
}
renderMaterials.tab = 'all';

/* ============ 日程安排（照 ref-日程安排.jpg）============
   左：周一到周五 · 日间/傍晚；中：选中课程的说明与影响；右：可安排的事项列表。
   数据存 zbnx.schedule（真读写），没安排过就是空态，不造课程。 */
const SCHEDULE_ITEMS = [
  ['study', '自习梳理', '把当天的通知和表格摊开看一遍。', [['record', '+1']]],
  ['ask',   '找人问几句', '趁课间问一句，看对方怎么回答。', [['tact', '-1']]],
  ['club',  '社团活动室', '活动室钥匙挂在门边，里面没人。', [['record', '+1']]],
  ['rest',  '回家休息', '今天已经够累了，先缓一缓。', [['pressure', '-2']]]
];
const SCHEDULE_SLOTS = ['日间', '傍晚'];
const SCHEDULE_DAYS = ['周一', '周二', '周三', '周四', '周五'];
function readSchedule(){
  try { const d = JSON.parse(localStorage.getItem('zbnx.schedule') || 'null'); return d && typeof d === 'object' ? d : {}; }
  catch (e) { return {}; }
}
export function renderSchedule(){
  const sched = readSchedule();
  const day = renderSchedule.day || 0, slot = renderSchedule.slot || 0;
  const key = day + '-' + slot;
  const chosen = sched[key];
  const sel = renderSchedule.item || 'study';
  const rows = SCHEDULE_DAYS.map((d, i) => `
    <div class="sch-day"><span class="sch-num">${String(i + 1).padStart(2, '0')}</span><span class="sch-name">${d}</span>
      ${SCHEDULE_SLOTS.map((sl, j) => {
        const k = i + '-' + j, v = sched[k];
        const on = (k === key);
        return `<button class="sch-slot${on ? ' is-on' : ''}${v ? ' is-set' : ''}" data-schslot="${k}" type="button">
          <span>${sl}</span><b>${v ? escapeHtml((SCHEDULE_ITEMS.find(x => x[0] === v)?.[1]) || v) : '暂无安排'}</b></button>`;
      }).join('')}
    </div>`).join('');
  const curDef = SCHEDULE_ITEMS.find(x => x[0] === sel) || SCHEDULE_ITEMS[0];
  return `<div class="sch-wrap">
    <div class="sch-head"><b>日程安排</b><span>周五傍晚前把这一周排好</span></div>
    <div class="sch-cols">
      <div class="sch-left"><div class="sch-tabs">${SCHEDULE_SLOTS.map((t, i) =>
        `<button class="sch-tab${i === slot ? ' is-on' : ''}" data-schslot-tab="${i}" type="button">${t}</button>`).join('')}</div>
        <div class="sch-days">${rows}</div></div>
      <div class="sch-mid"><h3>${escapeHtml(chosen ? (SCHEDULE_ITEMS.find(x => x[0] === chosen)?.[1] || chosen) : curDef[1])}</h3>
        <p>${escapeHtml(chosen ? '已安排在这一时段。可换成右侧其他事项。' : curDef[2])}</p>
        <div class="sch-effects">${(curDef[3] || []).map(([k, v]) =>
          `<span class="sch-eff"><i>${k === 'pressure' ? '↘' : '↗'}</i>${k === 'pressure' ? '压力' : k === 'tact' ? '分寸' : '记录'} ${v}</span>`).join('')}</div>
      </div>
      <div class="sch-right">${SCHEDULE_ITEMS.map(([id, title, desc]) => `
        <button class="sch-pick${id === sel ? ' is-on' : ''}" data-schpick="${id}" type="button">
          <span class="sp-ico">${id === 'rest' ? '☕' : id === 'club' ? '◇' : id === 'ask' ? '⌕' : '▤'}</span>
          <span class="sp-main"><b>${title}</b><small>${desc}</small></span><span class="sp-add">+</span>
        </button>`).join('')}</div>
    </div>
    <div class="sch-foot"><span>本周已排 ${Object.keys(sched).length} 项</span>
      <button class="sch-btn" data-schact="copy" type="button">沿用上周</button>
      <button class="sch-btn primary" data-schact="save" type="button">保存日程</button>
    </div>
  </div>`;
}
renderSchedule.day = 0; renderSchedule.slot = 0; renderSchedule.item = 'study';

/* ============ 月度总结（照 ref-月度总结.jpg）============
   左侧六维雷达图（证据/核实/记录/分寸/压力/立场，取真实 getSelfStats）+ 右侧本月记录 + 吉祥物。
   文案按本作：不写"人气+200/学院徽章"，写"这个月你留下了什么、压力涨了多少"。 */
function radarPoints(vals, cx, cy, r) {
  const n = vals.length;
  return vals.map((v, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / n;
    const rr = r * Math.max(0.08, Math.min(1, Number(v) / 100));
    return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
}
export function renderMonthly() {
  const st = getSelfStats();
  const p = getProgress();
  const rows = st.rows;
  const cx = 290, cy = 236, R = 140;
  const grid = [1, .75, .5, .25].map(k =>
    `<polygon points="${radarPoints(rows.map(() => k * 100), cx, cy, R)}" fill="none" stroke="#2f6a8c" stroke-opacity=".2" stroke-width="1.5"/>`).join('');
  const spokes = rows.map((d, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / rows.length;
    const x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
    const nx = cx + (R + 44) * Math.cos(a), ny = cy + (R + 40) * Math.sin(a);
    const anchor = Math.abs(Math.cos(a)) < .3 ? 'start' : Math.cos(a) > 0 ? 'start' : 'end';
    const lx = (anchor === 'start' ? 24 : -24), ly = Math.abs(Math.cos(a)) < .3 ? -8 : -4;
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="mo-spoke"/>
      <line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" class="mo-tick"/>
      <g transform="translate(${nx.toFixed(1)},${ny.toFixed(1)})">
        <circle r="11" class="mo-node"/>
        <circle r="3.5" class="mo-node-dot"/>
        <text x="${lx + (lx > 0 ? -10 : 10)}" y="${ly}" text-anchor="${anchor}" font-size="18" font-weight="700" class="mo-lbl">${d.name}</text>
        <text x="${lx + (lx > 0 ? -10 : 10)}" y="${ly + 23}" text-anchor="${anchor}" font-size="17" font-weight="800" class="mo-val">${d.val}</text>
      </g>`;
  }).join('');
  const poly = `<polygon points="${radarPoints(rows.map(d => d.val), cx, cy, R)}" class="mo-poly"/>`;
  const valOf = id => rows.find(d => d.id === id)?.val ?? 0;
  const stats = [
    { ico:'据', name:'关键材料', val:`${st.keyMats} / ${st.keyMax}`, sub:'已收集的关键纸张' },
    { ico:'纸', name:'手上的材料', val:`${st.materials} 份`, sub:'通知、回执与截图' },
    { ico:'录', name:'记录', val: valOf('record'), sub:'把看到的事写下来的能力' },
    { ico:'寸', name:'分寸', val: valOf('tact'), sub:'知道什么时候该停下来' },
    { ico:'立', name:'当前立场', val: valOf('stance'), sub:'这个月你站到了哪里' }
  ];
  return `<div class="mo-wrap">
    <div class="mo-head"><b>本月总结</b><span>${p.hasSave ? (p.dayLabel || '第一学期') : '尚未开始'}</span></div>
    <div class="mo-left">
      <div class="mo-radar"><svg viewBox="0 0 580 480" aria-label="六维状态雷达图">
        <circle cx="${cx}" cy="${cy}" r="${R + 36}" class="mo-halo"/>
        ${grid}${spokes}${poly}</svg></div>
    </div>
    <div class="mo-right">
      <div class="mo-h">月度统计</div>
      ${stats.map(x => `<div class="mo-stat"><span class="mo-ico">${x.ico}</span>
        <div class="mo-stat-t"><b>${x.name}</b><small>${x.sub}</small></div><i>${x.val}</i></div>`).join('')}
      <div class="mo-footbar">
        <p class="mo-note">${p.hasSave ? '把该留的都留好了。下一月，通知里写的东西会一条条对上来。' : '开始游戏后，这里显示这个月真实发生的事。'}</p>
        <button class="mo-next" id="moNext" type="button">进入下个月</button>
      </div>
    </div>
  </div>`;
}

/* ============ 小卖部（地点内页面）============
   货架来自 renderShop.gifts（礼物数据注入点），与 state.materials 无关；
   赠送只改信赖度，不消耗材料、不改剧情标记。 */
export function renderShop(){
  const gifts = Array.isArray(renderShop.gifts) ? renderShop.gifts : [];
  const sel = renderShop.sel && gifts.some(g => g.id === renderShop.sel) ? renderShop.sel : (gifts[0]?.id || null);
  const cur = gifts.find(g => g.id === sel) || null;
  const shelf = [...gifts];
  while (shelf.length < 8) shelf.push(null);
  const cells = shelf.slice(0, 8).map(g => {
    if (!g) return `<div class="shop-cell is-empty" aria-hidden="true"><span class="sc-ico">✧</span><span class="sc-n">空位</span><span class="sc-price">—</span></div>`;
    return `<button class="shop-cell${g.id === sel ? ' is-on' : ''}" data-shop-id="${escHtmlSafe(g.id)}" type="button">
      <span class="sc-ico">▤</span>
      <span class="sc-n">${escHtmlSafe(String(g.name || g.id).slice(0, 7))}</span>
      <span class="sc-price"><i>♥</i>信赖 +${Number(g.trust) || 0}</span></button>`;
  }).join('');
  const people = ['shen','zhou','chen','xu','zheng'].map(id => CHAR_MAP[id]).filter(Boolean);
  const pIdx = Math.max(0, (renderShop.charIdx || 0)) % people.length;
  const target = people[pIdx];
  const tSprite = assetP('assets/characters/' + (target.id === 'shen' ? 'shen_yuan.webp' : target.id === 'zhou' ? 'zhou_yuqing.webp' : target.id === 'chen' ? 'teacher_chen.webp' : target.id === 'xu' ? 'classmate_xu.webp' : 'classmate_zheng.webp'));
  const detail = cur
    ? `<div class="shop-d-head"><b>${escHtmlSafe(cur.name || cur.id)}</b></div>
       <span class="shop-tag">♥ 信赖 +${Number(cur.trust) || 0}</span>
       <p class="shop-d-desc">${escHtmlSafe(cur.desc || '')}</p>
       <div class="shop-rec-h">送给：${escHtmlSafe(target.name)}</div>
       <button class="shop-give" data-shop-give type="button">送给${escHtmlSafe(target.name)}</button>`
    : `<div class="shop-d-head"><b>小卖部柜台</b></div>
       <span class="shop-tag">小卖部</span>
       <p class="shop-d-desc"></p>
       <div class="shop-rec-h"></div>
       <button class="shop-give" disabled data-shop-give type="button">先选一份</button>`;
  return `<div class="shop-wrap">
    <div class="shop-top"><b>薄荷小卖部</b><small>礼物提升信赖</small></div>
    <div class="shop-keeper"><img src="${assetP('assets/characters/classmate_xu.webp')}" alt="值日生"><span class="shop-say">要点什么？</span><i>值日生 · 许小满</i></div>
    <div class="shop-board">
      <div class="shop-sign"><b>货架</b><i></i></div>
      <div class="shop-grid">${cells}</div>
      <div class="shop-target-bar">
        <span class="stb-label">送给谁</span>
        <button class="sr-arrow" data-shop-char="-1" type="button" aria-label="上一位">‹</button>
        <span class="shop-ava"><img src="${escHtmlSafe(tSprite)}" alt=""><em>${escHtmlSafe(target.name)}</em></span>
        <button class="sr-arrow" data-shop-char="1" type="button" aria-label="下一位">›</button>
      </div>
    </div>
    <div class="shop-detail">${detail}</div>
  </div>`;
}
renderShop.sel = null;
renderShop.charIdx = 0;
renderShop.gifts = [];


/* 剧情 hub 节点：调查中枢子页（真实 hubActions 行动点 + 离开继续主线） */
export function renderHub(){
  const vn = window.__v2VN?.();
  const st = window.__storyState || {};
  const list = (vn?.chapter?.hubActions || []).filter(a => typeof a.cond !== 'function' || (() => { try { return a.cond(st, vn); } catch (e) { return true; } })());
  const ap = st.ap ?? 0, apMax = st.apMax ?? 4;
  const rows = list.map(a => {
    const done = (st.visits?.[a.id] || 0) > 0 && a.once;
    const noAp = ap < (a.ap || 1);
    return `<div class="sub-card hub-act">
      <div class="ha-txt"><b>${escHtmlSafe(a.title)}</b><small>${escHtmlSafe(a.desc || '')}</small></div>
      <button class="sub-pill primary" data-hub-act="${escHtmlSafe(a.id)}" type="button" ${done || noAp ? 'disabled' : ''}>${done ? '已调查' : (noAp ? '行动点不足' : '前往调查（AP ' + (a.ap || 1) + '）')}</button>
    </div>`;
  }).join('');
  return `<div class="hub-pane">
    <p class="hub-lead">自由调查时间：消耗行动点去不同地点核实情况，或随时结束调查继续主线。今日行动点 <b>${ap} / ${apMax}</b>。</p>
    <div class="hub-list">${rows || '<div class="sub-card"><b>这一段没有额外调查点</b><p>直接继续剧情即可。</p></div>'}</div>
    <div class="hub-footbar"><button class="sub-pill primary" id="hubLeave" type="button">结束调查 · 继续剧情</button></div>
  </div>`;
}

export const RENDERERS = {
  calendar:renderCalendar, map:renderMap, chars:renderChars, materials:renderMaterials,
  chat:renderChat, mail:renderMail, redeem:renderRedeem, save:renderSave, story:renderStory,
  achieve:renderAchieve, notice:renderNotice, settings:renderSettings, phone:renderPhone, phonechat:renderPhoneChat,
  goal:renderGoal, schedule:renderSchedule, monthly:renderMonthly, shop:renderShop,
  info:()=>'<p>《不属于我的周末》· 校园调查视觉小说</p>', update:renderNotice, hub:renderHub
};
