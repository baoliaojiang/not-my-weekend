/* =========================================================================
   对质战斗 · 全新重做（2026-12-19）
   规则沿用「幻造：圣杯战争」式玩法并用本作题材重写：
     · 每回合抽 5 张牌，魔力回到 3 点（上限 7），用掉不保留
     · 用牌进弃牌堆，抽牌堆抽空把弃牌堆洗回；带「保留」的牌回合结束不进弃牌堆
     · 每打出一张牌按它的费用充能（1 + 费用，4 星再 +1），给该牌归属的角色充能
     · 终结技需要多少充能由当前卡组实时算出：= 卡组里能给该角色充能的牌合计
     · 队伍共享生命值（底气），清零前把对方论点说服即胜；没有回合上限
     · 敌方按「意图」循环出招，每条血条（阶段）有自己的生命与循环；意图提前显示在顶部，可用削弱 / 削盾反制
     · 敌方弱点属性 ×1.5 并额外削 1 层护盾；每层护盾使每段伤害 −1
     · 顶部 / 队伍血条实时显示「本次出牌预估削减」与「敌方下回合将造成的伤害」
   数值只写在 RULES / MATES / CARDS / FOES 里。
   ========================================================================= */

import { ULTS, ULT_FALLBACK, ULT_RULE, ULT_DRAFT, ultOf, ultFxText } from './data/ults.js';
import { getSettings } from './data.js';

const $ = id => document.getElementById(id);
const $$ = sel => [...document.querySelectorAll(sel)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, ms));
const D = ms => wait(Math.max(16, Math.round(ms / (S.fast || 1))));

/* ---------- 战斗页配乐：准备/阵容用 calm，战斗中用 tense ----------
   源码页在 v2/ 下，资源前缀 ../；打包后 battle.html 在 www 根，前缀 ./（由 make-www 注入）。 */
let _bgm = null, _bgmId = '';
function playBattleBgm(id){
  if (_bgmId === id) return;
  const st = getSettings();
  if (_bgm) { try { _bgm.pause(); } catch (e) {} }
  _bgmId = id;
  const prefix = window.__ZB_ASSET_PREFIX || '../';
  _bgm = new Audio(`${prefix}assets/music/${id}.mp3`);
  _bgm.loop = true;
  _bgm.volume = st.bgmOn === false ? 0 : Math.max(0, Math.min(1, Number(st.bgmVolume ?? 0.55) * 0.6));
  try { _bgm.play().catch(() => {}); } catch (e) {}
}
/* 浏览器自动播放限制：用户第一次点/按键时把当前曲子真正放出来 */
const unlockBattleAudio = () => { if (_bgm) { try { _bgm.play().catch(() => {}); } catch (e) {} } };
document.addEventListener('pointerdown', unlockBattleAudio);
document.addEventListener('keydown', unlockBattleAudio);

/* ---------- 规则 ---------- */
export const RULES = {
  ATK: 10,                 // 攻击力：伤害 = ATK × 倍率
  TEAM_HP_MAX: 44,         // 队伍共享生命（底气）
  SP_BASE: 3, SP_MAX: 7,   // 每回合魔力回到 SP_BASE
  HAND_MAX: 5, DECK_MAX: 12,
  ULT_MIN_COST: 6,         // 终结技充能下限（充能牌很少时也不会一两张就满）
  ULT_STAR_BONUS: 4,       // 4 星及以上卡额外出 1 点充能
  WEAK_MULT: 1.5,          // 属性克制
  SHIELD_PER_HIT: 1,       // 每层护盾每段 −1
  WEAK_EXTRA_BREAK: 1,     // 克制额外削盾
  SHIELD_MAX: 8,           // 敌方护盾上限
  DRAW_MIN: 2,             // 被干扰「少抽牌」时每回合至少仍抽 2 张
  TOUGH_BASE: 2,           // 攻击牌削韧基础值：基础 + 费用 × TOUGH_PER_COST
  TOUGH_PER_COST: 2,
  WEAK_TOUGH_MULT: 2,      // 克制弱点时削韧 ×2（崩铁式韧性条）
  BREAK_DMG: 12,           // 击破瞬间额外伤害
  BREAK_VULN_MULT: 1.35,   // 击破期间（敌方行动被中断前）受到的伤害倍率
  ULT_TOUGH: 8,            // 终结技基础削韧
  COUNTER_DMG: 4,          // 应对成功：这张牌伤害 +4
  COUNTER_GUARD: 3,        // 应对成功：对方本回合施压 −3
  COUNTER_CHARGE: 1        // 应对成功：额外充能 +1
};

const ATTR = {
  blue:  { name: '逻辑', color: '#3f7fd6' },
  red:   { name: '共情', color: '#cf4136' },
  green: { name: '直觉', color: '#3f9a70' }
};

const ME = {
  id: 'me', name: '林知序', short: '序', file: 'lin_male.webp', attr: 'green'
};

/* ---------- 全部可上场角色（10 位，全部来自人物档案） ----------
   终结技统一放在 data/ults.js（按 id 取），这里不写名称与效果，避免剧情改了文案对不上。 */
const MATES = [
  { id:'shen',  name:'沈予安', short:'安', file:'shen_yuan.webp', attr:'green' },
  { id:'zhou',  name:'周予晴', short:'晴', file:'zhou_yuqing.webp', attr:'blue' },
  { id:'xu',    name:'许小满', short:'满', file:'classmate_xu.webp', attr:'green' },
  { id:'zheng', name:'郑野',   short:'野', file:'classmate_zheng.webp', attr:'red' },
  { id:'luo',   name:'罗一舟', short:'舟', file:'luo_yizhou.webp', attr:'blue' },
  { id:'he',    name:'何雨',   short:'雨', file:'he_yu.webp', attr:'red' },
  { id:'ma',    name:'马文杰', short:'杰', file:'ma_wenjie.webp', attr:'green' },
  { id:'wu',    name:'吴老师', short:'吴', file:'wu_jianguo.webp', attr:'blue' },
  { id:'zyi',   name:'周姨',   short:'姨', file:'zhou_yi.webp', attr:'green' },
  { id:'fu',    name:'校医',   short:'医', file:'fu_yisheng.webp', attr:'blue' }
];

/* ---------- 队友被动（每位队友一套，只有他被带上场时生效） ----------
   与终结技一样，文字和数值只写在这里；调整数值不必改战斗逻辑。 */
const PASSIVES = {
  shen:  { name:'守势', text:'每个新回合开始时，回复 1 点队伍生命' },
  zhou:  { name:'调度', text:'每回合打出的第一张 0 费牌，额外抽 1 张牌' },
  xu:    { name:'传话', text:'用克制对方弱点的牌攻击时，额外充能 +1' },
  zheng: { name:'顶上去', text:'每回合受到的施压伤害 −2' },
  luo:   { name:'对账', text:'对方每次获得护盾时，自动削掉其中 2 层' },
  he:    { name:'稳住', text:'每回合第一张带「削弱」的牌，削弱量 +3' },
  ma:    { name:'搅局', text:'每回合第一张攻击牌若对方有护盾，额外削 1 层' },
  wu:    { name:'兜底', text:'你打出的治疗牌，额外回复 2 点生命' },
  zyi:   { name:'照应', text:'回合结束时，每张留在手里的「保留」牌回复 1 点生命（最多算 2 张）' },
  fu:    { name:'处置', text:'释放终结技后立刻返还 2 点充能' }
};

/* ---------- 卡池 ----------
   who: 'me' 林知序专属 / 'mate' 当前队友专属（mate=角色 id）/ 'any' 通用（为林知序充能）
   fx: 'vuln' 挂破绽 | 'shield=n' 削盾 | 'heal=n' 回血 | 'sp=n' 回魔力 | 'draw=n' 抽牌
       'weaken=n' 敌方下轮 −n | 'buff=n' 本回合攻击 +n | 'vulnBonus' 目标有破绽时伤害翻倍
   desc 就是卡面上直接显示的效果文字。 */
const CARDS = [
  /* —— 林知序 · 4 张 —— */
  { id:'m_ask',  name:'把话问清', cost:1, attr:'blue',  mult:1.2, who:'me', stars:3, desc:'120% 伤害 · 挂破绽（下次受击 ×1.5）', fx:'vuln' },
  { id:'m_note', name:'记下时间', cost:0, attr:'green', mult:0,   who:'me', stars:2, desc:'抽 1 张 · 保留', fx:'draw=1', retain:true, glyph:'✎' },
  { id:'m_calm', name:'深呼吸',   cost:1, attr:'green', mult:0,   who:'me', stars:2, desc:'回复 6 点队伍生命', fx:'heal=6', glyph:'🌿' },
  { id:'m_open', name:'把话摊开', cost:2, attr:'red',   mult:2.0, who:'me', stars:4, desc:'200% 伤害 · 目标有破绽时伤害翻倍', fx:'vulnBonus' },

  /* —— 通用 · 8 张 —— */
  { id:'c_ask',   name:'追问一句', cost:1, attr:'red',   mult:1.4, who:'any', stars:2, desc:'140% 伤害', glyph:'💬' },
  { id:'c_check', name:'核对原文', cost:1, attr:'blue',  mult:1.3, who:'any', stars:2, desc:'130% 伤害 · 削 1 层护盾', fx:'shield=1', glyph:'📄' },
  { id:'c_proof', name:'摆出证据', cost:2, attr:'blue',  mult:2.2, who:'any', stars:3, desc:'220% 伤害', glyph:'📎' },
  { id:'c_echo',  name:'找人帮腔', cost:1, attr:'red',   mult:1.2, who:'any', stars:2, desc:'120% 伤害 · 抽 1 张', fx:'draw=1', glyph:'🙋' },
  { id:'c_step',  name:'退一步说', cost:0, attr:'green', mult:0,   who:'any', stars:2, desc:'敌方下轮伤害 −2', fx:'weaken=2', glyph:'❓' },
  { id:'c_breath',name:'缓一口气', cost:0, attr:'green', mult:0,   who:'any', stars:2, desc:'回复 2 点队伍生命', fx:'heal=2', glyph:'☕' },
  { id:'c_plan',  name:'列个提纲', cost:1, attr:'blue',  mult:0,   who:'any', stars:3, desc:'本回合攻击 +5 · 保留', fx:'buff=5', retain:true, glyph:'🗂️' },
  { id:'c_hold',  name:'先记一笔', cost:0, attr:'green', mult:0,   who:'any', stars:2, desc:'魔力 +1 · 保留', fx:'sp=1', retain:true, glyph:'📝' },

  /* —— 沈予安 · 3 张 —— */
  { id:'shen_1', name:'折回去的表', cost:1, attr:'green', mult:1.2, who:'mate', mate:'shen', stars:3, desc:'120% 伤害 · 挂破绽（下次受击 ×1.5）', fx:'vuln' },
  { id:'shen_2', name:'她记着的事', cost:1, attr:'blue',  mult:1.1, who:'mate', mate:'shen', stars:2, desc:'110% 伤害 · 抽 1 张', fx:'draw=1' },
  { id:'shen_3', name:'小声提醒',   cost:1, attr:'green', mult:0,   who:'mate', mate:'shen', stars:2, desc:'本回合攻击 +4 · 保留', fx:'buff=4', retain:true },

  /* —— 周予晴 · 3 张 —— */
  { id:'zhou_1', name:'借来的笔记', cost:0, attr:'blue',  mult:0,   who:'mate', mate:'zhou', stars:2, desc:'抽 1 张', glyph:'📓' },
  { id:'zhou_2', name:'又问了一遍', cost:1, attr:'blue',  mult:1.3, who:'mate', mate:'zhou', stars:2, desc:'130% 伤害 · 敌方下轮 −2', fx:'weaken=2' },
  { id:'zhou_3', name:'登记表那一栏', cost:1, attr:'blue', mult:1.5, who:'mate', mate:'zhou', stars:3, desc:'150% 伤害' },

  /* —— 许小满 · 3 张 —— */
  { id:'xu_1', name:'听来的版本', cost:0, attr:'green', mult:0.6, who:'mate', mate:'xu', stars:2, desc:'60% 伤害' },
  { id:'xu_2', name:'隔壁班的事', cost:1, attr:'green', mult:1.2, who:'mate', mate:'xu', stars:2, desc:'120% 伤害 · 挂破绽（下次受击 ×1.5）', fx:'vuln' },
  { id:'xu_3', name:'先加一句',   cost:0, attr:'green', mult:0,   who:'mate', mate:'xu', stars:2, desc:'敌方下轮伤害 −2', fx:'weaken=2' },

  /* —— 郑野 · 3 张 —— */
  { id:'zheng_1', name:'拍桌子',   cost:1, attr:'red', mult:1.4, who:'mate', mate:'zheng', stars:2, desc:'140% 伤害' },
  { id:'zheng_2', name:'表哥的事', cost:1, attr:'red', mult:1.1, who:'mate', mate:'zheng', stars:2, desc:'110% 伤害 · 抽 1 张', fx:'draw=1' },
  { id:'zheng_3', name:'起哄',     cost:0, attr:'red', mult:0,   who:'mate', mate:'zheng', stars:2, desc:'敌方下轮伤害 −2', fx:'weaken=2' },

  /* —— 罗一舟 · 3 张 —— */
  { id:'luo_1', name:'第三行学号', cost:1, attr:'blue', mult:1.2, who:'mate', mate:'luo', stars:3, desc:'120% 伤害 · 削 1 层护盾', fx:'shield=1' },
  { id:'luo_2', name:'已补',       cost:0, attr:'blue', mult:0,   who:'mate', mate:'luo', stars:2, desc:'抽 1 张', glyph:'✅' },
  { id:'luo_3', name:'经手的张数', cost:2, attr:'blue', mult:1.8, who:'mate', mate:'luo', stars:4, desc:'180% 伤害 · 挂破绽（下次受击 ×1.5）', fx:'vuln' },

  /* —— 何雨 · 3 张 —— */
  { id:'he_1', name:'转述那通电话', cost:1, attr:'red',   mult:1.2,  who:'mate', mate:'he', stars:2, desc:'120% 伤害 · 敌方下轮 −2', fx:'weaken=2' },
  { id:'he_2', name:'没签的确认书', cost:1, attr:'red',   mult:1.2, who:'mate', mate:'he', stars:3, desc:'120% 伤害 · 挂破绽（下次受击 ×1.5）', fx:'vuln' },
  { id:'he_3', name:'陪她听完',     cost:1, attr:'red',   mult:0,    who:'mate', mate:'he', stars:2, desc:'回复 4 点生命 · 抽 1 张', fx:'heal=4,draw=1' },

  /* —— 马文杰 · 3 张 —— */
  { id:'ma_1', name:'接龙开头',     cost:1, attr:'green', mult:1.2, who:'mate', mate:'ma', stars:2, desc:'120% 伤害 · 敌方下轮 −2', fx:'weaken=2' },
  { id:'ma_2', name:'后来没在群里说', cost:1, attr:'green', mult:1.2, who:'mate', mate:'ma', stars:3, desc:'120% 伤害 · 抽 1 张', fx:'draw=1' },
  { id:'ma_3', name:'旧消息',       cost:0, attr:'green', mult:0,   who:'mate', mate:'ma', stars:2, desc:'敌方下轮伤害 −3', fx:'weaken=3', glyph:'📱' },

  /* —— 吴老师 · 3 张 —— */
  { id:'wu_1', name:'盖章登记', cost:1, attr:'blue', mult:1.2, who:'mate', mate:'wu', stars:2, desc:'120% 伤害 · 削 1 层护盾', fx:'shield=1' },
  { id:'wu_2', name:'得问问',   cost:0, attr:'blue', mult:0,   who:'mate', mate:'wu', stars:2, desc:'抽 1 张', glyph:'📋' },
  { id:'wu_3', name:'收去库房', cost:1, attr:'blue', mult:1.5, who:'mate', mate:'wu', stars:3, desc:'150% 伤害' },

  /* —— 周姨 · 3 张 —— */
  { id:'zyi_1', name:'箱子上灰挺厚', cost:1, attr:'green', mult:1.2, who:'mate', mate:'zyi', stars:3, desc:'120% 伤害 · 挂破绽（下次受击 ×1.5）', fx:'vuln' },
  { id:'zyi_2', name:'那箱旧货',     cost:0, attr:'green', mult:0.6, who:'mate', mate:'zyi', stars:2, desc:'60% 伤害 · 回复 1 点生命', fx:'heal=1' },
  { id:'zyi_3', name:'柜台后面',     cost:1, attr:'green', mult:0,   who:'mate', mate:'zyi', stars:2, desc:'回复 4 点生命 · 抽 1 张', fx:'heal=4,draw=1' },

  /* —— 校医 · 3 张 —— */
  { id:'fu_1', name:'报修单',     cost:1, attr:'blue', mult:1.2, who:'mate', mate:'fu', stars:2, desc:'120% 伤害 · 削 1 层护盾', fx:'shield=1' },
  { id:'fu_2', name:'等待配件',   cost:0, attr:'blue', mult:0,   who:'mate', mate:'fu', stars:2, desc:'敌方下轮伤害 −2', fx:'weaken=2' },
  { id:'fu_3', name:'三张复印件', cost:1, attr:'blue', mult:1.6, who:'mate', mate:'fu', stars:3, desc:'160% 伤害' }
];

/* ---------- 卡牌获取（剧情绑定 · 规划中） ----------
   计划：每张牌绑定一个剧情节点，读到对应章节 / 完成对应事件才进卡池；
   当前版本尚未接入解锁判定，全部默认解锁；接入时用 CARD_SOURCE[id] 与存档里的章节进度比对。 */
const CARD_SOURCE = {
  m_ask:'第一章 · 办公室里的那张表', m_note:'第一章 · 九月一日', m_calm:'第二章 · 走廊上的深呼吸', m_open:'第五章 · 把话摊开',
  c_ask:'第一章 · 课后追问', c_check:'第二章 · 通知原文', c_proof:'第三章 · 三张复印件', c_echo:'第二章 · 家长群',
  c_step:'第三章 · 退一步说', c_breath:'第二章 · 保健室门口', c_plan:'第四章 · 列个提纲', c_hold:'第一章 · 先记一笔',
  shen_1:'第一章 · 折成三折的表', shen_2:'第三章 · 她记着的事', shen_3:'第二章 · 小声提醒',
  zhou_1:'第二章 · 借来的笔记', zhou_2:'第三章 · 又问了一遍', zhou_3:'第三章 · 登记表那一栏',
  xu_1:'第一章 · 听来的版本', xu_2:'第二章 · 隔壁班的事', xu_3:'第一章 · 先加一句',
  zheng_1:'第二章 · 拍桌子', zheng_2:'第三章 · 表哥的事', zheng_3:'第二章 · 起哄',
  luo_1:'第三章 · 第三行学号', luo_2:'第三章 · 已补', luo_3:'第四章 · 经手的张数',
  he_1:'第二章 · 转述那通电话', he_2:'第三章 · 没签的确认书', he_3:'第二章 · 陪她听完',
  ma_1:'第二章 · 接龙开头', ma_2:'第三章 · 后来没在群里说', ma_3:'第一章 · 旧消息',
  wu_1:'第二章 · 盖章登记', wu_2:'第二章 · 得问问', wu_3:'第三章 · 收去库房',
  zyi_1:'第一章 · 箱子上灰挺厚', zyi_2:'第一章 · 那箱旧货', zyi_3:'第二章 · 柜台后面',
  fu_1:'第三章 · 报修单', fu_2:'第三章 · 等待配件', fu_3:'第三章 · 三张复印件'
};

/* ---------- 对手（对质对象，均来自人物档案） ---------- */
/* ---------- 敌方 ----------
   不再是一根每回合固定掉 6 血的木桩：每位对手有「两条独立血条」（phases 数组一项 = 一条血条），
   每条血条有自己的论点生命、开局护盾、施压激化与固定顺序的「意图」循环。
   当前血条打空后第二条血条才亮起并重新满血；最后一条打空才算说服成功。
   意图字段：hit 施压（基础值，实际 = hit + 激化 − 削弱）| shield 给自己加护盾
             drawDown 让玩家下回合少抽牌 */
const FOES = [
  {
    id:'chen', name:'陈老师', file:'teacher_chen.webp', weak:'red', level:3,
    phases:[
      {
        label:'第一阶段', hp:280, shield:2, tough:48, rage:0,
        pattern:[
          { name:'点名',   hit:7, counter:'green' },
          { name:'叫家长', hit:9, counter:'blue' },
          { name:'翻旧账', hit:6, shield:2, drawDown:1, counter:'blue' }
        ]
      },
      {
        label:'第二阶段', hp:280, shield:0, tough:48, rage:1,
        pattern:[
          { name:'连声追问', hit:8, shield:2, counter:'green' },
          { name:'拍桌子',   hit:10, counter:'blue' }
        ]
      }
    ],
    rules:[
      '两条血条：第一阶段 280（护盾 2）→ 第二阶段 280（施压永久 +1）',
      '第一阶段循环：点名（施压 7）→ 叫家长（施压 9）→ 翻旧账（施压 6 · 加 2 盾 · 少抽 1 张）',
      '应对属性：点名→直觉（绿）｜叫家长→逻辑（蓝）｜翻旧账→逻辑（蓝）；连声追问→直觉｜拍桌子→逻辑',
      '打空第一条血条后「被逼急了」：第二条血条亮起，改为 连声追问（施压 7 · 加 2 盾）→ 拍桌子（施压 9）'
    ],
    winReward:'留了台阶 · 愿意再听你说一次', loseHint:'底气耗尽，陈老师合上了教案'
  },
  {
    id:'sun', name:'孙芃', file:'sun_peng.webp', weak:'blue', level:5,
    phases:[
      {
        label:'第一阶段', hp:310, shield:4, tough:56, rage:0,
        pattern:[
          { name:'拿流程说事',   hit:7, shield:2, counter:'red' },
          { name:'逐条反问',     hit:7, drawDown:1, counter:'green' },
          { name:'年级组的决定', hit:10, counter:'green' }
        ]
      },
      {
        label:'第二阶段', hp:310, shield:0, tough:56, rage:2,
        pattern:[
          { name:'集体施压',   hit:8, shield:2, counter:'red' },
          { name:'周六必须来', hit:11, counter:'green' }
        ]
      }
    ],
    rules:[
      '两条血条：第一阶段 310（护盾 4）→ 第二阶段 310（施压永久 +2）',
      '第一阶段循环：拿流程说事（施压 5 · 加 2 盾）→ 逐条反问（施压 5 · 少抽 1 张）→ 年级组的决定（施压 8）',
      '应对属性：拿流程说事→共情（红）｜逐条反问→直觉（绿）｜年级组的决定→直觉；集体施压→共情｜周六必须来→直觉',
      '打空第一条血条后「被逼急了」：第二条血条亮起，改为 集体施压（施压 8 · 加 2 盾）→ 周六必须来（施压 11）'
    ],
    winReward:'松了口 · 活动先按流程走', loseHint:'底气耗尽，年级组的通知贴了出来'
  }
];

/* ---------- 状态 ---------- */
const S = {
  mate: MATES[0], deck: [], foeIdx: 0,
  hand: [], drawPile: [], discard: [],
  sp: RULES.SP_BASE, teamHp: RULES.TEAM_HP_MAX, turn: 1,
  charge: { me: 0, mate: 0 },
  atkBuff: 0, foeVuln: 0, foeWeaken: 0,
  foeHp: 210, foeShield: 2, foeAt: 0, foePhase: 1, foeRage: 0, drawDown: 0,
  foeTough: 24, foeBroken: false, counterGuard: 0, turnFlags: {},
  over: false, win: false, reason: '', resultShown: false, busy: false, auto: false, selected: null,
  log: [], deckTab: 'me', screen: 'prep', sceneBg: 'bg_classroom.webp', fast: 1
};

const cardOf = id => CARDS.find(c => c.id === id);
const isAttack = c => (c && (c.mult || 0) > 0);
/* 每回合只触发一次的队友被动 */
const once = key => { if (S.turnFlags[key]) return false; S.turnFlags[key] = 1; return true; };
/* 韧性：攻击牌按费用削韧，克制属性翻倍；打空 = 弱点击破 */
const toughOf = c => isAttack(c) ? RULES.TOUGH_BASE + (c.cost || 0) * RULES.TOUGH_PER_COST : 0;
/* 应对：本回合第一张与当前意图同属性的牌 = 接住对方这一招 */
const canCounter = c => !!curIntent().counter && c.attr === curIntent().counter && !(S.counterGuard > 0);

/* ---------- 充能：完全由卡牌实时决定 ----------
   每张牌按自己的费用出充能：chg = 1 + 费用（4 星及以上再 +1）。
   终结技要多少点 = 当前卡组里所有能给该角色充能的牌合计（换牌 / 换队友立刻重算）。 */
const cardChg = c => 1 + (c.cost || 0) + ((c.stars || 2) >= RULES.ULT_STAR_BONUS ? 1 : 0);
const chargesWho = (c, who) => who === 'me'
  ? (c.who === 'me' || c.who === 'any')
  : (c.who === 'mate' && c.mate === S.mate.id);
function ultCost(who){
  let sum = 0, cards = 0;
  (S.deck || []).forEach(id => { const c = cardOf(id); if (c && chargesWho(c, who)) { sum += cardChg(c); cards++; } });
  return { cost: Math.max(RULES.ULT_MIN_COST, sum), cards };
}
const ultReady = who => { const u = ultCost(who); return u.cards > 0 && S.charge[who] >= u.cost; };

/* ---------- 敌方阶段与意图 ----------
   每位敌人有 phases[]，一项 = 一条独立血条（自己的生命 / 开局护盾 / 激化 / 意图循环）。 */
const curPhase = (st = S) => {
  const f = FOES[st.foeIdx], arr = f.phases || [];
  return arr[Math.min(arr.length - 1, Math.max(0, (st.foePhase || 1) - 1))] || arr[0] || { hp: 1, shield: 0, rage: 0, pattern: [] };
};
const foePattern = () => curPhase().pattern || [];
function curIntent(){ const p = foePattern(); return p[(S.foeAt || 0) % p.length]; }
function intentInfo(it = curIntent()){
  const raw = (it.hit || 0) + (S.foeRage || 0);
  const guard = S.mate.id === 'zheng' ? 2 : 0;
  const cg = S.counterGuard || 0;
  const actual = Math.max(0, raw - (S.foeWeaken || 0) - guard - cg);
  const parts = [];
  if (it.hit) parts.push(`施压 ${raw}`
    + (S.foeWeaken ? `（削弱 −${S.foeWeaken}）` : '')
    + (guard ? `（顶上去 −${guard}）` : '')
    + (cg ? `（已应对 −${cg}）` : ''));
  if (it.shield) parts.push(`获得 ${it.shield} 层护盾`);
  if (it.drawDown) parts.push(`你下回合少抽 ${it.drawDown} 张`);
  if (it.counter) parts.push(`应对：${ATTR[it.counter].name}`);
  return { name: it.name, raw, actual, text: parts.join(' · '), counter: it.counter };
}
const mateCards = m => CARDS.filter(c => c.who === 'mate' && c.mate === m.id);
const meCards = () => CARDS.filter(c => c.who === 'me');
const anyCards = () => CARDS.filter(c => c.who === 'any');
const ownerFile = c => c.who === 'me' ? ME.file : c.who === 'mate' ? ((MATES.find(m => m.id === c.mate) || {}).file || '') : '';
const defaultDeck = () => [...meCards().map(c => c.id), ...mateCards(S.mate).map(c => c.id), 'c_ask', 'c_check', 'c_echo', 'c_step', 'c_breath'];

function shuffle(a){ const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
function drawTo(n){
  while (S.hand.length < n) {
    if (!S.drawPile.length) { if (!S.discard.length) break; S.drawPile = shuffle(S.discard); S.discard = []; }
    S.hand.push(S.drawPile.shift());
  }
}

/* =========================================================================
   屏 1：战前准备
   ========================================================================= */
function renderPrep(){
  const foe = FOES[S.foeIdx];
  $('prepAllies').innerHTML = [ME, S.mate].map(p =>
    `<div class="pp-card"><img src="../assets/characters/${p.file}" alt="${esc(p.name)}"><button class="pp-q" type="button" data-q="${esc(p.id)}" aria-label="查看${esc(p.name)}的机制" title="查看${esc(p.name)}的机制">?</button></div>`).join('');
  $('prepTeamName').textContent = `${ME.name} + ${S.mate.name}`;
  $('prepFoeImg').src = `../assets/characters/${foe.file}`;
  $('prepFoeImg').alt = foe.name;
  $('prepFoeName').textContent = foe.name;
  $('prepFoeLv').textContent = foe.level;
  $('prepFoeWeak').textContent = ATTR[foe.weak].name;
  $$('#prepAllies .pp-q').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); openPrepDetail('actor', btn.dataset.q); }));
}

/* ---------- 角色 / 对方机制弹层（默认不展示，点卡片右上角「?」才打开） ---------- */
const intentTextOnly = (it, rage = 0) => {
  const parts = [];
  if (it.hit) parts.push(`施压 ${it.hit + rage}`);
  if (it.shield) parts.push(`获得 ${it.shield} 层护盾`);
  if (it.drawDown) parts.push(`你下回合少抽 ${it.drawDown} 张`);
  if (it.counter) parts.push(`应对：${ATTR[it.counter].name}`);
  return parts.join(' · ');
};
function openPrepDetail(kind, id){
  if (kind === 'foe') {
    const foe = FOES[S.foeIdx];
    const phases = foe.phases || [];
    $('pdTitle').textContent = `${foe.name} · 对方机制`;
    $('pdBody').innerHTML = `
      <div class="pd-tags"><span>${phases.length} 条血条</span><span>弱点 ${ATTR[foe.weak].name}</span><span>压迫等级 ${foe.level}</span></div>
      <p class="pd-note">顶部血条旁的红点 = 还剩几条血条；血条上方的白线是韧性条，用克制属性攻击削得更快。</p>
      ${phases.map((ph, pi) => `
        <h4>${esc(ph.label || `第 ${pi + 1} 阶段`)} · 论点生命 ${ph.hp}${ph.shield ? ` · 开局护盾 ${ph.shield} 层` : ''} · 韧性 ${ph.tough || 0}${ph.rage ? ` · 施压 +${ph.rage}` : ''}</h4>
        <ol class="pd-steps${pi ? ' alt' : ''}">${ph.pattern.map((it, i) => `<li><i>${i + 1}</i><b>${esc(it.name)}</b><span>${esc(intentTextOnly(it, ph.rage || 0))}</span></li>`).join('')}</ol>
      `).join('')}
      <p class="pd-note">每招后面写的「应对：某属性」= 这回合打出同属性牌就能接住它（伤害 +${RULES.COUNTER_DMG}、施压 −${RULES.COUNTER_GUARD}、充能 +${RULES.COUNTER_CHARGE}，每回合一次）。两条血条各自独立：把当前血条打空后，下一条血条才会亮起并重新满血，同时施压按这一阶段标注的数值提高、出招改为该阶段的循环（从第 1 招开始）。出招顺序与战斗页顶部的「意图条」一致；「削弱」只压它当回合的施压，「破绽」只在它下一次受击时生效，换阶段时会清掉破绽。</p>`;
  } else {
    const actor = id === 'me' ? ME : (MATES.find(m => m.id === id) || ME);
    const who = id === 'me' ? 'me' : 'mate';
    const u = ultOf(actor.id);
    const need = ultCost(who);
    const cards = (S.deck || []).map(cardOf).filter(c => c && chargesWho(c, who));
    const weakHit = actor.attr === FOES[S.foeIdx].weak;
    $('pdTitle').textContent = `${actor.name} · 角色机制`;
    $('pdBody').innerHTML = `
      <div class="pd-tags"><span>属性 ${ATTR[actor.attr].name}</span><span>终结技 · ${esc(u.kind)}</span></div>
      ${PASSIVES[actor.id] ? `<h4>被动「${esc(PASSIVES[actor.id].name)}」</h4><p>${esc(PASSIVES[actor.id].text)}</p>` : ''}
      <h4>终结技「${esc(u.name)}」</h4>
      <p>${esc(ultFxText(u.fx))}${weakHit ? ' · 属性克制对方弱点（伤害 ×1.5，并多削 1 层护盾）' : ''}</p>
      <h4>充能（按当前卡组实时算）</h4>
      <p>打出一张能为${esc(actor.name)}充能的牌，就按它的费用充能（1 + 费用，4 星及以上再 +1）。当前卡组里有 <b>${need.cards}</b> 张，合计 <b>${need.cost}</b> 点充满：</p>
      <div class="pd-cards">${cards.map(c => `<span class="pd-card"><i>${esc(c.name)}</i><em>+${cardChg(c)}</em></span>`).join('') || '<span class="pd-none">当前卡组没有能给该角色充能的牌</span>'}</div>
      <p class="pd-note">在「调整阵容」里换牌或换队友后，这里的张数与充能需求会立刻重算。</p>`;
  }
  $('prepDetailLayer').hidden = false;
}
function closePrepDetail(){ $('prepDetailLayer').hidden = true; }

function show(which){
  if ($('prepDetailLayer')) $('prepDetailLayer').hidden = true;
  const map = { prep: 'bt2Prep', deck: 'bt2Deck', fight: 'bt2Fight' };
  Object.entries(map).forEach(([k, id]) => { $(id).hidden = k !== which; });
  const el = $(map[which]);
  if (el) { el.classList.remove('screen-in'); void el.offsetWidth; el.classList.add('screen-in'); }
  S.screen = which;
  playBattleBgm(which === 'fight' ? 'tense' : 'calm');
  if (which === 'prep') renderPrep();
  if (which === 'deck') renderDeck();
  if (which === 'fight') renderFight();
}

/* =========================================================================
   屏 2：调整阵容
   ========================================================================= */
function renderDeck(){
  const mate = S.mate;
  /* 顶栏：全部角色头像可选 */
  $('dkCast').innerHTML = MATES.map(m =>
    `<button type="button" data-mate="${m.id}" class="${m.id === mate.id ? 'on' : ''}" title="换 ${esc(m.name)} 上场">
       <img src="../assets/characters/${m.file}" alt="${esc(m.name)}"><span>${esc(m.name)}</span>
     </button>`).join('');

  $('dkBannerMe').src = `../assets/characters/${ME.file}`;
  $('dkBannerMate').src = `../assets/characters/${mate.file}`;
  $('dkTeamName').textContent = `${ME.name} + ${mate.name}`;
  const dkMeU = ultOf('me'), dkMtU = ultOf(mate.id);
  $('dkTeamTip').textContent = `${ME.name}「${dkMeU.name}」${ultFxText(dkMeU.fx)}（充能 ${ultCost('me').cost} 点）　｜　${mate.name}「${dkMtU.name}」${ultFxText(dkMtU.fx)}（充能 ${ultCost('mate').cost} 点）　｜　充能按时下的牌算，换牌 / 换人立刻重算`;

  const tabs = [
    { k:'me',   label: ME.name, list: meCards() },
    { k:'mate', label: mate.name, list: mateCards(mate) },
    { k:'any',  label: '通用', list: anyCards() }
  ];
  if (!tabs.some(t => t.k === S.deckTab)) S.deckTab = 'me';
  $('dkTabs').innerHTML = tabs.map(t => {
    const n = t.list.filter(c => S.deck.includes(c.id)).length;
    return `<button type="button" class="dk-tab${t.k === S.deckTab ? ' on' : ''}" data-tab="${t.k}">${esc(t.label)}<small>${n}/${t.list.length}</small></button>`;
  }).join('');
  $('dkCount').textContent = `已装配 ${S.deck.length}/${RULES.DECK_MAX}`;

  const pool = tabs.find(t => t.k === S.deckTab).list;
  $('dkGrid').innerHTML = pool.map(c => deckCardHtml(c)).join('');

  $('dkChosen').innerHTML = S.deck.length
    ? S.deck.map(id => rowHtml(cardOf(id))).join('')
    : '<div class="empty">还没有装牌 —— 点左边的牌装上，最多 12 张。</div>';
  $('dkSideCount').textContent = `${S.deck.length}/${RULES.DECK_MAX}`;

  $$('#dkCast button').forEach(b => b.addEventListener('click', () => switchMate(b.dataset.mate)));
  $$('#dkTabs .dk-tab').forEach(b => b.addEventListener('click', () => { S.deckTab = b.dataset.tab; renderDeck(); }));
  $$('#dkGrid .bt2-card').forEach(el => el.addEventListener('click', () => toggleCard(el.dataset.id)));
  $$('#dkChosen .drow').forEach(el => el.addEventListener('click', () => { S.deck = S.deck.filter(x => x !== el.dataset.id); renderDeck(); }));
}

function switchMate(id){
  const next = MATES.find(m => m.id === id);
  if (!next || next.id === S.mate.id) return;
  const oldIds = mateCards(S.mate).map(c => c.id);
  S.deck = S.deck.filter(x => !oldIds.includes(x));
  mateCards(next).forEach(c => { if (S.deck.length < RULES.DECK_MAX) S.deck.push(c.id); });
  S.mate = next;
  S.deckTab = 'mate';
  renderDeck();
}

function toggleCard(id){
  if (!cardOf(id)) return;
  if (S.deck.includes(id)) { S.deck = S.deck.filter(x => x !== id); renderDeck(); return; }
  if (S.deck.length >= RULES.DECK_MAX) {
    $('dkCount').textContent = `已满 ${RULES.DECK_MAX} 张 · 先点右边卸下一张`;
    setTimeout(() => { if (S.screen === 'deck') $('dkCount').textContent = `已装配 ${S.deck.length}/${RULES.DECK_MAX}`; }, 1600);
    return;
  }
  S.deck.push(id);
  renderDeck();
}

/* 卡面（牌组 / 预览 / 手牌 共用结构；pv 有值时显示战斗预估伤害） */
function cardInner(c, pv){
  const file = ownerFile(c);
  const art = file
    ? `<img src="../assets/characters/${file}" alt="">`
    : `<span class="glyph">${c.glyph || '▤'}</span>`;
  const dmgTag = pv
    ? (pv.dmg ? `<span class="dmg-tag${pv.weak ? ' weak' : ''}">${pv.dmg}</span>` : '')
    : '';
  const weakTag = pv && pv.weak ? '<span class="weak-tag">克制 ×1.5</span>' : '';
  const chgTag = `<span class="chg-tag" title="打出后充能 +${cardChg(c)}">+${cardChg(c)}</span>`;
  const stars = pv ? '' : `<span class="card-stars"><i>${'✦'.repeat(c.stars || 2)}</i><em>${ATTR[c.attr].name}</em></span>`;
  const retainTag = pv && c.retain ? '<span class="retain-tag">保留</span>' : '';
  return `<span class="card-top"><span class="cost">${c.cost}</span><b class="cname">${esc(c.name)}</b></span>
    <span class="card-art">${art}${weakTag}${retainTag}${chgTag}${dmgTag}</span>
    ${stars}
    <span class="card-fx">${esc(c.desc)}</span>`;
}
function deckCardHtml(c){
  const sel = S.deck.includes(c.id);
  return `<button type="button" class="bt2-card${sel ? ' sel' : ''}" data-attr="${c.attr}" data-id="${c.id}">
    <span class="card-ok">✓</span>${cardInner(c)}
  </button>`;
}
function rowHtml(c){
  if (!c) return '';
  const file = ownerFile(c);
  const art = file ? `<img src="../assets/characters/${file}" alt="">` : `<span class="glyph">${c.glyph || '▤'}</span>`;
  return `<button type="button" class="drow" data-attr="${c.attr}" data-id="${c.id}" title="点一下卸下">
    <span class="dcost">${c.cost}</span>
    <span class="dart">${art}</span>
    <span class="dmeta"><b>${esc(c.name)}</b><small>${'✦'.repeat(c.stars || 2)} ${ATTR[c.attr].name}</small></span>
    <span class="dattr"></span>
  </button>`;
}

function openPreview(){
  const box = $('dkPreviewLayer');
  $('dplCards').innerHTML = S.deck.map(id => `<div class="bt2-card" data-attr="${cardOf(id).attr}">${cardInner(cardOf(id))}</div>`).join('');
  $('dplSub').textContent = `${ME.name} + ${S.mate.name} · 共 ${S.deck.length} 张`;
  box.hidden = false;
}

/* =========================================================================
   屏 3：战斗中
   ========================================================================= */
function previewOf(c, st = S){
  if (!isAttack(c)) return { dmg: 0, perHit: 0, weak: false, vuln: false };
  const foe = FOES[st.foeIdx];
  const weak = c.attr === foe.weak;
  const vuln = (st.foeVuln || 0) > 0;
  let base = Math.round((RULES.ATK + (st.atkBuff || 0)) * c.mult);
  if (weak) base = Math.round(base * RULES.WEAK_MULT);
  if (vuln) base = Math.round(base * RULES.WEAK_MULT);
  if (c.fx === 'vulnBonus' && vuln) base *= 2;
  if (st.foeBroken) base = Math.round(base * RULES.BREAK_VULN_MULT);   // 击破窗口：还会站在 broken 状态里的伤害都加成
  const perHit = Math.max(1, base - (st.foeShield || 0) * RULES.SHIELD_PER_HIT);
  const toughCut = Math.round(toughOf(c) * (weak ? RULES.WEAK_TOUGH_MULT : 1));
  const willBreak = toughCut > 0 && !st.foeBroken && toughCut >= (st.foeTough || 0);
  return { dmg: perHit, perHit, weak, vuln, toughCut, willBreak };
}
/* 击破期间对方行动被打断：本回合不施压、不加盾、不干扰；意图仍保留到下回合 */
function incoming(){
  if (S.foeBroken) return 0;
  const it = curIntent();
  return intentInfo(it).actual;
}

function startFight(){
  const foe = FOES[S.foeIdx];
  const ph1 = foe.phases[0];
  const deck = S.deck.length ? S.deck.slice() : defaultDeck();
  const drawPile = shuffle(deck);
  const hand = drawPile.splice(0, Math.min(RULES.HAND_MAX, drawPile.length));
  Object.assign(S, {
    hand, drawPile, discard: [], sp: RULES.SP_BASE, teamHp: RULES.TEAM_HP_MAX, turn: 1,
    charge: { me: 0, mate: 0 }, atkBuff: 0, foeVuln: 0, foeWeaken: 0,
    foeHp: ph1.hp, foeShield: ph1.shield, foeAt: 0, foePhase: 1, foeRage: ph1.rage || 0, drawDown: 0,
    foeTough: ph1.tough || 0, foeBroken: false, counterGuard: 0, turnFlags: {},
    over: false, win: false, reason: '', resultShown: false, busy: false, auto: false, selected: null, log: []
  });
  /* 场景背景：URL ?bg= 优先，其次按存档地点取 */
  const urlBg = new URLSearchParams(location.search).get('bg');
  let saveBg = '';
  try {
    const sv = JSON.parse(localStorage.getItem('zbnx.save.0') || 'null');
    const place = (sv && sv.state && sv.state.place) || '';
    const MAP = { '教室':'bg_classroom', '走廊':'bg_corridor', '办公室':'bg_auditorium', '小卖部':'bg_shop', '校门':'bg_gate', '家':'bg_home_living' };
    for (const [k, v] of Object.entries(MAP)) if (place.includes(k)) { saveBg = v + '.webp'; break; }
  } catch (e) {}
  S.sceneBg = urlBg || saveBg || 'bg_classroom.webp';
  $('ftBg').style.backgroundImage = `url('../assets/backgrounds/${S.sceneBg}')`;

  $('ftFoe').src = `../assets/characters/${foe.file}`;
  $('ftFoe').alt = foe.name;
  $('ftFoeAva').src = `../assets/characters/${foe.file}`;
  $('ftFoeName').textContent = foe.name;
  $('ftMeAva').src = `../assets/characters/${ME.file}`;
  $('ftMateAva').src = `../assets/characters/${S.mate.file}`;
  $('ftMateName').textContent = S.mate.name;
  $('ftFoeGhost').style.width = '100%';
  $('ftResultLayer').hidden = true;
  $('ftBanner').hidden = true;
  hideTurnStage(); hideUltStage();
  $('ftDmg').innerHTML = '';
  setAuto(false);
  renderFight();
  $$('#ftHand .hcard').forEach((el, k) => { el.classList.remove('deal'); void el.offsetWidth; el.style.animationDelay = (k * 70 + 100) + 'ms'; el.classList.add('deal'); });
}

function defaultTip(){
  const foe = FOES[S.foeIdx];
  const atk = RULES.ATK + (S.atkBuff || 0);
  const info = intentInfo();
  return `对方本回合「${info.name}」：${info.text} · 弱点「${ATTR[foe.weak].name}」· 点手牌打出，悬停可看伤害与充能预估`;
}
function setTip(text){
  $('ftTipText').textContent = text;
  $('ftTipText').innerHTML = text;
}
function idleTip(){
  const last = S.log[S.log.length - 1];
  $('ftTipText').textContent = !S.over && last ? last : defaultTip();
}

/* previewCard：悬停手牌时传入，环与文案实时预览「打出后充能到多少」 */
function paintPlates(previewCard){
  const foe = FOES[S.foeIdx];
  [
    ['ftPlateMe', 'Me', ME, S.charge.me, 'me'],
    ['ftPlateMate', 'Mate', S.mate, S.charge.mate, 'mate']
  ].forEach(([pid, key, actor, chg, who]) => {
    const u = ultOf(actor.id);
    const fxLine = ultFxText(u.fx);
    const need = ultCost(who);
    const cur = Math.min(chg, need.cost);
    const ready = need.cards > 0 && cur >= need.cost && !S.over;
    const willGain = previewCard && chargesWho(previewCard, who) ? cardChg(previewCard) : 0;
    const next = Math.min(need.cost, cur + willGain);
    const plate = $(pid);
    plate.classList.toggle('ready', ready);
    plate.classList.toggle('will', willGain > 0 && !ready);
    plate.dataset.attr = actor.attr || 'blue';
    plate.querySelector('.ring').style.setProperty('--p', Math.min(100, (willGain ? next : cur) / need.cost * 100));
    $('ft' + key + 'Charge').textContent = `${cur}/${need.cost}`;
    $('ft' + key + 'Kind').textContent = u.kind;
    $('ft' + key + 'Ult').textContent = u.name;
    $('ft' + key + 'UltFx').textContent = fxLine;
    const cta = $('ft' + key + 'Cta');
    cta.textContent = ready ? '点击释放' : (willGain ? `+${willGain} → ${next}/${need.cost}` : `满 ${need.cost} 释放`);
    cta.classList.toggle('on', ready);
    const rule = `充能：打出一张能给${actor.name}充能的牌，按其费用充能（1 + 费用，4 星再 +1）；当前卡组 ${need.cards} 张可充能牌、合计 ${need.cost} 点充满`
      + (need.cards ? '' : '（当前卡组没有能给该角色充能的牌）');
    plate.dataset.tip = `${rule}\n终结技「${u.name}」：${fxLine}（${actor.attr === foe.weak ? '克制对方弱点，伤害 ×' + RULES.WEAK_MULT : '属性不克制对方'}）`;
    plate.setAttribute('aria-label', `${actor.name} 终结技「${u.name}」：${fxLine}，当前充能 ${cur}/${need.cost}`);
  });
}

function renderFight(){
  const foe = FOES[S.foeIdx];
  const phases = foe.phases || [];
  const ph = curPhase();
  const hpPct = Math.max(0, S.foeHp / ph.hp * 100);
  $('ftWave').textContent = `${S.foeIdx + 1}/${FOES.length}`;
  $('ftRound').textContent = ($('bt2Fight')?.classList.contains('enemy-turn') ? '对方回合' : `第 ${S.turn} 回合`);
  $('ftFoeHpNum').textContent = `${Math.max(0, Math.round(S.foeHp))} / ${ph.hp}`;
  if ($('ftFoePhaseNow')) $('ftFoePhaseNow').textContent = S.foePhase;
  if ($('ftFoePhaseAll')) $('ftFoePhaseAll').textContent = phases.length;
  /* 一管血条：每条阶段血条各自满血显示一次；左边的红点 = 还剩几条血条（对齐参考图） */
  $('ftFoeBar').style.width = `${hpPct}%`;
  if (S.selected == null) $('ftFoeGhost').style.width = `${hpPct}%`;
  const pips = $('ftFoePips');
  if (pips) {
    pips.innerHTML = phases.map((p, k) => `<i class="pip${k + 1 < S.foePhase ? ' off' : ' on'}"></i>`).join('');
    pips.setAttribute('aria-label', `剩余 ${phases.length - S.foePhase + 1} 条血条`);
  }
  const toughBar = $('ftFoeToughBar');
  if (toughBar) toughBar.style.width = `${Math.max(0, Math.min(100, (S.foeTough || 0) / (ph.tough || 1) * 100))}%`;
  if ($('ftFoeToughNum')) $('ftFoeToughNum').textContent = `${Math.max(0, Math.round(S.foeTough || 0))} / ${ph.tough || 0}`;
  if ($('ftFoeToughTag')) $('ftFoeToughTag').classList.toggle('broken', !!S.foeBroken);
  if ($('ftFoeToughTag')) $('ftFoeToughTag').firstChild.textContent = S.foeBroken ? '击破 ' : '韧性 ';
  $('ftFoeShield').textContent = S.foeShield;
  $('ftFoeWeak').textContent = ATTR[foe.weak].name;
  $('ftFoeName').textContent = foe.name;
  if ($('ftFoeLv')) $('ftFoeLv').textContent = `压迫 ${foe.level}`;
  const willHit = incoming();
  if ($('ftFoeSub2')) $('ftFoeSub2').textContent = willHit > 0 ? `下回合施压 ${willHit}` : '下回合不施压';

  /* 队伍生命：实条 + 敌方下轮伤害虚条 */
  const inc = incoming();
  $('ftTeamNum').textContent = `${S.teamHp} / ${RULES.TEAM_HP_MAX}`;
  $('ftTeamFill').style.width = `${Math.max(0, S.teamHp / RULES.TEAM_HP_MAX * 100)}%`;
  $('ftTeamGhost').style.width = `${Math.max(0, (S.teamHp - inc) / RULES.TEAM_HP_MAX * 100)}%`;

  /* 魔力 */
  $('ftSp').textContent = S.sp;
  $('ftMana').classList.toggle('empty', S.sp <= 0);

  /* 顶部敌方意图条 + 激化标记 */
  const barEl = document.querySelector('.ft-foe-bar');
  if (barEl) barEl.classList.toggle('broken', !!S.foeBroken);
  const it = curIntent(), info = intentInfo(it);
  const intentEl = $('ftIntent');
  if (intentEl) {
    if (S.foeBroken) {
      intentEl.className = 'ft-intent broken';
      $('ftIntentName').textContent = '行动中断';
      $('ftIntentDesc').textContent = '弱点击破 · 这回合不出招 · 受伤 ×' + RULES.BREAK_VULN_MULT;
    } else {
      intentEl.className = 'ft-intent' + (info.raw >= 8 ? ' big' : (!it.hit ? (it.shield ? ' def' : ' trick') : '')) + (S.counterGuard > 0 ? ' countered' : '');
      $('ftIntentName').textContent = it.name;
      $('ftIntentDesc').textContent = info.text;
    }
  }
  const rageEl = $('ftFoeRage');
  if (rageEl) { rageEl.hidden = !(S.foeRage > 0); if (S.foeRage > 0) rageEl.textContent = `激化 +${S.foeRage}`; }

  /* 左下终结技按钮：环 = 充能进度，需求按卡组实时算 */
  paintPlates();

  $('ftDeckN').textContent = S.drawPile.length;
  $('ftEnd').disabled = S.over;

  /* 手牌 */
  const n = S.hand.length, mid = (n - 1) / 2;
  $('ftHand').innerHTML = S.hand.map((id, i) => {
    const c = cardOf(id); if (!c) return '';
    const pv = previewOf(c);
    const off = i - mid;
    const rot = n > 1 ? (off * 2.2).toFixed(2) : 0;
    const ty = Math.round(Math.abs(off) * 4);
    const no = c.cost > S.sp;
    return `<button type="button" class="hcard bt2-card${no ? ' no' : ''}" data-attr="${c.attr}" data-i="${i}" style="--rot:${rot}deg;--ty:${ty}px">
      ${cardInner(c, pv)}
    </button>`;
  }).join('');
  bindHand();
  if (!S.over) idleTip();
}

function bindHand(){
  $$('#ftHand .hcard').forEach(el => {
    const i = Number(el.dataset.i);
    el.addEventListener('pointerenter', () => {
      if (S.over || S.busy) return;
      S.selected = i;
      el.classList.add('on');
      const c = cardOf(S.hand[i]); if (!c) return;
      $('ftTipText').textContent = previewText(c);
      const pv = previewOf(c);
      showFoeGhost(pv.dmg);
      paintPlates(c);
    });
    el.addEventListener('pointerleave', () => {
      el.classList.remove('on');
      if (S.selected === i) S.selected = null;
      showFoeGhost(0);
      paintPlates();
      if (!S.over) idleTip();
    });
    el.addEventListener('click', () => playCard(i, el));
  });
}
function previewText(c){
  const counter = canCounter(c) ? ` · 应对成功：伤害 +${RULES.COUNTER_DMG}、施压 −${RULES.COUNTER_GUARD}、充能 +${RULES.COUNTER_CHARGE}` : '';
  if (!isAttack(c)) return `${c.name}（${c.cost} 魔力）：${c.desc} · 充能 +${cardChg(c)}${counter}`;
  const pv = previewOf(c);
  if (c.cost > S.sp) return `${c.name}：魔力不足（需要 ${c.cost}，现有 ${S.sp}）· 充能 +${cardChg(c)}${counter}`;
  return `${c.name}（${c.cost} 魔力）：预计削减 ${pv.dmg} 点${pv.weak ? ' · 克制 ×1.5' : ''}${pv.vuln ? ' · 破绽 ×1.5' : ''}${S.foeBroken ? ' · 击破 ×1.5' : ''}${S.foeShield ? ` · 护盾 ${S.foeShield} 层` : ''} · 削韧 ${pv.toughCut}${pv.willBreak ? `（可击破，额外 ${RULES.BREAK_DMG} 伤害并打断行动）` : ''} · 充能 +${cardChg(c)}${counter}`;
}
function showFoeGhost(dmg){
  const ph = curPhase(), g = $('ftFoeGhost');
  if (!g) return;
  const w = dmg ? Math.max(0, (S.foeHp - dmg) / ph.hp * 100) : Math.max(0, S.foeHp / ph.hp * 100);
  g.style.width = `${w}%`;
}

/* ---------- 演出 ---------- */
let _bannerTimer = 0;
function banner(title, sub, ms){
  const b = $('ftBanner');
  $('ftBannerT').textContent = title;
  $('ftBannerS').textContent = sub || '';
  b.hidden = true; void b.offsetWidth; b.hidden = false;
  clearTimeout(_bannerTimer);
  _bannerTimer = setTimeout(() => { b.hidden = true; }, ms || 1200);
}
/* 演出节拍：自动模式下也保留最短停顿，否则整段演出会被 fast 压没 */
const showBeat = ms => wait(Math.max(140, Math.round(ms / (S.fast || 1))));
function showTurnStage(text){
  const el = $('ftTurnStage'); if (!el) return;
  const sub = $('ftTurnStageSub'); if (sub) sub.textContent = text;
  el.hidden = true; void el.offsetWidth; el.hidden = false;
}
function hideTurnStage(){ const el = $('ftTurnStage'); if (el) el.hidden = true; }
function showUltStage(actor, u){
  const el = $('ftUltStage'); if (!el) return;
  $('ftUltStageActor').textContent = actor.name;
  $('ftUltStageName').textContent = u.name;
  $('ftUltStageFx').textContent = ultFxText(u.fx);
  el.hidden = true; void el.offsetWidth; el.hidden = false;
}
function hideUltStage(){ const el = $('ftUltStage'); if (el) el.hidden = true; }
function flash(kind){
  const f = $('ftFlash');
  f.className = 'ft-flash' + (kind ? ' ' + kind : '');
  void f.offsetWidth;
  f.classList.add('go');
  setTimeout(() => { f.className = 'ft-flash'; }, 460);
}
function shakeFoe(){
  const f = $('ftBoss') || $('ftFoe');
  f.classList.remove('hit'); void f.offsetWidth; f.classList.add('hit');
  setTimeout(() => f.classList.remove('hit'), 440);
}
/* ---------- 韧性 / 弱点击破 ----------
   和崩铁一样：血条上方那根白线就是韧性条，用克制属性的攻击削得更快。
   韧性清零：立即一次击破伤害、清空敌方护盾，并打断它本回合的意图；
   被击破期间（到本次结束回合为止）它受到的伤害 ×BREAK_VULN_MULT。 */
function cutTough(n, weak){
  if (!n || S.foeBroken || S.over) return { cut: 0, broke: false, bonus: 0 };
  const before = S.foeTough || 0;
  const amount = Math.round(n * (weak ? RULES.WEAK_TOUGH_MULT : 1));
  S.foeTough = Math.max(0, before - amount);
  const broke = S.foeTough <= 0;
  let bonus = 0;
  if (broke) {
    S.foeBroken = true;
    S.foeShield = 0;
    bonus = RULES.BREAK_DMG;
    S.foeHp = Math.max(0, S.foeHp - bonus);
  }
  return { cut: before - S.foeTough, broke, bonus };
}
function popBreak(bonus){
  flash('gold'); shakeFoe();
  popDmg(`击破 +${bonus}`, 'weak', 60, $('ftFoe'), '行动中断');
  banner('弱点击破', `打断本回合行动 · 清空护盾 · 击破伤害 ${bonus} · 击破期间受伤 ×${RULES.BREAK_VULN_MULT}`, 1500);
}

/* 我方出手没有站桩立绘：让对应的终结技按钮（头像环）闪一下，代替出刀动作 */
function strike(who){
  const el = $(who === 'me' ? 'ftPlateMe' : 'ftPlateMate');
  if (!el) return;
  el.classList.remove('strike'); void el.offsetWidth; el.classList.add('strike');
  setTimeout(() => el.classList.remove('strike'), 460);
}
function popDmg(text, kind, delay, anchor, small){
  const layer = $('ftDmg');
  const r = anchor ? anchor.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const el = document.createElement('div');
  el.className = 'dmg' + (kind ? ' ' + kind : '');
  el.innerHTML = esc(String(text)) + (small ? `<small>${esc(small)}</small>` : '');
  const vw = innerWidth, vh = innerHeight;
  const x = Math.min(Math.max(r.left + r.width * (0.42 + Math.random() * 0.16), 90), vw - 110);
  const y = Math.max(vh * 0.16, r.top + r.height * (0.16 + Math.random() * 0.14));
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.animationDelay = (delay || 0) + 'ms';
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1150 + (delay || 0));
}
function popTeamText(text, kind){
  popDmg(text, kind || 'heal', 0, document.querySelector('.ft-teamhp'));
}

/* ---------- 出牌 ---------- */
async function playCard(i, el){
  if (S.over || S.busy) return;
  const id = S.hand[i], c = cardOf(id);
  if (!c) return;
  if (c.cost > S.sp) {
    setTip(`魔力不足：需要 ${c.cost} 点，现有 ${S.sp} 点 —— 先出低费牌，或点右下角结束回合`);
    return;
  }
  S.busy = true; S.selected = null;
  const foe = FOES[S.foeIdx], pv = previewOf(c);
  const owner = c.who === 'mate' ? S.mate : ME;
  const counterHit = canCounter(c) && once('counter');
  const dmg = pv.dmg + (counterHit ? RULES.COUNTER_DMG : 0);

  if (el) el.classList.add('cast');
  if (pv.dmg || c.fx) strike(c.who === 'mate' ? 'mate' : 'me');
  await D(240);

  S.sp -= c.cost;
  let tip = '';
  if (counterHit) {
    S.counterGuard = RULES.COUNTER_GUARD;
    banner('应对成功', `用${ATTR[c.attr].name}接住「${curIntent().name}」：伤害 +${RULES.COUNTER_DMG} · 施压 −${RULES.COUNTER_GUARD} · 充能 +${RULES.COUNTER_CHARGE}`, 1400);
    popDmg('应对 +' + RULES.COUNTER_DMG, 'weak', 60, $('ftFoe'), '接住了');
    tip = `应对成功：用${ATTR[c.attr].name}接住「${curIntent().name}」`;
  }

  if (pv.dmg) {
    const shieldBefore = S.foeShield;
    flash(pv.weak ? 'gold' : '');
    shakeFoe();
    S.foeHp = Math.max(0, S.foeHp - dmg);
    let breakN = shieldBefore > 0 ? 1 : 0;
    if (pv.weak) breakN += RULES.WEAK_EXTRA_BREAK;
    if (S.mate.id === 'ma' && shieldBefore > 0 && once('maShield')) breakN += 1;   // 搅局
    S.foeShield = Math.max(0, shieldBefore - breakN);
    S.foeVuln = 0;
    popDmg(dmg, pv.weak ? 'weak' : '', 0, $('ftFoe'), pv.weak ? '克制' : (counterHit ? '应对' : ''));
    if (pv.weak) banner('弱点命中', `属性克制 · 伤害 ×${RULES.WEAK_MULT} · 额外削盾`, 950);
    tip += (tip ? ' · ' : '') + `${c.name}${pv.weak ? ' · 克制' : ''}：削减 ${dmg}` + (shieldBefore ? `（护盾 ${shieldBefore}→${S.foeShield}）` : '');
    await D(380);
  }

  /* 附加效果 */
  for (const part of String(c.fx || '').replace('vulnBonus', '').split(',').filter(Boolean)) {
    const [k, v] = part.split('=');
    let num = Number(v || 0);
    if (k === 'heal' && S.mate.id === 'wu') num += 2;                     // 兜底
    if (k === 'weaken' && S.mate.id === 'he' && once('heWeaken')) num += 3; // 稳住
    if (k === 'shield') { const b4 = S.foeShield; S.foeShield = Math.max(0, S.foeShield - num); if (b4 !== S.foeShield) tip += ` 削盾 ${b4 - S.foeShield}`; }
    else if (k === 'heal') { const b4 = S.teamHp; S.teamHp = Math.min(RULES.TEAM_HP_MAX, S.teamHp + num); if (S.teamHp > b4) { popTeamText(`+${S.teamHp - b4} 生命`, 'heal'); tip += ` 生命 +${S.teamHp - b4}`; } }
    else if (k === 'sp') { const b4 = S.sp; S.sp = Math.min(RULES.SP_MAX, S.sp + num); if (S.sp > b4) { tip += ` 魔力 +${S.sp - b4}`; popDmg(`+${S.sp - b4}`, 'heal', 60, $('ftMana'), '魔力'); } }
    else if (k === 'draw') { const b4 = S.hand.length; drawTo(b4 + num); tip += ` 抽 ${S.hand.length - b4} 张`; }
    else if (k === 'vuln') { S.foeVuln = 1; tip += ' 挂上破绽'; popDmg('破绽', 'weak', 80, $('ftFoe')); }
    else if (k === 'weaken') { S.foeWeaken = Math.min(9, (S.foeWeaken || 0) + num); tip += ` 敌方下轮 −${num}`; }
    else if (k === 'buff') { S.atkBuff = (S.atkBuff || 0) + num; tip += ` 本回合攻击 +${num}`; }
  }

  /* 削韧 / 弱点击破 */
  if (pv.dmg) {
    const tr = cutTough(pv.toughCut, pv.weak);
    tip += ` · 削韧 ${tr.cut}`;
    if (tr.broke) { popBreak(tr.bonus); tip += ` · 击破！额外 ${tr.bonus} 伤害，打断对方本回合行动`; }
  }
  /* 周予晴「调度」：每回合第一张 0 费牌额外抽 1 张 */
  if (S.mate.id === 'zhou' && c.cost === 0 && once('zhouZero')) {
    const b4 = S.hand.length; drawTo(b4 + 1); tip += ` 调度：抽 ${S.hand.length - b4} 张`;
  }

  /* 充能：按这张牌自己的费用充，上限 = 当前卡组算出来的充能需求 */
  const who = c.who === 'mate' ? 'mate' : 'me';
  const need = ultCost(who);
  const extraChg = S.mate.id === 'xu' && isAttack(c) && pv.weak ? 1 : 0;   // 传话
  const chg = cardChg(c) + extraChg + (counterHit ? RULES.COUNTER_CHARGE : 0);
  const gain = Math.min(chg, Math.max(0, need.cost - S.charge[who]));
  S.charge[who] = Math.min(need.cost, S.charge[who] + chg);
  if (gain > 0) popDmg(`+${gain}`, 'charge', 60, $(who === 'me' ? 'ftPlateMe' : 'ftPlateMate'), '充能');
  tip += ` · ${who === 'me' ? ME.name : S.mate.name} 充能 +${gain}${extraChg ? '（传话 +1）' : ''}${counterHit ? '（应对 +1）' : ''}（${S.charge[who]}/${need.cost}）`;

  S.hand.splice(i, 1);
  S.discard.push(id);
  showFoeGhost(0);
  await D(200);

  /* 血条打空：还有下一条血条就进入下一阶段，否则才判胜 */
  const res = onFoeDepleted();
  S.log.push(tip);
  S.busy = false;
  if (res === 'win') { finish(true); return; }
  renderFight();
  if (res === 'phase') await D(320);
}

/* ---------- 换阶段 / 判定胜利 ----------
   每条血条独立：当前血条打空后，若后面还有阶段，就切到下一条血条并重新满血，
   同时套用该阶段的激化与意图循环（从第 1 招起手），破绽清零；最后一条也空了才返回 'win'。 */
function onFoeDepleted(){
  const foe = FOES[S.foeIdx];
  if (S.foeHp > 0) return '';
  const phases = foe.phases || [];
  if (S.foePhase < phases.length) {
    S.foePhase++;
    const ph = curPhase();
    S.foeHp = ph.hp;
    S.foeShield = ph.shield || 0;
    S.foeAt = 0;
    S.foeRage = ph.rage || 0;
    S.foeVuln = 0;
    S.foeBroken = false;
    S.foeTough = ph.tough || 0;
    S.counterGuard = 0;
    S.turnFlags = {};
    const next = curIntent();
    const tag = ph.label || `第 ${S.foePhase} 阶段`;
    banner(`${foe.name} · 第一条血条被打空`, `${tag}亮起：新血条 ${ph.hp}${ph.shield ? ` · 护盾 ${ph.shield}` : ''}${ph.rage ? ` · 施压 +${ph.rage}` : ''} · 下一招「${next.name}」`, 1900);
    S.log.push(`${foe.name} 换到${tag}：新血条 ${ph.hp}${ph.rage ? `，施压永久 +${ph.rage}` : ''}，改为「${next.name}」起手`);
    return 'phase';
  }
  return 'win';
}

/* ---------- 终结技 ----------
   名称 / 效果全部读 data/ults.js；这里只负责结算与表现。
   fx 键：mult / shield / vuln / heal / draw / sp / weaken（与卡牌同一套）。 */
async function castUlt(who){
  if (S.over || S.busy) return;
  const actor = who === 'me' ? ME : S.mate;
  const u = ultOf(actor.id);
  const fx = u.fx;
  const fxLine = ultFxText(fx);
  const need = ultCost(who);
  if (need.cards <= 0 || S.charge[who] < need.cost) {
    const plate = $(who === 'me' ? 'ftPlateMe' : 'ftPlateMate');
    plate.classList.remove('deny'); void plate.offsetWidth; plate.classList.add('deny');
    setTimeout(() => plate.classList.remove('deny'), 420);
    setTip(`${actor.name} 的终结技尚未就绪：充能 ${S.charge[who]}/${need.cost}`
      + `（当前卡组 ${need.cards} 张可充能牌、合计 ${need.cost} 点充满；每张牌按 1 + 费用充能，4 星再 +1）· 释放后：${fxLine}`);
    return;
  }
  S.busy = true; S.selected = null;
  const foe = FOES[S.foeIdx];
  S.charge[who] = 0;
  if (who === 'mate' && S.mate.id === 'fu') S.charge.mate = 2;   // 处置：返还 2 点充能

  banner(`${actor.name} · ${u.name}`, `终结技释放 · ${fxLine}`, 1500);
  showUltStage(actor, u);
  strike(who === 'me' ? 'me' : 'mate');
  await showBeat(900);

  const weak = actor.attr === foe.weak;
  const ultCounter = !!curIntent().counter && curIntent().counter === actor.attr && !(S.counterGuard > 0);
  let base = Math.round((RULES.ATK + (S.atkBuff || 0)) * (fx.mult || 1));
  if (S.foeBroken) base = Math.round(base * RULES.BREAK_VULN_MULT);
  const dmg = Math.max(1, Math.round(base * (weak ? RULES.WEAK_MULT : 1)) - S.foeShield * RULES.SHIELD_PER_HIT);
  flash('gold'); shakeFoe();
  const shieldBefore = S.foeShield;
  S.foeHp = Math.max(0, S.foeHp - dmg);
  let breakN = shieldBefore > 0 ? 1 : 0;
  if (weak) breakN += RULES.WEAK_EXTRA_BREAK;
  if (fx.shield) breakN += fx.shield;
  S.foeShield = Math.max(0, shieldBefore - breakN);
  S.foeVuln = 0;
  popDmg(dmg, 'big', 0, $('ftFoe'), weak ? '克制' : '');
  let tip = `${actor.name} 终结技「${u.name}」：削减 ${dmg}${weak ? ' · 克制' : ''}`
    + (shieldBefore && shieldBefore > S.foeShield ? ` · 削盾 ${shieldBefore - S.foeShield}` : '');
  if (ultCounter) {
    S.counterGuard = RULES.COUNTER_GUARD;
    tip += ` · 应对成功：用${ATTR[actor.attr].name}接住「${curIntent().name}」，施压 −${RULES.COUNTER_GUARD}`;
    popDmg('应对 −' + RULES.COUNTER_GUARD, 'weak', 90, $('ftFoe'), '接住了');
    banner('应对成功', `终结技接住「${curIntent().name}」 · 施压 −${RULES.COUNTER_GUARD}`, 1200);
  }

  if (fx.vuln) { S.foeVuln = 1; popDmg('破绽', 'weak', 90, $('ftFoe')); tip += ' · 挂破绽'; }
  if (fx.heal) { const b4 = S.teamHp; S.teamHp = Math.min(RULES.TEAM_HP_MAX, S.teamHp + fx.heal); if (S.teamHp > b4) { popTeamText(`+${S.teamHp - b4} 生命`, 'heal'); tip += ` · 生命 +${S.teamHp - b4}`; } }
  if (fx.draw) { const b4 = S.hand.length; drawTo(b4 + fx.draw); tip += ` · 抽 ${S.hand.length - b4} 张`; }
  if (fx.sp) { const b4 = S.sp; S.sp = Math.min(RULES.SP_MAX, S.sp + fx.sp); if (S.sp > b4) { tip += ` · 魔力 +${S.sp - b4}`; popDmg(`+${S.sp - b4}`, 'heal', 60, $('ftMana'), '魔力'); } }
  if (fx.weaken) { S.foeWeaken = Math.min(9, (S.foeWeaken || 0) + fx.weaken); tip += ` · 敌方下轮 −${fx.weaken}`; }
  const tr = cutTough(RULES.ULT_TOUGH, weak);
  if (tr.broke) { popBreak(tr.bonus); tip += ` · 击破！额外 ${tr.bonus} 伤害，打断对方本回合行动`; }
  else if (tr.cut) tip += ` · 削韧 ${tr.cut}`;

  hideUltStage();
  await showBeat(360);
  const res = onFoeDepleted();
  await D(760);
  S.log.push(tip);
  S.busy = false;
  if (res === 'win') { finish(true); return; }
  renderFight();
}

/* ---------- 结束回合：按当前意图结算敌方行动 ---------- */
async function endTurn(){
  if (S.over || S.busy) return;
  S.busy = true; S.selected = null;
  const foe = FOES[S.foeIdx];
  const pat = foePattern();
  const it = curIntent();
  const info = intentInfo(it);
  const inc = info.actual;
  const foeEl = $('ftFoe');
  const fightEl = $('bt2Fight');

  /* 明确的「敌方回合」：标题横幅 + 红色场景氛围 + 回合标签，不再悄悄扣血 */
  if (fightEl) fightEl.classList.add('enemy-turn');
  const roundEl = $('ftRound');
  if (roundEl) roundEl.textContent = '对方回合';
  setTip(`${foe.name}「${it.name}」：${info.text}`);
  showTurnStage(`「${it.name}」 · ${info.text}`);
  foeEl.classList.add('attack');
  await showBeat(760);

  const lines = [];
  const wasBroken = S.foeBroken;
  if (wasBroken) {
    /* 弱点击破：对方的这次意图被直接打断，招式留到下回合再打 */
    flash('gold');
    showTurnStage('行动中断 · 本回合不出招');
    banner(`${foe.name} · 行动中断`, '弱点击破：本回合无法行动，下回合恢复韧性', 1400);
    lines.push('被击破，本回合行动中断（这招下回合还会来）');
    await showBeat(560);
  } else {
    if (it.hit) {
      flash('red');
      const teamBox = document.querySelector('.ft-teamhp');
      teamBox.classList.remove('hit'); void teamBox.offsetWidth; teamBox.classList.add('hit');
      if (inc) popTeamText(`-${inc}`, 'hurt');
      S.teamHp = Math.max(0, S.teamHp - inc);
      lines.push(`施压 ${inc}${S.foeWeaken ? `（被削弱 −${S.foeWeaken}）` : ''}${S.mate.id === 'zheng' ? '（顶上去 −2）' : ''}`);
      showTurnStage(`施压 −${inc} · 底气 ${S.teamHp}/${RULES.TEAM_HP_MAX}`);
      banner('施压命中', `队伍生命 −${inc}（${S.teamHp}/${RULES.TEAM_HP_MAX}）`, 900);
      renderFight();
      await showBeat(620);
    } else {
      await D(200);
    }
    if (it.shield) {
      const b4 = S.foeShield;
      S.foeShield = Math.min(RULES.SHIELD_MAX, S.foeShield + it.shield);
      let note = `获得 ${S.foeShield - b4} 层护盾（现 ${S.foeShield} 层）`;
      if (S.mate.id === 'luo' && S.foeShield > b4) {           // 对账
        const cut = Math.min(2, S.foeShield);
        S.foeShield -= cut;
        note += `，对账削掉 ${cut} 层`;
      }
      const delta = S.foeShield - b4;
      if (delta > 0) popDmg(`+${delta}`, 'shield', 0, foeEl, '护盾');
      lines.push(note);
    }
    if (it.drawDown) {
      S.drawDown = Math.min(2, (S.drawDown || 0) + it.drawDown);
      lines.push(`你下回合少抽 ${it.drawDown} 张`);
    }
    S.foeAt = ((S.foeAt || 0) + 1) % pat.length;
  }
  if (!lines.length) lines.push(info.text);
  S.log.push(`${foe.name}${wasBroken ? ' 被击破' : `「${it.name}」`}：${lines.join('，')}（底气剩 ${S.teamHp}/${RULES.TEAM_HP_MAX}）`);
  renderFight();
  await showBeat(540);
  foeEl.classList.remove('attack');
  hideTurnStage();
  if (fightEl) fightEl.classList.remove('enemy-turn');
  if (roundEl) roundEl.textContent = `第 ${S.turn} 回合`;
  if (S.teamHp <= 0) { S.busy = false; finish(false, foe.loseHint); return; }
  if (wasBroken) { S.foeBroken = false; S.foeTough = curPhase().tough || 0; }

  /* 回合收尾：非保留牌进弃牌堆 → 新回合：魔力回基础值 → 抽牌（受「少抽」影响） */
  const retained = S.hand.filter(id => { const c = cardOf(id); return c && c.retain; }).length;
  S.hand = S.hand.filter(id => {
    const c = cardOf(id);
    if (c && c.retain) return true;
    S.discard.push(id);
    return false;
  });
  if (S.mate.id === 'zyi' && retained > 0) {                    // 照应
    const h = Math.min(2, retained), b4 = S.teamHp;
    S.teamHp = Math.min(RULES.TEAM_HP_MAX, S.teamHp + h);
    if (S.teamHp > b4) { popTeamText(`+${S.teamHp - b4} 生命`, 'heal'); S.log.push(`周姨「照应」：${retained} 张保留牌回复 ${S.teamHp - b4} 点生命`); }
  }
  S.turn++;
  S.sp = Math.min(RULES.SP_MAX, RULES.SP_BASE);
  S.atkBuff = 0;
  S.foeWeaken = 0;
  S.counterGuard = 0;
  S.turnFlags = {};
  if (S.mate.id === 'shen') {                                  // 守势
    const b4 = S.teamHp;
    S.teamHp = Math.min(RULES.TEAM_HP_MAX, S.teamHp + 1);
    if (S.teamHp > b4) { popTeamText('+1 生命', 'heal'); S.log.push('沈予安「守势」：新回合回复 1 点生命'); }
  }
  const drawN = Math.max(RULES.DRAW_MIN, RULES.HAND_MAX - (S.drawDown || 0));
  if (S.drawDown) {
    S.log.push(`被${foe.name}拖住了：本回合只抽 ${drawN} 张`);
    S.drawDown = 0;
  }
  drawTo(drawN);
  if (roundEl) roundEl.textContent = `第 ${S.turn} 回合`;
  S.busy = false;
  renderFight();
  $$('#ftHand .hcard').forEach((el, k) => { el.classList.remove('deal'); void el.offsetWidth; el.style.animationDelay = (k * 60) + 'ms'; el.classList.add('deal'); });
}

/* ---------- 结算 ---------- */
function finish(win, reason){
  if (S.over) return;
  S.over = true; S.win = win; S.reason = reason || ''; S.busy = false; S.auto = false;
  setAuto(false);
  renderFight();
  setTimeout(showResult, 900);
}
function showResult(){
  if (S.resultShown) return;
  S.resultShown = true;
  const foe = FOES[S.foeIdx];
  $('ftResult').classList.toggle('lose', !S.win);
  $('frSeal').textContent = S.win ? '说服' : '未果';
  $('frTitle').textContent = S.win ? '说服成功' : '说服失败';
  $('frFoe').textContent = `${foe.name} · ${S.mate.name}并肩`;
  $('frTurns').textContent = S.turn;
  $('frHp').textContent = `${S.teamHp}/${RULES.TEAM_HP_MAX}`;
  $('frDeck').textContent = `${S.deck.length} 张`;
  $('frRewardLabel').textContent = S.win ? '对方态度' : '失败原因';
  $('frReward').textContent = S.win ? foe.winReward : (S.reason || '这次没说动');
  $('frRetry').hidden = S.win;
  $('frNext').textContent = S.win ? (S.foeIdx < FOES.length - 1 ? '下一关' : '返回准备') : '返回准备';
  $('ftResultLayer').hidden = false;
}

/* ---------- 自动托管 ---------- */
let _autoRunning = false;
function scoreCard(c){
  const pv = previewOf(c);
  let s = pv.dmg * 1.0;
  if (canCounter(c)) s += 14;  // 应对成功：读出意图并接住，优先于裸伤害
  if (pv.willBreak) s += 14;   // 击破：打断一次敌方行动 + 击破伤害
  const fx = String(c.fx || '');
  const inc = incoming();
  const after = S.teamHp - inc;
  const num = k => Number((fx.match(new RegExp(k + '=(\\d+)')) || [])[1] || 0);
  if (fx.includes('vulnBonus') && S.foeVuln) s += 30;
  if (fx === 'vuln' || fx.startsWith('vuln')) s += 7;
  /* 削弱只值「当回合真正挡掉的伤害」：意图里没有施压就不值钱 */
  if (fx.includes('weaken')) { const w = Math.min(num('weaken'), inc); s += w * (after <= 12 ? 3.4 : 1.3) + (inc ? 1.5 : 0); }
  /* 治疗按实际缺口与「这回合会不会被打穿」估值 */
  if (fx.includes('heal')) { const h = Math.min(num('heal'), RULES.TEAM_HP_MAX - S.teamHp); s += h * (after <= 12 ? 3.2 : 1.1) + (after <= 0 ? 28 : 0); }
  if (fx.includes('draw')) s += 5;
  if (fx.includes('sp=')) s += 4;
  if (fx.includes('buff')) s += 5 + (S.sp >= 3 ? 1 : 0);
  if (fx.includes('shield=')) s += 3 + (S.foeShield > 0 ? 3 : 0);
  if (c.retain && !pv.dmg) s += 0.5;
  return s;
}
function pickAutoCard(){
  let best = -1, bestScore = -1;
  S.hand.forEach((id, i) => {
    const c = cardOf(id);
    if (!c || c.cost > S.sp) return;
    const sc = scoreCard(c);
    if (sc > bestScore) { bestScore = sc; best = i; }
  });
  return best;
}
async function runAuto(){
  if (_autoRunning) return;
  _autoRunning = true;
  let guard = 0;
  while (S.auto && !S.over && guard++ < 1200) {
    if (S.busy) { await D(90); continue; }
    if (ultReady('me')) { await castUlt('me'); await D(140); continue; }
    if (ultReady('mate')) { await castUlt('mate'); await D(140); continue; }
    const i = pickAutoCard();
    if (i < 0) await endTurn();
    else await playCard(i, document.querySelector(`#ftHand .hcard[data-i="${i}"]`));
    await D(160);
  }
  _autoRunning = false;
}
function setAuto(on){
  S.auto = on;
  const btn = $('ftAuto');
  if (!btn) return;
  btn.classList.toggle('on', on);
  const label = btn.querySelector('span');
  if (label) label.textContent = on ? '自动中' : '自动';
}
function toggleAuto(){
  if (S.over) return;
  setAuto(!S.auto);
  if (S.auto) runAuto();
}

/* ---------- 返回上一步：谁打开战斗就回谁（标题页 / 剧情页 / 调试页） ----------
   进入战斗前由调用方写入 sessionStorage('zbnx.battle.return')；
   没有写入时用同源 referrer；都没有才回游戏本体（源码 index.html / 打包 game.html）。 */
function backToCaller(){
  let target = '';
  try { target = sessionStorage.getItem('zbnx.battle.return') || ''; sessionStorage.removeItem('zbnx.battle.return'); } catch (e) {}
  const ref = document.referrer;
  if (!target && ref) {
    try {
      const u = new URL(ref, location.href);
      if (u.origin === location.origin && !/battle\.html$/.test(u.pathname)) target = u.toString();
    } catch (e) {}
  }
  if (target) { location.href = target; return; }
  if (ref && history.length > 1) { history.back(); return; }
  location.href = window.__ZB_GAME_ENTRY || 'index.html';
}

/* =========================================================================
   绑定
   ========================================================================= */
$('prepClose').addEventListener('click', backToCaller);
$('btnAdjust').addEventListener('click', () => { S.deckTab = 'me'; show('deck'); });
$('deckClose').addEventListener('click', () => show('prep'));
$('btnDeckDone').addEventListener('click', () => { if (!S.deck.length) S.deck = defaultDeck(); renderPrep(); show('prep'); });
$('btnSmart').addEventListener('click', () => { S.deck = defaultDeck(); S.deckTab = 'me'; renderDeck(); });
$('dkPreview').addEventListener('click', openPreview);
$('dplClose').addEventListener('click', () => { $('dkPreviewLayer').hidden = true; });
$('dkPreviewLayer').addEventListener('click', e => { if (e.target === $('dkPreviewLayer')) $('dkPreviewLayer').hidden = true; });
$('btnStart').addEventListener('click', () => {
  if (!S.deck.length) S.deck = defaultDeck();
  startFight();
  show('fight');
});
$('ftEnd').addEventListener('click', endTurn);
$('ftAuto').addEventListener('click', toggleAuto);
$('ftExit').addEventListener('click', () => { S.auto = false; S.over = true; S.busy = false; setAuto(false); backToCaller(); });
const openHelp = () => { $('ftHelpLayer').hidden = false; };
$('ftHelp').addEventListener('click', openHelp);
$('prepHelp').addEventListener('click', openHelp);
$('prepFoeQ').addEventListener('click', () => openPrepDetail('foe'));
$('pdClose').addEventListener('click', closePrepDetail);
$('prepDetailLayer').addEventListener('click', e => { if (e.target === $('prepDetailLayer')) closePrepDetail(); });
$('deckHelp').addEventListener('click', openHelp);
$('ftHelpClose').addEventListener('click', () => { $('ftHelpLayer').hidden = true; });
$('ftHelpLayer').addEventListener('click', e => { if (e.target === $('ftHelpLayer')) $('ftHelpLayer').hidden = true; });
$('ftPlateMe').addEventListener('click', () => castUlt('me'));
$('ftPlateMate').addEventListener('click', () => castUlt('mate'));
$('frRetry').addEventListener('click', () => { $('ftResultLayer').hidden = true; startFight(); });
$('frNext').addEventListener('click', () => {
  $('ftResultLayer').hidden = true;
  if (S.win && S.foeIdx < FOES.length - 1) { S.foeIdx++; startFight(); }
  else { S.foeIdx = 0; show('prep'); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('ftResultLayer').hidden) return;
    if (!$('prepDetailLayer').hidden) { $('prepDetailLayer').hidden = true; return; }
    if (!$('ftHelpLayer').hidden) { $('ftHelpLayer').hidden = true; return; }
  }
  if (S.screen === 'fight' && !S.over && !S.busy && /^[1-5]$/.test(e.key)) {
    const i = Number(e.key) - 1;
    if (S.hand[i]) playCard(i, document.querySelector(`#ftHand .hcard[data-i="${i}"]`));
  }
});

/* 调试 / 回归入口 */
S.deck = defaultDeck();
window.__battle = { S, RULES, FOES, CARDS, CARD_SOURCE, MATES, PASSIVES, ATTR, ME, ULTS, ULT_RULE, ULT_DRAFT, ultOf, ultFxText, show, startFight, renderPrep, renderDeck, renderFight, playCard, endTurn, castUlt, previewOf, incoming, defaultDeck, mateCards, cardChg, ultCost, ultReady, curIntent, intentInfo, foePattern, curPhase, onFoeDepleted, toughOf, cutTough, canCounter, runAuto, pickAutoCard, scoreCard, startAuto: () => { setAuto(true); return runAuto(); } };
show('prep');
