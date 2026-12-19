terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

locals {
  name       = "${var.project}-${var.env}"
  group_name = "${var.project}-reminders"
}

data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}
data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

resource "aws_scheduler_schedule_group" "reminders" {
  name = local.group_name
  tags = var.tags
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

resource "aws_iam_role" "worker" {
  name               = "${local.name}-reminder-worker"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
  tags               = var.tags
}

resource "aws_cloudwatch_log_group" "worker" {
  name              = "/aws/lambda/${local.name}-reminder-worker"
  retention_in_days = 3
  tags              = var.tags
}

data "aws_iam_policy_document" "worker" {
  statement {
    actions = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = ["${aws_cloudwatch_log_group.worker.arn}:*"]
  }

  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:Query",
    ]
    resources = [
      var.reminders_table_arn,
      "${var.reminders_table_arn}/index/status-fireAtUtc",
      var.call_sessions_table_arn,
    ]
  }

  statement {
    actions = ["ssm:GetParameter"]
    resources = [
      "arn:${data.aws_partition.current.partition}:ssm:${var.app_region}:${data.aws_caller_identity.current.account_id}:parameter/klikn/twilio/auth_token",
      "arn:${data.aws_partition.current.partition}:ssm:${var.app_region}:${data.aws_caller_identity.current.account_id}:parameter/klikn/twilio/account_sid",
    ]
  }

  statement {
    actions   = ["kms:Decrypt"]
    resources = [data.aws_kms_alias.ssm.target_key_arn]
  }

  statement {
    actions   = ["states:StartExecution"]
    resources = [aws_sfn_state_machine.reminders.arn]
  }
}

resource "aws_iam_role_policy" "worker" {
  name   = "${local.name}-reminder-worker"
  role   = aws_iam_role.worker.id
  policy = data.aws_iam_policy_document.worker.json
}

resource "aws_lambda_function" "worker" {
  function_name    = "${local.name}-reminder-worker"
  role             = aws_iam_role.worker.arn
  handler          = "reminder-worker.handler"
  runtime          = "nodejs20.x"
  filename         = var.worker_zip_path
  source_code_hash = filebase64sha256(var.worker_zip_path)
  memory_size      = 256
  timeout          = 30

  environment {
    variables = {
      APP_REGION                 = var.app_region
      TABLE_REMINDERS            = var.reminders_table_name
      TABLE_CALL_SESSIONS        = var.call_sessions_table_name
      REMINDER_STATE_MACHINE_ARN = aws_sfn_state_machine.reminders.arn
      PUBLIC_VOICE_WSS_URL       = var.public_voice_wss_url
      PUBLIC_API_URL             = var.public_api_url
      TWILIO_FROM_NUMBER         = var.twilio_from_number
      TWILIO_AUTH_TOKEN_PARAM    = "/klikn/twilio/auth_token"
      TWILIO_ACCOUNT_SID_PARAM   = "/klikn/twilio/account_sid"
    }
  }

  depends_on = [aws_cloudwatch_log_group.worker]
  tags       = var.tags
}

data "aws_iam_policy_document" "scheduler_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "scheduler" {
  name               = "${local.name}-reminder-scheduler"
  assume_role_policy = data.aws_iam_policy_document.scheduler_assume.json
  tags               = var.tags
}

data "aws_iam_policy_document" "scheduler" {
  statement {
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_function.worker.arn]
  }
}

resource "aws_iam_role_policy" "scheduler" {
  name   = "${local.name}-reminder-scheduler"
  role   = aws_iam_role.scheduler.id
  policy = data.aws_iam_policy_document.scheduler.json
}

resource "aws_lambda_permission" "scheduler" {
  statement_id  = "AllowReminderScheduler"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.worker.function_name
  principal     = "scheduler.amazonaws.com"
  source_arn    = "arn:${data.aws_partition.current.partition}:scheduler:${var.app_region}:${data.aws_caller_identity.current.account_id}:schedule/${aws_scheduler_schedule_group.reminders.name}/*"
}

data "aws_iam_policy_document" "sfn_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["states.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "sfn" {
  name               = "${local.name}-reminder-sfn"
  assume_role_policy = data.aws_iam_policy_document.sfn_assume.json
  tags               = var.tags
}

data "aws_iam_policy_document" "sfn" {
  statement {
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_function.worker.arn]
  }
}

resource "aws_iam_role_policy" "sfn" {
  name   = "${local.name}-reminder-sfn"
  role   = aws_iam_role.sfn.id
  policy = data.aws_iam_policy_document.sfn.json
}

resource "aws_sfn_state_machine" "reminders" {
  name     = "${local.name}-reminders"
  role_arn = aws_iam_role.sfn.arn
  type     = "STANDARD"
  definition = templatefile("${path.module}/state_machine.asl.json.tftpl", {
    worker_arn = "arn:${data.aws_partition.current.partition}:lambda:${var.app_region}:${data.aws_caller_identity.current.account_id}:function:${local.name}-reminder-worker"
  })
  tags = var.tags
}

data "aws_iam_policy_document" "status_callback" {
  statement {
    actions = [
      "dynamodb:GetItem",
    ]
    resources = [
      var.call_sessions_table_arn,
      var.reminders_table_arn,
    ]
  }

  statement {
    actions = [
      "states:SendTaskSuccess",
      "states:SendTaskFailure",
    ]
    resources = [aws_sfn_state_machine.reminders.arn]
  }
}

resource "aws_iam_role_policy" "status_callback" {
  name   = "${local.name}-reminder-status"
  role   = var.status_lambda_role_name
  policy = data.aws_iam_policy_document.status_callback.json
}
