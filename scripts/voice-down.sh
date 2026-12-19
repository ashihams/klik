#!/bin/sh
# Scales the voice service to zero tasks. Does not set the kill switch.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)

terraform -chdir="$ROOT/infra/environments/demo" apply \
  -input=false \
  -auto-approve \
  -var=voice_desired_count=0

echo "Voice desired count is 0."
