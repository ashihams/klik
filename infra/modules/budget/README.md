# budget

Stage 1. One monthly cost budget of 10 USD for the whole account. Alerts fire at 50, 80, and 100 percent of actual spend.

The alert email comes from `budget_alert_email` in the demo environment. Copy `terraform.tfvars.example` to `terraform.tfvars` and set a real address before apply. `terraform.tfvars` is gitignored.

Budgets is an account-level API. This module uses the same AWS provider as the rest of the demo stack.
