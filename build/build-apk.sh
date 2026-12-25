#!/usr/bin/env bash
# 构建《不属于我的周末》Android APK：aapt2 → javac → d8 → zipalign → apksigner
set -euo pipefail

# 本机路径（旧机 D:/ 与 12821 已不存在）：全部按当前 E 盘 + Administrator 实况。
# 关键：用 pwd -W 拿 Windows 盘符格式（E:/...），不能用 Git Bash 的 /e/...，
# 否则 Windows 版 javac/aapt2/d8 会把 /e/ 当成 \e\ 找不到文件。
ROOT="$(cd "$(dirname "$0")/.." && pwd -W 2>/dev/null || pwd)"
SDK="E:/Apps/AndroidSdk"
BT="$SDK/build-tools/37.0.0"
AJ="$SDK/platforms/android-37.0/android.jar"
APP="$ROOT/build/android"
OUT="$ROOT/build/out"
PROJ="$ROOT/build/apk-work"

PYEXE="python"
PKG="com.zhouri.bufanxiao.test"   # 内测独立包名，和正式版并存不冲突
NAME="不属于我的周末（内测）"
# 版本号不再手写：直接从 scripts/config/game.js 里读，免得和游戏内版本对不上
# versionCode 必须严格递增：装过旧包的玩家要能覆盖安装。
# 每次发版手动改这里太容易忘，改成按日期算（2026-11-01 → 26110101 形式）。
VER_CODE="$((10#$(date +%y%j%H%M)))"   # 年2位+年内日3位+时分4位（9位 < 21亿），同日多次构建也严格递增
VER_NAME="$(grep -oE "version: *'[0-9]+\.[0-9]+\.[0-9]+(\.[0-9]+)?'" "$ROOT/scripts/config/game.js" | head -1 | grep -oE "[0-9]+\.[0-9]+\.[0-9]+(\.[0-9]+)?")"
[ -n "$VER_NAME" ] || VER_NAME="0.0.0"

# 内测版：独立包名 + 版本后缀，和标准版并存
VARIANT="test"
OUT_NAME="NotMyWeekend-${VER_NAME}-test.apk"

# 中间目录直接永久删除，不堆 _trash
rm -rf "$PROJ"
mkdir -p "$PROJ/gen" "$PROJ/classes" "$PROJ/dex" "$OUT"

echo "[1/7] 打包加密网页资源 → assets/www.pkg（标准版）"

# 资源不再以明文进安装包：先打成 zip，再流加密成 www.pkg。
# 解包发生在客户端首次启动的「正在编译着色器」那一屏（见 assets/boot/index.html）。
NODE="$(ls -d C:/Users/Administrator/.workbuddy/binaries/node/versions/*/node.exe 2>/dev/null | tail -1)"
[ -n "$NODE" ] || NODE="node"
SRC="$ROOT/build/www"

"$NODE" "$ROOT/tools/pack-www.mjs" "${SRC#$ROOT/}" "build/pkg/www.pkg" | tail -2

# 老的 assets/www 明文资源必须删掉，否则加密等于没做，也不往 _trash 堆积。
if [ -d "$APP/assets/www" ]; then
  rm -rf "$APP/assets/www"
fi
mkdir -p "$APP/assets"
cp "$ROOT/build/pkg/www.pkg" "$APP/assets/www.pkg"
ls -lh "$APP/assets/www.pkg" "$APP/assets/boot/index.html"

# manifest 里写死的 versionName / versionCode 必须改成当前版本。
# 原因：aapt2 link 的 --version-name / --version-code 只有在 manifest
# 没有显式声明时才生效；manifest 里写死了 → 打包出来还是旧版本号，
# 客户端上报的外壳版本就永远比远端旧，于是每次启动都误报"要更新客户端"。
MANIFEST="$APP/AndroidManifest.xml"
if [ -f "$MANIFEST" ]; then
  sed -i.bak -E 's/android:versionCode="[0-9]+"/android:versionCode="'"$VER_CODE"'"/' "$MANIFEST"
  sed -i.bak -E 's/android:versionName="[^"]+"/android:versionName="'"$VER_NAME"'"/' "$MANIFEST"
  rm -f "$MANIFEST.bak"
  echo "    manifest: versionCode=$VER_CODE versionName=$VER_NAME"
fi

echo "[2/7] aapt2 编译资源"
"$BT/aapt2.exe" compile --dir "$APP/res" -o "$PROJ/res.zip"

echo "[3/7] aapt2 链接（生成 R.java 与基础 APK）"
"$BT/aapt2.exe" link \
  -o "$PROJ/app-unsigned.apk" \
  -I "$AJ" \
  --manifest "$APP/AndroidManifest.xml" \
  -A "$APP/assets" \
  --java "$PROJ/gen" \
  --min-sdk-version 21 --target-sdk-version 34 \
  --version-code $VER_CODE --version-name "$VER_NAME" \
  --auto-add-overlay \
  "$PROJ/res.zip"

echo "[4/7] javac 编译"
# Git Bash 的 find 输出 /e/... 路径，Windows 版 javac 不认（会变成 \e\... 找不到文件）。
# 统一转成 E:/... 盘符格式再写进 sources.txt。
winpath() { echo "$1" | sed -E 's#^/([a-zA-Z])/#\U\1\E:/#'; }
find "$(winpath "$PROJ/gen")" -name "*.java" > "$PROJ/sources.txt"
find "$(winpath "$APP/java")" -name "*.java" >> "$PROJ/sources.txt"
cat "$PROJ/sources.txt" | head -3
# 注意：javac 的错误绝不能吞。上一次就是用 `| grep` 吞掉了 lambda 编译失败，
# 结果 MainActivity 没进 dex，APK 一点就闪退。
if ! "$JAVA_HOME/bin/javac" -encoding UTF-8 -source 8 -target 8 \
      -bootclasspath "$AJ" -classpath "$AJ" \
      -Xlint:-options \
      -d "$PROJ/classes" @"$PROJ/sources.txt" > "$PROJ/javac.log" 2>&1; then
  echo "!! javac 编译失败："
  cat "$PROJ/javac.log"
  exit 1
fi
grep -v "bootstrap class path" "$PROJ/javac.log" | grep -v "^注:" || true
if [ ! -f "$PROJ/classes/com/zhouri/bufanxiao/test/MainActivity.class" ]; then
  echo "!! 编译产物缺少 MainActivity.class，中止打包"
  exit 1
fi

echo "[5/7] d8 转 dex"
find "$PROJ/classes" -name "*.class" > "$PROJ/classes.txt"
"$BT/d8.bat" --lib "$AJ" --min-api 21 --release \
  --output "$PROJ/dex" @"$PROJ/classes.txt"
if ! grep -qa "com/zhouri/bufanxiao/test/MainActivity" "$PROJ/dex/classes.dex"; then
  echo "!! classes.dex 里没有 MainActivity，中止打包（这会导致启动闪退）"
  exit 1
fi

echo "[6/7] 组装 + zipalign"
cp "$PROJ/app-unsigned.apk" "$PROJ/app-dex.apk"
"$PYEXE" - "$PROJ/app-dex.apk" "$PROJ/dex/classes.dex" <<'PY'
import sys, zipfile, shutil
apk, dex = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
print('  classes.dex 已写入')
PY
"$BT/zipalign.exe" -f -p 4 "$PROJ/app-dex.apk" "$PROJ/app-aligned.apk"

echo "[7/7] 签名"
KS="$ROOT/build/keystore.jks"
PASS_FILE="$ROOT/build/.keystore.pass"
# 签名密钥与密码均属本机私有文件，绝不硬编码、绝不入仓库
if [ -n "${ZB_KEYSTORE_PASS:-}" ]; then
  KS_PASS="$ZB_KEYSTORE_PASS"
elif [ -f "$PASS_FILE" ]; then
  KS_PASS="$(tr -d '\r\n' < "$PASS_FILE")"
else
  echo "缺少签名密码：请设置 ZB_KEYSTORE_PASS 或写入 $PASS_FILE（已 gitignore）" >&2
  exit 1
fi
[ -f "$KS" ] || { echo "缺少签名密钥：$KS" >&2; exit 1; }
"$BT/apksigner.bat" sign --ks "$KS" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --ks-key-alias zhouri --v1-signing-enabled true --v2-signing-enabled true \
  --out "$OUT/$OUT_NAME" "$PROJ/app-aligned.apk"

"$BT/apksigner.bat" verify --print-certs "$OUT/$OUT_NAME" | head -4
ls -lh "$OUT/$OUT_NAME"
