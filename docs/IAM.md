# IAM roles

Every role below is created by Terraform. App code does not create roles.

## Voice execution role (`klikn-demo-voice-execution`)

Assumed by `ecs-tasks.amazonaws.com`.

- `ecr:GetAuthorizationToken` on `*`
- `ecr:BatchCheckLayerAvailability`, `ecr:GetDownloadUrlForLayer`, `ecr:BatchGetImage` on the voice repository
- `logs:CreateLogStream`, `logs:PutLogEvents` on `/klikn/demo/voice`

## Voice task role (`klikn-demo-voice-task`)

Assumed by `ecs-tasks.amazonaws.com`.

- Attached managed policy `klikn-demo-read-klikn-parameters`: `ssm:GetParameter`, `ssm:GetParameters`, `ssm:GetParametersByPath` on `parameter/klikn/*`
- `kms:Decrypt` on the AWS managed SSM key
- `bedrock:InvokeModel`, `bedrock:InvokeModelWithBidirectionalStream` on the configured Nova 2 Sonic model
- `geo-places:SearchText`, `geo-places:GetPlace`, `geo-places:Geocode` on the default geo-places provider
- `geo-routes:CalculateRoutes`, `geo-routes:CalculateRouteMatrix` on the default geo-routes provider
- `translate:TranslateText` on `*`
- `dynamodb:GetItem`, `dynamodb:UpdateItem` on the users table
- `dynamodb:GetItem`, `dynamodb:PutItem`, `dynamodb:UpdateItem`, `dynamodb:Query` on vendor_checks and its `vendorCallSid` index
- `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:GetQueueAttributes` on the call-events queue
- `dynamodb:GetItem`, `dynamodb:Query` on contacts
- `dynamodb:GetItem`, `dynamodb:PutItem`, `dynamodb:UpdateItem`, `dynamodb:Query`, `dynamodb:DeleteItem` on reminders, the reminders `status-fireAtUtc` index, and call_sessions
- `scheduler:CreateSchedule`, `scheduler:DeleteSchedule`, `scheduler:GetSchedule` on the `klikn-reminders` group
- `iam:PassRole` on the reminder scheduler role, only when passed to `scheduler.amazonaws.com`
- `states:SendTaskSuccess`, `states:SendTaskFailure` on the reminder state machine
- `dynamodb:GetItem`, `dynamodb:PutItem`, `dynamodb:UpdateItem`, `dynamodb:DeleteItem` on nav_sessions
- `cloudwatch:PutMetricData` on `*`

## API Lambda role (`klikn-demo-twilio-lambda`)

Assumed by `lambda.amazonaws.com`. Shared by the voice and status Lambdas.

- `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` on `/aws/lambda/klikn-demo-*`
- `ssm:GetParameter` on `/klikn/twilio/auth_token`
- `kms:Decrypt` on the AWS managed SSM key
- `sqs:SendMessage` on the call-events queue
- `dynamodb:GetItem` on call_sessions and reminders
- `states:SendTaskSuccess`, `states:SendTaskFailure` on the reminder state machine

## Reminder worker role (`klikn-demo-reminder-worker`)

Assumed by `lambda.amazonaws.com`.

- `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` on the worker log group
- `dynamodb:GetItem`, `dynamodb:PutItem`, `dynamodb:UpdateItem`, `dynamodb:Query` on reminders, the reminders status index, and call_sessions
- `ssm:GetParameter` on `/klikn/twilio/auth_token` and `/klikn/twilio/account_sid`
- `kms:Decrypt` on the AWS managed SSM key
- `states:StartExecution` on the reminder state machine

## Reminder scheduler role (`klikn-demo-reminder-scheduler`)

Assumed by `scheduler.amazonaws.com`.

- `lambda:InvokeFunction` on the reminder worker

## Reminder Step Functions role (`klikn-demo-reminder-sfn`)

Assumed by `states.amazonaws.com`.

- `lambda:InvokeFunction` on the reminder worker

## Budget, SNS, and dashboard

The monthly budget notifies `budget_alert_email` directly. Stage 10 alarms publish to the observability SNS topic, which emails the same address. CloudWatch dashboards and alarms do not use an extra application role.
