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
  description = "Extra tags."
  type        = map(string)
  default     = {}
}

variable "app_region" {
  description = "Region passed to the Lambdas."
  type        = string
}

variable "voice_zip_path" {
  description = "Path to the twilio-voice Lambda zip."
  type        = string
}

variable "status_zip_path" {
  description = "Path to the twilio-status Lambda zip."
  type        = string
}

variable "public_api_url" {
  description = "Public API base URL used for Twilio signature checks."
  type        = string
}

variable "public_voice_wss_url" {
  description = "Public wss URL placed in the Stream TwiML."
  type        = string
}

variable "call_events_queue_url" {
  description = "SQS queue URL for Twilio status events."
  type        = string
}

variable "call_events_queue_arn" {
  description = "SQS queue ARN for Twilio status events."
  type        = string
}

variable "reminders_table_name" {
  description = "Reminders table name for the status callback."
  type        = string
}

variable "call_sessions_table_name" {
  description = "Call sessions table name for the status callback."
  type        = string
}
