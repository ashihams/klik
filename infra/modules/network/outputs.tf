output "vpc_id" {
  description = "VPC id."
  value       = aws_vpc.this.id
}

output "public_subnet_ids" {
  description = "Public subnet ids, one per availability zone."
  value       = [for subnet in aws_subnet.public : subnet.id]
}

output "alb_security_group_id" {
  description = "Security group for the voice load balancer."
  value       = aws_security_group.alb.id
}

output "task_security_group_id" {
  description = "Security group for the voice task."
  value       = aws_security_group.task.id
}
