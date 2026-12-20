data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

resource "random_string" "alias_suffix" {
  length  = 6
  upper   = false
  special = false
}

locals {
  name           = "${var.project}-${var.env}"
  instance_alias = var.instance_alias != "" ? var.instance_alias : "${var.project}-${random_string.alias_suffix.result}"
  account_id     = data.aws_caller_identity.current.account_id
  partition      = data.aws_partition.current.partition
  zip_dir        = abspath("${path.root}/../../../dist/connect-lambdas")
  lex_alias_arns = "arn:${local.partition}:lex:${var.region}:${local.account_id}:bot-alias/${module.connect.lex_bot_id}/*"

  lambdas = {
    profile-lookup = {
      timeout = 7
      env = {
        USERS_TABLE      = module.data.table_names.users
        CONTACTS_TABLE   = module.data.table_names.contacts
        DEFAULT_LANGUAGE = var.default_language
      }
    }
    fulfillment = {
      timeout = 10
      env = {
        USERS_TABLE             = module.data.table_names.users
        CONTACTS_TABLE          = module.data.table_names.contacts
        REMINDERS_TABLE         = module.data.table_names.reminders
        NAV_SESSIONS_TABLE      = module.data.table_names.nav_sessions
        CALL_LOG_TABLE          = module.data.table_names.call_log
        DEFAULT_LANGUAGE        = var.default_language
        DEMO_MAX_BRIDGE_SECONDS = tostring(var.demo_max_bridge_seconds)
      }
    }
  }
}

module "data" {
  source = "../../modules/data"

  project = var.project
  env     = var.env
}

module "budget" {
  source = "../../modules/budget"

  project     = var.project
  env         = var.env
  limit_usd   = var.budget_limit_usd
  alert_email = var.alert_email
}

module "connect" {
  source = "../../modules/connect"

  name                      = local.name
  instance_alias            = local.instance_alias
  phone_country_code        = var.phone_country_code
  phone_type                = var.phone_type
  phone_prefix              = var.phone_prefix
  lambda_function_arns      = { for name, fn in aws_lambda_function.this : name => fn.arn }
  profile_lookup_lambda_arn = aws_lambda_function.this["profile-lookup"].arn
  lex_bot_alias_id          = var.lex_bot_alias_id
  log_retention_days        = var.log_retention_days
}
