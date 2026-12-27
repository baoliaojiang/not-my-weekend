/* 从真源同步官网协议与可读 MD 文档：
 *   node build/gen-agreements.mjs
 * 真源 → 产物（单向生成，禁止手改产物）：
 *   scripts/data/notices.js  → site/agreements.js、docs/用户协议.md、docs/隐私政策.md、docs/测试保密协议.md
 *   v2/scripts/launcher.js   → site/agreements.js 的 ageHtml、docs/适龄提示.md
 *   LICENSE（根目录）        → docs/许可协议.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { NOTICES } = await import(pathToFileURL(path.join(ROOT, 'scripts', 'data', 'notices.js')).href);
const launcher = fs.readFileSync(path.join(ROOT, 'v2', 'scripts', 'launcher.js'), 'utf8');

const pick = id => {
  const n = NOTICES.find(x => x.id === id);
  if (!n) throw new Error('notices.js 缺少协议: ' + id);
  return { id: n.id, title: n.title, date: n.date, md: n.md };
};
const agreements = [pick('user-agreement'), pick('privacy-policy'), pick('test-nda')];

const fn = launcher.match(/function openAgeNote\(\)\s*\{[\s\S]*?body:\s*`([\s\S]*?)`\s*\}\);/);
if (!fn) throw new Error('launcher.js 未能提取 openAgeNote 的适龄说明正文');
const ageHtml = fn[1];

const outSite = '/* 自动生成：文本逐字取自 scripts/data/notices.js 与 v2/scripts/launcher.js，请勿手改 */\n'
  + 'window.SITE_DOCS = '
  + JSON.stringify({ agreements, ageHtml }, null, 2) + ';\n';
fs.writeFileSync(path.join(ROOT, 'site', 'agreements.js'), outSite, 'utf8');

const docs = path.join(ROOT, 'docs');
const writeMd = (name, title, body, src) => {
  const head = `# ${title}\n\n> 版本日期：${agreements.find(a => a.id === src)?.date || '2026年12月27日'}`
    + `｜真源：\`scripts/data/notices.js\``
    + `｜由 \`node build/gen-agreements.mjs\` 单向生成，**仅供阅读，请勿手改**，修改请改真源。\n\n---\n\n`;
  fs.writeFileSync(path.join(docs, name), head + body.trim() + '\n', 'utf8');
};

/* LICENSE 纯文本 → 可读 Markdown：只做结构标记转换，逐句不改措辞 */
function licenseToMd(lic) {
  const out = [];
  let buf = '';
  const flush = () => { if (buf) { out.push(buf.trim()); buf = ''; } };
  for (const raw of lic.replace(/\r\n/g, '\n').split('\n')) {
    const l = raw.trim();
    if (!l) { flush(); out.push(''); continue; }
    if (/^─+$/.test(l)) { flush(); continue; }
    if (/^著作权所有/.test(l)) { flush(); out.push('> ' + l); continue; }
    if (/^《不属于我的周末》/.test(l)) { flush(); out.push('## ' + l); continue; }
    if (/^[一二三四五六七]、/.test(l)) { flush(); out.push('', '## ' + l); continue; }
    if (/^·\s+/.test(l)) { flush(); out.push('- ' + l.replace(/^·\s+/, '')); continue; }
    // 四个及以上空格开头的续行：并入上一条列表项，避免列表被拆碎
    if (/^\s{4,}\S/.test(raw) && out.length && /^\s*(?:- |\d+\. )/.test(out[out.length - 1])) {
      out[out.length - 1] += ' ' + l;
      continue;
    }
    if (/^\d+\.\s+/.test(l)) { if (buf) { out.push(buf.trim()); } buf = l; continue; }
    buf += (buf ? (/[：:]$/.test(buf) ? '' : ' ') : '') + l;
  }
  flush();
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/* 适龄说明 HTML → 可读 Markdown */
const ageMd = ageHtml
  .replace(/<p>/g, '\n').replace(/<\/p>/g, '\n')
  .replace(/<br\s*\/?>/g, '\n')
  .replace(/<b>\s*/g, '**').replace(/<\/b>/g, '**')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .split('\n').map(s => s.trim()).filter(Boolean)
  .join('\n').replace(/(【[^】]+】[^\n]*)\n(?=【)/g, '$1\n\n');

const MD_NAME = {
  'user-agreement': '用户协议.md',
  'privacy-policy': '隐私政策.md',
  'test-nda': '测试保密协议.md'
};
for (const a of agreements) writeMd(MD_NAME[a.id], a.title, a.md, a.id);
const licTxt = licenseToMd(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'));
fs.writeFileSync(path.join(docs, '许可协议.md'),
  '# 《不属于我的周末》许可协议（LICENSE 阅读版）\n\n'
  + '> 真源：仓库根目录 `LICENSE`｜由 `node build/gen-agreements.mjs` 单向生成，**仅供阅读，请勿手改**。\n\n---\n\n'
  + licTxt.trim() + '\n', 'utf8');
fs.writeFileSync(path.join(docs, '适龄提示.md'),
  '# 《不属于我的周末》游戏适龄提示\n\n'
  + '> 真源：`v2/scripts/launcher.js` 的 `openAgeNote()`｜由 `node build/gen-agreements.mjs` 单向生成，**仅供阅读，请勿手改**。\n\n---\n\n'
  + ageMd + '\n', 'utf8');

console.log('generated:', [
  'site/agreements.js',
  'docs/用户协议.md', 'docs/隐私政策.md', 'docs/测试保密协议.md', 'docs/许可协议.md', 'docs/适龄提示.md'
].join(', '));
