output "voice_desired_count" {
  description = "Desired task count. Stage 2 attaches this to the ECS service."
  value       = var.voice_desired_count
}

output "tags" {
  description = "Tags this module will apply once it has resources."
  value = merge(
    {
      project = var.project
      env     = var.env
    },
    var.tags,
  )
}
