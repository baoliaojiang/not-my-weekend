/* =========================================================
   决策表：把「玩家在剧情里选了哪一句」翻译成标记与主角数值
   ---------------------------------------------------------
   为什么单独一张表，而不是写进章节数据：
     · 章节数据是从《重写3.docx》自动生成的（tools/build-chapters.mjs），
       手改会被下一次重新生成覆盖掉；
     · 引擎本来就会把每次选择记进 state.choices，
       这里只是再往前一步：按「章节 + 选项原话」把选择落到 flags 与数值上。

   匹配规则：章节 id + 选项文本完全一致才算命中；同一句话在别的章不算。
   没命中的选择不产生任何效果（剧情照走，只是没有数值与标记）。

   数值口径（core/stats.js）：
     record   记录 —— 留下书面痕迹
     tact     分寸 —— 话有没有说满、有没有碰别人的私事
     pressure 压力 —— 自己身上的压力（越高越危险）
     stance   立场 —— 有多清楚自己站哪边
   ========================================================= */

export const DECISIONS = {
  /* ---------- 第三章：怎么查 ---------- */
  ch3: {
    '说「自愿是权利，但权利不能被安排」': { self: { stance: 8, tact: 3 } },
    '低头翻书，照着课本上的定义念': { self: { tact: -3 } },
    '说「我不知道」': { self: { pressure: 3 } },

    '走正式渠道，写一份询问': { flags: { report_mode: 'formal' }, self: { record: 15, stance: 10 } },
    '先按住，私下打听': { flags: { report_mode: 'none' }, self: { pressure: 5 } },
    '找沈予安当面谈谈': { flags: { report_mode: 'talk' }, self: { tact: 5, stance: 5 } },

    '直接问她，是不是知道什么': { self: { tact: -4, pressure: 3 } },
    '先聊别的，慢慢绕到正题': { self: { tact: 5 } },
    '什么也不问，陪她站一会儿': { self: { tact: 6, pressure: -3 } },

    '绕去学校附近转转': { self: { record: 4 } },
    '直接回家': { self: { pressure: -4 } },
    '停下来，看看是哪两间': { self: { record: 4, stance: 3 } },
    '别多事，回家': { self: { tact: 2 } }
  },

  /* ---------- 第四章：怎么面对班里 ---------- */
  ch4: {
    '当众把这事摆到台面上': { self: { stance: 8, pressure: 8 } },
    '私下问她到底发生了什么': { self: { tact: 5 } },
    '先岔开，别让她被围着问': { self: { tact: 8, stance: -3 } },

    '提议大家一起去找老师': { flags: { ch4_stance: 'collective' }, self: { stance: 10 } },
    '我一个人把话说完': { flags: { ch4_stance: 'open' }, self: { stance: 8, pressure: 10 } },
    '说完就坐下，先看反应': { flags: { ch4_stance: 'quiet' }, self: { tact: 5, pressure: -3 } },

    '直接问她被说了什么': { self: { tact: -4 } },
    '先递瓶水，再慢慢问': { self: { tact: 6 } },
    '什么都不问，陪她走一段': { self: { tact: 5, pressure: -2 } },

    '把材料整理一遍，给每条标来源': { self: { record: 8, tact: 5 } },
    '给沈予安发条消息': { self: { tact: 4 } },
    '问周予晴要那个本子的照片': { self: { record: 5 } },

    '举手，说我也想知道': { self: { stance: 8, pressure: 5 } },
    '沉默，看她怎么收场': { self: { pressure: 4 } },

    '说「家长群里有人说的」': { self: { tact: 8 } },
    '说「我自己猜的」': { self: { tact: -6 } },
    '不说话': { self: { pressure: 3 } }
  },

  /* ---------- 第五章：走到哪一步 ---------- */
  ch5: {
    '举手，问清楚「当面」是哪种当面': { self: { stance: 6, tact: 4 } },
    '不说话，把这句原话记下来': { self: { record: 6 } },
    '什么都不做，等下课': { self: { pressure: 2 } },

    '向上级部门正式反映': { flags: { supplement: 'yes' }, self: { record: 20, pressure: 10 } },
    '先查公开的政策和答复': { flags: { supplement: 'safe' }, self: { record: 8, tact: 6 } },
    '打热线，匿名问一句': { flags: { supplement: 'no' }, self: { record: 2, pressure: -4 } },

    '点「实名反映」': { flags: { real_name: true }, self: { pressure: 10, record: 5 } },
    '点「匿名反映」': { flags: { real_name: false }, self: { tact: 4 } },

    '进「政策文件」库，按年份一份一份往下翻': { self: { record: 6 } },
    '直接在「政策问答」的搜索框里搜关键词': { self: { tact: 2 } },

    '把手上那一句原文补进去': { self: { record: 8, tact: 4 } },
    '不补，就这样等': { self: { tact: -4 } },

    '去楼梯口找周予晴': { self: { tact: 3 } },
    '陪沈予安去小卖部': { self: { tact: 5 } },
    '去办公室，看公告栏': { self: { record: 5 } },

    '继续翻，翻到搜索记录的最后一条': { self: { record: 5, pressure: 4 } },
    '停下来，写下为什么停': { self: { tact: 8 } }
  },

  /* ---------- 第六章：最后三天 ---------- */
  ch6: {
    '打一句话，发出去': { flags: { ch6_group: 'speak' }, self: { stance: 8, pressure: 8 } },
    '不发言，私聊郑野': { flags: { ch6_group: 'dm' }, self: { tact: 5 } },
    '退出群聊界面，关掉手机': { flags: { ch6_group: 'off' }, self: { pressure: -5 } },

    '把材料整理进文件柜': { flags: { ch6_night: 'pack' }, self: { record: 8 } },
    '回客厅，陪妈妈把话说完': { flags: { ch6_night: 'mom' }, self: { tact: 5, pressure: -6 } },
    '什么也不做，早睡': { flags: { ch6_night: 'sleep' }, self: { pressure: -10 } },

    '去学校，站在走廊上，把这场会听完': { flags: { ch6_go: 'school' }, self: { stance: 6 } },
    '待在家，等一个结果': { flags: { ch6_go: 'home' }, self: { pressure: -4 } },

    '站着不动，把这段听完': { flags: { ch6_hall: 'still' }, self: { tact: 4 } },
    '往前走两步，站到门口': { flags: { ch6_hall: 'step' }, self: { stance: 8 } },
    '拿出手机，按下录音': { flags: { ch6_hall: 'film' }, self: { record: 6, tact: -6 } }
  }
};

/* 命中就写标记；数值交给 addSelf（传进来是为了不在这层 import stats，避免循环依赖） */
export function applyDecision(state, chapterId, optionText, addSelf) {
  const table = DECISIONS[chapterId];
  if (!table || !optionText) return null;
  const hit = table[optionText];
  if (!hit) return null;

  state.flags = state.flags || {};
  if (hit.flags) for (const [k, v] of Object.entries(hit.flags)) state.flags[k] = v;
  if (hit.self && typeof addSelf === 'function') {
    for (const [k, v] of Object.entries(hit.self)) addSelf(k, v, `choice:${chapterId}`);
  }
  return hit;
}
