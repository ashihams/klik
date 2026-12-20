# Plain config for scripts (seed, web-call, call-me). No secrets in this stack.
locals {
  config = merge(
    {
      region                  = var.region
      instance_id             = module.connect.instance_id
      instance_alias          = module.connect.instance_alias
      phone_number            = module.connect.phone_number
      queue_id                = module.connect.queue_id
      inbound_flow_id         = module.connect.inbound_flow_id
      lex_bot_id              = module.connect.lex_bot_id
      default_language        = var.default_language
      demo_max_bridge_seconds = tostring(var.demo_max_bridge_seconds)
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
