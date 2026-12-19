variable "project" {
  description = "Project tag."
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
  description = "Region for the worker, schedules, and state machine."
  type        = string
}

variable "worker_zip_path" {
  description = "Path to the reminder-worker Lambda zip."
  type        = string
}

variable "reminders_table_name" {
  description = "Reminders table name."
  type        = string
}

variable "reminders_table_arn" {
  description = "Reminders table ARN."
  type        = string
}

variable "call_sessions_table_name" {
  description = "Call sessions table name."
  type        = string
}

variable "call_sessions_table_arn" {
  description = "Call sessions table ARN."
  type        = string
}

variable "public_voice_wss_url" {
  description = "Public media stream URL placed in reminder TwiML."
  type        = string
}

variable "public_api_url" {
  description = "Public API URL used as the Twilio status callback."
  type        = string
}

variable "twilio_from_number" {
  description = "E.164 Twilio number used for outbound reminder calls."
  type        = string
}

variable "status_lambda_role_name" {
  description = "API Lambda role that receives the reminder task-token callback permissions."
  type        = string
}
