# Bootstrap

Local-state Terraform root. It creates the S3 bucket that `infra/environments/demo` uses for remote state.

The bucket is versioned, encrypted with SSE-S3, and blocked from public access. `force_destroy` is on so a hackathon teardown can delete it.

## Apply

AWS credentials must be valid for this account. Then:

```bash
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply
```

Copy `state_bucket_name` into `bucket` in `infra/environments/demo/backend.tf`, and set `region` to `state_bucket_region`. Then:

```bash
terraform -chdir=infra/environments/demo init
terraform -chdir=infra/environments/demo validate
```

`make tf-validate` uses `-backend=false`, so it checks the demo configuration before that bucket exists.
