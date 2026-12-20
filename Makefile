.PHONY: build test lint tf-fmt tf-validate bootstrap demo-ready \
	connect-build connect-init connect-validate connect-plan connect-deploy connect-destroy

CONNECT_DIR = infra/environments/connect

build:
	npm run build

test:
	npm test

lint:
	npm run lint

tf-fmt:
	terraform fmt -recursive -check infra

tf-validate: tf-fmt connect-build
	terraform -chdir=infra/bootstrap init -input=false -backend=false
	terraform -chdir=infra/bootstrap validate
	terraform -chdir=$(CONNECT_DIR) init -input=false -backend=false
	terraform -chdir=$(CONNECT_DIR) validate

bootstrap:
	terraform -chdir=infra/bootstrap init -input=false
	terraform -chdir=infra/bootstrap apply

demo-ready:
	npm run build
	npx tsx scripts/demo-ready.ts

connect-build:
	npx tsx scripts/connect/gen-flows.ts
	node scripts/connect/build-lambdas.mjs

connect-init:
	terraform -chdir=$(CONNECT_DIR) init -input=false -backend-config=backend.hcl

connect-validate: tf-fmt connect-build
	terraform -chdir=$(CONNECT_DIR) init -input=false -backend=false
	terraform -chdir=$(CONNECT_DIR) validate

connect-plan: connect-build
	terraform -chdir=$(CONNECT_DIR) plan -out tfplan

connect-deploy:
	terraform -chdir=$(CONNECT_DIR) apply tfplan

connect-destroy: connect-build
	terraform -chdir=$(CONNECT_DIR) destroy
