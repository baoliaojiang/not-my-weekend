/* =========================================================
   界面截图：真机比例（小米 17 横屏 851×393）下把各界面拍一遍
   ---------------------------------------------------------
   用法：node tools/shot-ui.mjs
   产物：tools/shots-ui/*.png

   说明：剧情数据里还没有 rest / 行动点这些节点，所以
     · 行动点条、地点牌、段落间界面、调查中枢、选项
       是直接调 UI 接口摆出来看的（不是剧情自然走到的）；
     · 01/02 用的是第一章的真实台词；
     · 01b 是把参考图那句台词原样塞进去，只为和参考图并排对照。
   ========================================================= */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'tools', 'shots-ui');
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml'
};
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, p === '/' ? '/index.html' : p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

const errors = [];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required']
});
const page = await browser.newPage();
await page.setViewport({ width: 851, height: 393, deviceScaleFactor: 2 });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });

const shot = async (name) => {
  /* 背景换图有 0.6s 的交叉淡入，拍之前先等它走完，
     否则会拍到上一张场景图叠在新 CG 上的中间帧。 */
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, name) });
  console.log('· ' + name);
};

/* 启动序列 → 标题 → 开始游戏 → 免责声明 → 游戏层 */
async function waitBootGone(max = 80) {
  for (let i = 0; i < max; i++) {
    const gone = await page.evaluate(() => {
      const b = document.querySelector('#bootSeq');
      const s = document.querySelector('#bootSkip');
      if (s && !s.hidden) s.click();
      const st = document.querySelector('#bootStage');
      if (st) st.click();
      return !b || b.hidden || getComputedStyle(b).display === 'none';
    });
    if (gone) return true;
    await sleep(500);
  }
  return false;
}

async function enterGame() {
  await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'domcontentloaded' });
  await sleep(600);
  /* 「检查更新」与「编译着色器」两屏跳不过，只能等它们自己走完 */
  const gone = await waitBootGone();
  if (!gone) throw new Error('启动序列没有走完');
  await sleep(400);
  await page.evaluate(() => document.querySelector('[data-act="new"]')?.click());
  await sleep(400);
  /* 上一次跑留下的自动存档会先弹「覆盖，重新开始」的确认框 */
  await page.evaluate(() => document.querySelector('#confirmMask [data-cfm="ok"]')?.click());
  await sleep(300);
  await page.evaluate(() => document.querySelector('#disclaimerOk')?.click());
  await sleep(1200);
}

/* 一直点，直到对话框里有正文 */
async function advanceToDialogue(max = 80) {
  for (let i = 0; i < max; i++) {
    const ok = await page.evaluate(() => {
      const d = document.querySelector('#dialogue');
      const t = document.querySelector('#dlgText');
      if (d && !d.hidden && t && (t.textContent || '').trim().length > 8) return true;
      const c = document.querySelector('#curtain');
      (c && !c.hidden ? c : document.querySelector('#stage'))?.click();
      return false;
    });
    if (ok) break;
    await sleep(240);
  }
  await page.evaluate(() => { try { window.__ZBNX.engine.finishTyping(); } catch (e) { /* 没有在打字 */ } });
  await sleep(300);
}

/* 把行动点条与地点牌摆出来（剧情数据还没到那一步） */
const forceHud = () => page.evaluate(() => {
  const { state, ui } = window.__ZBNX;
  state.hubActive = true; state.ap = 2; state.apMax = 4;
  ui.setAP(state);
  const tag = document.querySelector('#placeTag');
  if (tag) { tag.textContent = '教学楼 · 三楼走廊'; tag.hidden = false; }
});

try {
  await enterGame();

  /* —— 第一章真实台词 —— */
  await page.evaluate(() => window.__ZBNX.go('ch1'));
  await sleep(500);
  await advanceToDialogue();
  await forceHud();
  await shot('01-dialogue.png');

  /* —— 顶栏展开：图标钮 + 键位角标 —— */
  await page.evaluate(() => document.querySelector('#hudToggle')?.click());
  await shot('02-hud-icons.png');
  await page.evaluate(() => document.querySelector('#hudToggle')?.click());

  /* —— 对照：把参考图那句台词原样放进来 —— */
  await page.evaluate(() => {
    const { engine } = window.__ZBNX;
    engine.showText({
      t: 'say', name: '林知许', who: 'lin',
      text: '你真的要在周末把这件事做完吗？我不是说你不该做，我是说——你打算怎么跟家里说。'
    }, 'shot:ref');
  });
  /* 等打字机自己走完 —— 不能调 finishTyping()，它会把当前节点的正文重写回去 */
  for (let i = 0; i < 40; i++) {
    const done = await page.evaluate(() => !window.__ZBNX.engine.typing);
    if (done) break;
    await sleep(150);
  }
  await shot('01b-dialogue-refline.png');

  /* —— 选项：鸣潮那排浅色条 + 键位角标 —— */
  await page.evaluate(() => {
    const { ui } = window.__ZBNX;
    ui.showChoices('这半小时，先去哪儿？', [
      { text: '去教务处门口，把通知再看一遍' },
      { text: '回教室，问问同桌收到没有' },
      { text: '先去小卖部，回来再说' }
    ], () => {});
  });
  await shot('03-choices.png');
  await page.evaluate(() => {
    const l = document.querySelector('#choiceLayer');
    if (l) l.hidden = true;
    document.querySelector('#choiceBox').innerHTML = '';
  });

  /* —— 段落间场景界面：数值条 + 目标卡 + 行动点 + 继续 —— */
  await page.evaluate(() => {
    const { ui, state } = window.__ZBNX;
    document.querySelector('#dialogue').hidden = true;
    state.hubActive = true; state.ap = 2; state.apMax = 4;
    ui.setAP(state);
    ui.openRest({ chip: '这一段结束了 · 已自动存档', go: '继续', onGo() {} });
  });
  await shot('04-scene-rest.png');

  /* —— 调查中枢 —— */
  await page.evaluate(() => {
    const { ui, state } = window.__ZBNX;
    ui.closeRest();
    ui.openHub({
      state,
      actions: [
        { id: 'a1', place: 'gate', tag: '走访', title: '去教务处问一句', desc: '把通知原件拍下来，问清楚谁签的字。' },
        { id: 'a2', place: 'classroom', tag: '核实', title: '找班主任核对名单', desc: '48 个账号，已读 12 人。' },
        { id: 'a3', place: 'shop', tag: '记录', title: '整理今天的三栏便笺', desc: '亲历 / 他人说法 / 待核实。', once: true },
        { id: 'a4', place: 'bedroom', tag: '整理', title: '回房间翻书包', desc: '昨天那张便笺还在夹层里。' },
        { id: 'a5', place: 'street', tag: '走访', title: '沿街问一圈', desc: '周末的店几点开门。' }
      ],
      onPick() {}, onLeave() {}
    });
  });
  await shot('05-hub.png');
  await page.evaluate(() => window.__ZBNX.ui.closeHub());

  /* —— 隐藏界面：只剩场景和那只眼睛 —— */
  await page.evaluate(() => document.querySelector('#btnHide')?.click());
  await shot('06-clean.png');
  await page.evaluate(() => document.querySelector('#stage')?.click());
  await sleep(200);
  const restored = await page.evaluate(() => !document.querySelector('#game').classList.contains('is-clean'));
  console.log('隐藏后点画面能恢复：', restored);

  /* —— 地图切到「家里」区 —— */
  await page.evaluate(() => {
    const tabs = document.querySelectorAll('.map-tab');
    if (tabs[1]) tabs[1].click();
  });
  await shot('10-map-home.png');

  /* —— 剧情回顾 —— */
  await page.evaluate(() => window.__ZBNX.ui.closeHub());
  await page.evaluate(() => window.__ZBNX.ui.openLog(window.__ZBNX.state.log || []));
  await shot('11-log.png');
  await page.evaluate(() => window.__ZBNX.ui.closeLog());

  /* —— 公告页：顶部页签 + 左列公告卡 + 右侧正文 —— */
  await page.evaluate(() => window.__ZBNX.ui.openChangelog());
  await shot('09-announce.png');
  await page.evaluate(() => {
    const tabs = document.querySelectorAll('.clog-tab');
    if (tabs[1]) tabs[1].click();
    const cards = document.querySelectorAll('.clog-card');
    if (cards[1]) cards[1].click();
  });
  await shot('09b-announce-tab.png');
  /* —— 公告 → 通知栏（兼容版下线公告，作者原文）—— */
  await page.evaluate(() => {
    const secs = document.querySelectorAll('.clog-section');
    if (secs[1]) secs[1].click();
  });
  await shot('09c-notice.png');
  await page.evaluate(() => window.__ZBNX.ui.closePanel());

  /* —— 暗夜主题下的对话框 —— */
  await page.evaluate(() => {
    /* 先把存档清掉：否则点「开始游戏」会弹「覆盖自动存档」的确认框挡住画面 */
    const keep = localStorage.getItem('zbnx.settings');
    localStorage.clear();
    const s = JSON.parse(keep || '{}');
    s.nightMode = true;
    localStorage.setItem('zbnx.settings', JSON.stringify(s));
  });
  await enterGame();
  await page.evaluate(() => window.__ZBNX.go('ch1'));
  await sleep(500);
  await advanceToDialogue();
  /* 暗夜要看纸面控件（目标卡、数值条）才看得出差别 —— 对话框与顶栏两种主题本来就一样 */
  await page.evaluate(() => {
    const { ui, state } = window.__ZBNX;
    document.querySelector('#dialogue').hidden = true;
    state.hubActive = true; state.ap = 2; state.apMax = 4;
    ui.setAP(state);
    ui.openRest({ chip: '这一段结束了 · 已自动存档', go: '继续', onGo() {} });
  });
  console.log('暗夜主题已生效：', await page.evaluate(() => document.body.classList.contains('night')));
  await shot('07-scene-night.png');

  /* —— 女主 CG：换主角性别后场景界面要跟着换图 —— */
  await page.evaluate(() => {
    const keep = localStorage.getItem('zbnx.settings');
    localStorage.clear();
    const s = JSON.parse(keep || '{}');
    s.nightMode = false;
    s.protagonist = 'female';
    localStorage.setItem('zbnx.settings', JSON.stringify(s));
  });
  await enterGame();
  await page.evaluate(() => window.__ZBNX.go('ch1'));
  await sleep(500);
  await advanceToDialogue();
  await page.evaluate(() => {
    const { ui, state } = window.__ZBNX;
    document.querySelector('#dialogue').hidden = true;
    state.hubActive = true; state.ap = 2; state.apMax = 4;
    ui.setAP(state);
    ui.openRest({ chip: '这一段结束了 · 已自动存档', go: '继续', onGo() {} });
  });
  console.log('主角性别：', await page.evaluate(() => window.__ZBNX.settings.protagonist));
  await shot('08-scene-female.png');
} catch (e) {
  errors.push('SCRIPT ' + e.message);
}

console.log(errors.length ? '报错：\n' + errors.join('\n') : '全程无报错');
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);
