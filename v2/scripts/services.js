/* =========================================================
   v2 服务接口预留
   ---------------------------------------------------------
   主人要求：留 git 更新、热更新、后续服务器（公告等）接口。
   现在用本地数据实现；将来接服务器只改这里，界面不动。
   接口与 UI 解耦——所有界面通过 services.* 取数据。
   ========================================================= */

/* =========================================================
   更新源配置（2026-12-25 官网部署后启用 Git 更新源）：
   · baseUrls 指向 GitHub Pages 上的静态 version.json，只做版本比对，不上传任何用户信息。
   · releaseUrl 指向 GitHub Releases 最新页，供更新提示与「关于」跳转。
   · 界面与启动链一行不用改；要换托管位置只改这里。
   ========================================================= */
const CONFIG_UPDATE = {
  repo: 'baoliaojiang/not-my-weekend',
  releaseUrl: 'https://github.com/baoliaojiang/not-my-weekend/releases/latest',
  baseUrls: ['https://baoliaojiang.github.io/not-my-weekend/update/']
};
/* 源码页在 v2/：先读 ../dist/version.json；打包页在 www 根：直接读 ./version.json。
   顺序选错会先发一个必定 404 的请求，控制台一片红。 */
const PACKAGED = (typeof window !== 'undefined') && (window.__ZB_ASSET_PREFIX === './' || /game\.html|\/www\/$/.test(location.pathname));
const LOCAL_VERSION_PATHS = PACKAGED ? ['./version.json'] : ['../dist/version.json', './version.json'];

/* ---------- 更新 / 热更新接口 ----------
   真检查：三个源并发取远端 version.json，谁先回用谁；全失败=离线，不卡启动。
   返回字段同时兼容 boot.js 的检查流程：
     { ok, kind:'none'|'content'|'shell'|'both', current, latest, shell, shellMin,
       notes, size, www, url, remote } */
/** 读本地 version.json：APK 跑在 file:// 下，Android WebView 禁止 fetch(file://…)
    （MuMu 实机日志抓到）。打包时 make-www.mjs 会内联 window.__ZB_VERSION__，
   这里优先读它；网页版仍按原路径 fetch，行为不变。 */
async function readLocalVersion(paths) {
  if (typeof window !== 'undefined' && window.__ZB_VERSION__) return window.__ZB_VERSION__;
  if (typeof location !== 'undefined' && location.protocol === 'file:') return null;
  for (const p of paths) {
    try {
      const r = await fetch(p, { cache: 'no-store' });
      if (r.ok) return await r.json();
    } catch (e) {}
  }
  return null;
}

function fetchJson(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { signal: ctrl.signal, cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .finally(() => clearTimeout(t));
}

function raceVersion(bases, ms) {
  if (!bases.length) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false, pending = bases.length;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    const hard = setTimeout(() => done(null), ms + 500);
    for (const base of bases) {
      fetchJson(base + 'version.json', ms).then((got) => {
        pending--;
        if (settled) return;
        if (got && got.content) { clearTimeout(hard); done({ data: got, base }); return; }
        if (pending === 0) { clearTimeout(hard); done(null); }
      }).catch(() => { pending--; if (!settled && pending === 0) { clearTimeout(hard); done(null); } });
    }
  });
}

/** 版本比较：a>b 返回正数，相等 0，a<b 负数。只看数字段。 */
function cmp(a, b) {
  const pa = String(a || '').replace(/^v/, '').split(/[.\-]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/, '').split(/[.\-]/).map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

export const UpdateService = {
  config: CONFIG_UPDATE,
  /** 真检查远端版本，按 content/shell 分流。
      未配置更新源（baseUrls 为空）→ 无脑继续，返回 none，不发任何网络请求。 */
  async check() {
    if (!CONFIG_UPDATE.baseUrls || !CONFIG_UPDATE.baseUrls.length) {
      const local = await readLocalVersion(LOCAL_VERSION_PATHS);
      let cur = local?.content || '0.7.3.0';
      return { ok: true, kind: 'none', current: cur, latest: cur,
        notes: '', url: '', offline: false, noSource: true };
    }
    const local = await readLocalVersion(LOCAL_VERSION_PATHS);
    const cur = local?.content || '0.7.3.0';
    const curShell = local?.shell || cur;

    const picked = await raceVersion(CONFIG_UPDATE.baseUrls, 3500);
    if (!picked) {
      return { ok: false, kind: 'none', current: cur, latest: cur,
        notes: [], url: CONFIG_UPDATE.releaseUrl, offline: true };
    }
    const data = picked.data;
    const shellMin = data.shellMin || data.shell || '0.0.0';
    const gate = cmp(shellMin, data.shell || shellMin) > 0 ? (data.shell || shellMin) : shellMin;
    const contentNewer = cmp(data.content, cur) > 0;
    const shellTooOld = cmp(curShell, gate) < 0;
    const kind = contentNewer && shellTooOld ? 'both'
      : contentNewer ? 'content' : shellTooOld ? 'shell' : 'none';

    let absWww = data.www || '';
    try { absWww = new URL(absWww, picked.base).href; } catch (e) {}
    data.www = absWww;
    return {
      ok: true, kind,
      current: cur, latest: data.content, shell: data.shell, shellMin,
      notes: Array.isArray(data.notes) ? data.notes.join('\n') : (data.notes || ''),
      size: data.size, www: absWww, url: CONFIG_UPDATE.releaseUrl,
      remote: data
    };
  },
  /** 热更新：外壳有桥就真下载；网页环境如实返回"刷新即可"，不假装成功 */
  async applyHotUpdate(pkg) {
    try {
      if (window.ZBUpdate && typeof window.ZBUpdate.download === 'function') {
        const r = await window.ZBUpdate.download(pkg.www, pkg.sha256);
        return r && r.ok ? { ok: true } : { ok: false, reason: (r && r.reason) || 'download-failed' };
      }
    } catch (e) {}
    // 网页版没有外壳桥，热更覆盖不到正在运行的页面 → 如实告知
    return { ok: false, reason: 'no-shell' };
  }
};

/* ---------- 公告 / 服务器接口（预留） ---------- */
/* =========================================================
   服务器接入预留（主人 2026-12-12）：所有未来可能接后端的端点集中在这里。
   现在全部留空 = 纯本地模式，不发任何请求；将来填 base 与路径即启用，
   界面与游戏逻辑不用改（各 Service 内部判断 hasServer()）。
   端口说明：base 填协议+域名+端口，例如 https://api.example.com:8443
   ========================================================= */
export const SERVER_CONFIG = {
  base: '',                      // 服务器根地址（含端口），空=未配置=本地模式
  endpoints: {
    version:  '/api/version',    // 版本检查
    notices:  '/api/notices',    // 公告
    mail:     '/api/mail',       // 系统邮件
    redeem:   '/api/redeem',     // 兑换码校验
    save:     '/api/save',       // 云存档（将来）
    auth:     '/api/auth',       // 账号登录（将来）
    feedback: '/api/feedback',   // 问题反馈（将来）
    report:   '/api/report'      // 埋点/崩溃上报（将来，默认关闭）
  },
  /** 是否已配置服务器 */
  hasServer() { return !!(this.base && String(this.base).trim()); },
  /** 拼完整 URL；未配置返回空串，调用方据此走本地回退 */
  url(name) {
    if (!this.hasServer()) return '';
    return String(this.base).replace(/\/$/, '') + (this.endpoints[name] || '');
  }
};

export const NoticeService = {
  /** 拉公告列表。现在读本地 notices，将来改成 fetch(api/notices) */
  async list() {
    // 预留：配置了服务器就先拉远端，失败静默回退本地公告（不影响玩家）
    const url = SERVER_CONFIG.url('notices');
    if (url) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3500);
        const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
        clearTimeout(t);
        if (r.ok) {
          const data = await r.json();
          if (Array.isArray(data) && data.length) return data;
        }
      } catch (e) { /* 远端不可用→回退本地 */ }
    }
    try {
      const m = await import('../scripts/data/notices.js');
      return m.NOTICES || m.default || [];
    } catch (e) { return []; }
  },
  /** 拉单条公告正文 */
  async get(id) {
    const all = await this.list();
    return all.find(n => n.id === id) || null;
  }
};

/* ---------- Git 版本信息（预留） ---------- */
export const GitService = {
  async info() {
    const local = await readLocalVersion(LOCAL_VERSION_PATHS);
    let tag = local?.content || '0.7.3.0';
    return { repo: CONFIG_UPDATE.repo, branch: 'ui-liquid-glass', tag };
  }
};
