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

data "aws_region" "current" {}

locals {
  worker_name = "${var.name}-reminder-worker"
  # Built from the name so the state machine and the worker can refer to each other.
  worker_arn = "arn:${data.aws_partition.current.partition}:lambda:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:function:${local.worker_name}"
}

resource "aws_scheduler_schedule_group" "reminders" {
  name = "${var.name}-reminders"
  tags = var.tags
}

# ---- reminder worker Lambda ----------------------------------------------------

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
  name               = local.worker_name
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
  tags               = var.tags
}

resource "aws_cloudwatch_log_group" "worker" {
  name              = "/aws/lambda/${local.worker_name}"
  retention_in_days = var.log_retention_days
  tags              = var.tags
}

data "aws_iam_policy_document" "worker" {
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.worker.arn}:*"]
  }

  statement {
    actions   = ["dynamodb:GetItem", "dynamodb:PutItem"]
    resources = [var.reminders_table_arn]
  }

  statement {
    actions   = ["states:StartExecution"]
    resources = [aws_sfn_state_machine.reminders.arn]
  }

  statement {
    actions   = ["connect:StartOutboundVoiceContact"]
    resources = [var.connect_instance_arn, "${var.connect_instance_arn}/*"]
  }
}

resource "aws_iam_role_policy" "worker" {
  name   = "reminders"
  role   = aws_iam_role.worker.id
  policy = data.aws_iam_policy_document.worker.json
}

resource "aws_lambda_function" "worker" {
  function_name    = local.worker_name
  role             = aws_iam_role.worker.arn
  handler          = "reminder-worker.handler"
  runtime          = "nodejs20.x"
  filename         = var.worker_zip_path
  source_code_hash = filebase64sha256(var.worker_zip_path)
  memory_size      = 256
  timeout          = 20

  environment {
    variables = {
      REMINDERS_TABLE            = var.reminders_table_name
      REMINDER_STATE_MACHINE_ARN = aws_sfn_state_machine.reminders.arn
      CONNECT_INSTANCE_ID        = var.connect_instance_id
      SOURCE_PHONE_NUMBER        = var.source_phone_number
      REMINDER_FLOW_ID           = var.reminder_flow_id
    }
  }

  depends_on = [aws_cloudwatch_log_group.worker, aws_iam_role_policy.worker]
  tags       = var.tags
}

# ---- EventBridge Scheduler -> worker ------------------------------------------

data "aws_iam_policy_document" "scheduler_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "scheduler" {
  name               = "${var.name}-reminder-scheduler"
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
  name   = "invoke-worker"
  role   = aws_iam_role.scheduler.id
  policy = data.aws_iam_policy_document.scheduler.json
}

# ---- retry state machine -------------------------------------------------------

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
  name               = "${var.name}-reminder-sfn"
  assume_role_policy = data.aws_iam_policy_document.sfn_assume.json
  tags               = var.tags
}

data "aws_iam_policy_document" "sfn" {
  statement {
    actions   = ["lambda:InvokeFunction"]
    resources = [local.worker_arn]
  }
}

resource "aws_iam_role_policy" "sfn" {
  name   = "invoke-worker"
  role   = aws_iam_role.sfn.id
  policy = data.aws_iam_policy_document.sfn.json
}

resource "aws_sfn_state_machine" "reminders" {
  name     = "${var.name}-reminders"
  role_arn = aws_iam_role.sfn.arn
  type     = "STANDARD"
  definition = templatefile("${path.module}/state_machine.asl.json.tftpl", {
    worker_arn          = local.worker_arn
    answer_wait_seconds = var.answer_wait_seconds
    retry_after_seconds = var.retry_after_seconds
  })
  tags = var.tags
}
