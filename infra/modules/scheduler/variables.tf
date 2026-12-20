variable "name" {
  description = "Name prefix, for example klikn-connect."
  type        = string
}

variable "tags" {
  description = "Extra tags."
  type        = map(string)
  default     = {}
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

variable "connect_instance_id" {
  description = "Connect instance that places the reminder call."
  type        = string
}

variable "connect_instance_arn" {
  description = "Connect instance ARN, for the StartOutboundVoiceContact permission."
  type        = string
}

variable "source_phone_number" {
  description = "Claimed Connect number used as caller ID, E.164."
  type        = string
}

variable "reminder_flow_id" {
  description = "Outbound reminder contact flow id."
  type        = string
}

variable "answer_wait_seconds" {
  description = "How long the state machine waits for the keypad answer before it counts as missed."
  type        = number
  default     = 120
}

variable "retry_after_seconds" {
  description = "Wait before the single retry call."
  type        = number
  default     = 300
}

variable "log_retention_days" {
  description = "Worker log retention."
  type        = number
  default     = 3
}
