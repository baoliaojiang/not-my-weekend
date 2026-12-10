/* =========================================================
   八类结局可达性检查（纯逻辑，不开浏览器）· v0.7.0
   ---------------------------------------------------------
   1. 给每一类结局构造一份「按规则应该得到它」的存档状态，
      确认 decideEnding 真的返回它；
   2. 确认第六章里有 judge 节点，且八个结局段落都还在；
   3. 确认判定要用的信号，剧情里真的写得出来
      （决策表里的每一句都能在章节数据里找到对应选项）。

   用法：node tools/test-endings.mjs
   ========================================================= */

import ch0 from '../scripts/data/ch0.js';
import ch1 from '../scripts/data/ch1.js';
import ch2 from '../scripts/data/ch2.js';
import ch3 from '../scripts/data/ch3.js';
import ch4 from '../scripts/data/ch4.js';
import ch5 from '../scripts/data/ch5.js';
import ch6 from '../scripts/data/ch6.js';
import {
  ENDINGS, ENDING_ORDER, ENDING_HINTS, KEY_MATERIALS,
  decideEnding, keyMaterialCount
} from '../scripts/core/judge.js';
import { DECISIONS } from '../scripts/core/decisions.js';

let bad = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) bad++;
  console.log(`${cond ? '✓' : '✗'} ${name}${extra ? '　' + extra : ''}`);
};

const st = (o = {}) => ({
  flags: { ...(o.flags || {}) },
  self: { record: 0, tact: 50, pressure: 35, stance: 15, ...(o.self || {}) },
  stats: { shen: { trust: o.shen || 40, pressure: 55 } },
  materials: o.mats || []
});

const MATS4 = KEY_MATERIALS.slice(0, 4);

const CASES = [
  ['collective', st({
    flags: { ch4_stance: 'collective', ch6_group: 'speak' }
  }), '第四章提议一起去找老师 + 第六章在群里开口'],
  ['isolated', st({
    flags: { report_mode: 'formal', ch4_stance: 'open', real_name: true, ch6_group: 'off' }
  }), '正式反映 + 当众说完 + 实名 + 没人一起'],
  ['compromise', st({
    flags: { report_mode: 'talk' }, shen: 40
  }), '面谈 + 没谈到人'],
  ['institutional', st({
    flags: { report_mode: 'formal', supplement: 'yes' },
    mats: MATS4, self: { record: 35 }
  }), '正式反映 + 交材料 + 关键材料 4 + 记录 35'],
  ['procedural', st({
    flags: { report_mode: 'formal', supplement: 'yes' },
    mats: ['M203'], self: { record: 20 }
  }), '正式反映但材料只有 1 份'],
  ['reconcile', st({
    flags: { report_mode: 'talk', ch6_go: 'school' }, shen: 64
  }), '面谈 + 沈予安 64 + 那天去了学校'],
  ['hidden', st({
    flags: {
      report_mode: 'formal', supplement: 'safe', real_name: false,
      ch6_night: 'pack', ACH_NO_PRIVATE_DATA: true, ACH_NOT_A_VERDICT: true
    },
    mats: MATS4, self: { record: 23, tact: 62 }
  }), '正式反映 + 先查政策 + 匿名 + 材料齐 + 分寸 62 + 只写已核实'],
  ['silence', st({}), '什么都没做']
];

console.log('== 一、结局判定 ==');
for (const [want, state, desc] of CASES) {
  const got = decideEnding(state);
  ok(`${want} ← ${desc}`, got === want, got === want ? '' : `实际得到 ${got}`);
}

/* ---------------- 2. 第六章结构 ---------------- */
console.log('\n== 二、第六章结构 ==');
const labels = new Set((ch6.nodes || []).filter(n => n.t === 'label').map(n => n.name));
const endingNodes = new Map((ch6.nodes || []).filter(n => n.t === 'ending').map(n => [n.id, n]));
for (const id of Object.keys(ENDINGS)) {
  ok(`第六章有 ${ENDINGS[id].name}（${id}）`, labels.has('e_' + id) && endingNodes.has(id));
}
ok('结局段落数量与结局表一致', endingNodes.size === Object.keys(ENDINGS).length,
  `${endingNodes.size} / ${Object.keys(ENDINGS).length}`);
ok('关于本作里的结局提示齐全', ENDING_HINTS.length === Object.keys(ENDINGS).length);
ok('判定顺序覆盖全部结局', ENDING_ORDER.length === Object.keys(ENDINGS).length &&
  ENDING_ORDER.every(id => ENDINGS[id]));
const judges = (ch6.nodes || []).filter(n => n.t === 'judge');
ok('第六章有结局判定节点（judge）', judges.length === 1, `${judges.length} 个`);
ok('第六章没有残留的无条件结局跳转',
  !(ch6.nodes || []).some(n => n.t === 'goto' && /^e_/.test(n.label || '')));

/* ---------------- 3. 判定信号在剧情里写得出来 ---------------- */
console.log('\n== 三、判定信号来源 ==');
const CH = { ch3, ch4, ch5, ch6 };
for (const [id, table] of Object.entries(DECISIONS)) {
  const ch = CH[id];
  const texts = [];
  (ch.nodes || []).forEach(n => {
    if (n.t === 'choice') (n.options || []).forEach(o => texts.push(o.text));
  });
  const missing = Object.keys(table).filter(k => !texts.includes(k));
  ok(`${id} 决策表每一句都能在剧情里找到`, missing.length === 0, missing.join(' / '));
}

/* 判定用到的每个标记，都必须有至少一条决策写得出来 */
const written = new Set();
for (const table of Object.values(DECISIONS)) {
  for (const hit of Object.values(table)) {
    Object.keys(hit.flags || {}).forEach(k => written.add(k));
  }
}
for (const k of ['report_mode', 'ch4_stance', 'supplement', 'real_name',
  'ch6_group', 'ch6_night', 'ch6_go', 'ch6_hall']) {
  ok(`标记 ${k} 有决策写入`, written.has(k));
}

/* ---------------- 4. 关键材料在剧情里拿得到 ---------------- */
console.log('\n== 四、关键材料 ==');
const obtained = new Set();
for (const ch of [ch0, ch1, ch2, ch3, ch4, ch5, ch6]) {
  (ch.nodes || []).forEach(n => {
    if (n.t === 'mat' && n.id) obtained.add(n.id);
    if (n.t === 'choice') (n.options || []).forEach(o =>
      (o.effects || []).forEach(e => e.mat && obtained.add(e.mat)));
  });
}
for (const id of KEY_MATERIALS) ok(`关键材料 ${id} 可获得`, obtained.has(id));
ok('关键材料数等于 5', KEY_MATERIALS.length === 5);

const full = st({ mats: KEY_MATERIALS.slice() });
ok('keyMaterialCount 统计正确', keyMaterialCount(full) === KEY_MATERIALS.length,
  `${keyMaterialCount(full)}`);

console.log(`\n结果：${bad ? bad + ' 项未通过' : '全部通过'}`);
process.exit(bad ? 1 : 0);
