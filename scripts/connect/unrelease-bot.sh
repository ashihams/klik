#!/bin/sh
# Undoes scripts/connect/release-bot.sh so `terraform destroy` can delete the bot:
# disassociates the alias from Connect, deletes the alias and every numbered
# bot version. The DRAFT version and the bot itself stay for Terraform.
# Run before destroying infra/environments/connect (make connect-destroy does).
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
INSTANCE_ID=$(tf_out connect_instance_id)
PARTITION=$(tf_out partition)

aws_call() {
  if ! out=$(MSYS_NO_PATHCONV=1 aws "$@" --region "$REGION" 2>&1); then
    echo "FAILED: aws $1 $2" >&2
    echo "$out" >&2
    exit 2
  fi
  printf '%s' "$out" | tr -d '\r'
}

ALIAS_ID=$(aws_call lexv2-models list-bot-aliases --bot-id "$BOT_ID" \
  --query "botAliasSummaries[?botAliasName=='$ALIAS_NAME'].botAliasId | [0]" --output text)

if [ "$ALIAS_ID" != "None" ] && [ -n "$ALIAS_ID" ]; then
  ACCOUNT=$(aws_call sts get-caller-identity --query Account --output text)
  ALIAS_ARN="arn:$PARTITION:lex:$REGION:$ACCOUNT:bot-alias/$BOT_ID/$ALIAS_ID"
  associated=$(aws_call connect list-bots --instance-id "$INSTANCE_ID" --lex-version V2 \
    --query "LexBots[?LexV2Bot.AliasArn=='$ALIAS_ARN'] | length(@)" --output text)
  if [ "$associated" != "0" ]; then
    echo "Disassociating $ALIAS_NAME from instance $INSTANCE_ID ..."
    aws_call connect disassociate-bot --instance-id "$INSTANCE_ID" --lex-v2-bot "AliasArn=$ALIAS_ARN" >/dev/null
  fi
  echo "Deleting alias $ALIAS_NAME ($ALIAS_ID) ..."
  aws_call lexv2-models delete-bot-alias --bot-id "$BOT_ID" --bot-alias-id "$ALIAS_ID" \
    --skip-resource-in-use-check >/dev/null
fi

VERSIONS=$(aws_call lexv2-models list-bot-versions --bot-id "$BOT_ID" \
  --query "botVersionSummaries[?botVersion!='DRAFT'].botVersion" --output text)
for version in $VERSIONS; do
  echo "Deleting bot version $version ..."
  aws_call lexv2-models delete-bot-version --bot-id "$BOT_ID" --bot-version "$version" \
    --skip-resource-in-use-check >/dev/null
done

echo "Done. Set lex_bot_alias_id = \"\" in terraform.tfvars before the next apply."
