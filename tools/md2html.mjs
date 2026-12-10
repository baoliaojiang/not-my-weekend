// -*- coding: utf-8 -*-
/* 极简 Markdown → 单文件 HTML（只支持本项目文档用得到的语法：
   标题、段落、列表、表格、引用、分隔线、行内代码与加粗）。
   用法：node tools/md2html.mjs <输入.md> [输出.html] */
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2];
if (!src) { console.error('用法：node tools/md2html.mjs <输入.md> [输出.html]'); process.exit(1); }
const out = process.argv[3] || src.replace(/\.md$/i, '.html');
const md = fs.readFileSync(src, 'utf8');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

const lines = md.split(/\r?\n/);
const html = [];
let i = 0;

const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

while (i < lines.length) {
  const l = lines[i];

  if (!l.trim()) { i++; continue; }

  const h = l.match(/^(#{1,6})\s+(.*)$/);
  if (h) { html.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }

  if (/^\s*---+?\s*$/.test(l)) { html.push('<hr />'); i++; continue; }

  if (l.startsWith('>')) {
    const buf = [];
    while (i < lines.length && lines[i].startsWith('>')) { buf.push(lines[i].replace(/^>\s?/, '')); i++; }
    html.push(`<blockquote>${buf.map(inline).join('<br />')}</blockquote>`);
    continue;
  }

  if (isTableRow(l) && isTableRow(lines[i + 1] || '') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
    const head = cells(l);
    i += 2;
    const rows = [];
    while (i < lines.length && isTableRow(lines[i])) { rows.push(cells(lines[i])); i++; }
    html.push(
      '<table><thead><tr>' + head.map(c => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
      '</tbody></table>'
    );
    continue;
  }

  if (/^\s*([-*+]|\d+\.)\s+/.test(l)) {
    const ordered = /^\s*\d+\.\s+/.test(l);
    const items = [];
    while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
      let item = lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, '');
      i++;
      // 续行（缩进）并进上一条
      while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        item += ' ' + lines[i].trim();
        i++;
      }
      items.push(`<li>${inline(item)}</li>`);
    }
    html.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`);
    continue;
  }

  const buf = [];
  while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|>|\s*([-*+]|\d+\.)\s|---+?\s*$)/.test(lines[i]) && !isTableRow(lines[i])) {
    buf.push(lines[i]);
    i++;
  }
  if (buf.length) html.push(`<p>${inline(buf.join(' '))}</p>`);
  else i++;
}

const title = (md.match(/^#\s+(.*)$/m) || ['', '文档'])[1];
const doc = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<style>
:root{
  --bg:#f6f7f9; --card:#ffffff; --ink:#1b2029; --ink2:#4a5262; --line:#e3e6ec;
  --fill:#3d7fd9; --code:#eef1f6;
}
@media (prefers-color-scheme: dark){
  :root{ --bg:#12151b; --card:#191d25; --ink:#eceef2; --ink2:#aab2c0; --line:#2a303b; --code:#232833; }
}
*{box-sizing:border-box}
body{
  margin:0; padding:32px 16px 64px;
  background:var(--bg); color:var(--ink);
  font:16px/1.75 "MiSans","PingFang SC","Microsoft YaHei",system-ui,sans-serif;
}
main{max-width:920px;margin:0 auto;background:var(--card);border:1px solid var(--line);
  border-radius:18px;padding:36px 40px;}
h1{font-size:1.9rem;margin:0 0 8px;letter-spacing:.02em}
h2{margin:36px 0 12px;font-size:1.3rem;padding-top:18px;border-top:1px solid var(--line)}
h3{margin:24px 0 8px;font-size:1.08rem;color:var(--fill)}
p{margin:10px 0}
ul,ol{margin:10px 0;padding-left:1.4em}
li{margin:4px 0}
blockquote{margin:14px 0;padding:10px 14px;border-left:3px solid var(--fill);
  background:var(--code);border-radius:0 10px 10px 0;color:var(--ink2)}
hr{border:none;border-top:1px solid var(--line);margin:24px 0}
code{background:var(--code);padding:1px 6px;border-radius:6px;font-size:.9em;
  font-family:"Cascadia Mono",Consolas,monospace}
table{width:100%;border-collapse:collapse;margin:14px 0;font-size:.94rem}
th,td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}
th{background:var(--code);font-weight:600}
tbody tr:nth-child(even){background:color-mix(in srgb,var(--code) 45%,transparent)}
</style>
</head>
<body>
<main>
${html.join('\n')}
</main>
</body>
</html>
`;

fs.writeFileSync(out, doc, 'utf8');
console.log('已生成：', path.resolve(out));
