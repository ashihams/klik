# IAM roles

Every role below is created by Terraform in `infra/environments/connect` (names start with `klikn-connect-`). App code does not create roles. Every Lambda role also has `logs:CreateLogStream` and `logs:PutLogEvents` on its own log group.

## agent-turn and vendor-events (`klikn-connect-agent-turn`, `klikn-connect-vendor-events`)

Assumed by `lambda.amazonaws.com`. Same policy, because both build the turn engine.

- `dynamodb:GetItem`, `dynamodb:UpdateItem` on users (profile, PIN lockout, daily counters)
- `dynamodb:Query`, `dynamodb:GetItem` on contacts
- `dynamodb:Query`, `dynamodb:GetItem`, `dynamodb:PutItem` on reminders
- `dynamodb:GetItem`, `dynamodb:PutItem` on nav_sessions, call_sessions and vendor_checks
- `bedrock:InvokeModel` on the `agent_model_id` foundation model (and its inference profile, if one is used)
- `geo-places:SearchText`, `geo-places:GetPlace`, `geo-places:Geocode` and `geo-routes:CalculateRoutes`, `geo-routes:CalculateRouteMatrix` on the default providers
- `connect:StartOutboundVoiceContact`, `connect:StopContact`, `connect:DescribeContact` on the Connect instance and its contacts
- `states:StartExecution` on the call-cap state machine
- `scheduler:CreateSchedule`, `scheduler:DeleteSchedule` on schedules in the reminders group
- `iam:PassRole` on the reminder scheduler role
- `ssm:GetParameter` on `/klikn/connect/kill_switch`

Lex invokes agent-turn through a resource policy scoped to the bot's aliases. Connect invokes vendor-events through a resource policy scoped to the instance.

## profile-lookup (`klikn-connect-profile-lookup`)

- `dynamodb:GetItem` on users, `dynamodb:Query` on contacts

## reminder-result (`klikn-connect-reminder-result`)

- `dynamodb:GetItem`, `dynamodb:PutItem` on reminders
- `scheduler:CreateSchedule` on schedules in the reminders group (snooze), `iam:PassRole` on the scheduler role
- `states:SendTaskSuccess` on the reminder state machine

## Reminder worker (`klikn-connect-reminder-worker`)

- `dynamodb:GetItem`, `dynamodb:PutItem` on reminders
- `states:StartExecution` on the reminder state machine
- `connect:StartOutboundVoiceContact` on the Connect instance

## Reminder scheduler role (`klikn-connect-reminder-scheduler`)

Assumed by `scheduler.amazonaws.com` (same account only).

- `lambda:InvokeFunction` on the reminder worker

## Reminder state machine role (`klikn-connect-reminder-sfn`)

Assumed by `states.amazonaws.com`.

- `lambda:InvokeFunction` on the reminder worker

## Call-cap state machine role (`klikn-connect-call-cap`)

Assumed by `states.amazonaws.com`.

- `connect:StopContact` on the Connect instance and its contacts

## Lex role (`klikn-connect-lex`)

Assumed by `lexv2.amazonaws.com` (same account only).

- `polly:SynthesizeSpeech`

## Budget and alarms

The monthly budget emails `alert_email` directly. Lambda error alarms and the reminder state machine failure alarm publish to SNS topic `klikn-connect-alarms`, which emails the same address. No application role is involved.
