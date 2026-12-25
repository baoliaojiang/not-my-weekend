/* =========================================================
   极简 Markdown 渲染（公告 / 更新日志专用）
   ---------------------------------------------------------
   不引第三方库。只支持公告会用到的几种写法：
     · 空行分段        → <p>
     · **加粗**        → <strong>
     · ## 标题         → <h4>
     · - 列表项        → <ul><li>
     · > 引用          → <blockquote>
   先用 escapeHtml 转义全文，再做白名单替换 —— 公告文本里
   就算写了 <script> 也只会显示成字符，不会执行。
   ========================================================= */

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 行内：只放开 **加粗** 与 `等宽` */
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>');
}

/**
 * 把一段 Markdown 渲染成 HTML。
 * 传空串返回空串，调用方不用额外判空。
 */
export function md(s) {
  if (!s) return '';
  const lines = String(s).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let list = null;

  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { closeList(); continue; }

    const h = line.match(/^#{2,4}\s+(.+)$/);
    if (h) { closeList(); out.push(`<h4 class="md-h">${inline(h[1])}</h4>`); continue; }

    const ul = line.match(/^[-*]\s+(.+)$/);
    if (ul) {
      if (list !== 'ul') { closeList(); out.push('<ul class="md-ul">'); list = 'ul'; }
      out.push(`<li>${inline(ul[1])}</li>`);
      continue;
    }

    const quote = line.match(/^>\s+(.+)$/);
    if (quote) { closeList(); out.push(`<blockquote class="md-q">${inline(quote[1])}</blockquote>`); continue; }

    closeList();
    out.push(`<p class="md-p">${inline(line)}</p>`);
  }
  closeList();
  return out.join('');
}
