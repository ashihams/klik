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
  description = "Extra tags merged onto resources."
  type        = map(string)
  default     = {}
}

variable "alert_email" {
  description = "Email address for CloudWatch alarm notifications."
  type        = string
}

variable "enable_alb" {
  description = "Create the ALB 5xx and healthy-host alarms."
  type        = bool
  default     = false
}

variable "voice_desired_count" {
  description = "Voice desired count. Healthy-host alarm is created only when this is above zero."
  type        = number
  default     = 0
}

variable "alb_arn_suffix" {
  description = "ALB ARN suffix for 5xx metrics. Empty when the ALB is disabled."
  type        = string
  default     = ""
}

variable "target_group_arn_suffix" {
  description = "Target group ARN suffix for healthy host metrics."
  type        = string
  default     = ""
}

variable "cluster_name" {
  description = "ECS cluster name."
  type        = string
}

variable "service_name" {
  description = "ECS service name."
  type        = string
}

variable "dlq_name" {
  description = "Call-events dead-letter queue name."
  type        = string
}

variable "voice_log_group_name" {
  description = "Voice server log group used for Bedrock error metric filters."
  type        = string
}
