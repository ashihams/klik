output "schedule_group_name" {
  description = "EventBridge Scheduler group for one-time reminder schedules."
  value       = aws_scheduler_schedule_group.reminders.name
}

output "schedule_group_arn" {
  description = "Schedule group ARN, for CreateSchedule and DeleteSchedule permissions."
  value       = aws_scheduler_schedule_group.reminders.arn
}

output "worker_arn" {
  description = "Reminder worker Lambda ARN, built from its name so callers do not depend on the function."
  value       = local.worker_arn
}

output "worker_function_name" {
  description = "Reminder worker Lambda name."
  value       = aws_lambda_function.worker.function_name
}

output "scheduler_role_arn" {
  description = "Role EventBridge Scheduler assumes to invoke the reminder worker."
  value       = aws_iam_role.scheduler.arn
}

output "state_machine_arn" {
  description = "Reminder retry state machine ARN."
  value       = aws_sfn_state_machine.reminders.arn
}
