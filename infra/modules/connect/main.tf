data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

data "aws_region" "current" {}

locals {
  intents = jsondecode(file("${path.module}/intents.json"))

  # One Lex intent per (intent, locale) pair, for every locale in lex_locales.
  intent_locales = merge([
    for intent, by_locale in local.intents : {
      for locale, utterances in by_locale : "${intent}.${locale}" => {
        intent     = intent
        locale     = locale
        utterances = utterances
      } if contains(keys(var.lex_locales), locale)
    }
  ]...)

  lex_bot_alias_arn = var.lex_bot_alias_id == "" ? "" : "arn:${data.aws_partition.current.partition}:lex:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:bot-alias/${aws_lexv2models_bot.this.id}/${var.lex_bot_alias_id}"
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
  count = var.lex_bot_alias_id == "" ? 0 : 1

  instance_id = aws_connect_instance.this.id
  name        = "${var.name}-inbound"
  description = "Hindi inbound flow: voice, profile lookup, greeting, Lex bot."
  type        = "CONTACT_FLOW"
  content = templatefile("${path.module}/flows/inbound.json.tftpl", {
    language_code      = var.flow_language_code
    voice_id           = var.flow_voice_id
    voice_engine       = var.flow_voice_engine
    profile_lookup_arn = var.profile_lookup_lambda_arn
    lex_bot_alias_arn  = local.lex_bot_alias_arn
  })
  tags = var.tags

  depends_on = [aws_connect_lambda_function_association.this]
}

resource "aws_connect_phone_number_contact_flow_association" "inbound" {
  count = var.lex_bot_alias_id == "" ? 0 : 1

  instance_id     = aws_connect_instance.this.id
  phone_number_id = aws_connect_phone_number.this.id
  contact_flow_id = aws_connect_contact_flow.inbound[0].contact_flow_id
}
