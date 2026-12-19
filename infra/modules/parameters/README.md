# parameters

Stage 1. SSM parameters under `/klikn/*` and an IAM policy that can read them.

SecureString parameters are created with the placeholder `replace-me`. Terraform ignores later changes to `value`, so `scripts/set-secrets.sh` can overwrite them without putting the real secret in a future plan. The placeholder is still in state from the first apply.

String parameters hold table names, the queue URL, public URLs, the model id, the voice id, and the regions. `/klikn/config/kill_switch` starts as `false` and is also ignored after create, so `scripts/kill-switch.sh` is not undone by the next apply.

The read policy allows `ssm:GetParameter`, `ssm:GetParameters`, and `ssm:GetParametersByPath` on `parameter/klikn/*`.
