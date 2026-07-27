#!/usr/bin/env bash
set -euo pipefail

TARGET_URL="${1:-https://story.yacn.ir}"
RESOLVE_IP="${2:-}"
DOMAIN="${TARGET_URL#http://}"
DOMAIN="${DOMAIN#https://}"
DOMAIN="${DOMAIN%%/*}"
COOKIE_FILE="/tmp/verify_cookie_$(date +%s).txt"
CURL_RESOLVE=()

if [ -n "$RESOLVE_IP" ]; then
  CURL_RESOLVE=(--resolve "${DOMAIN}:443:${RESOLVE_IP}")
fi

echo "=== Verifying Deployment: ${TARGET_URL} ==="

# Health check with retry loop
MAX_RETRIES=15
RETRY_DELAY=4
SUCCESS=0

for i in $(seq 1 $MAX_RETRIES); do
  echo "Attempt $i/$MAX_RETRIES: Checking GET /api/health..."
  HEALTH_RES=$(curl -sk "${CURL_RESOLVE[@]}" "${TARGET_URL}/api/health" -w "\n%{http_code}" || true)
  HEALTH_BODY=$(printf '%s\n' "$HEALTH_RES" | sed '$d')
  HTTP_CODE=$(printf '%s\n' "$HEALTH_RES" | tail -n 1)
  if [ "$HTTP_CODE" = "200" ] && printf '%s' "$HEALTH_BODY" | python3 -c '
import json
import sys

assert json.load(sys.stdin).get("status") == "آماده"
'; then
    echo "✅ Health check passed (application JSON received)"
    SUCCESS=1
    break
  fi
  echo "Waiting ${RETRY_DELAY}s (HTTP $HTTP_CODE; application health JSON not received)..."
  sleep $RETRY_DELAY
done

if [ "$SUCCESS" -ne 1 ]; then
  echo "❌ Health check failed after $MAX_RETRIES attempts."
  exit 1
fi

# PWA metadata and icons must remain public before login or browsers downgrade installation
# to a plain home-screen shortcut.
echo "Testing installable PWA metadata..."
MANIFEST_BODY=$(curl -sk "${CURL_RESOLVE[@]}" "${TARGET_URL}/manifest.webmanifest")
python3 -c '
import json
import sys

manifest = json.load(sys.stdin)
icons = manifest.get("icons", [])
assert manifest.get("display") == "standalone"
assert any(icon.get("src") == "/icons/icon-192.png" for icon in icons)
assert any(icon.get("src") == "/icons/icon-maskable-512.png" for icon in icons)
' <<< "$MANIFEST_BODY"
ICON_CODE=$(curl -sk "${CURL_RESOLVE[@]}" \
  "${TARGET_URL}/icons/icon-192.png" -o /dev/null -w "%{http_code}")
SW_CODE=$(curl -sk "${CURL_RESOLVE[@]}" \
  "${TARGET_URL}/sw.js" -o /dev/null -w "%{http_code}")
if [ "$ICON_CODE" != "200" ] || [ "$SW_CODE" != "200" ]; then
  echo "❌ PWA assets unavailable (icon HTTP $ICON_CODE, service worker HTTP $SW_CODE)"
  exit 1
fi
echo "✅ Manifest, icon, and service worker are public"

# Login test
echo "Testing POST /api/auth/login..."
LOGIN_RES=$(curl -sk "${CURL_RESOLVE[@]}" -c "$COOKIE_FILE" -X POST "${TARGET_URL}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"parent","password":"parentpassword123"}' \
  -w "\n%{http_code}")
LOGIN_BODY=$(echo "$LOGIN_RES" | head -n 1)
LOGIN_CODE=$(echo "$LOGIN_RES" | tail -n 1)

if [ "$LOGIN_CODE" = "200" ]; then
  echo "✅ Login successful: $LOGIN_BODY"
else
  echo "❌ Login failed (HTTP $LOGIN_CODE): $LOGIN_BODY"
  rm -f "$COOKIE_FILE"
  exit 1
fi

# Groups test
echo "Testing GET /api/groups..."
GROUPS_BODY=$(curl -sk "${CURL_RESOLVE[@]}" -b "$COOKIE_FILE" "${TARGET_URL}/api/groups")
echo "Groups response: $GROUPS_BODY"

# Readers test
echo "Testing GET /api/readers..."
READERS_BODY=$(curl -sk "${CURL_RESOLVE[@]}" -b "$COOKIE_FILE" "${TARGET_URL}/api/readers")
echo "Readers response: $READERS_BODY"

# Playback progress touches the newest database table, so this also verifies migrations ran.
echo "Testing GET /api/progress..."
PROGRESS_RES=$(curl -sk "${CURL_RESOLVE[@]}" -b "$COOKIE_FILE" "${TARGET_URL}/api/progress" \
  -w "\n%{http_code}")
PROGRESS_BODY=$(echo "$PROGRESS_RES" | head -n 1)
PROGRESS_CODE=$(echo "$PROGRESS_RES" | tail -n 1)
if [ "$PROGRESS_CODE" = "200" ]; then
  echo "✅ Playback progress API ready: $PROGRESS_BODY"
else
  echo "❌ Playback progress API failed (HTTP $PROGRESS_CODE): $PROGRESS_BODY"
  rm -f "$COOKIE_FILE"
  exit 1
fi

rm -f "$COOKIE_FILE"
echo "🎉 All deployment verification checks passed!"
