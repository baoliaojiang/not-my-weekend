/* =========================================================
   按项目原有 Git 发布规范生成版本清单与热更新包
   ---------------------------------------------------------
   用法：
     node tools/make-dist.mjs                    # 按 scripts/config/game.js 的版本生成整包清单
     node tools/make-dist.mjs --content 0.7.3.2  # 只升内容版本的热更新小版本（shell 不变）

   产物（同时写入 dist/、site/ 与 site/update/，推上 main 与 gh-pages）：
     version.json          版本清单：content / shell / shellMin / www / sha256 / size / notes
     www-<content>.zip     热更新包（条目相对根，不含顶层 www/ 前缀）
     release-notes.md      发布说明
     versions.json         版本历史

   镜像路径（与旧 V1 客户端 scripts/config/game.js 的 baseUrls 完全一致）：
     https://cdn.jsdelivr.net/gh/baoliaojiang/not-my-weekend@main/dist/
     https://baoliaojiang.github.io/not-my-weekend/
     https://raw.githubusercontent.com/baoliaojiang/not-my-weekend/main/dist/
   ========================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const opt = (name, def = null) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const cfg = await import(pathToFileURL(path.join(ROOT, 'scripts/config/game.js')).href);
const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
const content = opt('content', cfg.CONFIG.version);
const shell = opt('shell', base.shell || cfg.CONFIG.version);
const shellMin = opt('shellMin', shell);
const zipName = `www-${content}.zip`;

const WWW = path.join(ROOT, 'build', 'www');
if (!fs.existsSync(path.join(WWW, 'index.html'))) {
  console.error('先跑 node build/make-www.mjs 生成 build/www');
  process.exit(1);
}

/* 打 zip：用 Python 标准库 zipfile，跨平台一致，不依赖 Windows tar -a、不产生 _trash */
const zipPath = path.join(ROOT, '.tmp-' + zipName);
try { fs.rmSync(zipPath, { force: true }); } catch (e) {}
execFileSync('python', ['-c', `
import os, zipfile
src, dst = ${JSON.stringify(WWW)}, ${JSON.stringify(zipPath)}
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for dp, _, fns in os.walk(src):
        for fn in fns:
            full = os.path.join(dp, fn)
            z.write(full, os.path.relpath(full, src).replace('\\\\', '/'))
`], { cwd: ROOT, stdio: 'inherit' });

const buf = fs.readFileSync(zipPath);
const sha256 = createHash('sha256').update(buf).digest('hex');
const manifest = {
  ...base,
  content,
  shell,
  shellMin,
  www: './' + zipName,
  sha256,
  size: buf.length,
  releasedAt: new Date().toISOString()
};

/* 玩家向发布说明优先用「更新说明简版」（进启动更新弹窗、旧版静态 release-notes.md）；
   GitHub 详版 Release-v<ver>-公开更新日志.md 只放 GitHub Release，不混进游戏端。 */
const notesPath = [
  path.join(ROOT, 'docs', `Release-v${content}-更新说明简版.md`),
  path.join(ROOT, 'docs', `Release-v${content}-公开更新日志.md`),
  path.join(ROOT, 'docs', `Release-${content}-公开更新日志.md`)
].find(p => fs.existsSync(p));
const notesMd = notesPath
  ? fs.readFileSync(notesPath, 'utf8')
  : (content === cfg.CONFIG.version ? '# ' + content + ' 更新说明\n' : '');

const versionsPath = path.join(ROOT, 'dist', 'versions.json');
const versions = fs.existsSync(versionsPath)
  ? JSON.parse(fs.readFileSync(versionsPath, 'utf8'))
  : [];
if (!versions.some(v => v.content === content)) {
  versions.unshift({ content, shell, shellMin, sha256, size: buf.length, releasedAt: manifest.releasedAt });
}

const writeTo = dir => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.copyFileSync(zipPath, path.join(dir, zipName));
  fs.writeFileSync(path.join(dir, 'release-notes.md'), notesMd, 'utf8');
  fs.writeFileSync(path.join(dir, 'versions.json'), JSON.stringify(versions, null, 2) + '\n', 'utf8');
};
const SITE = path.join(ROOT, 'site');
writeTo(path.join(ROOT, 'dist'));
writeTo(SITE);
writeTo(path.join(SITE, 'dist'));
writeTo(path.join(SITE, 'update'));
// 根 version.json 与 dist 清单保持一致（V2 打包真源）
fs.writeFileSync(path.join(ROOT, 'version.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
fs.rmSync(zipPath, { force: true });

console.log(`发布清单 content=${content} shell=${shell} shellMin=${shellMin}`);
console.log(`热更包 ${zipName}  ${(buf.length / 1048576).toFixed(1)} MB  sha256=${sha256.slice(0, 16)}…`);
console.log('已写入 dist/、site/、site/dist/、site/update/');
