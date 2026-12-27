#!/usr/bin/env bash
# 构建 Linux x64 beta 便携版：Electron 运行时 + 加密 www.pkg + 启动脚本 + .desktop
# ---------------------------------------------------------
# 用法：
#   VER=0.7.3.2 bash build/build-linux-beta.sh
#   ELECTRON_LINUX_ZIP=<本机路径> bash build/build-linux-beta.sh
# 说明：Linux 版当前标为 beta，仅提供 tar.gz 便携包，不做系统级安装/签名。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && (pwd -W 2>/dev/null || pwd))"
OUT="$ROOT/build/out"
LINUX_DIR="$ROOT/build/electron-linux"
ZIP_IN="${ELECTRON_LINUX_ZIP:-$LINUX_DIR/electron-v33.4.11-linux-x64.zip}"
VER="${VER:-$(grep -oE "version: *'[0-9]+(\.[0-9]+){2,3}'" "$ROOT/scripts/config/game.js" | head -1 | grep -oE "[0-9]+(\.[0-9]+){2,3}")}"
[ -n "$VER" ] || VER="0.0.0"
STAGE="$OUT/NotMyWeekend-$VER-linux-x64-beta"
TAR_OUT="$OUT/NotMyWeekend-$VER-linux-x64-beta.tar.gz"

[ -f "$ZIP_IN" ] || { echo "缺少 Linux Electron 运行时：$ZIP_IN（可设 ELECTRON_LINUX_ZIP）"; exit 1; }
[ -f "$ROOT/build/pkg/www.pkg" ] || { echo "缺少 build/pkg/www.pkg：先跑 bash build/build-exe.sh 或 tools/pack-www.mjs"; exit 1; }

echo "== 1/5 解包 Linux Electron 运行时（保留 Unix 可执行位） =="
rm -rf "$STAGE"
mkdir -p "$STAGE"
python - "$ZIP_IN" "$STAGE" <<'PY'
import sys, zipfile, os
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(src) as z:
    for info in z.infolist():
        if info.is_dir(): continue
        target = os.path.join(dst, info.filename)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with z.open(info) as f, open(target, 'wb') as g:
            g.write(f.read())
        mode = (info.external_attr >> 16) & 0o777
        os.chmod(target, mode or 0o644)
PY

echo "== 2/5 精简运行时 =="
rm -f "$STAGE/resources/default_app.asar"
if [ -d "$STAGE/locales" ]; then
  for f in "$STAGE"/locales/*.pak; do
    case "$(basename "$f")" in
      zh-CN.pak|zh-TW.pak|en-US.pak|en-GB.pak) ;;
      *) rm -f "$f" ;;
    esac
  done
fi
if [ -f "$STAGE/LICENSES.chromium.html" ]; then
  gzip -9 -f "$STAGE/LICENSES.chromium.html"
  printf '%s\n' 'Chromium 的授权与第三方声明见 LICENSES.chromium.html.gz（gzip 压缩，解压后为原始 HTML）。' > "$STAGE/LICENSES-README.txt"
fi

echo "== 3/5 放入应用文件（www.pkg 加密包） =="
mkdir -p "$STAGE/resources/app"
cp "$ROOT/build/electron/main.js" "$STAGE/resources/app/main.js"
cp "$ROOT/build/electron/preload.js" "$STAGE/resources/app/preload.js"
cp "$ROOT/build/electron/package.json" "$STAGE/resources/app/package.json"
cp "$ROOT/build/pkg/www.pkg" "$STAGE/resources/app/www.pkg"
node -e "
const fs=require('fs');const p='$STAGE/resources/app/package.json';
const j=JSON.parse(fs.readFileSync(p,'utf8'));j.version='$VER';
fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');"

echo "== 4/5 写 Linux beta 启动入口与桌面文件 =="
mv "$STAGE/electron" "$STAGE/not-my-weekend"
chmod 755 "$STAGE/not-my-weekend"
cp "$ROOT/assets/ui/app-icon.png" "$STAGE/app-icon.png"
cat > "$STAGE/start-linux-beta.sh" <<'SH'
#!/usr/bin/env sh
# Linux beta 启动脚本：多数桌面发行版未给 chrome-sandbox 设 suid，统一带 --no-sandbox。
# 若已在受信任环境手动配置沙箱，可直接运行 ./not-my-weekend。
DIR="$(cd "$(dirname "$0")" && pwd)"
exec "$DIR/not-my-weekend" --no-sandbox "$@"
SH
chmod 755 "$STAGE/start-linux-beta.sh"
cat > "$STAGE/not-my-weekend.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=不属于我的周末 (Linux Beta)
Comment=不属于我的周末 · Linux x64 测试版
Exec=start-linux-beta.sh
Icon=$STAGE/app-icon.png
Terminal=false
Categories=Game;
DESKTOP
printf '%s\n' \
  'Linux x64 BETA 测试版说明' \
  '- 当前为 beta 测试阶段，仅提供便携 tar.gz，不做系统安装、代码签名或商店分发。' \
  '- 推荐启动：./start-linux-beta.sh（带 --no-sandbox，适配多数未配置 chrome-sandbox suid 的发行版）。' \
  '- 存档与设置保存在本机用户目录，不上传；导出日志/设置/存档默认落「下载」文件夹。' \
  '- 反馈请附发行版名称、内核版本与「设置 → 数据与日志 → 导出运行日志」文件：' \
  '  https://github.com/baoliaojiang/not-my-weekend/issues' \
  > "$STAGE/README-LINUX-BETA.txt"

echo "== 5/5 压 tar.gz（保留可执行位）并输出校验 =="
rm -f "$TAR_OUT"
python - "$STAGE" "$TAR_OUT" <<'PY'
import sys, os, tarfile
stage, out = sys.argv[1], sys.argv[2]
base = os.path.dirname(stage)
name = os.path.basename(stage)
def fix_mode(ti):
    # Windows 上 os.chmod 只保留可读/可写位，tarfile.add 读 stat 会把可执行位丢成 0666。
    # 这里显式写死 Unix 权限，保证解压到 Linux 后入口脚本与主程序可直接运行。
    if ti.isdir():
        ti.mode = 0o755
    elif ti.name.endswith(('/not-my-weekend', '/start-linux-beta.sh', '.sh')):
        ti.mode = 0o755
    else:
        ti.mode = 0o644
    return ti

with tarfile.open(out, 'w:gz', compresslevel=6) as t:
    t.add(stage, arcname=name, filter=fix_mode)
PY
python - "$TAR_OUT" <<'PY'
import sys, hashlib, os
p = sys.argv[1]
h = hashlib.sha256()
with open(p, 'rb') as f:
    for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
print('FILE:', os.path.basename(p))
print('SIZE:', os.path.getsize(p))
print('SHA256:', h.hexdigest())
PY
