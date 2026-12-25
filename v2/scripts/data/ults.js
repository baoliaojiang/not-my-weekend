/* =========================================================================
   终结技表（ULTS）
   -------------------------------------------------------------------------
   ⚠️ 状态：机制（fx）已定稿并接入战斗；名称只是「按机制起的中性工作名」，
      不绑定任何剧情事件、台词或人物梗 —— 剧情定稿后想换成剧情里的叫法，
      只改本表的 name（想加一句台词就加 line），战斗逻辑与界面不用动。
      · 界面上的效果行由 ultFxText(fx) 自动生成，写的和实际打出来的永远一致；
      · 剧情没定之前不出现剧情专属称呼（不会再有「我妈那通电话」这类让人看不懂的按钮）；
      · 新角色接入：在表里加一条 id 与人物档案一致即可，缺省则回落到 defaults。
   -------------------------------------------------------------------------
   fx 字段（与卡牌效果同一套键，castUlt 统一结算）：
     mult    伤害倍率（ATK × mult）
     shield  削敌方护盾层数
     vuln    挂破绽（下次受击 ×1.5）
     heal    回复队伍生命（底气）
     draw    抽牌
     sp      魔力
     weaken  敌方下轮伤害 −n
   ========================================================================= */

export const ULT_DRAFT = true;

/* 充能规则（界面提示文案用；计算公式在 battle.js 的 cardChg / ultCost） */
export const ULT_RULE = '每张牌打出时按自己的费用充能（1 + 费用，4 星及以上再 +1）；充能需求 = 当前卡组里能给该角色充能的牌合计，换牌 / 换队友会立刻重算';

export const ULTS = {
  me:    { kind: '破盾', name: '破局',   fx: { mult: 3.0, shield: 2 } },
  shen:  { kind: '守护', name: '守势',   fx: { mult: 1.4, heal: 8 } },
  zhou:  { kind: '调度', name: '调度',   fx: { mult: 1.5, draw: 3, sp: 1 } },
  xu:    { kind: '情报', name: '传话',   fx: { mult: 1.4, vuln: 1, draw: 2 } },
  zheng: { kind: '节奏', name: '顶上去', fx: { mult: 1.5, sp: 4 } },
  luo:   { kind: '破盾', name: '对账',   fx: { mult: 2.0, shield: 4 } },
  he:    { kind: '削弱', name: '稳住',   fx: { mult: 1.8, weaken: 6 } },
  ma:    { kind: '搅局', name: '搅局',   fx: { mult: 1.6, shield: 3, weaken: 2 } },
  wu:    { kind: '续航', name: '兜底',   fx: { mult: 1.5, heal: 5, draw: 1 } },
  zyi:   { kind: '治疗', name: '照应',   fx: { mult: 1.5, heal: 10 } },
  fu:    { kind: '清理', name: '处置',   fx: { mult: 1.6, shield: 3, heal: 3 } }
};

/* 兜底：万一某位角色还没配表，也给一个明确的默认终结技，不至于报错或空白 */
export const ULT_FALLBACK = { kind: '通用', name: '全力一击', fx: { mult: 1.8, shield: 1 } };

/* 效果行（界面与日志统一用这一句，不手写，避免文案和数值对不上） */
export function ultFxText(fx) {
  const f = fx || {};
  const parts = [];
  if (f.mult) parts.push(`${Math.round(f.mult * 100)}% 伤害`);
  if (f.shield) parts.push(`削 ${f.shield} 层护盾`);
  if (f.vuln) parts.push('挂破绽（下次受击 ×1.5）');
  if (f.heal) parts.push(`回复 ${f.heal} 生命`);
  if (f.draw) parts.push(`抽 ${f.draw} 张牌`);
  if (f.sp) parts.push(`魔力 +${f.sp}`);
  if (f.weaken) parts.push(`敌方下轮 −${f.weaken}`);
  return parts.join(' · ') || '无附加效果';
}

/* 按角色 id 取终结技（'me' 为林知序，其余为队友 id） */
export function ultOf(id) {
  return ULTS[id] || ULT_FALLBACK;
}
