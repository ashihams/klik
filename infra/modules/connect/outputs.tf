output "instance_id" {
  description = "Connect instance id."
  value       = aws_connect_instance.this.id
}

output "instance_arn" {
  description = "Connect instance ARN."
  value       = aws_connect_instance.this.arn
}

output "instance_alias" {
  description = "Connect instance alias. The admin site is https://<alias>.my.connect.aws."
  value       = aws_connect_instance.this.instance_alias
}

output "phone_number" {
  description = "Claimed number in E.164."
  value       = aws_connect_phone_number.this.phone_number
}

output "phone_number_id" {
  description = "Claimed number id."
  value       = aws_connect_phone_number.this.id
}

output "queue_id" {
  description = "Basic queue id."
  value       = aws_connect_queue.basic.queue_id
}

output "inbound_flow_id" {
  description = "Inbound contact flow id. Empty until lex_bot_alias_id is set."
  value       = try(aws_connect_contact_flow.inbound[0].contact_flow_id, "")
}

output "lex_bot_id" {
  description = "Lex V2 bot id."
  value       = aws_lexv2models_bot.this.id
}

output "lex_bot_arn" {
  description = "Lex V2 bot ARN."
  value       = aws_lexv2models_bot.this.arn
}

output "lex_locale_ids" {
  description = "Lex locale ids, space separated, for scripts."
  value       = join(" ", sort(keys(var.lex_locales)))
}

output "lex_bot_alias_arn" {
  description = "Lex alias ARN used by the inbound flow. Empty until lex_bot_alias_id is set."
  value       = local.lex_bot_alias_arn
}
