data "aws_caller_identity" "current" {}

locals {
  # Intent name -> Lex locale -> sample utterances.
  intents      = jsondecode(file("${path.module}/intents.json"))
  slot_prompts = jsondecode(file("${path.module}/slot-prompts.json"))

  voice = {
    language_code = var.flow_language_code
    voice_id      = var.flow_voice_id
    voice_engine  = var.flow_voice_engine
  }
}

# Connect writes contact flow logs to /aws/connect/<instance alias>. Creating the
# group first keeps the 3-day retention under Terraform.
resource "aws_cloudwatch_log_group" "flow_logs" {
  name              = "/aws/connect/${var.instance_alias}"
  retention_in_days = var.log_retention_days
  tags              = var.tags
}

resource "aws_connect_instance" "this" {
  instance_alias            = var.instance_alias
  identity_management_type  = "CONNECT_MANAGED"
  inbound_calls_enabled     = true
  outbound_calls_enabled    = true
  contact_flow_logs_enabled = true
  contact_lens_enabled      = false
  tags                      = var.tags

  depends_on = [aws_cloudwatch_log_group.flow_logs]
}

resource "aws_connect_hours_of_operation" "always" {
  instance_id = aws_connect_instance.this.id
  name        = "${var.name}-always"
  description = "Open every day, all day."
  time_zone   = var.time_zone
  tags        = var.tags

  dynamic "config" {
    for_each = toset(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"])
    content {
      day = config.value

      start_time {
        hours   = 0
        minutes = 0
      }

      end_time {
        hours   = 23
        minutes = 59
      }
    }
  }
}

resource "aws_connect_queue" "basic" {
  instance_id           = aws_connect_instance.this.id
  name                  = "${var.name}-basic"
  description           = "Minimal queue. The demo has no agents; outbound caller ID comes from the claimed number."
  hours_of_operation_id = aws_connect_hours_of_operation.always.hours_of_operation_id
  max_contacts          = 1
  tags                  = var.tags

  outbound_caller_config {
    outbound_caller_id_number_id = aws_connect_phone_number.this.id
  }
}

resource "aws_connect_phone_number" "this" {
  target_arn   = aws_connect_instance.this.arn
  country_code = var.phone_country_code
  type         = var.phone_type
  prefix       = var.phone_prefix == "" ? null : var.phone_prefix
  description  = "${var.name} inbound number"
  tags         = var.tags
}

resource "aws_connect_lambda_function_association" "this" {
  for_each = var.lambda_function_arns

  instance_id  = aws_connect_instance.this.id
  function_arn = each.value
}

resource "aws_connect_contact_flow" "inbound" {
  instance_id = aws_connect_instance.this.id
  name        = "${var.name}-inbound"
  description = "Inbound: voice, profile lookup, Lex conversation, transfer, shop hold loop."
  type        = "CONTACT_FLOW"
  content = templatefile("${path.module}/flows/inbound.json.tftpl", merge(local.voice, {
    profile_lookup_arn    = var.lambda_function_arns["profile-lookup"]
    vendor_events_arn     = var.lambda_function_arns["vendor-events"]
    lex_bot_alias_arn     = awscc_lex_bot_alias.live.arn
    transfer_ring_seconds = tostring(var.transfer_ring_seconds)
  }))
  tags = var.tags

  depends_on = [aws_connect_lambda_function_association.this, awscc_connect_integration_association.lex]
}

resource "aws_connect_contact_flow" "vendor" {
  instance_id = aws_connect_instance.this.id
  name        = "${var.name}-vendor"
  description = "Outbound shop Q&A: disclosure, Lex conversation as the vendor role."
  type        = "CONTACT_FLOW"
  content = templatefile("${path.module}/flows/vendor.json.tftpl", merge(local.voice, {
    vendor_events_arn = var.lambda_function_arns["vendor-events"]
    lex_bot_alias_arn = awscc_lex_bot_alias.live.arn
  }))
  tags = var.tags

  depends_on = [aws_connect_lambda_function_association.this, awscc_connect_integration_association.lex]
}

resource "aws_connect_contact_flow" "reminder" {
  instance_id = aws_connect_instance.this.id
  name        = "${var.name}-reminder"
  description = "Outbound reminder call: read the reminder, keypad 1 done, 2 snooze, 9 repeat."
  type        = "CONTACT_FLOW"
  content = templatefile("${path.module}/flows/reminder.json.tftpl", merge(local.voice, {
    reminder_result_arn = var.lambda_function_arns["reminder-result"]
  }))
  tags = var.tags

  depends_on = [aws_connect_lambda_function_association.this]
}

resource "aws_connect_phone_number_contact_flow_association" "inbound" {
  instance_id     = aws_connect_instance.this.id
  phone_number_id = aws_connect_phone_number.this.id
  contact_flow_id = aws_connect_contact_flow.inbound.contact_flow_id
}
