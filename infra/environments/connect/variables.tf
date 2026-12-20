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
  description = "Environment name. Distinct from the Twilio demo stack so names never collide."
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

variable "lex_bot_alias_id" {
  description = "Alias id printed by scripts/connect/release-bot.sh. Empty on the first apply."
  type        = string
  default     = ""
}

variable "demo_max_bridge_seconds" {
  description = "Upper bound for any transferred or outbound call, in seconds."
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
  description = "Email for budget alerts."
  type        = string
}

variable "log_retention_days" {
  description = "CloudWatch log retention."
  type        = number
  default     = 3
}
