output "read_policy_arn" {
  description = "IAM policy that can read /klikn/* parameters."
  value       = aws_iam_policy.read_klikn.arn
}

output "read_policy_json" {
  description = "IAM policy document for ssm:GetParameter on /klikn/*."
  value       = data.aws_iam_policy_document.read_klikn.json
}

output "secret_parameter_names" {
  description = "SecureString parameter names. Values are set outside Terraform."
  value       = sort(tolist(local.secret_names))
}

output "kill_switch_parameter_name" {
  description = "Name of the kill-switch parameter."
  value       = aws_ssm_parameter.kill_switch.name
}
