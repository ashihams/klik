output "api_url" {
  description = "HTTP API base URL."
  value       = aws_apigatewayv2_api.this.api_endpoint
}

output "voice_webhook_url" {
  description = "Twilio incoming voice webhook."
  value       = "${aws_apigatewayv2_api.this.api_endpoint}/twilio/voice"
}

output "lambda_role_name" {
  description = "Shared Twilio Lambda role name."
  value       = aws_iam_role.lambda.name
}
