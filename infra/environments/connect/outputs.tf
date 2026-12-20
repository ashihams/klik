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
  description = "Inbound flow id. Empty until lex_bot_alias_id is set."
  value       = module.connect.inbound_flow_id
}

output "lex_bot_id" {
  description = "Lex V2 bot id."
  value       = module.connect.lex_bot_id
}

output "lex_locale_ids" {
  description = "Lex locale ids, space separated."
  value       = module.connect.lex_locale_ids
}

output "fulfillment_lambda_arn" {
  description = "Lex code hook Lambda ARN, set on the bot alias by release-bot.sh."
  value       = aws_lambda_function.this["fulfillment"].arn
}

output "table_names" {
  description = "DynamoDB tables of this stack."
  value       = module.data.table_names
}
