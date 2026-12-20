# Plain config for scripts (seed, demo-ready, fire-reminder). No secrets in this stack.
locals {
  config = merge(
    {
      region                  = var.region
      instance_id             = module.connect.instance_id
      instance_alias          = module.connect.instance_alias
      phone_number            = module.connect.phone_number
      queue_id                = module.connect.queue_id
      inbound_flow_id         = module.connect.inbound_flow_id
      vendor_flow_id          = module.connect.vendor_flow_id
      reminder_flow_id        = module.connect.reminder_flow_id
      lex_bot_id              = module.connect.lex_bot_id
      agent_model_id          = var.agent_model_id
      reminder_worker_arn     = module.scheduler.worker_arn
      reminder_state_machine  = module.scheduler.state_machine_arn
      default_language        = var.default_language
      demo_max_bridge_seconds = tostring(var.demo_max_bridge_seconds)
      vendor_qa_max_seconds   = tostring(var.vendor_qa_max_seconds)
    },
    { for name, table in module.data.table_names : "table_${name}" => table },
  )
}

resource "aws_ssm_parameter" "config" {
  for_each = local.config

  name  = "/${var.project}/${var.env}/${each.key}"
  type  = "String"
  value = each.value == "" ? "unset" : each.value
}

# Kill switch: "true" makes agent-turn say goodbye and hang up on every call.
# Flipped by scripts/kill-switch.sh; Terraform creates it and then leaves the value alone.
resource "aws_ssm_parameter" "kill_switch" {
  name  = "/${var.project}/${var.env}/kill_switch"
  type  = "String"
  value = "false"

  lifecycle {
    ignore_changes = [value]
  }
}
