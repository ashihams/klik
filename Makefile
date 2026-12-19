.PHONY: build test lint tf-fmt tf-validate plan deploy destroy bootstrap demo-ready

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
