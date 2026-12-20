output "region" {
  description = "Region of this stack."
  value       = var.region
}

output "partition" {
  description = "AWS partition, for building ARNs in scripts."
  value       = local.partition
}

output "connect_instance_id" {
  description = "Connect instance id."
  value       = module.connect.instance_id
}

output "connect_instance_alias" {
  description = "Connect instance alias. Admin site: https://<alias>.my.connect.aws."
  value       = module.connect.instance_alias
}

output "phone_number" {
  description = "The number callers dial, E.164."
  value       = module.connect.phone_number
}

output "inbound_flow_id" {
  description = "Inbound flow id, associated with the number."
  value       = module.connect.inbound_flow_id
}

output "lex_bot_id" {
  description = "Lex V2 bot id."
  value       = module.connect.lex_bot_id
}

output "lex_bot_version" {
  description = "Lex bot version the live alias points to."
  value       = module.connect.lex_bot_version
}

output "lex_bot_alias_arn" {
  description = "ARN of the live Lex alias used by the contact flows."
  value       = module.connect.lex_bot_alias_arn
}

output "vendor_flow_id" {
  description = "Outbound shop Q&A flow id."
  value       = module.connect.vendor_flow_id
}

output "reminder_flow_id" {
  description = "Outbound reminder flow id."
  value       = module.connect.reminder_flow_id
}

output "agent_lambda_arn" {
  description = "Lex code hook Lambda ARN (agent-turn)."
  value       = aws_lambda_function.agent_turn.arn
}

output "reminder_worker_arn" {
  description = "Reminder worker Lambda ARN, for scripts/fire-reminder.ts."
  value       = module.scheduler.worker_arn
}

output "kill_switch_parameter" {
  description = "SSM parameter flipped by scripts/kill-switch.sh."
  value       = aws_ssm_parameter.kill_switch.name
}

output "alarm_topic_arn" {
  description = "SNS topic for alarms. Confirm the email subscription after the first apply."
  value       = aws_sns_topic.alarms.arn
}

output "table_names" {
  description = "DynamoDB tables of this stack."
  value       = module.data.table_names
}
