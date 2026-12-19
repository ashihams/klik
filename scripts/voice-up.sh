#!/bin/sh
# Scales the voice service to one task once Stage 2 has created it.
# Clears the kill switch first so the next boot is allowed to run.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
REGION=${APP_REGION:-ap-northeast-1}

aws ssm put-parameter \
  --region "$REGION" \
  --name /klikn/config/kill_switch \
  --type String \
  --value false \
  --overwrite >/dev/null

terraform -chdir="$ROOT/infra/environments/demo" apply \
  -input=false \
  -auto-approve \
  -var=voice_desired_count=1

echo "Voice desired count is 1. Kill switch is false."
