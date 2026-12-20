output "vpc_id" {
  description = "VPC id."
  value       = aws_vpc.this.id
}

output "public_subnet_ids" {
  description = "Public subnet ids, one per availability zone."
  value       = [for subnet in aws_subnet.public : subnet.id]
}

output "private_subnet_ids" {
  description = "Private subnet ids behind the NAT gateway. Empty when enable_nat_gateway is false."
  value       = [for subnet in aws_subnet.private : subnet.id]
}

output "nat_gateway_id" {
  description = "NAT gateway id, or an empty string when enable_nat_gateway is false."
  value       = var.enable_nat_gateway ? aws_nat_gateway.this[0].id : ""
}

output "nat_public_ip" {
  description = "Fixed public IP the voice task uses for outbound traffic, or an empty string."
  value       = var.enable_nat_gateway ? aws_eip.nat[0].public_ip : ""
}

output "alb_security_group_id" {
  description = "Security group for the voice load balancer."
  value       = aws_security_group.alb.id
}

output "task_security_group_id" {
  description = "Security group for the voice task."
  value       = aws_security_group.task.id
}
