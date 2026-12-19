# observability

Stage 10. CloudWatch dashboard, alarms, and the SNS email topic.

The dashboard shows active calls, turn latency, vendor-check outcomes, reminder success, and Fargate CPU and memory. Alarms cover ALB 5xx, DLQ depth, healthy hosts when the ALB is on and desired count is above zero, turn latency, and Bedrock errors. Alarm mail goes to the same address as the budget alert.
