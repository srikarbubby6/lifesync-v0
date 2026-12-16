#!/usr/bin/env bash
# Run LifeSync on your phones with test login + real Claude (local testing only).
# Starts the Python AI service so phones on your Wi-Fi can reach it, points the app at it,
# then starts Expo and shows the QR code. Press Control+C once to stop everything.
set -euo pipefail
cd "$(dirname "$0")/.."

IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)
if [ -z "$IP" ]; then echo "Couldn't find your Mac's Wi-Fi address. Is Wi-Fi on?"; exit 1; fi
if ! grep -q '^LIFESYNC_ALLOW_MOCK_AUTH=true' server/.env 2>/dev/null; then
  echo "server/.env needs the line LIFESYNC_ALLOW_MOCK_AUTH=true for test login."; exit 1
fi

# App settings for this run (.env.local is git-ignored and overrides .env).
cat > .env.local <<ENV
EXPO_PUBLIC_LIFESYNC_MODE=live
EXPO_PUBLIC_LIFESYNC_TEST_LOGIN=true
EXPO_PUBLIC_AI_BASE_URL=http://$IP:8000
ENV

mkdir -p local-logs
# Stop any earlier run (AI service and Expo) so the phone never reaches a stale address.
lsof -ti tcp:8000 | xargs kill 2>/dev/null || true
lsof -ti tcp:8081 | xargs kill 2>/dev/null || true
sleep 1
( cd server && source .venv/bin/activate && set -a && source .env && set +a \
  && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 ) > local-logs/server.log 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT

for _ in $(seq 1 20); do curl -fs "http://$IP:8000/healthz" >/dev/null && break; sleep 0.5; done
if ! curl -fs "http://$IP:8000/healthz" >/dev/null; then
  echo "The AI service didn't start. See local-logs/server.log"; exit 1
fi

echo ""
echo "AI service: http://$IP:8000 (ok)"
echo "Phone and Mac must be on the same Wi-Fi. Sign in with any email, code 123456."
echo ""
# Make Expo advertise the same Wi-Fi address as the AI service (Macs with two networks can pick the wrong one).
export REACT_NATIVE_PACKAGER_HOSTNAME="$IP"
echo "Your Mac is at $IP. On your phone, open Settings > Wi-Fi and join the same network as this Mac."
npx expo start --clear
