# Fill `bucket` from the bootstrap output `state_bucket_name` before a real init.
# `make tf-validate` passes `-backend=false` and does not need the bucket yet.
terraform {
  backend "s3" {
    bucket       = "REPLACE_WITH_BOOTSTRAP_BUCKET"
    key          = "demo/terraform.tfstate"
    region       = "ap-northeast-1"
    encrypt      = true
    use_lockfile = true
  }
}
