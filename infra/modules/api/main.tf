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
  name = "${var.project}-${var.env}"
  public_api_url = (
    var.public_api_url != "" && var.public_api_url != "unset"
    ? var.public_api_url
    : aws_apigatewayv2_api.this.api_endpoint
  )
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
  name               = "${local.name}-twilio-lambda"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
  tags               = var.tags
}

data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}
data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

data "aws_iam_policy_document" "lambda" {
  statement {
    actions = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = ["arn:${data.aws_partition.current.partition}:logs:${var.app_region}:${data.aws_caller_identity.current.account_id}:log-group:/aws/lambda/${local.name}-*"]
  }

  statement {
    actions   = ["ssm:GetParameter"]
    resources = ["arn:${data.aws_partition.current.partition}:ssm:${var.app_region}:${data.aws_caller_identity.current.account_id}:parameter/klikn/twilio/auth_token"]
  }

  statement {
    actions   = ["kms:Decrypt"]
    resources = [data.aws_kms_alias.ssm.target_key_arn]
  }

  statement {
    actions   = ["sqs:SendMessage"]
    resources = [var.call_events_queue_arn]
  }
}

resource "aws_iam_role_policy" "lambda" {
  name   = "${local.name}-twilio-lambda"
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda.json
}

resource "aws_cloudwatch_log_group" "voice" {
  name              = "/aws/lambda/${local.name}-twilio-voice"
  retention_in_days = 3
  tags              = var.tags
}

resource "aws_cloudwatch_log_group" "status" {
  name              = "/aws/lambda/${local.name}-twilio-status"
  retention_in_days = 3
  tags              = var.tags
}

resource "aws_lambda_function" "voice" {
  function_name    = "${local.name}-twilio-voice"
  role             = aws_iam_role.lambda.arn
  handler          = "twilio-voice.handler"
  runtime          = "nodejs20.x"
  filename         = var.voice_zip_path
  source_code_hash = filebase64sha256(var.voice_zip_path)
  memory_size      = 256
  timeout          = 10

  environment {
    variables = {
      APP_REGION              = var.app_region
      PUBLIC_API_URL          = local.public_api_url
      PUBLIC_VOICE_WSS_URL    = var.public_voice_wss_url
      TWILIO_AUTH_TOKEN_PARAM = "/klikn/twilio/auth_token"
    }
  }

  depends_on = [aws_cloudwatch_log_group.voice]
  tags       = var.tags
}

resource "aws_lambda_function" "status" {
  function_name    = "${local.name}-twilio-status"
  role             = aws_iam_role.lambda.arn
  handler          = "twilio-status.handler"
  runtime          = "nodejs20.x"
  filename         = var.status_zip_path
  source_code_hash = filebase64sha256(var.status_zip_path)
  memory_size      = 256
  timeout          = 10

  environment {
    variables = {
      APP_REGION              = var.app_region
      PUBLIC_API_URL          = local.public_api_url
      TWILIO_AUTH_TOKEN_PARAM = "/klikn/twilio/auth_token"
      CALL_EVENTS_QUEUE_URL   = var.call_events_queue_url
      TABLE_REMINDERS         = var.reminders_table_name
      TABLE_CALL_SESSIONS     = var.call_sessions_table_name
    }
  }

  depends_on = [aws_cloudwatch_log_group.status]
  tags       = var.tags
}

resource "aws_apigatewayv2_api" "this" {
  name          = "${local.name}-api"
  protocol_type = "HTTP"
  tags          = var.tags
}

resource "aws_apigatewayv2_integration" "voice" {
  api_id                 = aws_apigatewayv2_api.this.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.voice.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_integration" "status" {
  api_id                 = aws_apigatewayv2_api.this.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.status.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "voice" {
  api_id    = aws_apigatewayv2_api.this.id
  route_key = "POST /twilio/voice"
  target    = "integrations/${aws_apigatewayv2_integration.voice.id}"
}

resource "aws_apigatewayv2_route" "status" {
  api_id    = aws_apigatewayv2_api.this.id
  route_key = "POST /twilio/status"
  target    = "integrations/${aws_apigatewayv2_integration.status.id}"
}

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.this.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_burst_limit = 40
    throttling_rate_limit  = 20
  }

  tags = var.tags
}

resource "aws_lambda_permission" "voice" {
  statement_id  = "AllowApiGatewayVoice"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.voice.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.this.execution_arn}/*/*"
}

resource "aws_lambda_permission" "status" {
  statement_id  = "AllowApiGatewayStatus"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.status.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.this.execution_arn}/*/*"
}
