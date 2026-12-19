#!/bin/sh
# Writes SecureString values. This changes data in parameters Terraform already created.
# It does not create infrastructure. Values are not printed.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
if [ -f "$ROOT/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT/.env"
  set +a
fi

REGION=${APP_REGION:-ap-northeast-1}

put() {
  name=$1
  value=$2
  required=$3
  if [ -z "$value" ]; then
    if [ "$required" = "yes" ]; then
      echo "missing value for $name" >&2
      exit 1
    fi
    echo "skip $name" >&2
    return 0
  fi
  aws ssm put-parameter \
    --region "$REGION" \
    --name "$name" \
    --type SecureString \
    --value "$value" \
    --overwrite >/dev/null
  echo "set $name"
}

put /klikn/twilio/account_sid "${TWILIO_ACCOUNT_SID-}" yes
put /klikn/twilio/auth_token "${TWILIO_AUTH_TOKEN-}" yes
put /klikn/google/client_id "${GOOGLE_CLIENT_ID-}" no
put /klikn/google/client_secret "${GOOGLE_CLIENT_SECRET-}" no
put /klikn/oauth/state_hmac "${OAUTH_STATE_HMAC-}" no
put /klikn/maps/google_key "${MAPS_GOOGLE_KEY-}" no
