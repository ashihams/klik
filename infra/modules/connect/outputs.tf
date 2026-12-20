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
  description = "Inbound contact flow id."
  value       = aws_connect_contact_flow.inbound.contact_flow_id
}

output "vendor_flow_id" {
  description = "Outbound shop Q&A flow id."
  value       = aws_connect_contact_flow.vendor.contact_flow_id
}

output "reminder_flow_id" {
  description = "Outbound reminder flow id."
  value       = aws_connect_contact_flow.reminder.contact_flow_id
}

output "lex_bot_id" {
  description = "Lex V2 bot id."
  value       = awscc_lex_bot.this.bot_id
}

output "lex_bot_arn" {
  description = "Lex V2 bot ARN."
  value       = awscc_lex_bot.this.arn
}

output "lex_bot_version" {
  description = "Lex bot version the live alias points to."
  value       = awscc_lex_bot_version.this.bot_version
}

output "lex_locale_ids" {
  description = "Lex locales of the bot."
  value       = sort(keys(var.lex_locales))
}

output "lex_code_hooks" {
  description = "Code hook Lambda ARN per locale on the live alias."
  value = {
    for item in awscc_lex_bot_alias.live.bot_alias_locale_settings :
    item.locale_id => item.bot_alias_locale_setting.code_hook_specification.lambda_code_hook.lambda_arn
  }
}

output "lex_bot_alias_arn" {
  description = "ARN of the live Lex alias used by the contact flows."
  value       = awscc_lex_bot_alias.live.arn
}
