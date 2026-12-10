/* =========================================================
   隐藏界面（只看场景）
   ---------------------------------------------------------
   顶栏那只眼睛 / Tab 键：把对话框、选项、数值条、行动点、
   地点牌、调查中枢、段落间界面整块收起来，只留场景和那只眼睛。
   点画面任意处或再按一次即恢复。

   单独放一个模块，是因为 main.js（按钮）与 core/vn.js（键盘）
   都要用它 —— 两边各写一份迟早会不同步。
   ========================================================= */

const gameEl = () => document.querySelector('#game');

export function isClean() {
  const g = gameEl();
  return !!g && g.classList.contains('is-clean');
}

export function setClean(on) {
  const g = gameEl();
  if (!g) return false;
  const next = !!on;
  if (g.classList.contains('is-clean') === next) return next;
  g.classList.toggle('is-clean', next);
  const b = g.querySelector('#btnHide');
  if (b) b.setAttribute('aria-pressed', String(next));
  return next;
}

export function toggleClean() { return setClean(!isClean()); }

/* 隐藏期间点画面任意处即恢复（捕获阶段，先于引擎的「点一下推进」） */
export function bindCleanExit(root = document) {
  const g = root.querySelector('#game') || root;
  g.addEventListener('click', (e) => {
    if (!isClean()) return;
    if (e.target.closest && e.target.closest('#btnHide')) return;
    setClean(false);
    e.stopPropagation();
    e.preventDefault();
  }, true);
}
