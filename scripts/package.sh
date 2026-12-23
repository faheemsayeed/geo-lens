#!/usr/bin/env bash
# Build the Chrome Web Store upload zip with only the files the extension needs.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
OUT="geo-lens-v${VERSION}.zip"
# Without the Gumroad IDs nobody can buy or activate Pro, so never call that a store build.
if grep -Eq "^export const (PRODUCT_ID|CHECKOUT_URL) = '';" pro/config.js; then
  OUT="geo-lens-v${VERSION}-NOT-FOR-STORE.zip"
  echo "pro/config.js has no Gumroad product yet" >&2
fi
rm -f "$OUT"
zip -qr "$OUT" manifest.json background.js content.js icons modules popup pro utils
echo "$OUT"
