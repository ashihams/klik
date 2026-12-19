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
