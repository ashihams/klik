terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

locals {
  secret_names = toset([
    "/klikn/twilio/account_sid",
    "/klikn/twilio/auth_token",
    "/klikn/google/client_id",
    "/klikn/google/client_secret",
    "/klikn/oauth/state_hmac",
    "/klikn/maps/google_key",
  ])

  config_values = merge(
    {
      "/klikn/config/app_region"              = var.app_region
      "/klikn/config/bedrock_region"          = var.bedrock_region
      "/klikn/config/nova_sonic_model_id"     = var.nova_sonic_model_id
      "/klikn/config/sonic_voice_id"          = var.sonic_voice_id
      "/klikn/config/voice_engine"            = var.voice_engine
      "/klikn/config/maps_provider"           = var.maps_provider
      "/klikn/config/call_events_queue_url"   = var.call_events_queue_url
      "/klikn/config/public_voice_wss_url"    = var.public_voice_wss_url
      "/klikn/config/public_api_url"          = var.public_api_url
      "/klikn/config/logs_bucket"             = var.logs_bucket_name
      "/klikn/config/default_language"        = var.default_language
      "/klikn/config/demo_max_bridge_seconds" = tostring(var.demo_max_bridge_seconds)
      "/klikn/config/vendor_qa_max_seconds"   = tostring(var.vendor_qa_max_seconds)
    },
    { for name, table in var.table_names : "/klikn/tables/${name}" => table },
  )
}

resource "aws_ssm_parameter" "secret" {
  for_each = local.secret_names

  name        = each.value
  description = "Placeholder. Set the real value with scripts/set-secrets.sh."
  type        = "SecureString"
  value       = "replace-me"

  lifecycle {
    ignore_changes = [value]
  }

  tags = var.tags
}

resource "aws_ssm_parameter" "config" {
  for_each = local.config_values

  name  = each.key
  type  = "String"
  value = each.value
  tags  = var.tags
}

resource "aws_ssm_parameter" "kill_switch" {
  name        = "/klikn/config/kill_switch"
  description = "Set to true by scripts/kill-switch.sh. Terraform does not overwrite it."
  type        = "String"
  value       = "false"

  lifecycle {
    ignore_changes = [value]
  }

  tags = var.tags
}

data "aws_iam_policy_document" "read_klikn" {
  statement {
    sid = "ReadKliknParameters"
    actions = [
      "ssm:GetParameter",
      "ssm:GetParameters",
      "ssm:GetParametersByPath",
    ]
    resources = [
      "arn:${data.aws_partition.current.partition}:ssm:${var.app_region}:${data.aws_caller_identity.current.account_id}:parameter/klikn/*",
    ]
  }
}

resource "aws_iam_policy" "read_klikn" {
  name   = "${var.project}-${var.env}-read-klikn-parameters"
  policy = data.aws_iam_policy_document.read_klikn.json
  tags   = var.tags
}
