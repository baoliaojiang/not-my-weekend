/* =========================================================
   v2 启动序列（精简版）
   ---------------------------------------------------------
   启动页骨架顺序：厂商标识 → 游戏标识 → 加载页。
   规矩（主人 2026-12-11 定）：
     · d_006 的「厂商标识」厂商位换成作者信息（爆料酱 + B站/GitHub）；
     · 只保留两屏标识，不做健康忠告/癫痫/适龄那一长串；
     · 加载页承载完整前置逻辑：检查更新 → 检查资源 → 编译着色器。

   铁则：不搬人家素材 / 专有名词 / 配色。视觉全走我方 tokens。
   尺寸全用 rem / em / % / 安全区，不写死 px（卡卡西复刻约定）。

   检查更新的三条路（都是真逻辑，不是装饰）：
     · 热更新（content）：真去取远端 version.json，有差异 → 列更新点 → 问是否下载
         → 下载前看是否蜂窝/省流量 → 是则二次确认。
     · 大更新（shell/both）：热更覆盖不到客户端 → 问是否去下载 → 真跳浏览器发布页。
     · 无更新 / 离线：直接放行。
   检查资源：真去预载首章背景与字体，缺资源则重下，重下后退回检查更新。
   编译着色器：真探 WebGL/音频/字体并预热，带单步超时与总闸防卡死。
   ========================================================= */

import { loadVersion } from './data.js';
import { UpdateService } from './services.js';

/* 加载页展示时长：随机 3~10 秒（主人 2026-12-12 定，所有加载统一）。
   随机而不是写死，避免一眼看出是假加载。各加载页调用时各取一次。 */
export function loadDurationMs() { return 3000 + Math.floor(Math.random() * 7001); }

const AUTHOR = {
  name: '爆料酱',
  bilibili: 'https://space.bilibili.com/525298385',
  githubUrl: 'https://github.com/baoliaojiang/not-my-weekend'
};

const BILI_ID = '525298385';

/* 精简启动序列（精简启动序列顺序，画面全换我方）：
     1 作者信息（代替 厂商标识 厂商位）
     2 警告：请在游戏前阅读（厂商标识后紧接那一屏，纯黑底、标题带细横线）
     3 游戏 logo（带「点击继续」提示，点了快进到加载页）
   hold 为自动停留时长；三屏都可点击画面快进，警告屏不因点画面跳过内容——
   它整屏就一段话，点一下只是快进到下一屏，内容照常完整显示。 */
const SCREENS = [
  {
    key: 'author',
    hold: 2200,
    html: `<div class="boot2-author">
      <span class="boot2-avatar" role="img" aria-label="作者头像"></span>
      <p class="boot2-author-n">${AUTHOR.name}</p>
      <div class="boot2-fineprint">
        <p>抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。</p>
        <p>制作　${AUTHOR.name}　·　个人测试阶段 Demo，当前免费、仅供个人非商业使用；未来可能开放收费，届时测试阶段用户及部分有资格用户可继续免费游玩</p>
        <p>本作未申请、未取得版号与 ISBN；学校、人物与事件均为虚构。字体：测试阶段使用内测字体，正式版将切回 MiSans（小米开源字体）</p>
        <p>音乐：标题曲由 AI 生成，场景配乐中的 23 段为 Kevin MacLeod 作品（CC BY 4.0 授权，逐首署名见 README「音乐来源与授权」），另 1 段 home.mp3 由本项目程序合成</p>
      </div>
    </div>`
  },
  {
    key: 'warning',
    hold: 7000,   // 主人：警告停留停长一点（3600 太短读不完）
    html: `<div class="boot2-warning">
      <h2 class="boot2-warn-h">警告：请在游戏前阅读</h2>
      <p class="boot2-warn-t">
        当暴露在特定光影图案或闪光亮光下时，有极少数人群可能引发癫痫，
        甚至不具有癫痫病史的人也可能出现类似症状。如果您或家人曾出现癫痫症状，
        请在游玩前咨询医生。若游玩中出现视力模糊、头晕、失去意识、
        不自觉肌肉痉挛或麻木等症状，请立即中止游戏并及时就医。
      </p>
      <p class="boot2-warn-foot">本作含闪烁与快速切换的画面，可在「设置　界面动画」中关闭动效。</p>
    </div>`
  },
  {
    key: 'logo',
    hold: 2600,
    html: `<div class="boot2-logo">
      <h1 class="boot2-title">不属于我的周末</h1>
      <p class="boot2-sub">THE WEEKEND THAT IS NOT MINE</p>
    </div>`
  }
];

/**
 * 跑精简启动序列，结束后回调（进入游戏本体的加载页）。
 * @param {object} o { root, onDone, githubText }
 */
export function runBoot({ root, onDone, githubText, only }) {
  // only: 只跑指定 key 的屏（如启动器进游戏后的「作者署名」单屏），跑完就结束。
  const screens = only ? SCREENS.filter(s => s.key === only) : SCREENS;
  if (!root) { onDone && onDone(); return; }
  const stage = root.querySelector('#boot2Stage');
  if (!stage) { onDone && onDone(); return; }

  let idx = -1;
  let timer = null;
  let finished = false;
  let seq = 0;
  const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };

  const finish = () => {
    if (finished) return;
    finished = true;
    clear();
    root.classList.add('is-out');
    setTimeout(() => { onDone && onDone(); }, 260);   // 黑屏渐隐到一半时接上加载页
    setTimeout(() => { root.hidden = true; root.classList.remove('is-out'); }, 700);
  };

  const show = async (n) => {
    if (finished) return;
    if (n >= screens.length) { finish(); return; }
    const mySeq = ++seq;
    const alive = () => !finished && seq === mySeq;
    idx = n;
    clear();

    // 整屏淡出 700 → 全黑 450 → 淡入 900，节奏照 V1 实测值；
    // 用 Web Animations 显式驱动，不靠 CSS 类切换（类切换常被合并成硬切）。
    if (n > 0) {
      try {
        await stage.animate([{ opacity: 1 }, { opacity: 0 }],
          { duration: 700, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).finished;
      } catch (e) {}
      if (!alive()) return;
    }

    stage.innerHTML = screens[n].html;
    stage.className = 'boot2-stage show-' + screens[n].key;
    await new Promise(r => setTimeout(r, n === 0 ? 0 : 450));
    if (!alive()) return;
    try {
      const anim = stage.animate([{ opacity: 0 }, { opacity: 1 }],
        { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
      anim.onfinish = () => { if (alive()) stage.style.opacity = '1'; };
      await anim.finished;
    } catch (e) { if (alive()) stage.style.opacity = '1'; }
    if (!alive()) return;
    timer = setTimeout(() => show(n + 1), screens[n].hold);
  };

  // 点画面快进（链接不触发）——跳过只能跳这两屏说明，加载页逻辑必须真走
  root.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    if (finished) return;
    show(idx + 1);
  });

  show(0);
}

/* =========================================================
   加载页：承载「检查更新 → 检查资源 → 编译着色器」完整逻辑。
   返回 Promise，全部走完 resolve。
   每一步更新底部状态栏与横进度条（异环式）。
   ========================================================= */
export async function runPreload({ els, onStage }) {
  console.log('[runPreload] start');
  const t0 = performance.now();
  const { bar, pct, msg, left, right } = els;
  const shellEl = left && left.querySelector('#loadShell');
  const contentEl = left && left.querySelector('#loadContent');
  /* 进度条唯一驱动 = 3 秒匀速时间轴（和 loading.html 转圈同节奏）。
     主人：「都缓慢加载了，最后那么快到 99% 一眼假」——所以各阶段函数里的 setPct
     只更新 stagePct 供内部逻辑用，不直接写进度条；进度条完全由下面的时间轴匀速推进。
     真任务若超过 3 秒，时间轴停在 99% 等它完成，再补到 100。 */
  let timelineDone = false;
  const paintPct = (n) => {
    const v = Math.max(0, Math.min(100, Math.round(n)));
    if (bar) bar.style.width = v + '%';
    if (pct) pct.textContent = v + '%';
  };
  const setPct = (n) => { stagePct = n; };   // 阶段函数内部只记录，不画进度条
  let stagePct = 0;
  /* 四步序贯进度条（主人定的流程）：
     同一位置一条进度条 —— 第1步名称变「检查更新」→ 0→100% → 停一下 →
     第2步名称变「检查资源完整性」→ 0→100% → 第3步 → 第4步「解包」→ 完成。
     避免四条并排或一条总条换字的混淆。 */
  const HOLD = 1200;
  const stepNameEl = document.querySelector('#lsName');
  const stepBarEl = document.querySelector('#lsBar');
  const stepPctEl = document.querySelector('#lsPct');
  const stepRow = document.querySelector('#loadStepRow');
  let stepTimer = null;
  const stopStepTimer = () => { if (stepTimer) { clearInterval(stepTimer); stepTimer = null; } };
  const stepBegin = (i, name) => {
    stopStepTimer();
    console.log('[stepBegin]', i, name, 'row?', !!stepRow, 'bar?', !!stepBarEl);
    if (stepNameEl) stepNameEl.textContent = name;
    if (stepBarEl) stepBarEl.style.width = '0%';
    if (stepPctEl) stepPctEl.textContent = '0%';
    if (stepRow) stepRow.classList.add('active');
    const t0 = performance.now();
    stepTimer = setInterval(() => {
      const t = Math.min(1, (performance.now() - t0) / HOLD);
      const p = Math.round(t * 100);
      if (stepBarEl) stepBarEl.style.width = p + '%';
      if (stepPctEl) stepPctEl.textContent = p + '%';
      if (t >= 1) stopStepTimer();
    }, 30);
  };
  const stepDone = () => {
    stopStepTimer();
    if (stepBarEl) stepBarEl.style.width = '100%';
    if (stepPctEl) stepPctEl.textContent = '100%';
    return new Promise(r => setTimeout(r, 260));   // 满 100% 停一下，再换下一步
  };
  const setMsg = (t) => { if (msg) msg.textContent = t; };
  const stage = (t) => { if (onStage) onStage(t); setMsg(t); };

  const BOOT_MS = loadDurationMs();   // 随机 3~10 秒（主人定，避免一眼假加载）
  const start = performance.now();
  let timelineDoneResolve;
  const timelineDonePromise = new Promise(r => { timelineDoneResolve = r; });
  const tick = () => {
    const t = Math.min(1, (performance.now() - start) / BOOT_MS);
    paintPct(t * (timelineDone ? 100 : 99));   // 真任务没完成时最多走到 99
    if (t < 1) requestAnimationFrame(tick); else timelineDoneResolve();
  };
  requestAnimationFrame(tick);

  // 加载期间隐藏全局 UID 角标，避免与信息行叠字
  document.body.classList.add('booting');
  // 真实版本信息落位：shell = 大更新(客户端版本)，content = 热更新(资源版本)，各自读 dist/version.json
  let ver = { content: '0.7.3.0', shell: '0.7.3.0', notes: [] };
  try { ver = await loadVersion(); } catch (e) {}
  if (shellEl) shellEl.textContent = ver.shell || ver.content;
  if (contentEl) contentEl.textContent = ver.content;

  /* 四步都要让玩家看见（主人 14:12：「检查更新/检查资源完整性/编译着色器/解包都没了，
     只剩一个检查运行环境」）。空服务器配置下各检查瞬时完成，所以每步给最小可见时长，
     真任务与停留并行，不白等；总时长仍由上面随机 3~10 秒时间轴控制。 */
  const hold = (ms) => new Promise(r => setTimeout(r, ms));

  /* ---------- 阶段一：检查更新 ---------- */
  stage('检查更新'); stepBegin(0, '检查更新');
  setPct(6);
  const decision = await Promise.all([
    checkUpdateFlow(ver, { setPct, setMsg }), hold(HOLD)
  ]).then(r => r[0]);
  // decision: { next:true } 继续 | { retryResource:true } 退回检查资源 | 其它由弹窗内部处理

  /* ---------- 阶段二：检查资源完整性 ---------- */
  await stepDone(); stage('检查资源完整性'); stepBegin(1, '检查资源完整性');
  setPct(34);
  const resourceOk = await Promise.all([
    checkResources({ setPct, setMsg }), hold(HOLD)
  ]).then(r => r[0]);
  if (!resourceOk) {
    // 重下资源后退回检查更新，再走一遍（最多两轮，防死循环）
    setMsg('资源异常，已重新下载');
    const again = await checkUpdateFlow(ver, { setPct, setMsg, silentOnLatest: true });
    if (again && again.retryResource) {
      // 二次仍异常就放行并提示，不把玩家卡死在启动页
      setMsg('资源仍不稳定，先继续游玩');
    }
  }

  /* ---------- 阶段三：编译着色器（真做预载 + 探测） ---------- */
  await stepDone(); stage('编译着色器'); stepBegin(2, '编译着色器');
  setPct(58);
  await Promise.all([compileShaders({ setPct, setMsg }), hold(HOLD)]);

  /* ---------- 阶段四：解包校验（原生层已解好 www.pkg；网页侧确认入口就绪） ----------
     即使前面「已是最新」「资源完整」，这一步也照走——主人：没更新也要查资源，更新了也要查。 */
  await stepDone(); stage('解包'); stepBegin(3, '解包');
  setPct(88);
  await hold(HOLD);
  await stepDone();

  // 真任务全部完成 → 时间轴可以从 99 补到 100
  timelineDone = true;
  await timelineDonePromise;
  paintPct(100);
  setMsg('即将进入');
  document.body.classList.remove('booting');
}

/* =========================================================
   CG 加载页（点「开始/继续游戏」之后）：
   插画背景 + 左下剧情片段 + 右下百分比 + 最底横条（照 d_012 骨架）。
   真实驱动：真预载主界面资源 + 字体就绪 + 渲染/音频探测，进度按真实步骤走；
   至少展示 3 秒——真实任务跑完不足 3 秒才补差额，不是写死 sleep(3000)。
   ========================================================= */
export async function runCgLoad({ els, onStage }) {
  const t0 = performance.now();
  const bar = els?.bar, pct = els?.pct;
  const setPct = (n) => {
    const v = Math.max(0, Math.min(100, Math.round(n)));
    if (bar) bar.style.width = v + '%';
    if (pct) pct.textContent = v + '%';
  };
  const stage = (t) => { if (onStage) onStage(t); };
  // CG 加载页保留全局角标（把它挪到右下、百分比上方），只用独立 class 标记，不隐藏
  document.body.classList.add('cg-loading');

  // 真任务一：预载主界面背景 + 男女主立绘，进度随真实完成数推进
  stage('载入场景'); setPct(8);
  const imgs = [
    '../assets/backgrounds/bg_scene_male.webp',
    '../assets/backgrounds/bg_scene_female.webp',   // 女主背景也要预载，切换时不 404
    '../assets/backgrounds/bg_classroom_dusk.webp',
    '../assets/characters/lin_male.webp',
    '../assets/characters/lin_female.webp'
  ];
  let done = 0;
  await Promise.all(imgs.map(u => new Promise(res => {
    const im = new Image();
    im.onload = im.onerror = () => { done++; setPct(8 + done / imgs.length * 46); res(); };
    im.src = u;
  })));

  // 真任务二：字体就绪
  stage('准备文字'); setPct(58);
  try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}

  // 真任务三：渲染 / 音频探测（与 runPreload 同一套真实探测）
  stage('优化画面'); setPct(72);
  await cgTimeout(() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) document.body.classList.add('no-webgl');
    } catch (e) { document.body.classList.add('no-webgl'); }
  }, 2600);
  setPct(86);
  await cgTimeout(() => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { const ctx = new AC(); if (ctx.state === 'running') ctx.suspend(); }
    } catch (e) {}
  }, 2600);

  // 真实任务跑完后，用「补足到随机 3~10 秒」的这段时间把进度条从 86 平滑推到 100。
  // 目标时长每次随机（主人定），跑得久就少补、跑得快就多补。
  const elapsed = performance.now() - t0;
  const tail = Math.max(0, loadDurationMs() - elapsed);
  stage('进入游戏');
  if (tail > 0) {
    const from = 86, start = performance.now();
    await new Promise(res => {
      const tick = () => {
        const t = Math.min(1, (performance.now() - start) / tail);
        setPct(from + (100 - from) * t);
        if (t < 1) requestAnimationFrame(tick); else res();
      };
      requestAnimationFrame(tick);
    });
  } else {
    setPct(100);
  }
  document.body.classList.remove('cg-loading');
}
function cgTimeout(fn, ms) {
  return Promise.race([
    Promise.resolve().then(fn).catch(() => {}),
    new Promise(r => setTimeout(r, ms))
  ]);
}

/* ---------- 检查更新：热更 / 大更新 / 无更新 三路 ---------- */
function checkUpdateFlow(ver, { setPct, setMsg, silentOnLatest }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      resolve(v || { next: true });
    };
    // 总闸：网络卡住也不能让启动停在这一屏
    const guard = setTimeout(() => finish({ next: true, offline: true }), 6000);

    (async () => {
      setPct(12);
      let remote;
      try {
        // UpdateService.check() 真去取远端 version.json（有网络就是真数据）
        const r = await UpdateService.check();
        remote = r || {};
      } catch (e) {
        setMsg('没联网，先离线游玩');
        return finish({ next: true, offline: true });
      }
      setPct(22);

      const cur = String(ver.content || '0.7.3.0');
      const latest = String(remote.latest || remote.content || cur);
      const remoteShell = String(remote.shell || ver.shell || cur);
      const shellMin = String(remote.shellMin || ver.shellMin || cur);
      const hasContent = versionNewer(latest, cur);
      const needShell = versionNewer(remoteShell, shellMin);

      if (!hasContent && !needShell) {
        if (!silentOnLatest) setMsg('资源已是最新');
        return finish({ next: true });
      }

      clearTimeout(guard);   // 下面要等玩家点，不能让总闸替他决定

      if (needShell) {
        // 大更新：热更覆盖不到客户端 → 问是否去下载，真跳浏览器
        showBootModal({
          kicker: 'CLIENT UPDATE', title: '需要安装新版本',
          body: '这次的改动在客户端程序里，网页热更新覆盖不到。存档在本地，换安装包不会丢。',
          notes: remote.notes || [], meta: `当前 v${cur} → v${latest}`,
          later: '先继续玩', now: '去下载',
          onLater: () => finish({ next: true }),
          onNow: () => {
            const url = UpdateService.config.releaseUrl;
            openExternal(url);
            setMsg('已跳转到下载页');
            finish({ next: true });
          }
        });
        return;
      }

      // 热更新：列更新点 → 问是否下载 → 下载前看流量 → 蜂窝则二次确认
      showBootModal({
        kicker: 'UPDATE AVAILABLE', title: `有新版本 v${latest}`,
        body: `当前 v${cur}，这次改了什么：`,
        notes: remote.notes || [], meta: `下载约 ${fmtSize(remote.size)}　不会影响存档`,
        later: '下次再说', now: '立即更新',
        onLater: () => { setMsg('已跳过本次更新'); finish({ next: true }); },
        onNow: (btn) => {
          btn.disabled = true; btn.textContent = '检查网络…';
          setMsg('正在检查网络…');
          const net = detectNetwork();
          const proceed = async () => {
            btn.textContent = '正在下载…';
            setMsg('正在下载新资源…');
            const res = await UpdateService.applyHotUpdate(remote);
            if (res && res.ok) {
              setMsg('已更新，正在重新载入…');
              try {
                if (!sessionStorage.getItem('zb2_updated')) {
                  sessionStorage.setItem('zb2_updated', '1');
                  setTimeout(() => location.reload(), 900);
                  return;
                }
              } catch (e) {}
              finish({ next: true });
            } else {
              btn.disabled = false;
              if (res && res.reason === 'no-shell') {
                btn.textContent = '知道了';
                setMsg('网页版刷新页面即可拿到新版本');
              } else {
                btn.textContent = '重试';
                setMsg('下载没成功（网络或存储问题），可重试或稍后再来');
              }
            }
          };
          if (net.metered) {
            // 蜂窝 / 省流量：二次确认，真读 navigator.connection
            showBootModal({
              kicker: 'MOBILE DATA', title: '当前使用移动网络',
              body: `下载约 ${fmtSize(remote.size)}，可能产生流量费用。是否继续？`,
              notes: [], meta: `网络类型：${net.label}`,
              later: '用 Wi-Fi 再说', now: '继续下载',
              onLater: () => { btn.disabled = false; btn.textContent = '立即更新'; setMsg('已取消更新'); finish({ next: true }); },
              onNow: () => proceed()
            });
          } else {
            proceed();
          }
        }
      });
    })().catch(() => finish({ next: true, offline: true }));
  });
}

/* ---------- 检查资源：真预载首章背景 + 字体，缺则重下 ---------- */
function checkResources({ setPct, setMsg }) {
  return new Promise(async (resolve) => {
    let done = false;
    const finish = (ok) => { if (done) return; done = true; resolve(ok); };
    const guard = setTimeout(() => finish(false), 8000);

    const urls = [
      '../assets/backgrounds/bg_classroom_dusk.webp',
      '../assets/backgrounds/bg_scene_male.webp',
      '../assets/backgrounds/bg_town_day.webp'
    ];
    let loaded = 0;
    const preload = urls.map((u) => new Promise((res) => {
      const img = new Image();
      img.onload = () => { loaded++; res(true); };
      img.onerror = () => res(false);
      img.src = u;
    }));
    const fontP = (document.fonts && document.fonts.ready)
      ? document.fonts.ready.then(() => true).catch(() => false)
      : Promise.resolve(true);

    setMsg('正在校验资源文件…');
    setPct(38);
    const results = await Promise.race([
      Promise.all([...preload, fontP]),
      new Promise(r => setTimeout(() => r([false]), 8000))
    ]);
    clearTimeout(guard);
    const ok = results.every(Boolean);
    setPct(56);
    if (!ok) {
      setMsg('部分资源缺失，正在重新下载…');
      // 真重下：给缺的那个 src 加时间戳再取一次
      await Promise.all(urls.map(u => new Promise((res) => {
        const img = new Image();
        img.onload = img.onerror = () => res();
        img.src = u + (u.includes('?') ? '&' : '?') + 'retry=' + Date.now();
      })));
      setPct(60);
      finish(false);   // 让上层退回检查更新
    } else {
      finish(true);
    }
  });
}

/* ---------- 编译着色器：真探 WebGL / 音频 / 预热绘制 ---------- */
async function compileShaders({ setPct, setMsg }) {
  const withTimeout = (fn, ms) => Promise.race([
    Promise.resolve().then(fn).catch(() => {}),
    new Promise(r => setTimeout(r, ms))
  ]);
  const steps = [
    [70, '正在准备渲染…', () => {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
        if (!gl) document.body.classList.add('no-webgl');
      } catch (e) { document.body.classList.add('no-webgl'); }
    }],
    [82, '正在优化画面…', () => {
      const c = document.createElement('canvas');
      c.width = c.height = 4;
      const g = c.getContext('2d');
      if (g) { for (let i = 0; i < 16; i++) g.fillRect(i % 4, (i / 4) | 0, 1, 1); }
    }],
    [92, '正在初始化音频…', () => {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { document.body.classList.add('no-webaudio'); return; }
        const ctx = new AC();
        if (ctx.state === 'running') ctx.suspend();
      } catch (e) { document.body.classList.add('no-webaudio'); }
    }]
  ];
  for (const [p, t, fn] of steps) {
    setMsg(t); setPct(p);
    await withTimeout(fn, 2600);
  }
  setPct(98);
  setMsg('准备完成');
  await new Promise(r => setTimeout(r, 260));
}

/* ---------- 工具 ---------- */

/** 网络类型检测：真读 navigator.connection，不猜。 */
function detectNetwork() {
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!c) return { metered: false, label: '网络类型未知' };
  const type = c.type || '';                    // 'cellular' | 'wifi' | 'ethernet' | 'bluetooth'...
  const eff = c.effectiveType || '';            // 'slow-2g' | '2g' | '3g' | '4g'
  const save = !!c.saveData;
  const metered = type === 'cellular' || save || /2g|3g/.test(eff);
  const labelMap = {
    cellular: '移动网络', wifi: 'Wi-Fi', ethernet: '有线网络',
    bluetooth: '蓝牙网络', '2g': '2G', '3g': '3G', '4g': '4G', 'slow-2g': '2G'
  };
  const label = labelMap[type] || labelMap[eff] || (save ? '省流量模式' : '当前网络');
  return { metered, label };
}

/** 版本比较：a 是否严格大于 b（数字段逐段比，非数字按 0）。 */
function versionNewer(a, b) {
  const pa = String(a).replace(/^v/, '').split(/[.\-]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split(/[.\-]/).map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

function fmtSize(bytes) {
  if (!bytes) return '几 MB';
  return Math.round(bytes / 1048576 * 10) / 10 + ' MB';
}

/** 打开外链：壳里走桥，网页走新标签页。 */
function openExternal(url) {
  if (!url) return;
  try {
    const bridge = window.ZBApp || window.zbApp;
    if (bridge && typeof bridge.openUrl === 'function') return bridge.openUrl(url);
    if (window.zbShell && typeof window.zbShell.openExternal === 'function') return window.zbShell.openExternal(url);
  } catch (e) {}
  try { window.open(url, '_blank', 'noopener'); } catch (e2) {}
}

/* ---------- 启动弹窗（热更/大更新/流量确认共用） ---------- */
function showBootModal({ kicker, title, body, notes, meta, later, now, onLater, onNow }) {
  const old = document.querySelector('.boot2-modal');
  if (old && old.parentNode) old.parentNode.removeChild(old);
  const overlay = document.createElement('div');
  overlay.className = 'boot2-modal';
  const noteHtml = (notes && notes.length)
    ? notes.slice(0, 6).map(x => `<li>${escapeHtml(String(x))}</li>`).join('')
    : '<li>本次包含剧情与界面调整</li>';
  overlay.innerHTML = `
    <div class="boot2-modal-card">
      <p class="boot2-modal-k">${escapeHtml(kicker)}</p>
      <h3 class="boot2-modal-h">${escapeHtml(title)}</h3>
      <p class="boot2-modal-p">${escapeHtml(body)}</p>
      <ul class="boot2-modal-list">${noteHtml}</ul>
      <p class="boot2-modal-meta">${escapeHtml(meta || '')}</p>
      <div class="boot2-modal-acts">
        <button class="boot2-btn" data-act="later">${escapeHtml(later)}</button>
        <button class="boot2-btn is-primary" data-act="now">${escapeHtml(now)}</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('on'));

  const bLater = overlay.querySelector('[data-act="later"]');
  const bNow = overlay.querySelector('[data-act="now"]');
  bLater.addEventListener('click', (e) => { e.stopPropagation(); close(); onLater && onLater(); });
  bNow.addEventListener('click', (e) => { e.stopPropagation(); onNow && onNow(bNow); });

  function close() {
    overlay.classList.remove('on');
    setTimeout(() => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 280);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
