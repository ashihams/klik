locals {
  flow_lambdas = ["profile-lookup", "vendor-events", "reminder-result"]

  # Bedrock: an inference profile id (us.amazon...) routes to the base model in several regions.
  agent_base_model = replace(var.agent_model_id, "/^(us|eu|apac|global)\\./", "")

  # agent-turn and vendor-events build the same runtime (packages/agent TurnEngine).
  agent_env = {
    USERS_TABLE                 = module.data.table_names.users
    CONTACTS_TABLE              = module.data.table_names.contacts
    REMINDERS_TABLE             = module.data.table_names.reminders
    NAV_SESSIONS_TABLE          = module.data.table_names.nav_sessions
    CALL_SESSIONS_TABLE         = module.data.table_names.call_sessions
    VENDOR_CHECKS_TABLE         = module.data.table_names.vendor_checks
    AGENT_MODEL_ID              = var.agent_model_id
    CONNECT_INSTANCE_ID         = module.connect.instance_id
    SOURCE_PHONE_NUMBER         = module.connect.phone_number
    CALL_CAP_STATE_MACHINE_ARN  = aws_sfn_state_machine.call_cap.arn
    REMINDER_SCHEDULE_GROUP     = module.scheduler.schedule_group_name
    REMINDER_WORKER_ARN         = module.scheduler.worker_arn
    REMINDER_SCHEDULER_ROLE_ARN = module.scheduler.scheduler_role_arn
    KILL_SWITCH_PARAM           = aws_ssm_parameter.kill_switch.name
    VENDOR_FLOW_PARAM           = local.vendor_flow_param
    DEFAULT_LANGUAGE            = var.default_language
    DEFAULT_TIMEZONE            = var.time_zone
    DEFAULT_CITY                = var.default_city
    DEFAULT_AREA                = var.default_area
    DEMO_MAX_BRIDGE_SECONDS     = tostring(var.demo_max_bridge_seconds)
    VENDOR_QA_MAX_SECONDS       = tostring(var.vendor_qa_max_seconds)
    TRANSFER_RING_SECONDS       = tostring(var.transfer_ring_seconds)
    VENDOR_NUMBER_OVERRIDE      = var.vendor_number_override
    DAILY_VENDOR_CHECK_LIMIT    = tostring(var.daily_vendor_check_limit)
    DAILY_OUTBOUND_CALL_LIMIT   = tostring(var.daily_outbound_call_limit)
    DAILY_REMINDER_LIMIT        = tostring(var.daily_reminder_limit)
  }

  # Static names, so roles and log groups never depend on flows.
  lambdas = toset(concat(local.flow_lambdas, ["agent-turn"]))

  # Lambdas invoked by contact flows. agent-turn is a separate resource because
  # the Lex alias (and so the flows) references it.
  flow_lambda_settings = {
    profile-lookup = {
      timeout = 7
      env = {
        USERS_TABLE      = module.data.table_names.users
        CONTACTS_TABLE   = module.data.table_names.contacts
        DEFAULT_LANGUAGE = var.default_language
      }
    }
    vendor-events = {
      timeout = 8
      env     = local.agent_env
    }
    reminder-result = {
      timeout = 8
      env = {
        REMINDERS_TABLE             = module.data.table_names.reminders
        REMINDER_SCHEDULE_GROUP     = module.scheduler.schedule_group_name
        REMINDER_WORKER_ARN         = module.scheduler.worker_arn
        REMINDER_SCHEDULER_ROLE_ARN = module.scheduler.scheduler_role_arn
        DEFAULT_TIMEZONE            = var.time_zone
      }
    }
  }

  connect_contacts = [module.connect.instance_arn, "${module.connect.instance_arn}/*"]
  schedules_arn    = "arn:${local.partition}:scheduler:${var.region}:${local.account_id}:schedule/${module.scheduler.schedule_group_name}/*"
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda" {
  for_each = local.lambdas

  name               = "${local.name}-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_cloudwatch_log_group" "lambda" {
  for_each = local.lambdas

  name              = "/aws/lambda/${local.name}-${each.key}"
  retention_in_days = var.log_retention_days
}

data "aws_iam_policy_document" "logs" {
  for_each = local.lambdas

  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.lambda[each.key].arn}:*"]
  }
}

resource "aws_iam_role_policy" "logs" {
  for_each = local.lambdas

  name   = "logs"
  role   = aws_iam_role.lambda[each.key].id
  policy = data.aws_iam_policy_document.logs[each.key].json
}

# ---- profile-lookup ------------------------------------------------------------

data "aws_iam_policy_document" "profile_lookup" {
  statement {
    actions   = ["dynamodb:GetItem"]
    resources = [module.data.table_arns.users]
  }

  statement {
    actions   = ["dynamodb:Query"]
    resources = [module.data.table_arns.contacts]
  }
}

resource "aws_iam_role_policy" "profile_lookup" {
  name   = "data"
  role   = aws_iam_role.lambda["profile-lookup"].id
  policy = data.aws_iam_policy_document.profile_lookup.json
}

# ---- agent-turn and vendor-events ------------------------------------------------

data "aws_iam_policy_document" "agent" {
  statement {
    actions   = ["dynamodb:GetItem", "dynamodb:UpdateItem"]
    resources = [module.data.table_arns.users]
  }

  statement {
    actions   = ["dynamodb:Query", "dynamodb:GetItem"]
    resources = [module.data.table_arns.contacts]
  }

  statement {
    actions   = ["dynamodb:Query", "dynamodb:GetItem", "dynamodb:PutItem"]
    resources = [module.data.table_arns.reminders]
  }

  statement {
    actions = ["dynamodb:GetItem", "dynamodb:PutItem"]
    resources = [
      module.data.table_arns.nav_sessions,
      module.data.table_arns.call_sessions,
      module.data.table_arns.vendor_checks,
    ]
  }

  statement {
    actions = ["bedrock:InvokeModel"]
    resources = [
      "arn:${local.partition}:bedrock:*::foundation-model/${local.agent_base_model}",
      "arn:${local.partition}:bedrock:${var.region}:${local.account_id}:inference-profile/${var.agent_model_id}",
    ]
  }

  statement {
    actions   = ["geo-places:SearchText", "geo-places:GetPlace", "geo-places:Geocode"]
    resources = ["arn:${local.partition}:geo-places:${var.region}::provider/default"]
  }

  statement {
    actions   = ["geo-routes:CalculateRoutes", "geo-routes:CalculateRouteMatrix"]
    resources = ["arn:${local.partition}:geo-routes:${var.region}::provider/default"]
  }

  statement {
    actions   = ["connect:StartOutboundVoiceContact", "connect:StopContact", "connect:DescribeContact"]
    resources = local.connect_contacts
  }

  statement {
    actions   = ["states:StartExecution"]
    resources = [aws_sfn_state_machine.call_cap.arn]
  }

  statement {
    actions   = ["scheduler:CreateSchedule", "scheduler:DeleteSchedule"]
    resources = [local.schedules_arn]
  }

  statement {
    actions   = ["iam:PassRole"]
    resources = [module.scheduler.scheduler_role_arn]
  }

  statement {
    actions = ["ssm:GetParameter"]
    resources = [
      aws_ssm_parameter.kill_switch.arn,
      "arn:${local.partition}:ssm:${var.region}:${local.account_id}:parameter${local.vendor_flow_param}",
    ]
  }
}

resource "aws_iam_role_policy" "agent" {
  for_each = toset(["agent-turn", "vendor-events"])

  name   = "agent"
  role   = aws_iam_role.lambda[each.key].id
  policy = data.aws_iam_policy_document.agent.json
}

# ---- reminder-result -------------------------------------------------------------

data "aws_iam_policy_document" "reminder_result" {
  statement {
    actions   = ["dynamodb:GetItem", "dynamodb:PutItem"]
    resources = [module.data.table_arns.reminders]
  }

  statement {
    actions   = ["scheduler:CreateSchedule"]
    resources = [local.schedules_arn]
  }

  statement {
    actions   = ["iam:PassRole"]
    resources = [module.scheduler.scheduler_role_arn]
  }

  statement {
    actions   = ["states:SendTaskSuccess"]
    resources = [module.scheduler.state_machine_arn]
  }
}

resource "aws_iam_role_policy" "reminder_result" {
  name   = "reminders"
  role   = aws_iam_role.lambda["reminder-result"].id
  policy = data.aws_iam_policy_document.reminder_result.json
}

# ---- functions -------------------------------------------------------------------

resource "aws_lambda_function" "flow" {
  for_each = local.flow_lambda_settings

  function_name    = "${local.name}-${each.key}"
  role             = aws_iam_role.lambda[each.key].arn
  handler          = "${each.key}.handler"
  runtime          = "nodejs20.x"
  filename         = "${local.zip_dir}/${each.key}.zip"
  source_code_hash = filebase64sha256("${local.zip_dir}/${each.key}.zip")
  memory_size      = 512
  timeout          = each.value.timeout

  environment {
    variables = each.value.env
  }

  depends_on = [aws_cloudwatch_log_group.lambda, aws_iam_role_policy.logs]
}

# Lex code hook. Lex waits about 30 seconds for a code hook; three Bedrock rounds fit in 25.
resource "aws_lambda_function" "agent_turn" {
  function_name    = "${local.name}-agent-turn"
  role             = aws_iam_role.lambda["agent-turn"].arn
  handler          = "agent-turn.handler"
  runtime          = "nodejs20.x"
  filename         = "${local.zip_dir}/agent-turn.zip"
  source_code_hash = filebase64sha256("${local.zip_dir}/agent-turn.zip")
  memory_size      = 512
  timeout          = 25

  environment {
    variables = local.agent_env
  }

  depends_on = [aws_cloudwatch_log_group.lambda, aws_iam_role_policy.logs]
}

resource "aws_lambda_permission" "connect" {
  for_each = local.flow_lambda_settings

  statement_id   = "AllowConnectInvoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.flow[each.key].function_name
  principal      = "connect.amazonaws.com"
  source_account = local.account_id
  source_arn     = module.connect.instance_arn
}

resource "aws_lambda_permission" "lex" {
  statement_id   = "AllowLexAliasInvoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.agent_turn.function_name
  principal      = "lexv2.amazonaws.com"
  source_account = local.account_id
  source_arn     = local.lex_alias_arns
}
