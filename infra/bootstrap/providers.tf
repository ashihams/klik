provider "aws" {
  region = var.app_region

  default_tags {
    tags = {
      project = "klikn"
      env     = "demo"
      owner   = var.owner
    }
  }
}
