# Canonical version constraints. Each Terraform root copies this block
# (infra/bootstrap and infra/environments/demo). Terraform does not load
# this file on its own.
#
# AWS provider major 6 was current as of 2026-12-03 (6.75.0).

terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}
