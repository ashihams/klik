#!/bin/sh
# Stage 2 local echo. Point ngrok at port 8080, then set:
#   PUBLIC_API_URL=https://<ngrok>
#   PUBLIC_VOICE_WSS_URL=wss://<ngrok>/media
# Twilio incoming webhook: $PUBLIC_API_URL/twilio/voice
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$ROOT"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

export ECHO_MODE=1
export PORT=${PORT:-8080}

if [ -z "${PUBLIC_API_URL:-}" ] || [ -z "${PUBLIC_VOICE_WSS_URL:-}" ]; then
  echo "Set PUBLIC_API_URL and PUBLIC_VOICE_WSS_URL to the ngrok HTTPS and WSS URLs."
  exit 1
fi

npm run build
node services/voice-server/dist/index.js
