#!/usr/bin/env bash
# Build the Chrome Web Store upload zip with only the files the extension needs.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
OUT="geo-lens-v${VERSION}.zip"
rm -f "$OUT"
zip -qr "$OUT" manifest.json background.js content.js icons modules popup utils
echo "$OUT"
