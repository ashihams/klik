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

  # Static name: agent-turn reads it at run time, so the Lambda does not depend
  # on the vendor flow, which depends on the Lex alias, which depends on agent-turn.
  vendor_flow_param = "/${var.project}/${var.env}/vendor_flow_id"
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

# Only Lambdas that contact flows invoke are passed in. The reminder worker reads
# the reminder flow id from its environment, and agent-turn reads the vendor flow
# id from SSM, so neither depends on a flow (that would be a dependency cycle).
module "connect" {
  source = "../../modules/connect"

  name                  = local.name
  instance_alias        = local.instance_alias
  phone_country_code    = var.phone_country_code
  phone_type            = var.phone_type
  phone_prefix          = var.phone_prefix
  lambda_function_arns  = { for name, fn in aws_lambda_function.flow : name => fn.arn }
  code_hook_lambda_arn  = aws_lambda_function.agent_turn.arn
  transfer_ring_seconds = var.transfer_ring_seconds
  log_retention_days    = var.log_retention_days
}

module "scheduler" {
  source = "../../modules/scheduler"

  name                 = local.name
  worker_zip_path      = "${local.zip_dir}/reminder-worker.zip"
  reminders_table_name = module.data.table_names.reminders
  reminders_table_arn  = module.data.table_arns.reminders
  connect_instance_id  = module.connect.instance_id
  connect_instance_arn = module.connect.instance_arn
  source_phone_number  = module.connect.phone_number
  reminder_flow_id     = module.connect.reminder_flow_id
  log_retention_days   = var.log_retention_days
}
