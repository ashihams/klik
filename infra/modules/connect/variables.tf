variable "name" {
  description = "Name prefix, for example klikn-connect."
  type        = string
}

variable "instance_alias" {
  description = "Connect instance alias. Globally unique, letters, digits and hyphens, max 45, must not start with d-."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9][A-Za-z0-9-]{0,44}$", var.instance_alias)) && !startswith(var.instance_alias, "d-")
    error_message = "instance_alias must be 1-45 letters, digits or hyphens and must not start with d-."
  }
}

variable "phone_country_code" {
  description = "ISO country code of the claimed number."
  type        = string
  default     = "US"
}

variable "phone_type" {
  description = "Claimed number type. The inbound demo uses a local DID, not toll-free."
  type        = string
  default     = "DID"

  validation {
    condition     = contains(["DID", "TOLL_FREE"], var.phone_type)
    error_message = "phone_type must be DID or TOLL_FREE."
  }
}

variable "phone_prefix" {
  description = "Optional E.164 prefix for the claimed number, for example +1212. Empty means any."
  type        = string
  default     = ""
}

variable "time_zone" {
  description = "Time zone for hours of operation."
  type        = string
  default     = "Asia/Kolkata"
}

variable "lambda_function_arns" {
  description = "Lambda functions the contact flows invoke, by name: profile-lookup, vendor-events, reminder-result."
  type        = map(string)

  validation {
    condition     = alltrue([for name in ["profile-lookup", "vendor-events", "reminder-result"] : contains(keys(var.lambda_function_arns), name)])
    error_message = "lambda_function_arns must include profile-lookup, vendor-events and reminder-result."
  }
}

variable "transfer_ring_seconds" {
  description = "How long a transfer rings the contact, emergency contact or shop before it counts as failed."
  type        = number
  default     = 25
}

variable "input_start_timeout_ms" {
  description = "How long Lex waits for the caller to start speaking or press a key."
  type        = number
  default     = 8000
}

variable "lex_locales" {
  description = "Lex locale id to the bot's Polly voice. On a Connect call the flow's voice (flow_voice_id) speaks the replies; this one is used by the Lex console test window."
  type = map(object({
    voice_id = string
    engine   = string
  }))
  default = {
    hi_IN = { voice_id = "Kiara", engine = "neural" }
    en_IN = { voice_id = "Kiara", engine = "neural" }
  }

  validation {
    condition     = alltrue([for locale in values(var.lex_locales) : contains(["standard", "neural"], locale.engine)])
    error_message = "Lex bot voice engine must be standard or neural (the AWS::Lex::Bot schema has no generative engine)."
  }
}

variable "nlu_confidence_threshold" {
  description = "Lex NLU intent confidence threshold. Low, because Converse is the only intent and the code hook decides."
  type        = number
  default     = 0.01
}

variable "flow_language_code" {
  description = "Contact language set by the inbound flow. Selects the Lex locale (hi-IN -> hi_IN)."
  type        = string
  default     = "hi-IN"
}

variable "flow_voice_id" {
  description = "Polly voice set by the contact flows (feminine, speaks Hindi)."
  type        = string
  default     = "Kiara"
}

variable "flow_voice_engine" {
  description = "Polly engine for flow_voice_id: Standard, Neural or Generative."
  type        = string
  default     = "Generative"
}

variable "code_hook_lambda_arn" {
  description = "ARN of the agent-turn Lambda, set as the Lex alias code hook for every locale."
  type        = string
}

variable "log_retention_days" {
  description = "Retention for the contact flow log group."
  type        = number
  default     = 3
}

variable "tags" {
  description = "Extra tags."
  type        = map(string)
  default     = {}
}
