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

data "aws_iam_policy_document" "fulfillment" {
  statement {
    actions   = ["dynamodb:GetItem"]
    resources = [module.data.table_arns.users]
  }

  statement {
    actions   = ["dynamodb:Query", "dynamodb:GetItem"]
    resources = [module.data.table_arns.contacts]
  }

  statement {
    actions = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"]
    resources = [
      module.data.table_arns.nav_sessions,
      module.data.table_arns.call_log,
    ]
  }

  statement {
    actions   = ["dynamodb:Query", "dynamodb:PutItem", "dynamodb:UpdateItem"]
    resources = [module.data.table_arns.reminders]
  }

  statement {
    actions = ["geo-places:SearchText", "geo-places:GetPlace", "geo-places:Geocode"]
    resources = [
      "arn:${local.partition}:geo-places:${var.region}::provider/default",
    ]
  }

  statement {
    actions = ["geo-routes:CalculateRoutes", "geo-routes:CalculateRouteMatrix"]
    resources = [
      "arn:${local.partition}:geo-routes:${var.region}::provider/default",
    ]
  }
}

resource "aws_iam_role_policy" "fulfillment" {
  name   = "data-and-maps"
  role   = aws_iam_role.lambda["fulfillment"].id
  policy = data.aws_iam_policy_document.fulfillment.json
}

resource "aws_lambda_function" "this" {
  for_each = local.lambdas

  function_name    = "${local.name}-${each.key}"
  role             = aws_iam_role.lambda[each.key].arn
  handler          = "${each.key}.handler"
  runtime          = "nodejs20.x"
  filename         = "${local.zip_dir}/${each.key}.zip"
  source_code_hash = filebase64sha256("${local.zip_dir}/${each.key}.zip")
  memory_size      = 256
  timeout          = each.value.timeout

  environment {
    variables = each.value.env
  }

  depends_on = [aws_cloudwatch_log_group.lambda, aws_iam_role_policy.logs]
}

resource "aws_lambda_permission" "connect" {
  for_each = local.lambdas

  statement_id   = "AllowConnectInvoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.this[each.key].function_name
  principal      = "connect.amazonaws.com"
  source_account = local.account_id
  source_arn     = module.connect.instance_arn
}

resource "aws_lambda_permission" "lex" {
  statement_id   = "AllowLexAliasInvoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.this["fulfillment"].function_name
  principal      = "lexv2.amazonaws.com"
  source_account = local.account_id
  source_arn     = local.lex_alias_arns
}
