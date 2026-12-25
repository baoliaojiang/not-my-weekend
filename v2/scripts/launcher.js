/* v2 启动器：接真实数据源（version.json + V1 公告 NOTICES + localStorage），与游戏本体分离 */
import { loadVersion, getProgress, getResources, getPlayerIdentity, BETA_CODES } from './data.js';
import { iconSvg } from './icons.js';
/* 公告统一走 notice-source：启动器和游戏内公告页同一数据源、同一 md 渲染器。
   之前启动器直接读 NOTICES 并把 md 塞进 <pre>，加粗变成裸星号、两边内容也对不上。 */
import { feedOf, allNotices, noticeById, md } from './notice-source.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* 协议更新确认（合规要求：协议修订后必须让用户先确认再进入游戏）。
   rev 由两份协议在 notices.js 中的日期自动拼成，改协议日期即触发新一次确认；
   每次修订同步更新 AGREEMENT_UPDATE_NOTES，说明本次具体改了什么。 */
const AGREEMENT_REV_KEY = 'zbnx.agreement.rev';
const AGREEMENT_UPDATE_NOTES = [
  '《用户协议》从 6 条扩充为 11 章，补齐重要须知、授权性质与权利保留、禁止行为清单、游戏画面与录屏直播规则、免责声明与责任限制、通知与效力条款；明确当前测试阶段个人非商业提供，未来若收费测试阶段用户及部分有资格用户可继续免费游玩；反馈渠道统一为 GitHub Issues（当前 V2 无游戏内反馈与日志导出入口）。',
  '明确项目官方渠道（官网、官方仓库、官方公告与官方账号）自行发布的图片、视频、截图、演示与剧情片段不受内测外传限制；非官方传播、录屏与直播仍需事先书面许可。',
  '《隐私政策》扩充为 10 章，补充本机数据清单、敏感个人信息与自动化决策说明、本机数据安全建议、GitHub Pages 静态托管访问日志告知、依法定程序披露例外、第三方服务边界与未来收费及免费资格说明，清理重复段落与提示符号。'
];
const agreementRev = () => [noticeById('user-agreement')?.date, noticeById('privacy-policy')?.date]
  .filter(Boolean).join('|');
const savedAgreementRev = () => { try { return localStorage.getItem(AGREEMENT_REV_KEY) || ''; } catch (e) { return ''; } };
const saveAgreementRev = rev => { try { localStorage.setItem(AGREEMENT_REV_KEY, rev); } catch (e) {} };
const needsAgreementUpdate = agreed => {
  const rev = agreementRev();
  return !!(agreed && rev && savedAgreementRev() !== rev);
};

/* 内测码确认：界面沿用兑换码样式，码值只从 data.js 的 BETA_CODES 读，不写死在界面 */
const BETA_CODE_KEY = 'zbnx.beta.code';
const betaApproved = () => {
  try { return BETA_CODES.includes(localStorage.getItem(BETA_CODE_KEY)); } catch (e) { return false; }
};

function openBetaCodeGate() {
  openLauncherSub({
    title: '内测码确认',
    body: `<div class="redeem-box">
      <p class="redeem-lead">请输入作者发放的内测码后再进入游戏。</p>
      <input class="redeem-input" id="betaCodeInput" type="text" placeholder="请输入内测码" autocomplete="off" spellcheck="false" aria-label="内测码">
      <p class="redeem-tip" id="betaCodeMsg" role="status"></p>
      <div class="redeem-btns"><button class="ok" id="betaCodeOk" type="button">确认进入</button></div>
    </div>`
  });
  setTimeout(() => document.getElementById('betaCodeInput')?.focus(), 60);
  const submit = () => {
    const input = document.getElementById('betaCodeInput');
    const msg = document.getElementById('betaCodeMsg');
    if (!input || !msg) return;
    const c = String(input.value || '').trim().toUpperCase();
    if (!c) { msg.textContent = '请输入内测码'; return; }
    if (!BETA_CODES.includes(c)) { msg.textContent = '内测码无效，请核对后重试'; input.select(); return; }
    try { localStorage.setItem(BETA_CODE_KEY, c); } catch (e) {}
    closeLauncherSub();
    enterGame();
  };
  document.getElementById('betaCodeOk')?.addEventListener('click', submit);
  document.getElementById('betaCodeInput')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
  });
}

function enterGame() {
  const game = location.pathname.endsWith('launcher.html') ? './index.html' : './game.html';
  location.href = game + '?stage=intro';
}

function openAgreementUpdate() {
  const notes = AGREEMENT_UPDATE_NOTES.map(t => `<li>${t}</li>`).join('');
  openLauncherSub({
    title: '协议更新确认',
    body: `<div class="sub-doc" style="white-space:normal">
      <p><strong>《用户协议》与《隐私政策》已于 2026年12月25日更新。</strong>请先阅读本次变更要点，确认后再进入游戏；未确认前不视为接受新条款。</p>
      <ul class="md-ul">${notes}</ul>
      <p>可点击下方按钮查阅协议全文，或直接确认本次更新。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        <button class="sub-pill" type="button" data-open-agreement="user-agreement">查看用户协议</button>
        <button class="sub-pill" type="button" data-open-agreement="privacy-policy">查看隐私政策</button>
        <button class="sub-pill primary" type="button" data-agree-update="1">我已阅读并同意更新后的协议</button>
      </div>
    </div>`
  });
}

/* ---------- 安全区：与 V1 同一套，横屏挖孔 / 刘海避让 ---------- */
(function bindSafeArea() {
  const root = document.documentElement.style;
  let custom = 0;
  try { custom = Math.max(0, Number(JSON.parse(localStorage.getItem('zbnx.settings') || '{}').safePad) || 0); } catch (e) {}
  window.__ZB_safe = (t, r, b, l) => {
    const px = n => `${Math.max(0, Math.round(n || 0))}px`;
    root.setProperty('--safe-top', px(t));
    root.setProperty('--safe-right', px(r));
    root.setProperty('--safe-bottom', px(b));
    root.setProperty('--safe-left', px(l));
    root.setProperty('--pad-top', `calc(${px(t)} + ${custom}px)`);
    root.setProperty('--pad-right', `calc(${px(r)} + ${custom}px)`);
    root.setProperty('--pad-bottom', `calc(${px(b)} + ${custom}px)`);
    root.setProperty('--pad-left', `calc(${px(l)} + ${custom}px)`);
  };
})();

async function fillData() {
  const v = await loadVersion();
  const p = getProgress();
  const r = getResources();
  const me = getPlayerIdentity();
  // 用户信息卡：头像/称谓完全跟着真实存档走；无存档 → 问号占位，不写死
  const avatar = $('.lc-avatar img');
  if (avatar) {
    if (me) { avatar.src = me.avatar; avatar.style.display = ''; }
    else { avatar.style.display = 'none'; }
  }
  const wrap = $('.lc-avatar');
  if (wrap) wrap.classList.toggle('lc-avatar-empty', !me);
  const uname = $('.lc-uname');
  if (uname) uname.innerHTML = me ? `${me.name} <span class="lc-ulv">Lv.${p.level}</span>`
    : `<span class="lc-unknown">?</span> <span class="lc-ulv">未开始</span>`;
  const sub = $('.lc-usub');
  // 副标题跟着真实存档日期走（游戏里同样读 dayLabel）；没存档就明说「尚未开始」
  if (sub) sub.textContent = p.hasSave ? p.dayLabel : `尚未开始 · v${v.content || v.shell || '0.7.3.0'}`;
  const res = $('.lc-res');
  if (res) res.innerHTML = `<span>证据 ${r.evidence}</span><span>线索 ${r.clues}</span>`;
  const lvl = $('.lc-ulv');
  if (lvl && me) lvl.textContent = `Lv.${p.level}`;
  const bar = $('.lc-bar i');
  if (bar) bar.style.width = Math.min(100, p.xp / p.xpMax * 100) + '%';
  const btn = $('#btnEnter');
  if (btn && p.hasSave) btn.textContent = '继续游戏';
  bindTabs();
}

/* 左侧 tab 切换：内容来自真实公告数据；点条目看正文 */
function bindTabs() {
  let feed = [];
  const list = $('#lcList');
  const paint = which => {
    if (!list) return;
    feed = feedOf(which);
    list.innerHTML = feed.length
      ? feed.map((it, i) => `<button class="lc-item" type="button" data-i="${i}" style="--i:${i}"><span class="lc-dot"></span><span>${it.title}</span><time>${it.date}</time></button>`).join('')
      : '<div class="lc-empty">暂无内容</div>';
  };
  document.querySelectorAll('.lc-tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('.lc-tab').forEach(t => t.classList.toggle('is-on', t === tab));
      paint(tab.dataset.tab);
    };
  });
  list?.addEventListener('click', e => {
    const row = e.target.closest('.lc-item');
    if (!row) return;
    const it = feed[Number(row.dataset.i)];
    if (it) openLauncherSub({ title: it.text, body: `<div class="sub-doc">${it.body}</div>` });
  });
  paint('event');
}

/* 启动器级弹层：公告正文 / 更新日志 / 设置 / 适龄说明 */
let subCloseTimer = null;
function openLauncherSub({ title, body }) {
  const box = $('#launcherSub');
  if (!box) return;
  if (subCloseTimer) { clearTimeout(subCloseTimer); subCloseTimer = null; }
  $('#lsTitle').textContent = title;
  const bodyEl = $('#lsBody');
  bodyEl.innerHTML = body;
  box.hidden = false;
  // 每条公告/说明都是独立阅读位置：重开必须回到顶部（此前滚动位置被上一条带着，打开新公告停在最底）。
  // 必须先取消 hidden 再归零——隐藏时设置 scrollTop 无效，仍保留上一条的位置。
  bodyEl.scrollTop = 0;
  requestAnimationFrame(() => { bodyEl.scrollTop = 0; });
  // 关窗动画：先撤掉 closing、强制重排，再播一次入场（每次打开都从干净状态起）
  box.classList.remove('is-closing');
  void box.offsetWidth;
  box.classList.remove('is-opening');
  void box.offsetWidth;
  box.classList.add('is-opening');
}
function closeLauncherSub() {
  const box = $('#launcherSub');
  if (!box || box.hidden) return;
  box.classList.remove('is-opening');
  box.classList.add('is-closing');
  subCloseTimer = setTimeout(() => {
    box.hidden = true;
    box.classList.remove('is-closing');
    subCloseTimer = null;
  }, 220);
}

/* 启动器设置：三个真功能，全部走游戏内确认，不用原生弹窗。
   APK 里 ZBMain 是壳层桥（修复/关闭/清缓存）；网页版没有桥就明确说明，不假装成功。 */
function openLauncherSettings() {
  const hasBridge = !!(window.ZBMain && typeof window.ZBMain.repair === 'function');
  openLauncherSub({ title: '设置', body: `
    <h3>启动器设置</h3>
    <div class="sub-card">
      <div class="sub-row"><div><b>修复游戏</b><p>重新解包游戏资源。遇到界面错乱、资源缺失或更新没生效时用它；存档和设置不会丢。</p></div>
        <button class="sub-pill primary" type="button" data-lact="repair" ${hasBridge ? '' : 'disabled'}>修复</button></div>
    </div>
    <div class="sub-card">
      <div class="sub-row"><div><b>清理缓存</b><p>清空浏览器临时缓存，不碰存档、设置与已下载内容。</p></div>
        <button class="sub-pill" type="button" data-lact="cache" ${hasBridge ? '' : 'disabled'}>清理</button></div>
    </div>
    <div class="sub-card">
      <div class="sub-row"><div><b>关闭游戏</b><p>退出当前应用，回到桌面。</p></div>
        <button class="sub-pill" type="button" data-lact="quit" ${hasBridge ? '' : 'disabled'}>关闭</button></div>
    </div>
    ${hasBridge ? '' : '<p class="sub-doc">当前为网页版，以上功能仅 APK 内可用。</p>'}
    <div class="sub-card" id="lsConfirm" hidden>
      <div class="sub-row"><div><b id="lsConfirmTitle">确定要清理缓存吗？</b><p id="lsConfirmDesc">只清空浏览器临时缓存，不碰存档、设置与已下载内容。</p></div></div>
      <div class="sub-row" style="margin-top:3%;justify-content:flex-end;gap:8px;">
        <button class="sub-pill" type="button" id="lsConfirmCancel">取消</button>
        <button class="sub-pill primary" type="button" id="lsConfirmOk" data-lconfirm="cache">确认清理</button>
      </div>
    </div>
    <div id="lsActMsg" class="sub-doc" aria-live="polite"></div>` });
  const msg = $('#lsActMsg');
  const confirmBox = $('#lsConfirm');
  const confirmOk = $('#lsConfirmOk');
  const say = t => { if (msg) msg.textContent = t; };
  const hideConfirm = () => { if (confirmBox) confirmBox.hidden = true; };
  const CONFIRM_TEXT = {
    repair: { title: '确定要重新解包资源吗？', desc: '正在游玩的页面会重载，存档和设置不会丢。', ok: '确认修复' },
    cache:  { title: '确定要清理缓存吗？', desc: '只清空浏览器临时缓存，不碰存档、设置与已下载内容。', ok: '确认清理' },
    quit:   { title: '确定要关闭游戏吗？', desc: '退出当前应用，回到桌面。', ok: '确认关闭' }
  };
  $('#lsConfirmCancel')?.addEventListener('click', () => { hideConfirm(); say(''); });
  confirmOk?.addEventListener('click', () => {
    const act = confirmOk.dataset.lconfirm;
    hideConfirm();
    if (!act) return;
    try {
      if (act === 'repair') {
        const r = window.ZBMain.repair();
        if (r === 'ok' || r === 'repairing') {
          say('正在重新解包修复资源，完成后会自动进入游戏（存档和设置不会丢）…');
          const b = $('#lsBody [data-lact="repair"]'); if (b) b.disabled = true;
        } else {
          say('修复失败：' + r);
        }
      } else if (act === 'cache') {
        const r = window.ZBMain.clearCache();
        say(r === 'ok' ? '缓存已清理。' : '清理失败：' + r);
      } else {
        say('正在关闭…');
        window.ZBMain.quit();
      }
    } catch (e) { say('操作失败：' + e); }
  });
  $$('#lsBody [data-lact]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.lact;
      const t = CONFIRM_TEXT[act];
      if (!t || !confirmBox) return;
      $('#lsConfirmTitle').textContent = t.title;
      $('#lsConfirmDesc').textContent = t.desc;
      confirmOk.dataset.lconfirm = act;
      confirmOk.textContent = t.ok;
      confirmBox.hidden = false;
      say('');
      // 确认条在「关闭游戏」下方，滚动到可见位置，避免小屏看不见
      confirmBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  });
}

async function openApp(app) {
  if (app === 'update' || app === 'notice') {
    // 与游戏内公告页的「更新日志」页签同一份数据（V1 CHANGELOG），md 同款渲染
    const logs = allNotices().filter(n => n.kind === '更新日志');
    openLauncherSub({ title: '更新日志', body: logs.map(n =>
      `<div class="sub-card">${md(n.body)}</div>`).join('') });
  } else {
    openLauncherSettings();
  }
}

/* 适龄说明：V1 原文逐字照录 */
function openAgeNote() {
  openLauncherSub({ title: '游戏适龄提示', body: `
    <p>【适龄级别】<b> 16+</b>（建议十六周岁及以上用户使用）</p>
    <p>【游戏类型】 文字冒险 / 校园日常 / 剧情解谜</p>
    <p>【核心内容说明】<br>
    本作是一款以现代虚拟校园为背景的剧情向游戏。故事围绕学生面对学校制度安排时的日常生活、人际交往与个人选择展开。<br>
    游戏内容包含轻度校园竞争压力、群体社交氛围探讨，以及主角针对规则进行的非暴力的调查与记录。不包含血腥暴力、恐怖惊悚、色情低俗或任何现实中的违法犯罪引导。本作旨在通过虚构的剧情体验，引导玩家思考规则、尊重他人边界以及合理表达诉求。</p>
    <p>【温馨提示】本作故事及学校、人物均为虚构创作，请勿与现实对号入座。请合理安排游戏时间，享受健康生活。建议未成年人在家长的监护或指导下进行游戏。</p>` });
}

function bind() {
  $$('[data-icon]').forEach(el => { el.innerHTML = iconSvg(el.dataset.icon); });
  // 主人终版启动链：启动器 → 黑屏加载+作者署名 → 异环加载页 → 开始界面 → 点开始 → 黑屏加载 → 作者/警告/logo → 主界面。
  // 全部在 game.html 里用状态机跑，不跳独立 loading 页（保持音乐/存档状态连续）。
  // 打包版游戏是 game.html，源码版是 index.html，自动适配。
  /* 协议勾选（主人 2026-12-12）：按兼容启动勾选——必须同意用户协议与隐私政策才能进。
     勾选状态存本机 zbnx.agreed；协议正文直接读公告数据源 NOTICES（kind:'协议'）。 */
  const agree = $('#agreeCheck'), enter = $('#btnEnter');
  let agreed = false; try { agreed = localStorage.getItem('zbnx.agreed') === '1'; } catch (e) {}
  // 未勾选时按钮不禁用（禁用就点不动、用户不知道为什么进不去），改由点击弹提示说明
  const syncEnter = () => { if (enter) enter.classList.toggle('needs-agree', !agree?.checked); };
  if (agree) {
    agree.checked = agreed;
    agree.addEventListener('change', () => {
      try { localStorage.setItem('zbnx.agreed', agree.checked ? '1' : '0'); } catch (e) {}
      syncEnter();
    });
  }
  syncEnter();
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-open-agreement]');
    if (a) {
      e.preventDefault();
      const n = noticeById(a.dataset.openAgreement);
      if (n) openLauncherSub({ title: n.title, body: `<div class="sub-doc">${n.html}</div>` });
      return;
    }
    const ok = e.target.closest('[data-agree-update]');
    if (ok) {
      saveAgreementRev(agreementRev());
      agreed = true;
      if (agree) agree.checked = true;
      try { localStorage.setItem('zbnx.agreed', '1'); } catch (err) {}
      syncEnter();
      closeLauncherSub();
      if (!betaApproved()) setTimeout(openBetaCodeGate, 260);
    }
  });
  $('#btnEnter')?.addEventListener('click', () => {
    if (needsAgreementUpdate(agreed)) { openAgreementUpdate(); return; }
    if (!agree?.checked) {
      openLauncherSub({ title: '需要先同意协议', body: '<p class="sub-doc">请先勾选「我已阅读并同意《用户协议》和《隐私政策》」，再进入游戏。</p>' });
      return;
    }
    saveAgreementRev(agreementRev());
    if (!betaApproved()) { openBetaCodeGate(); return; }
    enterGame();
  });
  $('#lsClose')?.addEventListener('click', closeLauncherSub);
  $('#launcherSub')?.addEventListener('click', e => {
    if (e.target === $('#launcherSub')) closeLauncherSub();  // 点遮罩关闭，同样有淡出
  });
  $('#ageBadge')?.addEventListener('click', openAgeNote);
  document.querySelectorAll('[data-app]').forEach(b => {
    b.addEventListener('click', () => openApp(b.dataset.app));
  });
  $('.launcher-triple')?.addEventListener('click', () => openApp('settings'));
  if (needsAgreementUpdate(agreed)) openAgreementUpdate();
  fillData();
}
bind();
