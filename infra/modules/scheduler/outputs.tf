output "schedule_group_name" {
  description = "EventBridge Scheduler group for one-time reminder schedules."
  value       = aws_scheduler_schedule_group.reminders.name
}

output "worker_arn" {
  description = "Reminder worker Lambda ARN."
  value       = aws_lambda_function.worker.arn
}

output "scheduler_role_arn" {
  description = "Role EventBridge Scheduler assumes to invoke the reminder worker."
  value       = aws_iam_role.scheduler.arn
}

output "state_machine_arn" {
  description = "Reminder retry state machine ARN."
  value       = aws_sfn_state_machine.reminders.arn
}
