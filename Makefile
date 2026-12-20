.PHONY: build test lint tf-fmt tf-validate plan deploy destroy bootstrap demo-ready \
	connect-build connect-validate connect-plan connect-deploy connect-release connect-destroy

CONNECT_DIR = infra/environments/connect

build:
	npm run build

test:
	npm test

lint:
	npm run lint

tf-fmt:
	terraform fmt -recursive -check infra

tf-validate: tf-fmt
	terraform -chdir=infra/bootstrap init -input=false -backend=false
	terraform -chdir=infra/bootstrap validate
	terraform -chdir=infra/environments/demo init -input=false -backend=false
	terraform -chdir=infra/environments/demo validate

bootstrap:
	terraform -chdir=infra/bootstrap init -input=false
	terraform -chdir=infra/bootstrap apply

plan:
	node scripts/build-lambdas.mjs
	terraform -chdir=infra/environments/demo plan

deploy:
	node scripts/build-lambdas.mjs
	terraform -chdir=infra/environments/demo apply

destroy:
	terraform -chdir=infra/environments/demo destroy

demo-ready:
	npm run build
	node scripts/demo-ready.mjs

connect-build:
	npx tsx scripts/connect/gen-flows.ts
	node scripts/connect/build-lambdas.mjs

connect-validate: tf-fmt
	terraform -chdir=$(CONNECT_DIR) init -input=false -backend=false
	terraform -chdir=$(CONNECT_DIR) validate

connect-plan: connect-build
	terraform -chdir=$(CONNECT_DIR) plan

connect-deploy: connect-build
	terraform -chdir=$(CONNECT_DIR) apply

connect-release:
	sh scripts/connect/release-bot.sh

connect-destroy: connect-build
	sh scripts/connect/unrelease-bot.sh
	terraform -chdir=$(CONNECT_DIR) destroy
