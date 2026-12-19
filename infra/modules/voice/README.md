# voice

Stage 2. ECR, ECS Fargate, ALB, and the voice task role.

Stage 1 only accepts `voice_desired_count` (default 0) so `scripts/voice-up.sh`, `scripts/voice-down.sh`, and `scripts/kill-switch.sh` have a variable to set. The service itself is created in Stage 2.
