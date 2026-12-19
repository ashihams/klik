# Klikn

Voice assistant for feature phones. A person calls a normal phone number and talks in Hindi. There is no smartphone, no GPS, and no app.

Build spec: [docs/SPEC.md](docs/SPEC.md). Product notes from the earlier one-pager are in `klik spec.pdf`. Where they disagree, `docs/SPEC.md` wins.

This workspace is Stage 0 (scaffold and Terraform bootstrap). Do not start the next stage until that stage is approved.

AWS credentials on the machine that created this scaffold were not valid, so the state bucket has not been applied yet. After credentials work:

```bash
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply
```

Copy the `state_bucket_name` output into `infra/environments/demo/backend.tf`, then `terraform -chdir=infra/environments/demo init`.
