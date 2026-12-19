# Klikn

Voice assistant for feature phones. A person calls a normal phone number and talks in Hindi. There is no smartphone, no GPS, and no app.

Build spec: [docs/SPEC.md](docs/SPEC.md). Product notes from the earlier one-pager are in `klik spec.pdf`. Where they disagree, `docs/SPEC.md` wins.

Stage 0 and Stage 1 are written. Neither has been applied. AWS credentials on this machine were rejected, so the state bucket, VPC, tables, parameters, and budget do not exist yet.

After credentials work:

```bash
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply
```

Copy the `state_bucket_name` output into `infra/environments/demo/backend.tf`, then `terraform -chdir=infra/environments/demo init`.

Copy `infra/environments/demo/terraform.tfvars.example` to `terraform.tfvars` in that same directory and set `budget_alert_email` before `terraform apply`.

Twilio credentials live in a local `.env` file, which git ignores. Copy `.env.example` if you need to recreate it. After the SSM parameters exist, `scripts/set-secrets.sh` reads `.env` and writes the Twilio account SID and auth token to Parameter Store. The script does not print secret values. Google values stay optional.
