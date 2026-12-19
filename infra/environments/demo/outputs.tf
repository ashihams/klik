output "vpc_id" {
  description = "Demo VPC id."
  value       = module.network.vpc_id
}

output "public_subnet_ids" {
  description = "Public subnet ids."
  value       = module.network.public_subnet_ids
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
