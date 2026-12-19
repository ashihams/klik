output "budget_id" {
  description = "Id of the monthly cost budget."
  value       = aws_budgets_budget.monthly.id
}

output "alert_email" {
  description = "Email subscribed to the budget alerts."
  value       = var.alert_email
}
