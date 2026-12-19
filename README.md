# Klikn

Voice assistant for feature phones. A person calls a normal phone number and talks in Hindi. There is no smartphone, no GPS, and no app.

Build spec: [docs/SPEC.md](docs/SPEC.md). Product notes from the earlier one-pager are in `klik spec.pdf`. Where they disagree, `docs/SPEC.md` wins.

Stage 0, Stage 1, and Stage 2 are written. None of them have been applied. AWS credentials on this machine were rejected, so the state bucket, VPC, tables, parameters, budget, voice service, and API do not exist yet. The Twilio account has no incoming phone number, so the real-phone echo test cannot run yet.

After credentials work:

```bash
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply
```

Copy the `state_bucket_name` output into `infra/environments/demo/backend.tf`, then `terraform -chdir=infra/environments/demo init`.

Copy `infra/environments/demo/terraform.tfvars.example` to `terraform.tfvars` in that same directory and set `budget_alert_email` before `terraform apply`.

Twilio credentials live in a local `.env` file, which git ignores. Copy `.env.example` if you need to recreate it. After the SSM parameters exist, `scripts/set-secrets.sh` reads `.env` and writes the Twilio account SID and auth token to Parameter Store. The script does not print secret values. Google values stay optional.

## Stage 2 local echo

`enable_alb` defaults to false. For the ngrok fallback:

1. `npm run build`
2. Start ngrok on port 8080.
3. Set `PUBLIC_API_URL` to the ngrok HTTPS URL and `PUBLIC_VOICE_WSS_URL` to `wss://<host>/media`.
4. Run `node scripts/echo-local.mjs`.
5. Point the Twilio voice webhook at `$PUBLIC_API_URL/twilio/voice`.

The local server answers `/healthz`, validates the Twilio signature, returns `<Connect><Stream>`, and echoes 8 kHz mu-law frames when `ECHO_MODE=1`.

`make deploy` runs `node scripts/build-lambdas.mjs`, then `terraform apply`. The voice image push is a `terraform_data` local-exec of `scripts/push-image.sh`, triggered by `image_tag`.
