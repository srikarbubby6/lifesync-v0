#!/usr/bin/env bash
# Build the shareable web demo: the real app (demo AI, data kept in the browser) inside a
# phone frame with guided journeys. Output: dist-demo/. GitHub Actions publishes it on every push
# (.github/workflows/demo.yml).
#   npm run demo:build              -> for https://<user>.github.io/lifesync-v0/ (GitHub Pages)
#   npm run demo:build -- /other    -> for a different path
set -euo pipefail
cd "$(dirname "$0")/.."
BASE="${1:-/lifesync-v0}"
rm -rf dist-demo
# Demo settings win over .env / .env.local: built-in demo AI, no server, no test login.
LIFESYNC_WEB_BASE="$BASE/app" \
EXPO_PUBLIC_LIFESYNC_MODE=mock \
EXPO_PUBLIC_LIFESYNC_TEST_LOGIN=false \
EXPO_PUBLIC_AI_BASE_URL= \
  npx expo export --platform web --output-dir dist-demo/app --clear
sed "s#__APP__#$BASE/app#g" demo/index.html > dist-demo/index.html
echo "Demo built in dist-demo/ for the path $BASE/"
