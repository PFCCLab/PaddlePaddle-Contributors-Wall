#!/bin/sh
# Render the link previews (assets/og-zh.jpg, assets/og-en.jpg, 1200×630)
# from dev/og.html with headless Chrome, against a running local preview of
# dist/ (scripts/dev-sync.sh, then a static server on the mirror).
#   sh scripts/og-image.sh http://localhost:8821
set -e
cd "$(dirname "$0")/.."
BASE=${1:-http://localhost:8821}
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
MIRROR=${MIRROR:-/private/tmp/paddle-cards-site}
cp dev/og.html "$MIRROR/_og.html"
for lang in zh en; do
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1200,630 --virtual-time-budget=15000 \
    --screenshot="/tmp/og-$lang.png" "$BASE/_og.html?lang=$lang" >/dev/null 2>&1
  sips -s format jpeg -s formatOptions 88 "/tmp/og-$lang.png" --out "assets/og-$lang.jpg" >/dev/null
done
rm -f "$MIRROR/_og.html"
ls -l assets/og-*.jpg
