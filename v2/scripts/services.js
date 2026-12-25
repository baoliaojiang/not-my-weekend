/* =========================================================
   v2 服务接口预留
   ---------------------------------------------------------
   主人要求：留 git 更新、热更新、后续服务器（公告等）接口。
   现在用本地数据实现；将来接服务器只改这里，界面不动。
   接口与 UI 解耦——所有界面通过 services.* 取数据。
   ========================================================= */

/* =========================================================
   更新源配置（2026-12-25 官网部署后启用多 Git 镜像）：
   · baseUrls 按顺序逐个尝试，第一个成功返回 version.json 的镜像即为本次更新源；
     国内优先 jsDelivr CDN，海外可直连 GitHub Pages / raw。
   · 只做版本比对，不上传任何用户信息；全部失败按离线处理，不卡启动。
   · releaseUrl 指向 GitHub Releases 最新页，供更新提示与「关于」跳转。
   ========================================================= */
const CONFIG_UPDATE = {
  repo: 'baoliaojiang/not-my-weekend',
  releaseUrl: 'https://github.com/baoliaojiang/not-my-weekend/releases/latest',
  baseUrls: [
    'https://cdn.jsdelivr.net/gh/baoliaojiang/not-my-weekend@gh-pages/update/',
    'https://baoliaojiang.github.io/not-my-weekend/update/',
    'https://fastly.jsdelivr.net/gh/baoliaojiang/not-my-weekend@gh-pages/update/',
    'https://raw.githubusercontent.com/baoliaojiang/not-my-weekend/gh-pages/update/'
  ]
};
/* 源码页在 v2/：先读 ../dist/version.json；打包页在 www 根：直接读 ./version.json。
   顺序选错会先发一个必定 404 的请求，控制台一片红。 */
const PACKAGED = (typeof window !== 'undefined') && (window.__ZB_ASSET_PREFIX === './' || /game\.html|\/www\/$/.test(location.pathname));
const LOCAL_VERSION_PATHS = PACKAGED ? ['./version.json'] : ['../dist/version.json', './version.json'];

/* ---------- 更新 / 热更新接口 ----------
   真检查：多个 Git 镜像按顺序逐个取 version.json，第一个成功即用；全失败=离线，不卡启动。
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

/* 按顺序逐个试镜像：第一个拿到有效 version.json 的即为本次更新源，
   之后不再请求其余镜像；全部失败返回 null（离线处理，不卡启动）。 */
async function firstWorkingVersion(bases, ms) {
  for (const base of bases) {
    try {
      const got = await fetchJson(base + 'version.json', ms);
      if (got && got.content) return { data: got, base };
    } catch (e) {}
  }
  return null;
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

    const picked = await firstWorkingVersion(CONFIG_UPDATE.baseUrls, 1500);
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
      size: data.size, www: absWww, sha256: data.sha256 || '', url: CONFIG_UPDATE.releaseUrl,
      remote: data
    };
  },
  /** 热更新：安卓桥 ZBUpdate.download(json) 只收一个 JSON 字符串（含 www/sha256），
      异步完成后回调 window.__ZB_update_done(resultJson)；旧实现误传两个参数且直接 await
      void 返回值，导致加载页「立即更新」永远失败＝走过场。这里按桥契约真下载并等回调。
      网页环境如实返回 no-shell，由界面提示刷新，不假装成功。 */
  async applyHotUpdate(pkg) {
    try {
      if (window.ZBUpdate && typeof window.ZBUpdate.download === 'function') {
        const payload = JSON.stringify({ www: pkg.www, sha256: pkg.sha256 || '' });
        const raw = window.ZBUpdate.download(payload);
        let r = null;
        if (raw && typeof raw.then === 'function') {
          r = await raw;
        } else {
          r = await new Promise((resolve) => {
            const prev = window.__ZB_update_done;
            let settled = false;
            const timer = setTimeout(() => {
              if (settled) return;
              settled = true;
              window.__ZB_update_done = prev;
              resolve(null);
            }, 90000);
            window.__ZB_update_done = (txt) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              window.__ZB_update_done = prev;
              try { resolve(typeof txt === 'string' ? JSON.parse(txt) : txt); }
              catch (e) { resolve(null); }
            };
          });
        }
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
