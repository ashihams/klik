#!/bin/sh
# Stops voice tasks, then marks /klikn/config/kill_switch true.
# Terraform ignores later changes to that parameter value.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
REGION=${APP_REGION:-ap-northeast-1}

terraform -chdir="$ROOT/infra/environments/demo" apply \
  -input=false \
  -auto-approve \
  -var=voice_desired_count=0 \
  || echo "terraform apply failed; still setting the kill switch" >&2

aws ssm put-parameter \
  --region "$REGION" \
  --name /klikn/config/kill_switch \
  --type String \
  --value true \
  --overwrite >/dev/null

echo "Kill switch is true. Voice desired count requested as 0."
