#!/usr/bin/env bash
# ============================================================
# 刻度 · APK 构建脚本
# 不依赖 Gradle：直接调用 aapt2 / javac / d8 / zipalign / apksigner
#
# 前置：JDK 17+ 与 Android SDK
#   sdkmanager "platforms;android-34" "build-tools;34.0.0"
# 用法：
#   ./build.sh                    # 输出 ../dist/kedu-1.0.2.apk
#   ANDROID_SDK_ROOT=/path ./build.sh
# ============================================================
set -euo pipefail

SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Library/Android/sdk}}"
# 注意：build-tools 34.0.0 自带的 d8 在处理本工程的匿名内部类时会内部 NPE
# （R8 8.2.2 缺陷），因此默认使用 35.0.0
BT_VER="${BT_VER:-35.0.0}"
PLATFORM="${PLATFORM:-android-34}"
BT="$SDK/build-tools/$BT_VER"
ANDROID_JAR="$SDK/platforms/$PLATFORM/android.jar"

HERE="$(cd "$(dirname "$0")" && pwd)"   # android/
WEB="$(cd "$HERE/.." && pwd)"           # 仓库根目录（Web 资源所在）
OUT="$HERE/build"
DIST="$WEB/dist"
NAME="${NAME:-kedu-1.0.2.apk}"

# Release signing material is injected at runtime from GitHub Actions Secrets.
: "${KEDU_KEYSTORE_BASE64:?Missing KEDU_KEYSTORE_BASE64 secret}"
: "${KEDU_KEYSTORE_PASSWORD:?Missing KEDU_KEYSTORE_PASSWORD secret}"
: "${KEDU_KEY_ALIAS:?Missing KEDU_KEY_ALIAS secret}"
SIGNING_TMP="$(mktemp -d)"
chmod 700 "$SIGNING_TMP"
trap 'rm -rf "$SIGNING_TMP"' EXIT
SIGNING_KEYSTORE_FILE="$SIGNING_TMP/release.jks"
python3 - "$SIGNING_KEYSTORE_FILE" <<'PY'
import base64
import os
import pathlib
import sys

payload = base64.b64decode(os.environ["KEDU_KEYSTORE_BASE64"], validate=True)
if not payload:
    raise SystemExit("签名密钥内容为空")
pathlib.Path(sys.argv[1]).write_bytes(payload)
PY
chmod 600 "$SIGNING_KEYSTORE_FILE"
test -s "$SIGNING_KEYSTORE_FILE" || { echo "签名密钥解码失败" >&2; exit 1; }


if [ ! -x "$BT/aapt2" ]; then
  echo "找不到 aapt2：$BT/aapt2" >&2
  echo "先安装：sdkmanager \"platforms;$PLATFORM\" \"build-tools;$BT_VER\"" >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT/assets/www" "$OUT/classes" "$OUT/dex" "$OUT/gen" "$DIST"
# Prevent stale or broken APKs from being bundled beside the newly built release.
rm -f "$DIST"/kedu-*.apk "$DIST"/kedu-*.apk.idsig "$DIST/SHA256SUMS.txt"

echo "[1/7] 复制 Web 资源到 assets/www"
REQUIRED_WEB_ASSETS=(index.html styles.css app.js lunar.js lunar-data.js workday-data.js data-transfer.js security-utils.js storage-utils.js state-utils.js)
for f in "${REQUIRED_WEB_ASSETS[@]}"; do
  if [ ! -s "$WEB/$f" ]; then
    echo "缺少 APK 必需资源：$WEB/$f" >&2
    exit 1
  fi
  cp "$WEB/$f" "$OUT/assets/www/"
done

echo "[2/7] 编译资源"
"$BT/aapt2" compile --dir "$HERE/res" -o "$OUT/res.zip"

echo "[3/7] 链接 APK 与生成 R.java"
"$BT/aapt2" link \
  -o "$OUT/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$HERE/AndroidManifest.xml" \
  -A "$OUT/assets" \
  --java "$OUT/gen" \
  --auto-add-overlay \
  "$OUT/res.zip"

echo "[4/7] 编译 Java"
find "$HERE/src" "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
javac -encoding UTF-8 --release 8 -Xlint:-options \
  -classpath "$ANDROID_JAR" -d "$OUT/classes" @"$OUT/sources.txt"

echo "[5/7] D8 转 dex"
# shellcheck disable=SC2046
"$BT/d8" --release --min-api 24 --lib "$ANDROID_JAR" \
  --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')

echo "[6/7] 合并 classes.dex 并对齐"
python3 - "$OUT/base.apk" "$OUT/dex/classes.dex" "$OUT/unsigned.apk" <<'PY'
import sys
import zipfile

src, dex, dst = sys.argv[1], sys.argv[2], sys.argv[3]
with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
    for item in zin.infolist():
        zout.writestr(item, zin.read(item.filename))
    zout.write(dex, "classes.dex", compress_type=zipfile.ZIP_DEFLATED)
print("  merged classes.dex")
PY
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

echo "[7/7] 签名"
"$BT/apksigner" sign \
  --ks "$SIGNING_KEYSTORE_FILE" \
  --ks-type JKS \
  --ks-pass "pass:$KEDU_KEYSTORE_PASSWORD" \
  --key-pass "pass:$KEDU_KEYSTORE_PASSWORD" \
  --ks-key-alias "$KEDU_KEY_ALIAS" \
  --min-sdk-version 24 \
  --out "$DIST/$NAME" "$OUT/aligned.apk"

"$BT/apksigner" verify --print-certs "$DIST/$NAME"
echo
python3 - "$DIST/$NAME" <<'PY'
import sys, zipfile
required = [
    "index.html", "styles.css", "app.js", "lunar.js", "lunar-data.js",
    "workday-data.js", "data-transfer.js", "security-utils.js",
    "storage-utils.js", "state-utils.js",
]
with zipfile.ZipFile(sys.argv[1]) as apk:
    names = set(apk.namelist())
missing = [f"assets/www/{name}" for name in required if f"assets/www/{name}" not in names]
if missing:
    raise SystemExit("APK 缺少必需资源：" + ", ".join(missing))
print("APK 内置资源完整性检查通过：" + str(len(required)) + " 个文件")
PY

echo "完成：$DIST/$NAME ($(du -h "$DIST/$NAME" | cut -f1))"
