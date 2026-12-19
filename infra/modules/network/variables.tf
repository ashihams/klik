variable "project" {
  description = "Project tag and name prefix."
  type        = string
  default     = "klikn"
}

variable "env" {
  description = "Environment name."
  type        = string
  default     = "demo"
}

variable "tags" {
  description = "Extra tags merged onto resources. Provider default_tags still apply."
  type        = map(string)
  default     = {}
}

variable "vpc_cidr" {
  description = "CIDR for the public-only VPC."
  type        = string
  default     = "10.0.0.0/16"
}
