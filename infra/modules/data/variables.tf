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
