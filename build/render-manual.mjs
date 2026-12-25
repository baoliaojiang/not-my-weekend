/* 把 docs/项目接手手册.md 渲染为深色卡片式离线阅读版 docs/项目接手手册.html
   用法：node build/render-manual.mjs
   HTML 由 MD 单向生成，禁止手改 HTML 造成两份分裂。零外部依赖，file:// 可直接打开。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'docs', '项目接手手册.md');
const OUT = path.join(ROOT, 'docs', '项目接手手册.html');
const md = fs.readFileSync(SRC, 'utf8').replace(/\r\n/g, '\n');

const esc = s => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const inline = s => esc(s)
  .replace(/`([^`]+)`/g, '<code class="tok">$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, (_, t) =>
    /绝对不能做|最高优先级|禁止|必须|不兼容|红线|不要/.test(t)
      ? `<strong class="hot">${t}</strong>` : `<strong>${t}</strong>`)
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

function splitRow(line) {
  const cells = [];
  let cur = '', code = false;
  for (let i = 1; i < line.length - 1; i++) {
    const ch = line[i];
    if (ch === '`') code = !code;
    if (ch === '|' && !code) { cells.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}
const isSep = line => /^\|[\s:|-]+\|$/.test(line.trim());
const anchor = title => 's-' + title.replace(/[^\w一-龥]+/g, '-').replace(/^-|-$/g, '');

/* ---------- 解析 MD → 块树 ---------- */
const lines = md.split('\n');
let docTitle = '项目接手手册';
const chapters = [];
let curChapter = null;
let i = 0;

const pushBlock = b => {
  if (!curChapter) {
    curChapter = { id: 's-lead', num: '00', title: '导读', titleHtml: '导读', blocks: [], subs: [] };
    chapters.push(curChapter);
  }
  curChapter.blocks.push(b);
};

while (i < lines.length) {
  const line = lines[i];
  if (/^```/.test(line)) {
    const buf = []; i++;
    while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
    i++;
    pushBlock({ t: 'code', text: buf.join('\n') });
    continue;
  }
  if (!line.trim() || /^---+$/.test(line.trim())) {
    if (/^---+$/.test(line.trim())) pushBlock({ t: 'hr' });
    i++; continue;
  }
  const h = line.match(/^(#{1,4})\s+(.+)$/);
  if (h) {
    const lv = h[1].length, title = h[2].trim(), id = anchor(title);
    if (lv === 1) { docTitle = title; i++; continue; }
    if (lv === 2) {
      const numM = title.match(/^(\d+)\./);
      curChapter = {
        id, num: numM ? numM[1].padStart(2, '0') : String(chapters.length).padStart(2, '0'),
        title, titleHtml: inline(title), blocks: [], subs: []
      };
      chapters.push(curChapter);
    } else if (curChapter) {
      curChapter.subs.push({ lv, id, title, titleHtml: inline(title), blocks: [] });
    }
    i++; continue;
  }
  let block = null;
  if (/^>\s?/.test(line)) {
    const buf = [];
    while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, '')); i++; }
    block = { t: 'quote', lines: buf };
  } else if (/^\|/.test(line) && i + 1 < lines.length && isSep(lines[i + 1])) {
    const head = splitRow(line); i += 2;
    const rows = [];
    while (i < lines.length && /^\|/.test(lines[i]) && !isSep(lines[i])) { rows.push(splitRow(lines[i])); i++; }
    block = { t: 'table', head, rows };
  } else if (/^[-*]\s+/.test(line)) {
    const items = [];
    while (i < lines.length && /^[-*]\s+/.test(lines[i])) { items.push(inline(lines[i].replace(/^[-*]\s+/, ''))); i++; }
    block = { t: 'ul', items };
  } else if (/^\d+\.\s+/.test(line)) {
    const items = [];
    while (i < lines.length && /^\d+\.\s+/.test(lines[i])) { items.push(inline(lines[i].replace(/^\d+\.\s+/, ''))); i++; }
    block = { t: 'ol', items };
  } else {
    const buf = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|>\s?|\||[-*]\s+|\d+\.\s+|```|---+$)/.test(lines[i])) {
      buf.push(lines[i]); i++;
    }
    block = { t: 'p', lines: buf };
  }
  if (curChapter && curChapter.subs.length) curChapter.subs[curChapter.subs.length - 1].blocks.push(block);
  else pushBlock(block);
}

/* ---------- 块渲染：连续正文/列表合成一张卡片 ---------- */
let codeSeq = 0;
function renderBlocks(blocks) {
  const out = [];
  let group = [];
  const flush = () => {
    if (!group.length) return;
    out.push(`<div class="card prose">${group.map(renderOne).join('')}</div>`);
    group = [];
  };
  for (const b of blocks) {
    if (b.t === 'p' || b.t === 'ul' || b.t === 'ol') { group.push(b); continue; }
    flush();
    out.push(renderOne(b));
  }
  flush();
  return out.join('\n');
}
function renderOne(b) {
  if (b.t === 'p') return `<p>${b.lines.map(inline).join('<br>')}</p>`;
  if (b.t === 'ul') return `<ul>${b.items.map(x => `<li>${x}</li>`).join('')}</ul>`;
  if (b.t === 'ol') return `<ol>${b.items.map(x => `<li>${x}</li>`).join('')}</ol>`;
  if (b.t === 'quote') {
    const raw = b.lines.join(' ');
    const label = /判别原则/.test(raw) ? '判别原则'
      : /最高优先级|维护规则|绝对不能/.test(raw) ? '硬规则'
      : /用途|阅读版|最后核对/.test(raw) ? '阅读说明' : '提示';
    const hot = /判别原则|最高优先级|绝对不能|必读/.test(raw) ? ' hot' : '';
    return `<div class="callout${hot}"><div class="callout-tag">${label}</div><div class="callout-body">${b.lines.map(inline).join('<br>')}</div></div>`;
  }
  if (b.t === 'table') {
    return `<div class="card table-card"><div class="tw"><table><thead><tr>${b.head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
      b.rows.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('')
    }</tbody></table></div><div class="table-foot">${b.rows.length} 行</div></div>`;
  }
  if (b.t === 'code') {
    const id = 'code-' + (++codeSeq);
    return `<div class="card code-card"><div class="code-head"><span>命令 / 代码</span><button class="copy" type="button" data-copy="${id}">复制</button></div><pre id="${id}"><code>${esc(b.text)}</code></pre></div>`;
  }
  if (b.t === 'hr') return '<div class="rule"><span></span></div>';
  return '';
}

/* ---------- 统计与导航 ---------- */
const quoteBlocks = chapters[0] ? chapters[0].blocks.filter(b => b.t === 'quote') : [];
const leadHtml = quoteBlocks.length ? renderBlocks(quoteBlocks) : '';
if (chapters[0] && chapters[0].id === 's-lead') {
  chapters[0].blocks = chapters[0].blocks.filter(b => b.t !== 'quote' && b.t !== 'hr');
  if (!chapters[0].blocks.length && !chapters[0].subs.length) chapters.shift();
}
const allHeadings = chapters.flatMap(c => [{ lv: 2, id: c.id, title: c.title }, ...c.subs]);
const tableCount = chapters.reduce((n, c) => n + [...c.blocks, ...c.subs.flatMap(s => s.blocks)].filter(b => b.t === 'table').length, 0);
const dateM = md.match(/最后核对[：:]\s*(\d{4}-\d{2}-\d{2})/);
const checkDate = dateM ? dateM[1] : '2026-12-25';
const staleRows = chapters.find(c => /过时信息/.test(c.title));
const staleCount = staleRows ? staleRows.blocks.concat(staleRows.subs.flatMap(s => s.blocks))
  .filter(b => b.t === 'table').reduce((n, b) => n + b.rows.length, 0) : 0;

const nav = chapters.map(c => {
  const subs = c.subs.filter(s => s.lv === 3)
    .map(s => `<a class="nav-sub" href="#${s.id}">${inline(s.title)}</a>`).join('');
  return `<div class="nav-group"><a class="nav-main" href="#${c.id}"><span class="nav-num">${c.num}</span><span>${inline(c.title)}</span></a>${subs ? `<div class="nav-subs">${subs}</div>` : ''}</div>`;
}).join('');

const quick = ['0.', '2.', '5.', '8.', '9.', '10.']
  .map(p => chapters.find(c => c.title.startsWith(p)))
  .filter(Boolean)
  .map(c => `<a class="chip" href="#${c.id}"><b>${c.num}</b> ${inline(c.title.replace(/^\d+\.\s*/, ''))}</a>`).join('');

const chaptersHtml = chapters.filter(c => c.blocks.length || c.subs.length).map(c => {
  const body = [
    renderBlocks(c.blocks),
    ...c.subs.map(s => `<div class="subsec"><div class="subhead" id="${s.id}"><span class="sub-dot"></span><h3>${s.titleHtml}</h3><a class="sub-anchor" href="#${s.id}" aria-label="定位小节">#</a></div>${renderBlocks(s.blocks)}</div>`)
  ].join('\n');
  const searchText = body.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  return `<section class="chapter" id="${c.id}" data-title="${esc(c.title)}" data-search="${esc((c.title + ' ' + searchText).toLowerCase())}"><div class="ch-head"><span class="ch-num">${c.num}</span><h2>${c.titleHtml}</h2><a class="ch-anchor" href="#${c.id}" aria-label="定位章节">#</a></div><div class="ch-body">${body}</div></section>`;
}).join('\n');

const html = `<!DOCTYPE html>
<html lang="zh-CN" data-theme="dark"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${esc(docTitle.replace(/（.*?）/, ''))} · 阅读版</title>
<style>
:root{
  --bg:#0d1218;--surface:#161e27;--surface-2:#1c2631;--surface-3:#24303c;
  --line:#2b3946;--line-soft:rgba(255,255,255,.06);
  --ink:#e9eff4;--ink-2:#b6c4d0;--ink-3:#8597a6;
  --accent:#e49b82;--accent-2:#f0b39d;--accent-bg:rgba(228,155,130,.12);
  --sage:#8bd3b3;--sage-bg:rgba(139,211,179,.10);
  --code:#10171f;--shadow:0 14px 38px rgba(0,0,0,.30);
  --radius:16px;--ease:cubic-bezier(.22,1,.36,1);
}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:24px}
body{margin:0;min-height:100vh;color:var(--ink);background:var(--bg);
  background-image:radial-gradient(1100px 580px at 84% -12%,rgba(228,155,130,.09),transparent 62%),
    radial-gradient(900px 520px at -8% 18%,rgba(139,211,179,.055),transparent 60%);
  font:15px/1.78 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased}
a{color:var(--accent-2);text-decoration:none}
::-webkit-scrollbar{width:9px;height:9px}
::-webkit-scrollbar-thumb{background:#344452;border-radius:9px;border:2px solid var(--bg)}
::-webkit-scrollbar-track{background:transparent}

/* 阅读进度条 */
.progress{position:fixed;top:0;left:0;right:0;height:3px;background:transparent;z-index:90;pointer-events:none}
.progress i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--sage));transform:scaleX(0);transform-origin:left center;will-change:transform}

.shell{display:grid;grid-template-columns:276px minmax(0,1fr);gap:26px;max-width:1500px;margin:0 auto;padding:24px 26px 96px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.035),0 8px 26px rgba(0,0,0,.16)}

/* 侧栏 */
.side{position:sticky;top:24px;align-self:start;max-height:calc(100vh - 48px);overflow:auto;display:flex;flex-direction:column;gap:12px}
.brand{padding:18px 18px 16px;background:linear-gradient(150deg,#1e2833,#161e27 70%)}
.brand-top{display:flex;align-items:center;gap:9px;font-size:11px;letter-spacing:.14em;color:var(--accent);font-weight:700}
.brand-top i{width:8px;height:8px;border-radius:50%;background:var(--accent);box-shadow:0 0 12px rgba(228,155,130,.7)}
.brand h1{font-size:19px;line-height:1.35;margin:10px 0 4px;letter-spacing:.01em}
.brand p{margin:0;font-size:12px;color:var(--ink-3)}
.brand-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px}
.brand-chips span{font-size:11px;padding:3px 8px;border-radius:999px;background:var(--surface-3);color:var(--ink-2);border:1px solid var(--line-soft)}
.searchbox{position:relative}
.searchbox input{width:100%;background:var(--surface);border:1px solid var(--line);border-radius:12px;color:var(--ink);
  font:inherit;font-size:13px;padding:10px 36px 10px 14px;outline:none;transition:border-color .2s}
.searchbox input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-bg)}
.searchbox kbd{position:absolute;right:11px;top:50%;transform:translateY(-50%);font:11px ui-monospace,Consolas,monospace;
  color:var(--ink-3);border:1px solid var(--line);border-radius:5px;padding:1px 5px;pointer-events:none}
.nav-card{padding:10px;overflow:auto}
.nav-group+.nav-group{margin-top:4px}
.nav-main{display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:10px;color:var(--ink-2);font-size:13px;font-weight:600;line-height:1.4;transition:background .2s,color .2s}
.nav-main:hover{background:var(--surface-2);color:var(--ink)}
.nav-main.is-active{background:var(--accent-bg);color:var(--accent-2)}
.nav-num{font:11px/1 ui-monospace,Consolas,monospace;min-width:22px;text-align:center;padding:4px 0;border-radius:6px;background:var(--surface-3);color:var(--ink-3)}
.nav-main.is-active .nav-num{background:var(--accent);color:#1b1210;font-weight:700}
.nav-subs{padding:2px 0 4px 39px;display:flex;flex-direction:column;gap:1px}
.nav-sub{font-size:12px;color:var(--ink-3);padding:4px 8px;border-radius:7px;line-height:1.35}
.nav-sub:hover,.nav-sub.is-active{color:var(--ink);background:var(--surface-2)}
.nav-empty{display:none;padding:14px 10px;font-size:12px;color:var(--ink-3);text-align:center}
.side-foot{padding:12px 14px;font-size:11.5px;color:var(--ink-3);line-height:1.65}
.side-foot code{font-size:11px;color:var(--sage);background:none;padding:0}
.nav-hidden{display:none!important}

/* 主区 */
.main{min-width:0;display:flex;flex-direction:column;gap:22px}
.hero{position:relative;overflow:hidden;padding:30px 32px 28px;
  background:linear-gradient(135deg,#1e2833 0%,#161e27 55%,#1a222b 100%)}
.hero::after{content:"";position:absolute;right:-90px;top:-120px;width:340px;height:340px;border-radius:50%;
  background:radial-gradient(circle,rgba(228,155,130,.16),transparent 68%);pointer-events:none}
.hero-kicker{display:inline-flex;align-items:center;gap:8px;font-size:11px;letter-spacing:.16em;color:var(--accent);font-weight:700}
.hero-kicker::before{content:"";width:18px;height:1px;background:var(--accent)}
.hero h2{margin:12px 0 8px;font-size:clamp(23px,2.6vw,32px);line-height:1.35;letter-spacing:-.01em}
.hero .lead-text{color:var(--ink-2);font-size:14px;margin:0 0 18px}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:18px 0}
.stat{background:rgba(13,18,24,.45);border:1px solid var(--line-soft);border-radius:12px;padding:12px 14px}
.stat b{display:block;font:700 22px/1.2 ui-monospace,Consolas,monospace;color:var(--accent-2)}
.stat span{font-size:11.5px;color:var(--ink-3)}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ink-2);padding:6px 12px;border-radius:999px;
  background:var(--surface-2);border:1px solid var(--line);transition:transform .2s var(--ease),border-color .2s,color .2s}
.chip b{font:700 11px ui-monospace,Consolas,monospace;color:var(--accent)}
.chip:hover{transform:translateY(-2px);border-color:var(--accent);color:var(--ink)}
.hero .callout{margin-top:20px;background:rgba(13,18,24,.42);border-radius:12px}
.hero .prose{margin-top:18px;background:rgba(13,18,24,.42);box-shadow:none}
.hero .prose p{margin:0;font-size:13px;color:var(--ink-2)}

/* 章节卡 */
.chapter{padding:26px 28px 30px;scroll-margin-top:24px}
.ch-head{display:flex;align-items:center;gap:14px;padding-bottom:18px;margin-bottom:20px;border-bottom:1px solid var(--line)}
.ch-num{font:700 13px/1 ui-monospace,Consolas,monospace;color:var(--accent);background:var(--accent-bg);
  border:1px solid rgba(228,155,130,.22);padding:8px 10px;border-radius:10px;flex:none}
.ch-head h2{font-size:20px;line-height:1.4;margin:0;flex:1;letter-spacing:.01em}
.ch-anchor,.sub-anchor{opacity:0;color:var(--ink-3);font:14px ui-monospace,Consolas,monospace;padding:2px 7px;border-radius:6px;transition:opacity .2s}
.ch-head:hover .ch-anchor,.subhead:hover .sub-anchor{opacity:1}
.ch-anchor:hover,.sub-anchor:hover{color:var(--accent)}
.ch-body{display:flex;flex-direction:column;gap:14px}
.subsec{margin-top:8px}
.subhead{display:flex;align-items:center;gap:10px;margin:20px 0 12px}
.sub-dot{width:3px;height:18px;border-radius:3px;background:var(--sage);flex:none}
.subhead h3{font-size:16px;margin:0;color:var(--ink);font-weight:650}
.subsec .card:first-of-type{margin-top:0}

.prose{padding:16px 20px}
.prose>p{margin:0 0 10px;color:var(--ink-2)}
.prose>p:last-child{margin-bottom:0}
.prose strong{color:var(--ink);font-weight:650}
.prose strong.hot{color:var(--accent-2)}
.prose ul,.prose ol{margin:8px 0 4px;padding-left:22px;color:var(--ink-2)}
.prose li{margin:6px 0;padding-left:3px}
.prose li::marker{color:var(--accent);font-weight:700}
.prose li+li{border-top:1px dashed rgba(255,255,255,.045);padding-top:6px}
.tok{font:12.5px/1.5 ui-monospace,Consolas,"Courier New",monospace;background:var(--surface-3);color:var(--sage);
  padding:1px 6px;border-radius:5px;border:1px solid var(--line-soft);word-break:break-word}

.callout{padding:14px 18px;background:var(--sage-bg);border:1px solid rgba(139,211,179,.18);
  border-left:3px solid var(--sage);border-radius:12px;color:var(--ink-2);font-size:13.5px}
.callout.hot{background:var(--accent-bg);border-color:rgba(228,155,130,.2);border-left-color:var(--accent)}
.callout-tag{display:inline-block;font-size:10.5px;font-weight:700;letter-spacing:.08em;color:var(--sage);margin-bottom:6px}
.callout.hot .callout-tag{color:var(--accent)}
.callout-body{line-height:1.8}
.callout-body strong{color:var(--ink)}

.table-card{overflow:hidden}
.tw{overflow:auto}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;vertical-align:top;padding:10px 14px;border-bottom:1px solid var(--line-soft);overflow-wrap:anywhere}
th:first-child,td:first-child{min-width:96px}
th{background:var(--surface-2);color:var(--ink);font-weight:650;white-space:nowrap;position:sticky;top:0;z-index:1}
tbody tr{transition:background .18s}
tbody tr:hover{background:rgba(255,255,255,.03)}
tbody tr:nth-child(even){background:rgba(255,255,255,.014)}
tr:last-child td{border-bottom:0}
.table-foot{padding:7px 14px;font-size:11px;color:var(--ink-3);text-align:right;border-top:1px solid var(--line-soft);background:var(--surface-2)}

.code-card{overflow:hidden;background:var(--code)}
.code-head{display:flex;justify-content:space-between;align-items:center;padding:9px 14px;background:var(--surface-2);border-bottom:1px solid var(--line);font-size:11.5px;color:var(--ink-3)}
.copy{background:var(--surface-3);color:var(--ink-2);border:1px solid var(--line);border-radius:7px;font:inherit;font-size:11px;padding:3px 10px;cursor:pointer}
.copy:hover{color:var(--accent);border-color:var(--accent)}
pre{margin:0;padding:15px 18px;overflow:auto}
pre code{font:12.5px/1.7 ui-monospace,Consolas,"Courier New",monospace;color:#cfe3d9;white-space:pre}
.rule{height:1px;background:var(--line);margin:8px 0;position:relative}
.rule span{position:absolute;left:0;top:0;width:44px;height:2px;background:var(--accent)}

/* 回顶 */
.backtop{position:fixed;right:24px;bottom:24px;width:42px;height:42px;border-radius:13px;
  background:var(--surface-3);border:1px solid var(--line);color:var(--ink);cursor:pointer;font-size:18px;
  box-shadow:var(--shadow);opacity:0;transform:translateY(14px);pointer-events:none;transition:opacity .3s var(--ease),transform .3s var(--ease)}
.backtop.is-on{opacity:1;transform:translateY(0);pointer-events:auto}
.backtop:hover{color:var(--accent);border-color:var(--accent)}
.mobile-bar{display:none}

@media(max-width:980px){
  .shell{grid-template-columns:1fr;padding:14px 14px 80px;gap:14px}
  .side{position:fixed;inset:0 auto 0 0;width:min(300px,84vw);max-height:none;z-index:80;
    padding:14px;background:var(--bg);border-right:1px solid var(--line);transform:translateX(-104%);
    transition:transform .35s var(--ease);box-shadow:20px 0 60px rgba(0,0,0,.45)}
  .side.is-open{transform:translateX(0)}
  .mask{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:75;opacity:0;pointer-events:none;transition:opacity .3s}
  .mask.is-on{opacity:1;pointer-events:auto}
  .mobile-bar{display:flex;position:sticky;top:0;z-index:60;align-items:center;gap:10px;
    background:rgba(13,18,24,.94);border-bottom:1px solid var(--line);padding:10px 14px}
  .menu-btn{background:var(--surface-2);border:1px solid var(--line);color:var(--ink);border-radius:9px;font:inherit;font-size:13px;padding:6px 11px;cursor:pointer}
  .mobile-bar b{font-size:13px;color:var(--ink-2);font-weight:600}
  .hero,.chapter{padding:20px 18px}
  .stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ch-head h2{font-size:17px}
}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important;animation:none!important}}
</style></head>
<body>
<div class="progress" aria-hidden="true"><i id="prog"></i></div>
<div class="mobile-bar"><button class="menu-btn" id="menuBtn" type="button" aria-label="打开目录">目录</button><b>项目接手手册 · 深色阅读版</b></div>
<div class="mask" id="mask"></div>
<div class="shell">
  <aside class="side" id="side">
    <div class="card brand">
      <div class="brand-top"><i></i>HANDBOOK · 唯一技术真源</div>
      <h1>《不属于我的周末》<br>项目接手手册</h1>
      <p>离线深色阅读版 · 由 Markdown 单向生成</p>
      <div class="brand-chips"><span>${chapters.length} 章</span><span>${tableCount} 表</span><span>${checkDate} 核对</span></div>
    </div>
    <div class="searchbox"><input id="q" type="search" placeholder="筛选章节目录…" aria-label="筛选目录"><kbd>/</kbd></div>
    <nav class="card nav-card" id="nav" aria-label="手册目录">${nav}<div class="nav-empty" id="navEmpty">没有匹配的章节</div></nav>
    <div class="card side-foot">修改请编辑 <code>docs/项目接手手册.md</code><br>然后运行 <code>node build/render-manual.mjs</code><br>禁止手改本 HTML</div>
  </aside>
  <main class="main">
    <header class="card hero" id="top">
      <div class="hero-kicker">PROJECT HANDBOOK · 接手必读</div>
      <h2>${esc(docTitle)}</h2>
      <p class="lead-text">给后续会话 / AI 看的唯一权威接手文档。按章节卡片阅读，冲突时以源码与最新日志为准。</p>
      <div class="stats">
        <div class="stat"><b>${chapters.length}</b><span>章节卡片</span></div>
        <div class="stat"><b>${tableCount}</b><span>数据契约表</span></div>
        <div class="stat"><b>${staleCount}</b><span>已标过时条目</span></div>
        <div class="stat"><b>${checkDate.slice(5)}</b><span>最后核对</span></div>
      </div>
      <div class="chips">${quick}</div>
      ${leadHtml}
    </header>
    ${chaptersHtml}
  </main>
</div>
<button class="backtop" id="backTop" type="button" aria-label="返回顶部">↑</button>
<script>
(function(){
  var prog=document.getElementById('prog'), back=document.getElementById('backTop');
  var links=Array.prototype.slice.call(document.querySelectorAll('#nav a[href^="#"]'));
  var targets=links.map(function(a){return document.querySelector(a.getAttribute('href'));});
  var tick=false;
  function paint(){
    tick=false;
    var y=window.scrollY||0, h=document.documentElement.scrollHeight-window.innerHeight;
    prog.style.transform='scaleX('+(h>0?Math.min(1,y/h):0)+')';
    back.classList.toggle('is-on',y>420);
    var cur=0;
    for(var k=0;k<targets.length;k++){
      var el=targets[k];
      if(el&&el.getBoundingClientRect().top<=window.innerHeight*0.38)cur=k;
    }
    links.forEach(function(a,idx){a.classList.toggle('is-active',idx===cur);});
  }
  function onScroll(){if(!tick){tick=true;requestAnimationFrame(paint);}}
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',onScroll);
  paint();
  back.addEventListener('click',function(){window.scrollTo({top:0,behavior:'smooth'});});

  /* 目录搜索 */
  var q=document.getElementById('q'), groups=Array.prototype.slice.call(document.querySelectorAll('.nav-group'));
  function filter(){
    var v=q.value.trim().toLowerCase(), hit=0;
    groups.forEach(function(g){
      var main=g.querySelector('.nav-main'), subs=Array.prototype.slice.call(g.querySelectorAll('.nav-sub'));
      var sec=main?document.querySelector(main.getAttribute('href')):null;
      var bodyHit=!!(v&&sec&&(sec.getAttribute('data-search')||'').indexOf(v)>=0);
      var titleHit=!!(v&&main&&main.textContent.toLowerCase().indexOf(v)>=0);
      var showMain=!v||titleHit||bodyHit, n=0;
      if(main)main.classList.toggle('nav-hidden',!showMain);
      if(showMain&&v)n++;
      subs.forEach(function(a){
        var ok=!v||bodyHit||a.textContent.toLowerCase().indexOf(v)>=0;
        a.classList.toggle('nav-hidden',!ok);
        if(ok&&v)n++;
      });
      g.classList.toggle('nav-hidden',v&&n===0);
      hit+=n;
    });
    document.getElementById('navEmpty').style.display=(v&&hit===0)?'block':'none';
  }
  q.addEventListener('input',filter);
  q.addEventListener('keydown',function(e){
    if(e.key==='Enter'){var first=document.querySelector('#nav a:not(.nav-hidden)');if(first)first.click();}
    if(e.key==='Escape'){q.value='';filter();q.blur();}
  });
  document.addEventListener('keydown',function(e){
    if(e.key==='/'&&document.activeElement!==q&&!/input|textarea/i.test(document.activeElement.tagName)){e.preventDefault();q.focus();}
  });

  /* 代码复制 */
  document.querySelectorAll('[data-copy]').forEach(function(b){
    b.addEventListener('click',function(){
      var txt=document.getElementById(b.getAttribute('data-copy')).textContent;
      var done=function(){b.textContent='已复制';setTimeout(function(){b.textContent='复制';},1400);};
      if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(txt).then(done,fallback);}else fallback();
      function fallback(){var t=document.createElement('textarea');t.value=txt;document.body.appendChild(t);t.select();
        try{document.execCommand('copy');done();}catch(err){}t.remove();}
    });
  });

  /* 移动端目录抽屉 */
  var side=document.getElementById('side'),mask=document.getElementById('mask');
  function drawer(on){side.classList.toggle('is-open',on);mask.classList.toggle('is-on',on);}
  document.getElementById('menuBtn').addEventListener('click',function(){drawer(!side.classList.contains('is-open'));});
  mask.addEventListener('click',function(){drawer(false);});
  document.querySelectorAll('#nav a').forEach(function(a){a.addEventListener('click',function(){drawer(false);});});
})();
</script>
</body></html>
`;
fs.writeFileSync(OUT, html, 'utf8');
console.log('rendered', path.relative(ROOT, OUT), html.length, 'bytes |',
  chapters.length, 'chapters |', allHeadings.length, 'headings |', tableCount, 'tables');
