#!/bin/sh
# Gate check for the Amazon Connect migration. Read-only: list calls only,
# nothing is created and nothing is billed.
#
# Uses whatever account AWS_PROFILE (or env credentials) points to, in
# AWS_REGION (default us-east-1). Refuses to run against the Klik account,
# whose organization SCP denies Connect and Lex.
#
# Exit codes: 0 all allowed, 1 no credentials, 2 a check failed, 3 wrong account.
set -u

REGION=${AWS_REGION:-us-east-1}
BLOCKED_ACCOUNT=586499578097
export AWS_PAGER=""
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

echo "== aws sts get-caller-identity =="
if ! aws sts get-caller-identity --output json >"$OUT/id" 2>&1; then
  cat "$OUT/id" >&2
  echo "No usable AWS credentials. Set AWS_PROFILE to the target account." >&2
  exit 1
fi
ACCOUNT=$(aws sts get-caller-identity --query Account --output text | tr -d '\r')
ARN=$(aws sts get-caller-identity --query Arn --output text | tr -d '\r')
echo "Account: $ACCOUNT"
echo "Caller:  $ARN"
echo "Region:  $REGION"
if [ "$ACCOUNT" = "$BLOCKED_ACCOUNT" ]; then
  echo "STOP: this is the Klik account. Its SCP denies Connect and Lex." >&2
  exit 3
fi

failed=0

# check <label> <service> <operation> [args...]
check() {
  _label=$1
  shift
  if MSYS_NO_PATHCONV=1 aws "$@" --region "$REGION" --output json >"$OUT/r" 2>&1; then
    printf '%-24s allowed\n' "$_label"
    return 0
  fi
  failed=1
  _action=$(sed -n 's/.*not authorized to perform: \([A-Za-z0-9-]*:[A-Za-z0-9*]*\).*/\1/p' "$OUT/r" | head -n 1)
  if grep -qi 'service control policy' "$OUT/r"; then
    printf '%-24s DENIED by SCP (%s)\n' "$_label" "${_action:-action not named}"
  elif grep -Eqi 'AccessDenied|not authorized' "$OUT/r"; then
    printf '%-24s DENIED by IAM (%s)\n' "$_label" "${_action:-action not named}"
  else
    printf '%-24s ERROR (not a permission denial)\n' "$_label"
  fi
  echo "  Exact error:"
  sed 's/^/    /' "$OUT/r"
}

echo
check "Connect" connect list-instances
check "Lex V2" lexv2-models list-bots
check "Bedrock" bedrock list-foundation-models --by-provider Amazon
check "Location" location list-keys
check "EventBridge Scheduler" scheduler list-schedule-groups
check "Step Functions" stepfunctions list-state-machines

echo
if [ "$failed" -ne 0 ]; then
  echo "Preflight failed. Record the exact errors in docs/CONNECT.md and stop." >&2
  exit 2
fi
echo "All checks allowed."
