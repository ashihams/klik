output "table_names" {
  description = "Logical table name to DynamoDB table name."
  value       = { for name, table in aws_dynamodb_table.this : name => table.name }
}

output "table_arns" {
  description = "Logical table name to DynamoDB table ARN."
  value       = { for name, table in aws_dynamodb_table.this : name => table.arn }
}

output "call_events_queue_url" {
  description = "URL of the call-events queue."
  value       = aws_sqs_queue.call_events.url
}

output "call_events_queue_arn" {
  description = "ARN of the call-events queue."
  value       = aws_sqs_queue.call_events.arn
}

output "call_events_dlq_arn" {
  description = "ARN of the call-events dead-letter queue."
  value       = aws_sqs_queue.call_events_dlq.arn
}

output "call_events_dlq_name" {
  description = "Name of the call-events dead-letter queue."
  value       = aws_sqs_queue.call_events_dlq.name
}

output "logs_bucket_name" {
  description = "Logs bucket name."
  value       = aws_s3_bucket.logs.bucket
}

output "logs_bucket_arn" {
  description = "Logs bucket ARN."
  value       = aws_s3_bucket.logs.arn
}
