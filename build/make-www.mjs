/* 把网页打包成「可直接用 file:// 打开」的静态站点：ES Module 合并为单个传统脚本 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 项目根按脚本位置推导，不写死盘符（CI 跑在 Linux 上，写死 D: 会找不到文件）
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// esbuild：CI 里由 npm install 装到本地 node_modules，优先用裸包名；
// 本地没装就退回 WorkBuddy 自带的那份，保证两套环境都能打包。
let esbuild;
try {
  esbuild = await import('esbuild');
} catch (err) {
  // 本机路径（旧机 12821 已不存在）：优先 WorkBuddy 当前用户目录，再回退通用位置
  for (const p of [
    'file:///C:/Users/Administrator/.workbuddy/binaries/node/workspace/node_modules/esbuild/lib/main.js',
    'file:///C:/Users/12821/.workbuddy/binaries/node/workspace/node_modules/esbuild/lib/main.js'
  ]) {
    try { esbuild = await import(p); break; } catch (e) {}
  }
  if (!esbuild) throw new Error('esbuild 不可用：请 npm install esbuild');
}
const OUT = path.join(ROOT, 'build/www');

/* 清空 build/www：直接永久删除，不挪进 _trash */
if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 1) 打包脚本：游戏本体 bundle.js + 启动器 launcher-bundle.js。
//    入口 HTML 是启动器（APK 打开先看到启动器），游戏本体落 game.html。
await esbuild.build({
  entryPoints: [path.join(ROOT, 'v2/scripts/app.js')],
  bundle: true, format: 'iife', target: ['chrome100'],
  outfile: path.join(OUT, 'bundle.js'), charset: 'utf8', minify: true, legalComments: 'none'
});
await esbuild.build({
  entryPoints: [path.join(ROOT, 'v2/scripts/launcher.js')],
  bundle: true, format: 'iife', target: ['chrome100'],
  outfile: path.join(OUT, 'launcher-bundle.js'), charset: 'utf8', minify: true, legalComments: 'none'
});
// 战斗测试页：与本体同一套 esbuild 链路（module → iife），APK 里可独立打开
await esbuild.build({
  entryPoints: [path.join(ROOT, 'v2/scripts/battle.js')],
  bundle: true, format: 'iife', target: ['chrome100'],
  outfile: path.join(OUT, 'battle-bundle.js'), charset: 'utf8', minify: true, legalComments: 'none'
});
// JS 里的资源路径是相对 v2/scripts/ 的 ../assets/；打包后页面在 www 根，
// 必须改成 assets/，否则立绘/背景在 file:// 下全 404（APK 裸奔的第二个根因）。
for (const f of ['bundle.js', 'launcher-bundle.js', 'battle-bundle.js']) {
  const b = path.join(OUT, f);
  fs.writeFileSync(b, fs.readFileSync(b, 'utf8').replace(/\.\.\/assets\//g, 'assets/'));
}

// 2) 复制样式与素材
const copy = (from, to) => {
  const src = path.join(ROOT, from);
  const dst = path.join(OUT, to);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true });
};
copy('styles', 'styles');
// 测试剧本已移除：不再复制 v2/data，也不再把剧本内联进 HTML。
// v2 界面样式在 v2/styles/app.css（index.html 引的是 styles/app.css），必须一起复制。
// 之前漏了这一行 → APK 里所有 v2 界面裸奔成浏览器默认白底黑字（主人截图抓到）。
// app.css 原本在 v2/styles/ 里，资源引用是 ../../assets/；打包后落到 www/styles/，
// 必须改成 ../assets/ 才能指到 www/assets/，否则字体/作者图 404。
{
  const src = fs.readFileSync(path.join(ROOT, 'v2/styles/app.css'), 'utf8');
  const dst = path.join(OUT, 'styles/app.css');
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, src.replace(/\.\.\/\.\.\/assets\//g, '../assets/'));
}
// v2 的 ref-skin.css（旧参考图皮肤，保留供历史页面兼容）也一起复制。
{
  const src = fs.readFileSync(path.join(ROOT, 'v2/styles/ref-skin.css'), 'utf8');
  const dst = path.join(OUT, 'styles/ref-skin.css');
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, src.replace(/\.\.\/\.\.\/assets\//g, '../assets/'));
}
// 【唯一干净样式真源】v2/styles/game-ui.css 必须一起复制！
// 2026-12-27 起 v2/index.html 已停加载 ref-skin.css，改挂 game-ui.css；
// 之前漏掉这一行 → 打包版 game.html 里 styles/game-ui.css 404，整套 V2 界面裸奔。
{
  const src = fs.readFileSync(path.join(ROOT, 'v2/styles/game-ui.css'), 'utf8');
  const dst = path.join(OUT, 'styles/game-ui.css');
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, src.replace(/\.\.\/\.\.\/assets\//g, '../assets/'));
}
copy('assets', 'assets');
// 版本信息：loadVersion() 打包后回退读 ./version.json，放到 www 根即可（不再依赖 ../dist）。
let versionJsonText = '{}';
// 根 version.json 是当前版本唯一真源；dist/version.json 仅为旧 V1 客户端兼容文件，不可优先
for (const rel of ['version.json', 'dist/version.json', 'v2/version.json']) {
  const src = path.join(ROOT, rel);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(OUT, 'version.json'));
    versionJsonText = fs.readFileSync(src, 'utf8');
    break;
  }
}
/* Android WebView 拒绝 fetch(file://…/version.json)（MuMu 实机日志抓到），
   所以把同一份 version.json 内联进 HTML。网页版仍走 fetch，行为不变。 */
const inlineVersion = `<script>window.__ZB_VERSION__=${versionJsonText.replace(/</g, '\\u003c')};</script>`;

/* 应用图标（桌面版窗口图标、网页 favicon 都用它）。
   注意别再用 build/icon-512.png——那是早期的旧图（男主立绘），
   现在的正式图标是 assets/ui/app-icon.png（夜里的教室窗前）。 */
const ICON_SRC = ['assets/ui/app-icon.png', 'build/icon-512.png'];
for (const rel of ICON_SRC) {
  const icon = path.join(ROOT, rel);
  if (fs.existsSync(icon)) {
    fs.copyFileSync(icon, path.join(OUT, 'assets/app-icon.png'));
    break;
  }
}

// 3) 生成三个 HTML：游戏本体 game.html / 启动器 index.html（APK 入口）/ 中间加载页 loading.html。
//    改写统一：模块脚本→传统脚本，子目录相对路径→根目录路径。
const rewrite = (raw, moduleSrc, bundle) => {
  let h = raw.replace(new RegExp(`<script type="module" src="scripts/${moduleSrc}\\.js"></script>`), `<script src="${bundle}"></script>`);
  h = h.replace(/href="\.\.\/styles\//g, 'href="styles/');
  h = h.replace(/src="\.\.\/assets\//g, 'src="assets/');
  h = h.replace(/href="\.\.\/assets\//g, 'href="assets/');
  return h.replace('<html lang="zh-CN">', '<html lang="zh-CN" class="standalone">')
          .replace('<head>', `<head>\n${inlineVersion}\n<script>window.__ZB_ASSET_PREFIX = './';</script>`);
};
// 游戏本体 → game.html
fs.writeFileSync(path.join(OUT, 'game.html'),
  rewrite(fs.readFileSync(path.join(ROOT, 'v2/index.html'), 'utf8'), 'app', 'bundle.js'));
// 战斗测试页：独立 HTML + 独立 bundle，路径改成 www 根目录口径。
fs.copyFileSync(path.join(ROOT, 'v2/styles/battle.css'), path.join(OUT, 'styles/battle.css'));
// 战斗页 CSS 同样来自 v2/styles/：../../assets/ → ../assets/，否则打包后字体 404
{
  const f = path.join(OUT, 'styles/battle.css');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/\.\.\/\.\.\/assets\//g, '../assets/'));
}
let battleHtml = fs.readFileSync(path.join(ROOT, 'v2/battle.html'), 'utf8')
  .replace('<script type="module" src="scripts/battle.js"></script>', '<script src="battle-bundle.js"></script>')
  .replace(/href="\.\.\/styles\//g, 'href="styles/')
  .replace(/src="\.\.\/assets\//g, 'src="assets/')
  .replace('<head>', `<head>\n${inlineVersion}\n<script>window.__ZB_GAME_ENTRY = 'game.html';window.__ZB_ASSET_PREFIX = './';</script>`);
fs.writeFileSync(path.join(OUT, 'battle.html'), battleHtml);
// 独立开发者测试页：打包后游戏本体叫 game.html，启动器叫 index.html
let devHtml = fs.readFileSync(path.join(ROOT, 'v2/dev.html'), 'utf8')
  .replace("window.__ZB_GAME_ENTRY = 'index.html';", "window.__ZB_GAME_ENTRY = 'game.html';")
  .replace('<head>', `<head>\n${inlineVersion}`);
fs.writeFileSync(path.join(OUT, 'dev.html'), devHtml);
// 启动器 → index.html（APK 打开第一屏）
fs.writeFileSync(path.join(OUT, 'index.html'),
  rewrite(fs.readFileSync(path.join(ROOT, 'v2/launcher.html'), 'utf8'), 'launcher', 'launcher-bundle.js'));
// 中间加载页：主人要求「点进入游戏 → 加载中约3秒 → 再进作者页往下推进」。
// 纯静态自包含，不依赖任何资源，file:// 直接可用。
fs.writeFileSync(path.join(OUT, 'loading.html'), `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><link rel="icon" href="data:,">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>加载中</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}html,body{height:100%;margin:0}
body{background:#05070a;color:#e9e6df;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;
 display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px}
.spin{width:44px;height:44px;border:2px solid rgba(255,255,255,.14);border-top-color:#e8dcc4;border-radius:50%;
 animation:sp .8s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}
.t{font-size:14px;letter-spacing:.14em}p{font-size:11px;color:rgba(233,230,223,.4);margin:0}
</style></head><body>
<div class="spin"></div><div class="t">加载中</div><p>正在进入不属于我的周末…</p>
<script>
// 0.6 秒快速进入游戏本体（标题页直达，不再叠假进度条与随机黑屏）
setTimeout(function(){location.replace('./game.html?preloaded=1');},600);
</script></body></html>`);

// 4) 离线环境提示（file:// 下 localStorage 可能不可用）
const patch = `
/* 打包版补丁：file:// 环境下给出存档提示 */
(function () {
  try { localStorage.setItem('__probe', '1'); localStorage.removeItem('__probe'); }
  catch (e) {
    console.warn('[周日不返校] 当前环境无法写入本地存档，进度只在本次运行内有效。');
  }
})();
`;
fs.appendFileSync(path.join(OUT, 'bundle.js'), patch);

const size = fs.readdirSync(OUT, { recursive: true })
  .map(f => path.join(OUT, String(f)))
  .filter(f => fs.statSync(f).isFile())
  .reduce((a, f) => a + fs.statSync(f).size, 0);

console.log('www 输出：', OUT);
console.log('文件数：', fs.readdirSync(OUT, { recursive: true }).length, '体积：', (size / 1048576).toFixed(1), 'MB');
