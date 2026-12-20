output "table_names" {
  description = "Logical table name to DynamoDB table name."
  value       = { for name, table in aws_dynamodb_table.this : name => table.name }
}

output "table_arns" {
  description = "Logical table name to DynamoDB table ARN."
  value       = { for name, table in aws_dynamodb_table.this : name => table.arn }
}

output "logs_bucket_name" {
  description = "Logs bucket name."
  value       = aws_s3_bucket.logs.bucket
}

output "logs_bucket_arn" {
  description = "Logs bucket ARN."
  value       = aws_s3_bucket.logs.arn
}
