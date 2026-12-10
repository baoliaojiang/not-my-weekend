/* =========================================================
   v0.7.0 回归：真机比例下把「启动 → 标题 → 进游戏 → 数值界面 → 主界面」
   走一遍，抓控制台报错。逻辑层（结局判定 / 决策表）由 test-endings.mjs 负责。
   用法：node tools/regress-v070.mjs
   ========================================================= */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'tools', 'shots-regress');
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
const results = [];
const ok = (name, cond, extra = '') => {
  results.push({ name, pass: !!cond, extra });
  console.log(`${cond ? '✓' : '✗'} ${name}${extra ? '　' + extra : ''}`);
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required']
});
const page = await browser.newPage();
await page.setViewport({ width: 851, height: 393, deviceScaleFactor: 1 });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });

try {
  await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'domcontentloaded' });
  await sleep(600);

  /* 1) 启动序列：一直点跳过，直到标题页出现 */
  for (let i = 0; i < 12; i++) {
    const titleShown = await page.evaluate(() => {
      const t = document.querySelector('#titleScreen');
      const b = document.querySelector('#bootSeq');
      return !!t && !t.hidden && (!b || b.hidden || getComputedStyle(b).display === 'none');
    });
    if (titleShown) break;
    await page.evaluate(() => {
      const s = document.querySelector('#bootSkip');
      if (s) s.click();
      const st = document.querySelector('#bootStage');
      if (st) st.click();
    });
    await sleep(450);
  }
  const titleShown = await page.evaluate(() => {
    const t = document.querySelector('#titleScreen');
    return !!t && !t.hidden;
  });
  ok('启动序列能进到标题页', titleShown);

  const ver = await page.evaluate(() => (document.querySelector('#titleVer') || {}).textContent || '');
  ok('标题页显示版本号', /v0\.7\.0/.test(ver), ver);
  await page.screenshot({ path: path.join(OUT, '01-title.png') });

  /* 2) 开始游戏 → 免责声明 → 进入游戏 */
  await page.evaluate(() => {
    const b = document.querySelector('[data-act="new"]');
    if (b) b.click();
  });
  await sleep(400);
  const hasDisclaimer = await page.evaluate(() => {
    const d = document.querySelector('#disclaimer');
    return !!d && !d.hidden;
  });
  ok('点「开始游戏」弹出免责声明', hasDisclaimer);
  await page.evaluate(() => {
    const b = document.querySelector('#disclaimerOk');
    if (b) b.click();
  });
  await sleep(1200);

  const inGame = await page.evaluate(() => {
    const g = document.querySelector('#game');
    return !!g && !g.hidden;
  });
  ok('确认后进入游戏层', inGame);

  /* 3) 数值界面：六项 + 关系卡 */
  const statInfo = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#statsUI .stat-row')];
    return {
      names: rows.map(r => (r.querySelector('.stat-name') || {}).textContent || ''),
      rel: !!document.querySelector('#relCard'),
      sub: (document.querySelector('#statSub') || {}).textContent || ''
    };
  });
  ok('数值界面有六项', statInfo.names.length === 6, statInfo.names.join('/'));
  ok('六项是本作自己的数值',
    ['证据', '核实', '记录', '分寸', '压力', '立场'].every(n => statInfo.names.includes(n)));
  ok('关系卡在', statInfo.rel);

  /* 4) 推进几段剧情，确认引擎在跑 */
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => {
      const d = document.querySelector('.dlg-body') || document.querySelector('#game');
      if (d) d.click();
    });
    await sleep(260);
  }
  const advanced = await page.evaluate(() => {
    const t = document.querySelector('#dlgText');
    return !!(t && (t.textContent || '').trim().length > 0);
  });
  ok('剧情能推进（对话框有正文）', advanced);
  await page.screenshot({ path: path.join(OUT, '02-game.png') });

  /* 5) 章节间主界面 */
  const homeOk = await page.evaluate(() => {
    if (!window.__ZB_showHome) return null;
    window.__ZB_showHome('ch1');
    const h = document.querySelector('#homeHub');
    const d = document.querySelector('#homeContDesc');
    return {
      shown: !!h && !h.hidden,
      desc: d ? d.textContent : '',
      mat: (document.querySelector('#homeMat') || {}).textContent
    };
  });
  ok('主界面能显示', homeOk && homeOk.shown, homeOk ? homeOk.desc : '没有 __ZB_showHome');
  ok('主界面「继续旅程」指向下一章', homeOk && /第一章/.test(homeOk.desc || ''), homeOk ? homeOk.desc : '');
  await page.screenshot({ path: path.join(OUT, '03-home.png') });

  /* 6) 主界面点「继续旅程」真的进下一章 */
  await page.evaluate(() => {
    const b = document.querySelector('[data-home="continue"]');
    if (b) b.click();
  });
  await sleep(900);
  const afterHome = await page.evaluate(() => {
    const g = document.querySelector('#game');
    const h = document.querySelector('#homeHub');
    const ch = document.querySelector('#hudChapter');
    return { game: !!g && !g.hidden, home: !!h && !h.hidden, chapter: ch ? ch.textContent : '' };
  });
  ok('从主界面进下一章', afterHome.game && !afterHome.home, afterHome.chapter);
  await page.screenshot({ path: path.join(OUT, '04-ch1.png') });

  /* 7) 数值能改、界面跟着动 */
  const statMoved = await page.evaluate(async () => {
    const s = window.__ZB_stats;
    if (!s) return null;
    const before = s.get('tact');
    s.add('tact', 7, 'regress');
    await new Promise(r => setTimeout(r, 60));
    const el = document.querySelector('#statsUI .stat-row[data-stat="tact"] .stat-val');
    return { before, after: s.get('tact'), shown: el ? el.textContent : '' };
  });
  ok('改数值后界面跟着刷新', statMoved && statMoved.after === statMoved.before + 7 &&
    String(statMoved.after) === statMoved.shown, JSON.stringify(statMoved));

  /* 8) 派生量锁死 */
  const derivedLocked = await page.evaluate(() => {
    const s = window.__ZB_stats;
    return s ? s.add('evidence', 50) : -1;
  });
  ok('派生量不接受剧情写入', derivedLocked === 0, String(derivedLocked));
} catch (e) {
  errors.push('SCRIPT ' + e.message);
}

ok('全程无控制台报错', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
server.close();

const bad = results.filter(r => !r.pass).length;
console.log(`\n结果：${bad ? bad + ' 项未通过' : '全部通过'}（截图在 tools/shots-regress/）`);
process.exit(bad ? 1 : 0);
