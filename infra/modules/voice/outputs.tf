output "ecr_repository_url" {
  description = "Voice image repository URL."
  value       = aws_ecr_repository.voice.repository_url
}

output "voice_desired_count" {
  description = "Configured desired count."
  value       = var.voice_desired_count
}

output "alb_dns_name" {
  description = "ALB DNS name, or empty when the ALB is disabled."
  value       = var.enable_alb ? aws_lb.voice[0].dns_name : ""
}

output "voice_wss_url" {
  description = "Public media stream URL when the ALB and domain are enabled."
  value       = var.enable_alb && var.domain_name != "" ? "wss://${var.domain_name}/media" : ""
}

output "certificate_validation_records" {
  description = "ACM DNS validation records when Route 53 is not managing them."
  value = var.enable_alb ? [
    for option in aws_acm_certificate.voice[0].domain_validation_options : {
      name  = option.resource_record_name
      type  = option.resource_record_type
      value = option.resource_record_value
    }
  ] : []
}
