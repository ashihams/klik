#!/bin/sh
# Builds the voice image and pushes it to the ECR repository created by Terraform.
set -eu

REPO_URL=${1:?repository url}
IMAGE_TAG=${2:?image tag}
REGION=${3:?region}
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
if command -v cygpath >/dev/null 2>&1; then
  ROOT=$(cygpath -w "$ROOT")
fi

REGISTRY=${REPO_URL%%/*}
PASSWORD=$(aws ecr get-login-password --region "$REGION")
if ! printf '%s' "$PASSWORD" | docker login --username AWS --password-stdin "$REGISTRY"; then
  CFG=$(mktemp -d)
  AUTH=$(printf 'AWS:%s' "$PASSWORD" | base64 | tr -d '\n')
  printf '{"auths":{"%s":{"auth":"%s"}}}\n' "$REGISTRY" "$AUTH" > "$CFG/config.json"
  export DOCKER_CONFIG="$CFG"
fi
docker build -t "$REPO_URL:$IMAGE_TAG" "$ROOT"
docker push "$REPO_URL:$IMAGE_TAG"
