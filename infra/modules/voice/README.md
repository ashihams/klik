# voice

Stage 2. ECR repository, ECS Fargate service, and an optional public ALB.

`voice_desired_count` defaults to 0. `enable_alb` defaults to false so local echo can run behind ngrok. When `enable_alb` is true, `domain_name` is required and the listener is HTTPS on 443. The target group health check is `/healthz`, deregistration delay is 30 seconds, and the idle timeout is 3600 seconds.

The image push is a `terraform_data` local-exec of `scripts/push-image.sh`, triggered by `image_tag`. Log retention is 3 days.

The task role can read `/klikn/*`. Bedrock streaming permission is added in Stage 3.
