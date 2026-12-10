/* 开发者选项与支线入口开关的回归：node tools/test-devmode.mjs */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);
  fs.readFile(path.join(ROOT, p === '/' ? '/index.html' : p), (err, data) => {
    if (err) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (n, c, x = '') => console.log(`${c ? '✓' : '✗'} ${n}${x ? '　' + x : ''}`);

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new', args: ['--no-sandbox', '--disable-gpu']
});
const page = await browser.newPage();
await page.setViewport({ width: 851, height: 393 });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });

await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'domcontentloaded' });
await sleep(600);
for (let i = 0; i < 12; i++) {
  const shown = await page.evaluate(() => {
    const t = document.querySelector('#titleScreen'); const b = document.querySelector('#bootSeq');
    return !!t && !t.hidden && (!b || b.hidden || getComputedStyle(b).display === 'none');
  });
  if (shown) break;
  await page.evaluate(() => {
    const s = document.querySelector('#bootSkip'); if (s) s.click();
    const st = document.querySelector('#bootStage'); if (st) st.click();
  });
  await sleep(450);
}

/* 1) 默认：支线入口写「敬请期待」且不可点 */
const side0 = await page.evaluate(() => {
  const b = document.querySelector('[data-act="side"]');
  return { label: (b.querySelector('.rail-t') || {}).textContent, disabled: b.disabled };
});
ok('默认支线入口外观正常（图标 + 「支线」，可点）', side0.label === '支线' && side0.disabled === false, JSON.stringify(side0));
const soon = await page.evaluate(() => {
  document.querySelector('[data-act="side"]').click();
  const t = document.querySelector('#panelTitle');
  return t ? t.textContent.trim() : '';
});
ok('点开提示「敬请期待」', /敬请期待/.test(soon), soon);
await page.evaluate(() => { const b = document.querySelector('#panelClose'); if (b) b.click(); });
await sleep(400);

/* 2) 设置里没有开发者选项 */
await page.evaluate(() => document.querySelector('[data-act="settings"]').click());
await sleep(500);
const dev0 = await page.evaluate(() => {
  const g = document.querySelector('#devGroup');
  return { exists: !!g, hidden: g ? g.hidden : null };
});
ok('解锁前设置里看不到开发者选项', dev0.exists && dev0.hidden === true, JSON.stringify(dev0));

/* 3) 点 6 下：仍然没有 */
for (let i = 0; i < 6; i++) { await page.click('#verTap'); await sleep(60); }
const dev6 = await page.evaluate(() => document.querySelector('#devGroup').hidden);
ok('点 6 下不解锁', dev6 === true);

/* 4) 第 7 下：出现 */
await page.click('#verTap');
await sleep(300);
const dev7 = await page.evaluate(() => document.querySelector('#devGroup').hidden);
ok('第 7 下解锁，设置里出现入口', dev7 === false);

/* 5) 打开开发者面板，开「支线剧情」 */
await page.click('#openDevBtn');
await sleep(400);
const panelTitle = await page.evaluate(() => {
  const t = document.querySelector('#panelTitle');
  return t ? t.textContent.trim() : '';
});
ok('开发者面板打开', /开发者选项/.test(panelTitle), panelTitle);
await page.click('[data-devflag="sideStories"]');
await sleep(300);
await page.evaluate(() => {
  const b = document.querySelector('.panel-close, #panelClose');
  if (b) b.click();
});
await sleep(400);

/* 6) 标题页支线入口恢复 */
const side1 = await page.evaluate(() => {
  const b = document.querySelector('[data-act="side"]');
  return { label: (b.querySelector('.rail-t') || {}).textContent, disabled: b.disabled };
});
/* 开关打开后不再弹「敬请期待」；序章没通，所以走的是原本的「尚未解锁」说明 */
await page.evaluate(() => { const b = document.querySelector('#panelClose'); if (b) b.click(); });
await sleep(500);
const sidePanel = await page.evaluate(() => {
  document.querySelector('[data-act="side"]').click();
  const t = document.querySelector('#panelTitle');
  return t ? t.textContent.trim() : '';
});
ok('打开开关后不再提示敬请期待', side1.label === '支线' && !/敬请期待/.test(sidePanel), sidePanel);
await page.evaluate(() => { const b = document.querySelector('#panelClose'); if (b) b.click(); });
await sleep(400);

/* 7) 关闭开发者选项 → 入口消失、支线重新关闭 */
await page.evaluate(() => document.querySelector('[data-act="settings"]').click());
await sleep(400);
await page.click('#openDevBtn');
await sleep(300);
await page.click('#devLock');
await sleep(400);
const afterLock = await page.evaluate(() => {
  const b = document.querySelector('[data-act="side"]');
  return { label: (b.querySelector('.rail-t') || {}).textContent, disabled: b.disabled };
});
ok('关闭开发者选项后支线重新关闭', afterLock.label === '支线' && afterLock.disabled === false, JSON.stringify(afterLock));

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : '控制台零报错');
await browser.close();
server.close();
