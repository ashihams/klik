variable "project" {
  description = "Project tag and budget name prefix."
  type        = string
  default     = "klikn"
}

variable "env" {
  description = "Environment name."
  type        = string
  default     = "demo"
}

variable "tags" {
  description = "Extra tags. Budgets may ignore tags that AWS does not support on this resource."
  type        = map(string)
  default     = {}
}

variable "limit_usd" {
  description = "Monthly cost limit in USD."
  type        = number
  default     = 10
}

variable "alert_email" {
  description = "Email that receives the 50, 80, and 100 percent budget alerts."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.alert_email))
    error_message = "alert_email must be an email address."
  }
}
