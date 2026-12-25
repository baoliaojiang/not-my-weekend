#!/usr/bin/env bash
# 打包 Windows 便携版：Electron 运行时 + app（main.js / package.json / www）
set -euo pipefail

# 项目根按脚本位置推导，换机器不用改脚本
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && (pwd -W 2>/dev/null || pwd))"   # pwd -W：给 node / rcedit 用的 Windows 盘符路径
# Electron 运行时：优先用项目自己的 node_modules，其次允许用环境变量指到别处
ELECTRON="${ELECTRON_DIST:-$ROOT/node_modules/electron/dist}"
OUT="$ROOT/build/out/exe"
NAME="不属于我的周末"
# 版本号从配置读，避免和游戏内版本对不上
VER="$(grep -oE "version: *'[0-9]+(\.[0-9]+){2,3}'" "$ROOT/scripts/config/game.js" | head -1 | grep -oE "[0-9]+(\.[0-9]+){2,3}")"
[ -n "${VER:-}" ] || VER="0.0.0.0"
APP="$OUT/$NAME"

echo "[1/4] 准备 Electron 运行时（已存在则复用，不做整目录删除）"
mkdir -p "$APP"
if [ -f "$APP/$NAME.exe" ]; then
  echo "    复用已有运行时"
else
  cp -r "$ELECTRON"/. "$APP"/
fi
rm -f "$APP/resources/default_app.asar"

# 精简 Electron 运行时（只减体积，不动行为）
#   · locales：Electron 自带几十种语言的界面资源，游戏界面全是中文，
#     只留 zh-CN / zh-TW / en-US / en-GB，其余移走（每个 locale 约 500KB）
#   · LICENSES.chromium.html：几百 KB 的纯文本许可证，压缩后放包里即可
#     （按 MIT 要求仍需随包附带，gzip 之后几乎不占体积）
if [ -d "$APP/locales" ]; then
  for f in "$APP"/locales/*.pak; do
    base="$(basename "$f")"
    case "$base" in
      zh-CN.pak|zh-TW.pak|en-US.pak|en-GB.pak) ;;
      *) rm -f "$f" ;;
    esac
  done
fi
if [ -f "$APP/LICENSES.chromium.html" ] && command -v gzip >/dev/null 2>&1; then
  gzip -9 -f "$APP/LICENSES.chromium.html" && echo "    许可证已压缩"
fi

echo "[2/4] 放入应用文件"
mkdir -p "$APP/resources/app"
cp "$ROOT/build/electron/main.js" "$APP/resources/app/main.js"
cp "$ROOT/build/electron/preload.js" "$APP/resources/app/preload.js"
cp "$ROOT/build/electron/package.json" "$APP/resources/app/package.json"
# 外壳版本必须和游戏版本一致：main.js 用 app.getVersion() 把外壳版本报给
# 网页层，更新检查拿它跟 version.json 的 shellMin 比。两者不一致时，
# 已是最新的玩家也会被反复提示"要更新客户端"。这里以 game.js 为准改写。
node -e "
const fs=require('fs');const p='$APP/resources/app/package.json';
const j=JSON.parse(fs.readFileSync(p,'utf8'));j.version='$VER';
fs.writeFileSync(p,JSON.stringify(j,null,2));
console.log('    外壳版本 →',j.version);"
# 网页资源以加密包形式随程序发布：程序目录里只有 www.pkg，
# 首次启动时由主进程解密到用户数据目录，再从那里加载。
# 必须每次从最新 build/www 现打 www.pkg：旧逻辑只 cp build/pkg/www.pkg，
# 若没先跑 build-apk.sh 就会把上一轮的陈旧资源包打进 EXE。
NODE="$(ls -d C:/Users/Administrator/.workbuddy/binaries/node/versions/*/node.exe 2>/dev/null | tail -1)"
[ -n "$NODE" ] || NODE="node"
(cd "$ROOT" && "$NODE" tools/pack-www.mjs build/www build/pkg/www.pkg | tail -2)
cp "$ROOT/build/pkg/www.pkg" "$APP/resources/app/www.pkg"
# 清掉以前留在程序目录里的明文 www（直接删除构建产物，不再堆进 _trash）
if [ -d "$APP/resources/app/www" ]; then
  rm -rf "$APP/resources/app/www"
fi

echo "[3/4] 改名"
if [ -f "$APP/electron.exe" ]; then mv "$APP/electron.exe" "$APP/$NAME.exe"; fi
rm -f "$APP/resources/$NAME.exe"

echo "[4/4] 写图标与版本信息"
# 刚拷完的大文件可能被杀毒软件/索引服务短暂占用，重试几次
ok=0
for i in 1 2 3 4 5; do
  sleep 2
  if "$ROOT/build/tools/rcedit.exe" "$APP/$NAME.exe" \
      --set-icon "$ROOT/build/icon.ico" \
      --set-version-string ProductName "$NAME" \
      --set-version-string FileDescription "不属于我的周末 · 校园调查视觉小说 Demo" \
      --set-version-string CompanyName "爆料酱" \
      --set-version-string LegalCopyright "Demo 版本，仅供个人学习与交流" \
      --set-version-string OriginalFilename "$NAME.exe" \
      --set-file-version "$VER.0" \
      --set-product-version "$VER.0"; then
    ok=1; break
  fi
  echo "  写入失败，第 $i 次重试…"
done
if [ "$ok" != "1" ]; then echo "图标写入失败（不影响运行）"; fi

echo "完成：$APP/$NAME.exe"
du -sh "$APP"
