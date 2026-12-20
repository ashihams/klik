output "vpc_id" {
  description = "Demo VPC id."
  value       = module.network.vpc_id
}

output "public_subnet_ids" {
  description = "Public subnet ids."
  value       = module.network.public_subnet_ids
}

output "private_subnet_ids" {
  description = "Private subnet ids behind the NAT gateway. Empty when the NAT gateway is off."
  value       = module.network.private_subnet_ids
}

output "nat_public_ip" {
  description = "Fixed outbound IP of the voice task when the NAT gateway is on."
  value       = module.network.nat_public_ip
}

output "alb_security_group_id" {
  description = "ALB security group id."
  value       = module.network.alb_security_group_id
}

output "task_security_group_id" {
  description = "Voice task security group id."
  value       = module.network.task_security_group_id
}

output "table_names" {
  description = "Logical table name to DynamoDB table name."
  value       = module.data.table_names
}

output "table_arns" {
  description = "Logical table name to DynamoDB table ARN."
  value       = module.data.table_arns
}

output "call_events_queue_url" {
  description = "Call-events queue URL."
  value       = module.data.call_events_queue_url
}

output "logs_bucket_name" {
  description = "Logs bucket name."
  value       = module.data.logs_bucket_name
}

output "read_parameters_policy_arn" {
  description = "IAM policy ARN for reading /klikn/* parameters."
  value       = module.parameters.read_policy_arn
}

output "budget_id" {
  description = "Monthly budget id."
  value       = module.budget.budget_id
}

output "voice_desired_count" {
  description = "Voice desired count passed through for the Stage 2 service."
  value       = module.voice.voice_desired_count
}

output "api_url" {
  description = "HTTP API base URL."
  value       = module.api.api_url
}

output "voice_webhook_url" {
  description = "Twilio incoming voice webhook."
  value       = module.api.voice_webhook_url
}

output "status_webhook_url" {
  description = "Twilio status callback webhook."
  value       = "${module.api.api_url}/twilio/status"
}

output "voice_wss_url" {
  description = "Public media stream URL when the ALB and domain are enabled."
  value       = module.voice.voice_wss_url
}

output "ecr_repository_url" {
  description = "Voice image repository URL."
  value       = module.voice.ecr_repository_url
}

output "reminder_state_machine_arn" {
  description = "Reminder retry state machine ARN."
  value       = module.scheduler.state_machine_arn
}

output "reminder_schedule_group" {
  description = "EventBridge Scheduler group for reminders."
  value       = module.scheduler.schedule_group_name
}

output "reminder_worker_arn" {
  description = "Reminder worker Lambda ARN."
  value       = module.scheduler.worker_arn
}

output "reminder_scheduler_role_arn" {
  description = "Role EventBridge Scheduler assumes to invoke the reminder worker."
  value       = module.scheduler.scheduler_role_arn
}

output "ops_dashboard_name" {
  description = "CloudWatch operations dashboard."
  value       = module.observability.dashboard_name
}
