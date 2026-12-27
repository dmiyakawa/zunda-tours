#!/usr/bin/env bash
# three.js を npm レジストリから取得し、web/vendor/three/ に必要なファイルだけ展開する。
set -euo pipefail
VERSION="${THREE_VERSION:-0.188.0}"
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST="$HERE/../web/vendor/three"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "https://registry.npmjs.org/three/-/three-${VERSION}.tgz" -o "$TMP/three.tgz"
tar -xzf "$TMP/three.tgz" -C "$TMP"
rm -rf "$DEST"
mkdir -p "$DEST/examples/jsm"
cp "$TMP/package/build/three.module.js" "$TMP/package/build/three.core.js" "$DEST/"
cp -r "$TMP/package/examples/jsm/postprocessing" "$TMP/package/examples/jsm/shaders" "$DEST/examples/jsm/"
# glTF（Blender で作ったモデル）の読み込み用
mkdir -p "$DEST/examples/jsm/loaders"
cp "$TMP/package/examples/jsm/loaders/GLTFLoader.js" "$DEST/examples/jsm/loaders/"
cp -r "$TMP/package/examples/jsm/utils" "$DEST/examples/jsm/"
cp -r "$TMP/package/examples/jsm/csm" "$DEST/examples/jsm/"
mkdir -p "$DEST/examples/jsm/libs"
cp "$TMP/package/examples/jsm/libs/meshopt_decoder.module.js" "$DEST/examples/jsm/libs/"
cp "$TMP/package/LICENSE" "$DEST/"
echo "$VERSION" > "$DEST/VERSION"
echo "three.js $VERSION -> $DEST"
