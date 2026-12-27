/* v2 启动器：接真实数据源（version.json + V1 公告 NOTICES + localStorage），与游戏本体分离 */
import { loadVersion, getProgress, getResources, getPlayerIdentity, BETA_CODES } from './data.js';
import { iconSvg } from './icons.js';
/* 公告统一走 notice-source：启动器和游戏内公告页同一数据源、同一 md 渲染器。
   之前启动器直接读 NOTICES 并把 md 塞进 <pre>，加粗变成裸星号、两边内容也对不上。 */
import { feedOf, allNotices, noticeById, md } from './notice-source.js';
import { UpdateService } from './services.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* 协议更新确认（合规要求：协议修订后必须让用户先确认再进入游戏）。
   用户协议+个人信息保护政策的版本标记存 zbnx.agreement.rev，
   小范围测试保密协议单独勾选、版本标记存 zbnx.ndis.rev，改日期即触发新一次确认；
   每次修订同步更新 AGREEMENT_UPDATE_NOTES，说明本次具体改了什么。 */
const AGREEMENT_REV_KEY = 'zbnx.agreement.rev';
const NDA_REV_KEY = 'zbnx.ndis.rev';
const NDA_AGREED_KEY = 'zbnx.nda.agreed';
const AGREEMENT_UPDATE_NOTES = [
  '《游戏使用许可及服务协议》扩充为「重要须知 + 19 章」，补齐定义与知识产权、授权六要素、禁止行为、八条加粗免责特别提示、单机与测试画面规则、不可抗力、变更生效与效力条款；明确当前测试免费非商业、未来收费时测试用户及有资格用户可继续免费游玩。',
  '《个人信息保护政策》扩充为「加粗特别提示 + 11 章」，新增本机 zbnx.* 存储键对照表、第三方人工智能服务与 Cookie 独立章节、您的权利五款与未成年人提示；如实写明设置已支持导出运行日志 / 设置 / 存档（仅内存环形缓冲、不自动上传），并写清日志仅含告警/报错类型状态与堆栈、环境/视口摘要（不含完整 UA、IP 或设备唯一标识）、仅键名的本机键清单与脱敏设置摘要，API Key、搜索 Key、接口地址查询凭据与自定义提示词正文自动打码，不记录对话正文、请求体与存档内容；导出默认保存到「下载」文件夹并提示具体位置（EXE 可在保存对话框另选）。',
  '《游戏使用许可及服务协议》第三条与第六条明确：禁止性规定不适用于 LICENSE 第一条已授予的引擎代码学习、修改、非商业复用与再分发，就引擎代码而言以 LICENSE 为准。',
  '新增独立《小范围测试保密协议》：保密对象限定为未在公开代码仓库发布的非代码内容（未公开剧情、立绘、美术、未修复漏洞等），官方渠道与提交反馈（含运行日志）两处豁免，保密期为签订起三年或至正式公开发布之日止（以较早者为准），违约赔偿实际损失及合理维权费用；启动器单独勾选生效。',
  '一般变更以公告通知；涉及收费、扩大数据处理范围、变更保密义务等重大权益变更，以启动器弹窗展示要点并需您再次勾选确认，未确认前不视为接受新条款（zbnx.agreement.rev / zbnx.ndis.rev）。'
];
const agreementRev = () => [noticeById('user-agreement')?.date, noticeById('privacy-policy')?.date]
  .filter(Boolean).join('|');
const savedAgreementRev = () => { try { return localStorage.getItem(AGREEMENT_REV_KEY) || ''; } catch (e) { return ''; } };
const saveAgreementRev = rev => { try { localStorage.setItem(AGREEMENT_REV_KEY, rev); } catch (e) {} };
const needsAgreementUpdate = agreed => {
  const rev = agreementRev();
  return !!(agreed && rev && savedAgreementRev() !== rev);
};
const ndaRev = () => noticeById('test-nda')?.date || '';
const ndaAgreed = () => { try { return localStorage.getItem(NDA_AGREED_KEY) === '1'; } catch (e) { return false; } };
const savedNdaRev = () => { try { return localStorage.getItem(NDA_REV_KEY) || ''; } catch (e) { return ''; } };
const saveNdaRev = rev => { try { localStorage.setItem(NDA_REV_KEY, rev); } catch (e) {} };
const needsNdaUpdate = () => !!(ndaAgreed() && ndaRev() && savedNdaRev() !== ndaRev());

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
  subReturnTo = null;
  const notes = AGREEMENT_UPDATE_NOTES.map(t => `<li>${t}</li>`).join('');
  openLauncherSub({
    title: '协议更新确认',
    body: `<div class="sub-doc" style="white-space:normal">
      <p><strong>《游戏使用许可及服务协议》《个人信息保护政策》与《小范围测试保密协议》已于 2026年12月27日更新。</strong>请先阅读本次变更要点，确认后再进入游戏；未确认前不视为接受新条款。</p>
      <ul class="md-ul">${notes}</ul>
      <p>可点击下方按钮逐份查阅协议全文；点击「我已阅读并同意更新后的协议」即视为对包括《小范围测试保密协议》在内的三份协议逐项确认，并同步勾选启动器对应选项。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        <button class="sub-pill" type="button" data-open-agreement="user-agreement">查看使用许可协议</button>
        <button class="sub-pill" type="button" data-open-agreement="privacy-policy">查看个人信息保护政策</button>
        <button class="sub-pill" type="button" data-open-agreement="test-nda">查看测试保密协议</button>
        <button class="sub-pill primary" type="button" data-agree-update="1">我已阅读并同意更新后的协议</button>
      </div>
    </div>`
  });
}

/* ---------- 静默检查更新：启动器显示版本号，有新版本弹窗分流 ----------
   静默：不弹加载提示、不卡启动，网络失败按离线处理；
   弹窗时机：必须协议已确认、内测码已通过、当前无其他弹窗，避免覆盖协议确认导致跳过。
   · 大更新 shell/both：展示更新日志 → 跳浏览器 GitHub Releases 下载新客户端；
   · 热更新 content：展示更新日志 → 提示进入游戏后在加载页完成更新。 */
let pendingUpdate = null;
let updatePrompted = false;
const escHtml = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function silentCheckUpdate() {
  try {
    const pkg = await UpdateService.check();
    if (!pkg || pkg.offline || pkg.kind === 'none') return;
    pendingUpdate = pkg;
    tryShowUpdatePrompt();
  } catch (e) { /* 静默失败，不打扰启动 */ }
}

function tryShowUpdatePrompt() {
  if (!pendingUpdate || updatePrompted) return;
  const box = $('#launcherSub');
  if (!box || !box.hidden) return;
  let agreedFlag = false;
  try { agreedFlag = localStorage.getItem('zbnx.agreed') === '1'; } catch (e) {}
  if (needsAgreementUpdate(agreedFlag) || needsNdaUpdate() || !betaApproved()) return;
  updatePrompted = true;
  const pkg = pendingUpdate;
  pendingUpdate = null;
  openUpdatePrompt(pkg);
}

function openUpdatePrompt(pkg) {
  const isHot = pkg.kind === 'content';
  const notes = String(pkg.notes || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const notesHtml = notes.length
    ? `<ul class="md-ul">${notes.map(t => `<li>${escHtml(t)}</li>`).join('')}</ul>`
    : '<p class="sub-doc">本次更新以稳定性改进为主。</p>';
  openLauncherSub({
    title: isHot ? '发现新版本（可热更新）' : '发现新版本（需要安装）',
    body: `<div class="sub-doc" style="white-space:normal">
      <p><strong>当前 v${escHtml(pkg.current)} → 新版本 v${escHtml(pkg.latest)}</strong></p>
      <p>${isHot
        ? '这次是内容更新，进入游戏后会在加载页提示并下载，不必重装客户端。'
        : '这次更新涉及客户端程序，热更新覆盖不到，请前往下载页获取新安装包；存档保存在本机，不会丢失。'}</p>
      ${notesHtml}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        <button class="sub-pill" type="button" id="updLater">稍后</button>
        <button class="sub-pill primary" type="button" id="updAction">${isHot ? '进入游戏后更新' : '前往下载'}</button>
      </div>
    </div>`
  });
  document.getElementById('updLater')?.addEventListener('click', closeLauncherSub);
  document.getElementById('updAction')?.addEventListener('click', () => {
    if (isHot) {
      closeLauncherSub();
      $('#btnEnter')?.click();
    } else {
      const url = pkg.url || UpdateService.config.releaseUrl;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      closeLauncherSub();
    }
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
  const verEl = $('#launcherVer');
  if (verEl) verEl.textContent = 'v' + (v.content || v.shell || '0.7.3.0');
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
/* 从「协议更新确认」钻进协议全文时记住来源页：协议页的 ❌ / 点遮罩返回更新确认，
   而不是直接关窗跳过确认；正常从启动器看协议时不设此值，❌ 照旧返回启动器。 */
let subReturnTo = null;
function openLauncherSub({ title, body, keepReturn }) {
  const box = $('#launcherSub');
  if (!box) return;
  if (!keepReturn) subReturnTo = null;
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
    tryShowUpdatePrompt();
  }, 220);
}
/* 协议页的关闭统一走这里：有来源页就返回来源页，没有才真正关闭弹窗 */
function dismissLauncherSub() {
  if (subReturnTo) {
    const back = subReturnTo;
    subReturnTo = null;
    openLauncherSub({ ...back, keepReturn: true });
    return;
  }
  closeLauncherSub();
}

/* 启动器设置：三个真功能，全部走游戏内确认，不用原生弹窗。
   APK 里 ZBMain 是壳层桥（修复/关闭/清缓存）；网页版没有桥就明确说明，不假装成功。 */
const LAUNCHER_CONFIRM = {
  repair: { title: '确定要重新解包资源吗？', desc: '正在游玩的页面会重载，存档和设置不会丢。', ok: '确认修复' },
  cache:  { title: '确定要清理缓存吗？', desc: '只清空浏览器临时缓存，不碰存档、设置与已下载内容。', ok: '确认清理' },
  quit:   { title: '确定要关闭游戏吗？', desc: '退出当前应用，回到桌面。', ok: '确认关闭' }
};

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
    ${hasBridge ? '' : '<p class="sub-doc">当前环境无原生外壳桥，以上功能仅完整安装包内可用。</p>'}
    <div id="lsActMsg" class="sub-doc" aria-live="polite"></div>` });
  $$('#lsBody [data-lact]').forEach(btn => {
    btn.addEventListener('click', () => openLauncherConfirm(btn.dataset.lact));
  });
}

/* 独立确认弹窗：点「清理 / 修复 / 关闭」后另起一屏居中确认，不挤在设置页底部 */
function openLauncherConfirm(act) {
  const t = LAUNCHER_CONFIRM[act];
  if (!t) return;
  openLauncherSub({
    title: t.title,
    body: `<div class="sub-card" style="max-width:440px;margin:8% auto;">
      <p class="sub-doc" style="text-align:center;">${t.desc}</p>
      <div class="sub-row" style="margin-top:6%;justify-content:center;gap:10px;">
        <button class="sub-pill" type="button" id="lcCancel">取消</button>
        <button class="sub-pill primary" type="button" id="lcOk">${t.ok}</button>
      </div>
    </div>`
  });
  document.getElementById('lcCancel')?.addEventListener('click', openLauncherSettings);
  document.getElementById('lcOk')?.addEventListener('click', () => {
    let result = '';
    try {
      if (act === 'repair') {
        const r = window.ZBMain.repair();
        result = (r === 'ok' || r === 'repairing')
          ? '正在重新解包修复资源，完成后会自动进入游戏（存档和设置不会丢）…'
          : '修复失败：' + r;
      } else if (act === 'cache') {
        const r = window.ZBMain.clearCache();
        result = r === 'ok' ? '缓存已清理。' : '清理失败：' + r;
      } else {
        openLauncherSettings();
        const m = $('#lsActMsg'); if (m) m.textContent = '正在关闭…';
        window.ZBMain.quit();
        return;
      }
    } catch (e) { result = '操作失败：' + e; }
    openLauncherSettings();
    const m = $('#lsActMsg');
    if (m) m.textContent = result;
    if (act === 'repair') {
      const b = $('#lsBody [data-lact="repair"]'); if (b) b.disabled = true;
    }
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
  /* 协议勾选（2026-12-27 合规升级）：两个独立勾选框——
     ①《游戏使用许可及服务协议》+《个人信息保护政策》→ zbnx.agreed / zbnx.agreement.rev
     ②《小范围测试保密协议》单独勾选 → zbnx.nda.agreed / zbnx.ndis.rev
     协议正文直接读公告数据源 NOTICES（kind:'协议'）。 */
  const agree = $('#agreeCheck'), nda = $('#ndaCheck'), enter = $('#btnEnter');
  let agreed = false; try { agreed = localStorage.getItem('zbnx.agreed') === '1'; } catch (e) {}
  let ndaOk = ndaAgreed();
  // 未勾选时按钮不禁用（禁用就点不动、用户不知道为什么进不去），改由点击弹提示说明
  const syncEnter = () => { if (enter) enter.classList.toggle('needs-agree', !agree?.checked || !nda?.checked); };
  if (agree) {
    agree.checked = agreed;
    agree.addEventListener('change', () => {
      try { localStorage.setItem('zbnx.agreed', agree.checked ? '1' : '0'); } catch (e) {}
      syncEnter();
    });
  }
  if (nda) {
    nda.checked = ndaOk;
    nda.addEventListener('change', () => {
      ndaOk = nda.checked;
      try { localStorage.setItem(NDA_AGREED_KEY, ndaOk ? '1' : '0'); } catch (e) {}
      syncEnter();
    });
  }
  syncEnter();
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-open-agreement]');
    if (a) {
      e.preventDefault();
      const box = $('#launcherSub');
      // 仅从「协议更新确认」点进协议全文时记下来源，保证 ❌ 退回确认页而非跳过
      const fromUpdate = (!box.hidden && $('#lsTitle').textContent === '协议更新确认')
        ? { title: $('#lsTitle').textContent, body: $('#lsBody').innerHTML }
        : null;
      const n = noticeById(a.dataset.openAgreement);
      if (n) {
        openLauncherSub({ title: n.title, body: `<div class="sub-doc">${n.html}</div>` });
        if (fromUpdate) subReturnTo = fromUpdate;
      }
      return;
    }
    const ok = e.target.closest('[data-agree-update]');
    if (ok) {
      subReturnTo = null;
      saveAgreementRev(agreementRev());
      saveNdaRev(ndaRev());
      agreed = true; ndaOk = true;
      if (agree) agree.checked = true;
      if (nda) nda.checked = true;
      try {
        localStorage.setItem('zbnx.agreed', '1');
        localStorage.setItem(NDA_AGREED_KEY, '1');
      } catch (err) {}
      syncEnter();
      closeLauncherSub();
      if (!betaApproved()) setTimeout(openBetaCodeGate, 260);
    }
  });
  $('#btnEnter')?.addEventListener('click', () => {
    if (needsAgreementUpdate(agreed) || needsNdaUpdate()) { openAgreementUpdate(); return; }
    if (!agree?.checked) {
      openLauncherSub({ title: '需要先同意协议', body: '<p class="sub-doc">请先勾选「我已阅读并同意《游戏使用许可及服务协议》和《个人信息保护政策》」，再进入游戏。</p>' });
      return;
    }
    if (!nda?.checked) {
      openLauncherSub({ title: '需要先同意测试保密协议',
        body: '<p class="sub-doc">当前为小范围测试，请单独勾选「我已单独阅读并同意《小范围测试保密协议》」，或点击下方按钮查阅全文后再进入游戏。</p><div style="margin-top:12px;"><button class="sub-pill" type="button" data-open-agreement="test-nda">查看测试保密协议</button></div>' });
      return;
    }
    saveAgreementRev(agreementRev());
    saveNdaRev(ndaRev());
    try {
      localStorage.setItem('zbnx.agreed', '1');
      localStorage.setItem(NDA_AGREED_KEY, '1');
    } catch (err) {}
    if (!betaApproved()) { openBetaCodeGate(); return; }
    enterGame();
  });
  $('#lsClose')?.addEventListener('click', dismissLauncherSub);
  $('#launcherSub')?.addEventListener('click', e => {
    if (e.target === $('#launcherSub')) dismissLauncherSub();  // 点遮罩同样先返回来源页
  });
  $('#ageBadge')?.addEventListener('click', openAgeNote);
  document.querySelectorAll('[data-app]').forEach(b => {
    b.addEventListener('click', () => openApp(b.dataset.app));
  });
  $('.launcher-triple')?.addEventListener('click', () => openApp('settings'));
  if (needsAgreementUpdate(agreed) || needsNdaUpdate()) openAgreementUpdate();
  fillData();
  silentCheckUpdate();
}
bind();
