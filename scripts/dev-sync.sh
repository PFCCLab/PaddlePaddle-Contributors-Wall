#!/bin/sh
# Build dist/ and mirror it to /tmp for the local preview server (macOS keeps
# the preview server out of ~/Desktop). The review page dev/lab.html is added
# to the mirror only, never to dist/.
set -e
cd "$(dirname "$0")/.."
# a syntax error in a script must stop here, not reach the site
for f in assets/*.js scripts/*.mjs; do node --check "$f"; done
node scripts/build.mjs "$@"
rsync -a --delete dist/ /private/tmp/paddle-cards-site/
cp dev/lab.html /private/tmp/paddle-cards-site/_lab.html
echo "built and synced"
