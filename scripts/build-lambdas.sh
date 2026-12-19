#!/bin/sh
# Bundles the Stage 2 Twilio Lambdas into dist/lambdas/*.zip for Terraform.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
node "$ROOT/scripts/build-lambdas.mjs"
