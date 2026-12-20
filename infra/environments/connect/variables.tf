variable "region" {
  description = "Region for every resource in this stack: Connect, Lex, Lambda, DynamoDB, Location."
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Project tag and name prefix."
  type        = string
  default     = "klikn"
}

variable "env" {
  description = "Environment name and SSM path segment (/klikn/connect/...)."
  type        = string
  default     = "connect"
}

variable "owner" {
  description = "Value of the owner tag."
  type        = string
  default     = "klikn"
}

variable "instance_alias" {
  description = "Connect instance alias. Empty generates klikn-<6 random characters>."
  type        = string
  default     = ""
}

variable "phone_country_code" {
  description = "ISO country code of the claimed number."
  type        = string
  default     = "US"
}

variable "phone_type" {
  description = "DID (local) or TOLL_FREE. The demo uses DID."
  type        = string
  default     = "DID"
}

variable "phone_prefix" {
  description = "Optional E.164 prefix for the claimed number, for example +1212."
  type        = string
  default     = ""
}

variable "default_language" {
  description = "Language for callers who are not in the users table."
  type        = string
  default     = "hi"

  validation {
    condition     = contains(["hi", "en"], var.default_language)
    error_message = "default_language must be hi or en."
  }
}

variable "agent_model_id" {
  description = "Bedrock model or inference profile id for the conversation (Converse API with tools)."
  type        = string
  default     = "amazon.nova-lite-v1:0"
}

variable "time_zone" {
  description = "Time zone for reminders, daily limits and the model's clock."
  type        = string
  default     = "Asia/Kolkata"
}

variable "default_city" {
  description = "City used to bias place search when the caller has no profile city."
  type        = string
  default     = ""
}

variable "default_area" {
  description = "Area used to bias place search when the caller has no profile area."
  type        = string
  default     = ""
}

variable "transfer_ring_seconds" {
  description = "How long a transfer rings before it counts as failed."
  type        = number
  default     = 25

  validation {
    condition     = var.transfer_ring_seconds >= 10 && var.transfer_ring_seconds <= 60
    error_message = "transfer_ring_seconds must be between 10 and 60."
  }
}

variable "vendor_qa_max_seconds" {
  description = "Upper bound for the shop Q&A call, in seconds."
  type        = number
  default     = 60

  validation {
    condition     = var.vendor_qa_max_seconds > 0 && var.vendor_qa_max_seconds <= 120
    error_message = "vendor_qa_max_seconds must be between 1 and 120."
  }
}

variable "vendor_number_override" {
  description = "If set, every shop call and shop bridge goes to this E.164 number instead of the real shop. Use for demos."
  type        = string
  default     = ""
}

variable "daily_vendor_check_limit" {
  description = "Shop checks per user per day."
  type        = number
  default     = 5
}

variable "daily_outbound_call_limit" {
  description = "Transfers to contacts and emergency contacts per user per day."
  type        = number
  default     = 10
}

variable "daily_reminder_limit" {
  description = "Reminders created per user per day."
  type        = number
  default     = 10
}

variable "demo_max_bridge_seconds" {
  description = "Upper bound for a transferred call after it connects, in seconds."
  type        = number
  default     = 120

  validation {
    condition     = var.demo_max_bridge_seconds > 0 && var.demo_max_bridge_seconds <= 120
    error_message = "demo_max_bridge_seconds must be between 1 and 120."
  }
}

variable "budget_limit_usd" {
  description = "Monthly budget alert limit in USD."
  type        = number
  default     = 10
}

variable "alert_email" {
  description = "Email for budget and alarm notifications."
  type        = string
}

variable "log_retention_days" {
  description = "CloudWatch log retention."
  type        = number
  default     = 3
}
