#!/bin/sh
# Flips the Klikn kill switch. While it is "true", agent-turn says goodbye and
# hangs up on every call (it re-reads the value at most every 30 seconds).
# Terraform creates /klikn/connect/kill_switch and ignores later value changes.
#   scripts/kill-switch.sh        -> on
#   scripts/kill-switch.sh off    -> off
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
TF_DIR="$ROOT/infra/environments/connect"
REGION=${AWS_REGION:-$(cd "$TF_DIR" && terraform output -raw region | tr -d '\r')}
VALUE=true
[ "${1:-on}" = "off" ] && VALUE=false

if ! out=$(aws ssm put-parameter \
  --region "$REGION" \
  --name /klikn/connect/kill_switch \
  --type String \
  --value "$VALUE" \
  --overwrite 2>&1); then
  echo "FAILED: aws ssm put-parameter /klikn/connect/kill_switch" >&2
  echo "$out" >&2
  exit 2
fi

echo "Kill switch is $VALUE. Calls pick it up within 30 seconds."
