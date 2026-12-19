variable "app_region" {
  description = "Region for the Terraform state bucket."
  type        = string
  default     = "ap-northeast-1"
}

variable "owner" {
  description = "Value of the owner default tag. Set this to your name in terraform.tfvars."
  type        = string
  default     = "klikn"
}

variable "state_bucket_name" {
  description = "Globally unique state bucket name. Empty uses klikn-tfstate-<account id>."
  type        = string
  default     = ""
}
