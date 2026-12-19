provider "aws" {
  region = var.app_region

  default_tags {
    tags = {
      project = var.project
      env     = var.env
      owner   = var.owner
    }
  }
}

# Declared in Stage 0 so Bedrock can use its own region. First used when a
# resource needs Nova 2 Sonic (Stage 3).
# tflint-ignore: terraform_unused_declarations
provider "aws" {
  alias  = "bedrock"
  region = var.bedrock_region

  default_tags {
    tags = {
      project = var.project
      env     = var.env
      owner   = var.owner
    }
  }
}
