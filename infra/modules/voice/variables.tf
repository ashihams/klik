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

variable "voice_desired_count" {
  description = "Fargate desired count. Default 0 so the service stays off outside a test."
  type        = number
  default     = 0
}

variable "image_tag" {
  description = "ECR image tag. Changing it rebuilds and pushes the voice image."
  type        = string
  default     = "stage11"
}

variable "enable_alb" {
  description = "Create the public ALB and ACM certificate. Leave false when using ngrok."
  type        = bool
  default     = false
}

variable "domain_name" {
  description = "DNS name for the voice ALB certificate. Required when enable_alb is true."
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Optional Route 53 zone for ACM DNS validation."
  type        = string
  default     = ""
}

variable "vpc_id" {
  description = "VPC id."
  type        = string
}

variable "public_subnet_ids" {
  description = "Public subnet ids for the ALB."
  type        = list(string)
}

variable "task_subnet_ids" {
  description = "Subnets for the voice task. Private subnets when a NAT gateway exists, public subnets otherwise."
  type        = list(string)
}

variable "assign_public_ip" {
  description = "Give the voice task a public IP. Must be true in public subnets and false behind a NAT gateway."
  type        = bool
  default     = true
}

variable "alb_security_group_id" {
  description = "ALB security group id."
  type        = string
}

variable "task_security_group_id" {
  description = "Task security group id."
  type        = string
}

variable "app_region" {
  description = "Region for logs and the task environment."
  type        = string
}

variable "bedrock_region" {
  description = "Region for Nova 2 Sonic."
  type        = string
}

variable "nova_sonic_model_id" {
  description = "Nova 2 Sonic model id. Comes from the demo variable, not a hardcoded ARN in app code."
  type        = string
}

variable "read_parameters_policy_arn" {
  description = "IAM policy that can read /klikn/*."
  type        = string
}

variable "users_table_arn" {
  description = "Users table ARN for city/area profile reads."
  type        = string
}

variable "contacts_table_arn" {
  description = "Contacts table ARN."
  type        = string
}

variable "vendor_checks_table_arn" {
  description = "Vendor checks table ARN."
  type        = string
}

variable "call_events_queue_arn" {
  description = "Call events queue ARN."
  type        = string
}

variable "container_environment" {
  description = "Non-secret environment variables for the voice task."
  type        = map(string)
  default     = {}
}

variable "reminders_table_arn" {
  description = "Reminders table ARN."
  type        = string
}

variable "call_sessions_table_arn" {
  description = "Call sessions table ARN."
  type        = string
}

variable "schedule_group_name" {
  description = "EventBridge Scheduler group for reminder schedules."
  type        = string
}

variable "scheduler_role_arn" {
  description = "Role the voice task passes to EventBridge Scheduler."
  type        = string
}

variable "state_machine_arn" {
  description = "Reminder state machine ARN for task-token callbacks."
  type        = string
}

variable "nav_sessions_table_arn" {
  description = "Nav sessions table ARN."
  type        = string
}
