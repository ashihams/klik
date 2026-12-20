# Fill `bucket` from the bootstrap output `state_bucket_name` before a real init.
# `make tf-validate` passes `-backend=false` and does not need the bucket yet.
terraform {
  backend "s3" {
    bucket       = "klikn-tfstate-586499578097"
    key          = "demo/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }
}
