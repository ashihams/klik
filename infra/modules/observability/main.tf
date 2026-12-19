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
  name           = "${var.project}-${var.env}"
  alarm_alb      = var.enable_alb && var.alb_arn_suffix != ""
  alarm_hosts    = local.alarm_alb && var.voice_desired_count > 0
  dashboard_name = "${local.name}-ops"
}

resource "aws_sns_topic" "alarms" {
  name = "${local.name}-alarms"
  tags = var.tags
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_cloudwatch_log_metric_filter" "bedrock_errors" {
  name           = "${local.name}-bedrock-errors"
  log_group_name = var.voice_log_group_name
  pattern        = "Bedrock"

  metric_transformation {
    name      = "BedrockErrors"
    namespace = "Klikn"
    value     = "1"
  }
}

resource "aws_cloudwatch_dashboard" "ops" {
  dashboard_name = local.dashboard_name
  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          title  = "Active calls"
          region = data.aws_region.current.region
          stat   = "Maximum"
          period = 60
          metrics = [
            ["Klikn", "ActiveCalls", "Stage", "demo"]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          title  = "Turn latency"
          region = data.aws_region.current.region
          period = 60
          metrics = [
            ["Klikn", "TurnLatencyMs", "Stage", "demo", { stat = "p50" }],
            ["Klikn", "TurnLatencyMs", "Stage", "demo", { stat = "p95" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 12
        height = 6
        properties = {
          title  = "Vendor-check outcomes"
          region = data.aws_region.current.region
          stat   = "Sum"
          period = 300
          metrics = [
            ["Klikn", "VendorCheckSuccess", "Stage", "demo"],
            ["Klikn", "VendorCheckFailure", "Stage", "demo"]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 6
        width  = 12
        height = 6
        properties = {
          title  = "Reminder success"
          region = data.aws_region.current.region
          stat   = "Sum"
          period = 300
          metrics = [
            ["Klikn", "ReminderSuccess", "Stage", "demo"],
            ["Klikn", "ReminderFailure", "Stage", "demo"]
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 12
        width  = 12
        height = 6
        properties = {
          title  = "Fargate CPU and memory"
          region = data.aws_region.current.region
          stat   = "Average"
          period = 60
          metrics = [
            ["AWS/ECS", "CPUUtilization", "ClusterName", var.cluster_name, "ServiceName", var.service_name],
            ["AWS/ECS", "MemoryUtilization", "ClusterName", var.cluster_name, "ServiceName", var.service_name]
          ]
        }
      }
    ]
  })
}

data "aws_region" "current" {}

resource "aws_cloudwatch_metric_alarm" "alb_5xx" {
  count = local.alarm_alb ? 1 : 0

  alarm_name          = "${local.name}-alb-5xx"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "HTTPCode_ELB_5XX_Count"
  namespace           = "AWS/ApplicationELB"
  period              = 60
  statistic           = "Sum"
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  dimensions = {
    LoadBalancer = var.alb_arn_suffix
  }
  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "dlq_depth" {
  alarm_name          = "${local.name}-dlq-depth"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "ApproximateNumberOfMessagesVisible"
  namespace           = "AWS/SQS"
  period              = 60
  statistic           = "Maximum"
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  dimensions = {
    QueueName = var.dlq_name
  }
  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "running_tasks" {
  count = local.alarm_hosts ? 1 : 0

  alarm_name          = "${local.name}-running-tasks"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 1
  metric_name         = "HealthyHostCount"
  namespace           = "AWS/ApplicationELB"
  period              = 60
  statistic           = "Minimum"
  threshold           = 1
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  dimensions = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = var.target_group_arn_suffix
  }
  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "latency" {
  alarm_name          = "${local.name}-turn-latency"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "TurnLatencyMs"
  namespace           = "Klikn"
  period              = 60
  extended_statistic  = "p95"
  threshold           = 2500
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  dimensions = {
    Stage = "demo"
  }
  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "bedrock_errors" {
  alarm_name          = "${local.name}-bedrock-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "BedrockErrors"
  namespace           = "Klikn"
  period              = 60
  statistic           = "Sum"
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  tags                = var.tags
}
