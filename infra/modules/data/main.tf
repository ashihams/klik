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

locals {
  prefix   = "${var.project}-${var.env}"
  capacity = jsondecode(file("${path.module}/capacity.json"))
  # Empty strings mean "not set" so every object has the same type.
  tables = {
    users = {
      hash_key  = "phone"
      range_key = ""
      ttl       = false
      gsi_name  = ""
      gsi_hash  = ""
      gsi_range = ""
    }
    contacts = {
      hash_key  = "phone"
      range_key = "contactId"
      ttl       = false
      gsi_name  = ""
      gsi_hash  = ""
      gsi_range = ""
    }
    reminders = {
      hash_key  = "phone"
      range_key = "reminderId"
      ttl       = false
      gsi_name  = "status-fireAtUtc"
      gsi_hash  = "status"
      gsi_range = "fireAtUtc"
    }
    call_sessions = {
      hash_key  = "callSid"
      range_key = ""
      ttl       = true
      gsi_name  = ""
      gsi_hash  = ""
      gsi_range = ""
    }
    nav_sessions = {
      hash_key  = "phone"
      range_key = ""
      ttl       = true
      gsi_name  = ""
      gsi_hash  = ""
      gsi_range = ""
    }
    vendor_checks = {
      hash_key  = "checkId"
      range_key = ""
      ttl       = true
      gsi_name  = "vendorCallSid"
      gsi_hash  = "vendorCallSid"
      gsi_range = ""
    }
    call_log = {
      hash_key  = "callSid"
      range_key = ""
      ttl       = false
      gsi_name  = ""
      gsi_hash  = ""
      gsi_range = ""
    }
  }
}

check "capacity_is_5_5" {
  assert {
    condition = alltrue([
      for item in values(local.capacity) : item.read == 5 && item.write == 5
    ])
    error_message = "Every DynamoDB table and GSI must be provisioned at 5 read and 5 write."
  }
}

resource "aws_dynamodb_table" "this" {
  for_each = local.tables

  name                        = "${local.prefix}-${replace(each.key, "_", "-")}"
  billing_mode                = "PROVISIONED"
  hash_key                    = each.value.hash_key
  range_key                   = each.value.range_key != "" ? each.value.range_key : null
  read_capacity               = local.capacity[each.key].read
  write_capacity              = local.capacity[each.key].write
  deletion_protection_enabled = false

  # AWS owned key. Omitting server_side_encryption keeps it off a customer-managed key.
  point_in_time_recovery {
    enabled = false
  }

  dynamic "attribute" {
    for_each = toset(compact([
      each.value.hash_key,
      each.value.range_key,
      each.value.gsi_hash,
      each.value.gsi_range,
    ]))
    content {
      name = attribute.value
      type = "S"
    }
  }

  dynamic "global_secondary_index" {
    for_each = each.value.gsi_name == "" ? [] : [each.value]
    content {
      name            = global_secondary_index.value.gsi_name
      hash_key        = global_secondary_index.value.gsi_hash
      range_key       = global_secondary_index.value.gsi_range != "" ? global_secondary_index.value.gsi_range : null
      projection_type = "ALL"
      read_capacity   = local.capacity["${each.key}_gsi"].read
      write_capacity  = local.capacity["${each.key}_gsi"].write
    }
  }

  dynamic "ttl" {
    for_each = each.value.ttl ? [1] : []
    content {
      attribute_name = "ttl"
      enabled        = true
    }
  }

  tags = merge(var.tags, {
    Name = "${local.prefix}-${replace(each.key, "_", "-")}"
  })
}

resource "aws_sqs_queue" "call_events_dlq" {
  name                    = "${local.prefix}-call-events-dlq"
  sqs_managed_sse_enabled = true

  tags = merge(var.tags, {
    Name = "${local.prefix}-call-events-dlq"
  })
}

resource "aws_sqs_queue" "call_events" {
  name                    = "${local.prefix}-call-events"
  sqs_managed_sse_enabled = true
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.call_events_dlq.arn
    maxReceiveCount     = 3
  })

  tags = merge(var.tags, {
    Name = "${local.prefix}-call-events"
  })
}

resource "aws_s3_bucket" "logs" {
  bucket        = "${local.prefix}-logs-${data.aws_caller_identity.current.account_id}"
  force_destroy = true

  tags = merge(var.tags, {
    Name = "${local.prefix}-logs"
  })
}

resource "aws_s3_bucket_public_access_block" "logs" {
  bucket                  = aws_s3_bucket.logs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "logs" {
  bucket = aws_s3_bucket.logs.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "logs" {
  bucket = aws_s3_bucket.logs.id

  rule {
    id     = "expire-after-7-days"
    status = "Enabled"

    filter {}

    expiration {
      days = 7
    }
  }
}
