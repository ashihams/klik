variable "project" {
  description = "Project tag."
  type        = string
  default     = "klikn"
}

variable "env" {
  description = "Environment tag."
  type        = string
  default     = "demo"
}

variable "owner" {
  description = "Owner tag. Set this to your name in terraform.tfvars."
  type        = string
  default     = "klikn"
}

variable "app_region" {
  description = "Region for application resources."
  type        = string
  default     = "ap-northeast-1"
}

variable "bedrock_region" {
  description = "Region for Amazon Nova 2 Sonic. Must be us-east-1, us-west-2, or ap-northeast-1."
  type        = string
  default     = "ap-northeast-1"

  validation {
    condition     = contains(["us-east-1", "us-west-2", "ap-northeast-1"], var.bedrock_region)
    error_message = "bedrock_region must be us-east-1, us-west-2, or ap-northeast-1."
  }
}
