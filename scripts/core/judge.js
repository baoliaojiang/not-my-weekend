/* =========================================================
   结局判定（v0.7.0 · 按重写后的剧情重做）
   ---------------------------------------------------------
   第六章的「结局判定表」在 docx 转剧情时把条件整列丢了，
   只剩八行没有条件的跳转 —— 结果无论玩家做过什么，都跳进第一行
   （集体行动）。这里按剧情里真实存在的选择与标记把条件补回来。

   判定顺序即剧情里那张表的顺序：collective → isolated → compromise
   → institutional → procedural → reconcile → hidden → silence，
   从上往下第一条成立的进入对应结局，全部不成立落到 silence。

   信号来源：
     · flags  —— core/decisions.js 按「章节 + 选项原话」写入
     · self   —— 主角六维（core/stats.js，state.self）
     · materials / stats.shen —— 剧情里真实发放的材料与关系

   红线：不要让某个结局在数值上不可达。改阈值后跑 node tools/test-endings.mjs。
   ========================================================= */

export const ENDINGS = {
  hidden: { name: '把名字留给自己', kind: '隐藏结局' },
  collective: { name: '一起签的那张纸', kind: '集体行动' },
  institutional: { name: '两周之后', kind: '制度性改变' },
  procedural: { name: '已收悉', kind: '程序性胜利' },
  isolated: { name: '一个人的材料', kind: '孤立的胜利' },
  reconcile: { name: '把话说清楚', kind: '意外和解' },
  compromise: { name: '各退一步', kind: '有限妥协' },
  silence: { name: '第二个学期', kind: '沉默的结束' }
};

/** 剧情判定表的行顺序：决定谁先被检查 */
export const ENDING_ORDER = [
  'collective', 'isolated', 'compromise', 'institutional',
  'procedural', 'reconcile', 'hidden', 'silence'
];

/** 主线材料：重写后的剧情实际发放的就这五份 */
export const KEY_MATERIALS = ['M203', 'M305', 'M404', 'M502', 'M504'];

export function keyMaterialCount(state) {
  const mats = (state && state.materials) || [];
  return KEY_MATERIALS.filter(id => mats.includes(id)).length;
}

const num = (v, d) => (typeof v === 'number' && !Number.isNaN(v) ? v : d);

/** 把判定要用的信号收成一份，调试与测试都看这个 */
export function endingScore(state) {
  const f = (state && state.flags) || {};
  const self = (state && state.self) || {};
  const st = (state && state.stats) || {};
  return {
    mats: ((state && state.materials) || []).length,
    keyMats: keyMaterialCount(state),
    shen: num(st.shen && st.shen.trust, 0),
    mode: f.report_mode || 'none',
    stance: f.ch4_stance || 'quiet',
    supplement: f.supplement || 'no',
    realName: f.real_name === true,
    group: f.ch6_group || 'off',
    night: f.ch6_night || 'sleep',
    go: f.ch6_go || 'home',
    hall: f.ch6_hall || 'still',
    noPrivateData: !!f.ACH_NO_PRIVATE_DATA,
    notAVerdict: !!f.ACH_NOT_A_VERDICT,
    record: num(self.record, 0),
    tact: num(self.tact, 50),
    pressure: num(self.pressure, 35),
    stancePts: num(self.stance, 15)
  };
}

export function decideEnding(state) {
  const s = endingScore(state);

  /* 隐藏结局的前提要先算出来：程序性胜利那一行得给它让路 */
  const hiddenOk =
    s.mode === 'formal' && s.supplement === 'safe' && !s.realName &&
    s.keyMats >= 4 && s.tact >= 60 && s.night === 'pack' &&
    s.noPrivateData && s.notAVerdict;

  // 1) 集体行动：第四章提议大家一起去找老师，第六章真的在群里开了口
  if (s.stance === 'collective' && s.group === 'speak') return 'collective';

  // 2) 孤立的胜利：正式反映 + 当众把话说完 + 实名 + 没有人一起
  if (s.mode === 'formal' && s.stance === 'open' && s.realName && s.group !== 'speak') return 'isolated';

  // 3) 有限妥协：走了面谈，但没谈到人、或者那天没去
  const talkOpened = s.mode === 'talk' && s.shen >= 50 && s.go === 'school';
  if (s.mode === 'talk' && !talkOpened) return 'compromise';

  // 4) 制度性改变：正式反映 + 真的交了材料 + 手里材料够 + 留下的记录够厚
  if (s.mode === 'formal' && s.supplement === 'yes' && s.keyMats >= 4 && s.record >= 30) {
    return 'institutional';
  }

  // 5) 程序性胜利：反映了、也立案了，但材料或记录撑不住（隐藏结局除外）
  if (s.mode === 'formal' && s.supplement !== 'no' && !hiddenOk) return 'procedural';

  // 6) 意外和解：面谈 + 和沈予安说开了 + 那天去了学校
  if (talkOpened) return 'reconcile';

  // 7) 隐藏结局：正式反映 + 先查政策再决定 + 不留名 + 材料齐 + 分寸够 + 只写已核实
  if (hiddenOk) return 'hidden';

  // 8) 沉默的结束
  return 'silence';
}

/** 给玩家看的结局条件提示（不剧透具体数值，只在"关于本作"里列结构） */
export const ENDING_HINTS = [
  { id: 'collective', text: '你提议过一起去找老师，最后也真的在群里开了口。' },
  { id: 'isolated', text: '你正式反映了，也当众把话说完、署了真名，但没有人和你一起。' },
  { id: 'compromise', text: '你选了当面谈，但那天没去，或者没把话谈到人。' },
  { id: 'institutional', text: '你正式反映了、材料交上去了，手里的材料与留下的记录都够。' },
  { id: 'procedural', text: '你的反映被受理了，但材料或记录撑不住它。' },
  { id: 'reconcile', text: '你走了面谈这条路，和沈予安把话说开，那天也去了学校。' },
  { id: 'hidden', text: '条件苛刻：正式反映、先查政策、不留名、材料齐、分寸够、只写已核实。' },
  { id: 'silence', text: '你选择了不再推进，日子照常过下去。' }
];
