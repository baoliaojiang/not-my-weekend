/* =========================================================
   第一章剧情预览（导出成 Markdown 给人看）
   ---------------------------------------------------------
   用法：node tools/ch1-preview.mjs
   产物：docs/ch1-预览.md

   目的：让主人不用翻 JS 就能看出这一章是不是照鸣潮那种路数写的 ——
     · 每段剧情结束回到「数值主界面」（rest 节点）
     · 阶段目标跟着剧情往前走（goal 节点）
     · 地图行动项：每条落在哪个地点、去了会看到什么（hubActions）
   ========================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ch1 from '../scripts/data/ch1.js';
import { PLACES, ZONES, zoneOf } from '../scripts/data/places.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'docs', 'ch1-预览.md');

const esc = (s) => String(s == null ? '' : s).replace(/\|/g, '\\|');
const who = (n) => n.name || n.who || '';
const zoneLabel = (id) => (ZONES.find(z => z.id === zoneOf(id)) || {}).label || '';

/* 把一段节点渲染成正文行 */
function renderNodes(nodes, indent = '') {
  const out = [];
  for (const n of nodes || []) {
    switch (n.t) {
      case 'bg':
        out.push(`${indent}**［场景］** ${n.place || n.id}　\`${n.id}\``);
        break;
      case 'music':
        out.push(`${indent}**［音乐］** \`${n.id}\``);
        break;
      case 'show':
        out.push(`${indent}**［上场］** ${n.id}（${n.pos || 'center'}）`);
        break;
      case 'hide':
        out.push(`${indent}**［下场］** ${n.id}`);
        break;
      case 'narr':
        out.push(`${indent}> ${n.text}`);
        break;
      case 'say':
        out.push(`${indent}**${who(n)}**：${n.text}`);
        break;
      case 'choice':
        out.push(`${indent}**［选项］** ${n.prompt || ''}`);
        (n.options || []).forEach((o, i) => out.push(`${indent}　${i + 1}. ${o.text}`));
        break;
      case 'self':
        out.push(`${indent}　· 主角数值 \`${n.id}\` ${n.v > 0 ? '+' : ''}${n.v}${n.hint ? `（${n.hint}）` : ''}`);
        break;
      case 'stat':
        out.push(`${indent}　· 人物 \`${n.who}\` 信赖 ${n.trust > 0 ? '+' : ''}${n.trust || 0}` +
          `${n.pressure ? ` 压力 ${n.pressure > 0 ? '+' : ''}${n.pressure}` : ''}` +
          `${n.stance ? ` 立场→${n.stance}` : ''}`);
        break;
      case 'goal':
        out.push(`${indent}　· 阶段目标 → ${Math.round((n.progress || 0) * 100)}%${n.note ? '：' + n.note : ''}`);
        break;
      case 'note':
        out.push(`${indent}　· 记一条：**${n.text}**`);
        break;
      case 'mat':
        out.push(`${indent}**［材料］** \`${n.id}\``);
        break;
      case 'flag':
        out.push(`${indent}　· 标记 \`${n.key}\`${n.value === false ? ' = false' : ''}`);
        break;
      case 'phone':
        out.push(`${indent}**［手机］** \`${n.id || ''}\``);
        break;
      default:
        out.push(`${indent}　· \`${n.t}\` ${JSON.stringify(n).slice(0, 80)}`);
    }
  }
  return out;
}

const L = [];
L.push(`# ${ch1.title} · ${ch1.name}`);
L.push('');
L.push(`> 剧情内日期：${ch1.dayLabel}　·　自动导出，勿手改（改 \`scripts/data/ch1.js\`）`);
L.push('');

/* ---- 阶段目标线 ---- */
const goals = [];
const collectGoals = (nodes, where) => {
  for (const n of nodes || []) {
    if (n.t === 'goal') goals.push({ where, ...n });
  }
};
collectGoals(ch1.nodes, '主线');
for (const a of ch1.hubActions || []) collectGoals(a.script, `地图·${a.title}`);
goals.sort((a, b) => (a.progress || 0) - (b.progress || 0));
L.push('## 阶段目标线');
L.push('');
L.push('| 进度 | 目标 | 提示 | 出现位置 |');
L.push('| --- | --- | --- | --- |');
for (const g of goals) {
  L.push(`| ${Math.round((g.progress || 0) * 100)}% | ${esc(g.title)} | ${esc(g.note)} | ${esc(g.where)} |`);
}
L.push('');

/* ---- 地图行动项 ---- */
L.push('## 地图行动项（调查中枢）');
L.push('');
L.push('每项花 1 点行动点。`place` 决定它落在地图的哪个地点。');
L.push('');
L.push('| 地点 | 区 | 标签 | 标题 | 说明 | 可重复 |');
L.push('| --- | --- | --- | --- | --- | --- |');
for (const a of ch1.hubActions || []) {
  const p = PLACES[a.place];
  L.push(`| ${p ? p.name : a.place} | ${zoneLabel(a.place)} | ${esc(a.tag || '调查')} | ${esc(a.title)} | ${esc(a.desc || '')} | ${a.once ? '否' : '是'} |`);
}
L.push('');
for (const a of ch1.hubActions || []) {
  const p = PLACES[a.place];
  L.push(`### ${a.title}`);
  L.push('');
  L.push(`地点：**${p ? p.name : a.place}**（${zoneLabel(a.place)}区）　·　标签：${a.tag || '调查'}　·　行动点：${a.ap || 1}`);
  L.push('');
  L.push(...renderNodes(a.script));
  L.push('');
}

/* ---- 主线，按 rest 切段 ---- */
L.push('## 主线');
L.push('');
let seg = 1;
let buf = [];
const flush = () => {
  if (!buf.length) return;
  L.push(`### 第 ${seg} 段`);
  L.push('');
  L.push(...buf);
  L.push('');
  buf = [];
  seg += 1;
};
for (const n of ch1.nodes || []) {
  if (n.t === 'rest') {
    flush();
    L.push(`---`);
    L.push('');
    L.push(`**［回到数值主界面］** ${n.chip || ''}　·　按钮：${n.go || '继续'}`);
    L.push('');
    continue;
  }
  if (n.t === 'hub') {
    flush();
    L.push('---');
    L.push('');
    L.push('**［打开地图］** 调查中枢：点地点 → 花行动点 → 换场景');
    L.push('');
    continue;
  }
  if (n.t === 'goal') {
    buf.push(`　· 阶段目标更新：${n.title}（${Math.round((n.progress || 0) * 100)}%）${n.note ? ' · ' + n.note : ''}`);
    continue;
  }
  if (n.t === 'end') {
    buf.push('**［本章结束］**');
    continue;
  }
  buf.push(...renderNodes([n]));
}
flush();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, L.join('\n') + '\n', 'utf8');
console.log('已写出', OUT, `（${L.length} 行，${seg - 1} 段，${(ch1.hubActions || []).length} 个地图行动项）`);
