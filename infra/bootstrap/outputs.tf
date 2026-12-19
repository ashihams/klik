output "state_bucket_name" {
  description = "S3 bucket that holds demo Terraform state. Copy this into infra/environments/demo/backend.tf."
  value       = aws_s3_bucket.state.bucket
}

output "state_bucket_region" {
  description = "Region of the state bucket."
  value       = var.app_region
}

output "state_bucket_arn" {
  description = "ARN of the state bucket."
  value       = aws_s3_bucket.state.arn
}
