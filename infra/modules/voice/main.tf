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
  name = "${var.project}-${var.env}-voice"
}

resource "aws_ecr_repository" "voice" {
  name                 = local.name
  force_delete         = true
  image_tag_mutability = "MUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = var.tags
}

resource "terraform_data" "image" {
  triggers_replace = [var.image_tag, aws_ecr_repository.voice.repository_url]

  provisioner "local-exec" {
    command = "sh \"${abspath("${path.root}/../../..")}/scripts/push-image.sh\" ${aws_ecr_repository.voice.repository_url} ${var.image_tag} ${var.app_region}"
  }
}

resource "aws_cloudwatch_log_group" "voice" {
  name              = "/klikn/${var.env}/voice"
  retention_in_days = 3
  tags              = var.tags
}

resource "aws_ecs_cluster" "voice" {
  name = local.name
  tags = var.tags
}

data "aws_iam_policy_document" "ecs_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "${local.name}-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
  tags               = var.tags
}

data "aws_iam_policy_document" "execution" {
  statement {
    actions = [
      "ecr:GetAuthorizationToken",
    ]
    resources = ["*"]
  }

  statement {
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:GetDownloadUrlForLayer",
      "ecr:BatchGetImage",
    ]
    resources = [aws_ecr_repository.voice.arn]
  }

  statement {
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = ["${aws_cloudwatch_log_group.voice.arn}:*"]
  }
}

resource "aws_iam_role_policy" "execution" {
  name   = "${local.name}-execution"
  role   = aws_iam_role.execution.id
  policy = data.aws_iam_policy_document.execution.json
}

resource "aws_iam_role" "task" {
  name               = "${local.name}-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
  tags               = var.tags
}

resource "aws_iam_role_policy_attachment" "task_ssm" {
  role       = aws_iam_role.task.name
  policy_arn = var.read_parameters_policy_arn
}

data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

data "aws_iam_policy_document" "task_ssm_decrypt" {
  statement {
    actions   = ["kms:Decrypt"]
    resources = [data.aws_kms_alias.ssm.target_key_arn]
  }
}

resource "aws_iam_role_policy" "task_ssm_decrypt" {
  name   = "${local.name}-ssm-decrypt"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_ssm_decrypt.json
}

data "aws_partition" "current" {}

data "aws_iam_policy_document" "task_bedrock" {
  statement {
    actions = [
      "bedrock:InvokeModel",
      "bedrock:InvokeModelWithBidirectionalStream",
    ]
    resources = [
      "arn:${data.aws_partition.current.partition}:bedrock:${var.bedrock_region}::foundation-model/${var.nova_sonic_model_id}",
    ]
  }
}

resource "aws_iam_role_policy" "task_bedrock" {
  name   = "${local.name}-bedrock"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_bedrock.json
}

data "aws_iam_policy_document" "task_maps" {
  statement {
    actions = [
      "geo-places:SearchText",
      "geo-places:GetPlace",
      "geo-places:Geocode",
    ]
    resources = [
      "arn:${data.aws_partition.current.partition}:geo-places:${var.app_region}::provider/default",
    ]
  }

  statement {
    actions = [
      "geo-routes:CalculateRoutes",
      "geo-routes:CalculateRouteMatrix",
    ]
    resources = [
      "arn:${data.aws_partition.current.partition}:geo-routes:${var.app_region}::provider/default",
    ]
  }

  statement {
    actions   = ["translate:TranslateText"]
    resources = ["*"]
  }

  statement {
    actions   = ["dynamodb:GetItem", "dynamodb:UpdateItem"]
    resources = [var.users_table_arn]
  }
}

data "aws_iam_policy_document" "task_metrics" {
  statement {
    actions   = ["cloudwatch:PutMetricData"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "task_metrics" {
  name   = "${local.name}-metrics"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_metrics.json
}

resource "aws_iam_role_policy" "task_maps" {
  name   = "${local.name}-maps"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_maps.json
}

data "aws_iam_policy_document" "task_vendor" {
  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:Query",
    ]
    resources = [
      var.vendor_checks_table_arn,
      "${var.vendor_checks_table_arn}/index/vendorCallSid",
    ]
  }

  statement {
    actions = [
      "sqs:ReceiveMessage",
      "sqs:DeleteMessage",
      "sqs:GetQueueAttributes",
    ]
    resources = [var.call_events_queue_arn]
  }
}

resource "aws_iam_role_policy" "task_vendor" {
  name   = "${local.name}-vendor"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_vendor.json
}

data "aws_iam_policy_document" "task_contacts" {
  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:Query",
    ]
    resources = [var.contacts_table_arn]
  }
}

resource "aws_iam_role_policy" "task_contacts" {
  name   = "${local.name}-contacts"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_contacts.json
}

data "aws_caller_identity" "current" {}

data "aws_iam_policy_document" "task_reminders" {
  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:Query",
      "dynamodb:DeleteItem",
    ]
    resources = [
      var.reminders_table_arn,
      "${var.reminders_table_arn}/index/status-fireAtUtc",
      var.call_sessions_table_arn,
    ]
  }

  statement {
    actions = [
      "scheduler:CreateSchedule",
      "scheduler:DeleteSchedule",
      "scheduler:GetSchedule",
    ]
    resources = [
      "arn:${data.aws_partition.current.partition}:scheduler:${var.app_region}:${data.aws_caller_identity.current.account_id}:schedule/${var.schedule_group_name}/*",
      "arn:${data.aws_partition.current.partition}:scheduler:${var.app_region}:${data.aws_caller_identity.current.account_id}:schedule-group/${var.schedule_group_name}",
    ]
  }

  statement {
    actions   = ["iam:PassRole"]
    resources = [var.scheduler_role_arn]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["scheduler.amazonaws.com"]
    }
  }

  statement {
    actions = [
      "states:SendTaskSuccess",
      "states:SendTaskFailure",
    ]
    resources = [var.state_machine_arn]
  }
}

resource "aws_iam_role_policy" "task_reminders" {
  name   = "${local.name}-reminders"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_reminders.json
}

data "aws_iam_policy_document" "task_nav" {
  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:DeleteItem",
    ]
    resources = [var.nav_sessions_table_arn]
  }
}

resource "aws_iam_role_policy" "task_nav" {
  name   = "${local.name}-nav"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task_nav.json
}

resource "aws_ecs_task_definition" "voice" {
  family                   = local.name
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  container_definitions = jsonencode([
    {
      name      = "voice"
      image     = "${aws_ecr_repository.voice.repository_url}:${var.image_tag}"
      essential = true
      portMappings = [
        {
          containerPort = 8080
          protocol      = "tcp"
        }
      ]
      environment = [
        for key, value in var.container_environment : {
          name  = key
          value = value
        }
      ]
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.voice.name
          awslogs-region        = var.app_region
          awslogs-stream-prefix = "voice"
        }
      }
    }
  ])

  depends_on = [terraform_data.image]
  tags       = var.tags
}

resource "aws_acm_certificate" "voice" {
  count = var.enable_alb ? 1 : 0

  domain_name       = var.domain_name
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
    precondition {
      condition     = var.domain_name != ""
      error_message = "domain_name is required when enable_alb is true."
    }
  }

  tags = var.tags
}

resource "aws_route53_record" "cert" {
  for_each = var.enable_alb && var.route53_zone_id != "" ? {
    for option in aws_acm_certificate.voice[0].domain_validation_options : option.domain_name => {
      name   = option.resource_record_name
      type   = option.resource_record_type
      record = option.resource_record_value
    }
  } : {}

  zone_id = var.route53_zone_id
  name    = each.value.name
  type    = each.value.type
  records = [each.value.record]
  ttl     = 60
}

resource "aws_acm_certificate_validation" "voice" {
  count = var.enable_alb && var.route53_zone_id != "" ? 1 : 0

  certificate_arn         = aws_acm_certificate.voice[0].arn
  validation_record_fqdns = [for record in aws_route53_record.cert : record.fqdn]
}

resource "aws_lb" "voice" {
  count = var.enable_alb ? 1 : 0

  name               = local.name
  load_balancer_type = "application"
  idle_timeout       = 3600
  security_groups    = [var.alb_security_group_id]
  subnets            = var.public_subnet_ids
  tags               = var.tags
}

resource "aws_lb_target_group" "voice" {
  count = var.enable_alb ? 1 : 0

  name                 = local.name
  port                 = 8080
  protocol             = "HTTP"
  vpc_id               = var.vpc_id
  target_type          = "ip"
  deregistration_delay = 30

  health_check {
    path = "/healthz"
  }

  stickiness {
    type    = "lb_cookie"
    enabled = false
  }

  tags = var.tags
}

resource "aws_lb_listener" "https" {
  count = var.enable_alb ? 1 : 0

  load_balancer_arn = aws_lb.voice[0].arn
  port              = 443
  protocol          = "HTTPS"
  certificate_arn   = var.route53_zone_id != "" ? aws_acm_certificate_validation.voice[0].certificate_arn : aws_acm_certificate.voice[0].arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.voice[0].arn
  }
}

resource "aws_ecs_service" "voice" {
  name            = local.name
  cluster         = aws_ecs_cluster.voice.id
  task_definition = aws_ecs_task_definition.voice.arn
  desired_count   = var.voice_desired_count
  launch_type     = "FARGATE"

  health_check_grace_period_seconds = 60

  network_configuration {
    subnets          = var.public_subnet_ids
    security_groups  = [var.task_security_group_id]
    assign_public_ip = true
  }

  dynamic "load_balancer" {
    for_each = var.enable_alb ? [1] : []
    content {
      target_group_arn = aws_lb_target_group.voice[0].arn
      container_name   = "voice"
      container_port   = 8080
    }
  }

  depends_on = [aws_lb_listener.https]
  tags       = var.tags
}
