#!/bin/sh
# Builds the voice image and pushes it to the ECR repository created by Terraform.
set -eu

REPO_URL=${1:?repository url}
IMAGE_TAG=${2:?image tag}
REGION=${3:?region}
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)

aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "${REPO_URL%%/*}"
docker build -t "$REPO_URL:$IMAGE_TAG" "$ROOT"
docker push "$REPO_URL:$IMAGE_TAG"
