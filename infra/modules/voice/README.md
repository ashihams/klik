# voice

Stage 6. ECR repository, ECS Fargate service, and an optional public ALB.

`voice_desired_count` defaults to 0. `enable_alb` defaults to false so local runs can use ngrok. When `enable_alb` is true, `domain_name` is required and the listener is HTTPS on 443. The target group health check is `/healthz`, deregistration delay is 30 seconds, and the idle timeout is 3600 seconds.

The image push is a `terraform_data` local-exec of `scripts/push-image.sh`, triggered by `image_tag`. Log retention is 3 days.

The task role can read `/klikn/*` and invoke Nova 2 Sonic with `bedrock:InvokeModel` and `bedrock:InvokeModelWithBidirectionalStream` on the configured model ARN in `bedrock_region`. The Bedrock API documents `bedrock:InvokeModel` as the permission for `InvokeModelWithBidirectionalStream`.

Stage 4 adds `geo-places:SearchText`, `geo-places:GetPlace`, `geo-places:Geocode`, `geo-routes:CalculateRoutes`, `geo-routes:CalculateRouteMatrix`, `translate:TranslateText`, and `dynamodb:GetItem` on the users table. Amazon Location Places and Routes need IAM on `provider/default` and no extra Terraform resource.

Stage 5 adds vendor-check table access, including the `vendorCallSid` index, and SQS receive/delete on the call-events queue.

Stage 6 adds `dynamodb:GetItem` and `dynamodb:Query` on the contacts table.

Stage 7 adds reminders and call-sessions table access, `scheduler:CreateSchedule` and `scheduler:DeleteSchedule` on the reminder group, `iam:PassRole` on the scheduler invoke role, and `states:SendTaskSuccess` on the reminder state machine.

Stage 8 adds `dynamodb:GetItem`, `PutItem`, `UpdateItem`, and `DeleteItem` on the nav sessions table.
