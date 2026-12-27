/* =========================================================
   公告统一数据源
   ---------------------------------------------------------
   启动器（index.html）与游戏内公告页（game.html）必须显示同一批公告：
     · V1 作者通知 NOTICES
     · V1 全部版本更新日志 CHANGELOG
   两边都从这里取数据、都从这里取 md 渲染器，杜绝一边有另一边没有。
   内容逐字照录 V1，不在这里写死任何公告文本。
   ========================================================= */
import { NOTICES } from '../../scripts/data/notices.js';
import { CHANGELOG } from '../../scripts/data/changelog.js';
import { md } from '../../scripts/ui/md.js';

export { md };

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* 日期：2026-12-12 → 2026年12月12日；只取日期段，避开时区换算 */
function verDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : '';
}

/* 公告日期：2026年12月10日 → 12-10 */
export function shortDate(s) {
  const m = /(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(s || '');
  if (m) return `${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
  const d = /(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return d ? `${d[2]}-${d[3]}` : '';
}

/* 更新日志统一套「亲爱的玩家……给您带来了更卓越的体验。具体更新内容如下：」开场。
   只换开头壳子和结尾，中间描述取每版 intro 的真实内容，不编造、不动 V1 数据源。 */
function logIntro(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^亲爱的玩家，?(欢迎游玩本作[。.]|欢迎游玩《[^》]+》试玩版[。.])?/, '')
       .replace(/(具体)?更新内容如下[：:]$|(具体内容如下[：:])$/, '')
       .replace(/[，,]?给您带来了更卓越的体验。?$/, '')
       .replace(/[。.\s]+$/, '');
  if (!s) s = '本次更新带来了若干改进';
  const core = s.replace(/^本次更新(主要带来了)?/, '');
  return `亲爱的玩家，欢迎游玩本作。本次更新${core}，给您带来了更卓越的体验。具体更新内容如下：`;
}

/** 全部公告：NOTICES + CHANGELOG，两边页面共用这同一份。 */
export function allNotices() {
  const news = NOTICES.map(n => ({
    id: n.id, title: n.title, date: n.date, kind: n.kind, body: n.md, src: 'notice'
  }));
  const logs = CHANGELOG.map(v => {
    const secs = (v.sections || []).map(s => {
      const items = (s.items || []).map(it => `- ${it.text}`).join('\n');
      return s.title ? `## ${s.title}\n${items}` : items;
    }).filter(Boolean).join('\n\n');
    // plain 条目（2026-12-27 起新格式）逐字照录 intro/footer，不套旧版 logIntro 开场壳
    const body = v.plain
      ? [String(v.intro || '').trim(), secs, v.footer ? `重要提示\n${v.footer}` : ''].filter(Boolean).join('\n\n')
      : [logIntro(v.intro), secs].filter(Boolean).join('\n\n');
    return { id: 'ver' + v.version, title: `${v.version} 版本更新公告`,
      date: verDate(v.date), kind: '更新日志', body, src: 'log' };
  });
  /* 排序规则（可复算，两边共用）：
     1) 置顶优先：标题以「重要：」开头的排最前（作者公告里的置顶标记，不另造字段）；
     2) 其余按日期降序（新的在前）；3) 同日保持数据源原顺序（稳定排序）。
     日期中文「2026年12月12日」与日志「2026-12-12」统一转成可比较的数字。 */
  const dateNum = d => {
    const m = /(\d{4})[年-](\d{1,2})[月-](\d{1,2})/.exec(d || '');
    return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : 0;
  };
  return [...news, ...logs]
    .map((n, i) => ({ ...n, _i: i, _pinned: /^重要[：:]/.test(n.title) ? 1 : 0, _d: dateNum(n.date) }))
    .sort((a, b) => (b._pinned - a._pinned) || (b._d - a._d) || (a._i - b._i));
}

/* 启动器三个页签：同一数据源的互斥视图。
   之前「公告 = 全部」，前三条必然和「活动 = 版本调整+剧情」一模一样；
   现在活动 / 新闻 / 公告按 kind 各取各的，三条互不重复，也不新增任何编造内容。 */
const EVENT_KINDS = ['剧情', '版本调整'];
const NEWS_KINDS = ['更新日志', '新闻'];

export function feedOf(which) {
  const all = allNotices();
  let list;
  if (which === 'event') list = all.filter(n => EVENT_KINDS.includes(n.kind));
  else if (which === 'news') list = all.filter(n => NEWS_KINDS.includes(n.kind));
  else list = all.filter(n => !EVENT_KINDS.includes(n.kind) && !NEWS_KINDS.includes(n.kind));
  return list.map(n => ({
    text: n.title,
    date: shortDate(n.date),
    title: esc(n.title),
    body: md(n.body),   // V1 同款 md 渲染：加粗/标题/列表/引用，先转义再白名单替换
    kind: n.kind,
    id: n.id
  }));
}

/** 协议正文也走同一个 md 渲染器，启动器与游戏里看到的排版一致。 */
export function noticeById(id) {
  const n = allNotices().find(x => x.id === id);
  if (!n) return null;
  return { ...n, html: md(n.body) };
}
