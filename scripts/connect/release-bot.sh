#!/bin/sh
# Releases the Klikn Lex V2 bot and links it to the Connect instance.
# Terraform AWS provider 6.75 cannot do these steps:
#   - build a bot locale (no resource)
#   - create a bot version from built locales (aws_lexv2models_bot_version
#     exists, but needs built locales, which Terraform cannot build)
#   - create a bot alias with a Lambda code hook (no resource)
#   - associate a Lex V2 bot with Connect (aws_connect_bot_association is V1 only)
#
# Run after the first `terraform apply` of infra/environments/connect.
# Prints the alias id to put into terraform.tfvars as lex_bot_alias_id.
# Stops on any error and prints the exact message. Never works around a denial.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
TF_DIR="$ROOT/infra/environments/connect"
ALIAS_NAME=${LEX_ALIAS_NAME:-live}
export AWS_PAGER=""

tf_out() {
  (cd "$TF_DIR" && terraform output -raw "$1") | tr -d '\r'
}

REGION=$(tf_out region)
BOT_ID=$(tf_out lex_bot_id)
LAMBDA_ARN=$(tf_out fulfillment_lambda_arn)
INSTANCE_ID=$(tf_out connect_instance_id)
LOCALES=$(tf_out lex_locale_ids)

# lex <command...>: runs an AWS CLI call, prints the exact error and stops on failure.
lex() {
  if ! out=$(MSYS_NO_PATHCONV=1 aws "$@" --region "$REGION" 2>&1); then
    echo "FAILED: aws $1 $2" >&2
    echo "$out" >&2
    if echo "$out" | grep -qi 'service control policy'; then
      echo "Denied by a service control policy. Record this in docs/CONNECT.md and stop." >&2
    fi
    exit 2
  fi
  printf '%s' "$out" | tr -d '\r'
}

wait_for() {
  # wait_for <label> <expected> <command...>
  label=$1
  expected=$2
  shift 2
  tries=0
  while [ "$tries" -lt 60 ]; do
    state=$(lex "$@")
    case "$state" in
      "$expected") echo "$label: $state"; return 0 ;;
      Failed | NotBuilt) echo "$label: $state" >&2; return 1 ;;
    esac
    tries=$((tries + 1))
    sleep 10
  done
  echo "$label: still '$state' after 10 minutes" >&2
  return 1
}

echo "Bot $BOT_ID in $REGION, locales: $LOCALES"

spec=""
for locale in $LOCALES; do
  echo "Building $locale ..."
  lex lexv2-models build-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id "$locale" >/dev/null
  if ! wait_for "$locale" Built lexv2-models describe-bot-locale --bot-id "$BOT_ID" \
    --bot-version DRAFT --locale-id "$locale" --query botLocaleStatus --output text; then
    lex lexv2-models describe-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT \
      --locale-id "$locale" --query '{status:botLocaleStatus,failureReasons:failureReasons}' --output json >&2
    exit 2
  fi
  spec="${spec:+$spec,}$locale={sourceBotVersion=DRAFT}"
done

echo "Creating a bot version ..."
VERSION=$(lex lexv2-models create-bot-version --bot-id "$BOT_ID" \
  --bot-version-locale-specification "$spec" --query botVersion --output text)
wait_for "version $VERSION" Available lexv2-models describe-bot-version --bot-id "$BOT_ID" \
  --bot-version "$VERSION" --query botStatus --output text

settings="{"
first=1
for locale in $LOCALES; do
  [ "$first" -eq 1 ] || settings="$settings,"
  first=0
  settings="$settings\"$locale\":{\"enabled\":true,\"codeHookSpecification\":{\"lambdaCodeHook\":{\"lambdaARN\":\"$LAMBDA_ARN\",\"codeHookInterfaceVersion\":\"1.0\"}}}"
done
settings="$settings}"

ALIAS_ID=$(lex lexv2-models list-bot-aliases --bot-id "$BOT_ID" \
  --query "botAliasSummaries[?botAliasName=='$ALIAS_NAME'].botAliasId | [0]" --output text)
if [ "$ALIAS_ID" = "None" ] || [ -z "$ALIAS_ID" ]; then
  echo "Creating alias $ALIAS_NAME -> version $VERSION ..."
  ALIAS_ID=$(lex lexv2-models create-bot-alias --bot-id "$BOT_ID" --bot-alias-name "$ALIAS_NAME" \
    --bot-version "$VERSION" --bot-alias-locale-settings "$settings" --query botAliasId --output text)
else
  echo "Pointing alias $ALIAS_NAME ($ALIAS_ID) at version $VERSION ..."
  lex lexv2-models update-bot-alias --bot-id "$BOT_ID" --bot-alias-id "$ALIAS_ID" \
    --bot-alias-name "$ALIAS_NAME" --bot-version "$VERSION" --bot-alias-locale-settings "$settings" >/dev/null
fi
wait_for "alias $ALIAS_NAME" Available lexv2-models describe-bot-alias --bot-id "$BOT_ID" \
  --bot-alias-id "$ALIAS_ID" --query botAliasStatus --output text

ACCOUNT=$(lex sts get-caller-identity --query Account --output text)
PARTITION=$(tf_out partition)
ALIAS_ARN="arn:$PARTITION:lex:$REGION:$ACCOUNT:bot-alias/$BOT_ID/$ALIAS_ID"

associated=$(lex connect list-bots --instance-id "$INSTANCE_ID" --lex-version V2 \
  --query "LexBots[?LexV2Bot.AliasArn=='$ALIAS_ARN'] | length(@)" --output text)
if [ "$associated" = "0" ]; then
  echo "Associating the alias with Connect instance $INSTANCE_ID ..."
  lex connect associate-bot --instance-id "$INSTANCE_ID" --lex-v2-bot "AliasArn=$ALIAS_ARN" >/dev/null
else
  echo "Alias already associated with the instance."
fi

echo
echo "Alias resource policy (Connect must be allowed lex:StartConversation and lex:RecognizeText):"
lex lexv2-models describe-resource-policy --resource-arn "$ALIAS_ARN" --query policy --output text
echo
echo
echo "Done. Add this line to infra/environments/connect/terraform.tfvars, then plan and apply again:"
echo "lex_bot_alias_id = \"$ALIAS_ID\""
