# Runs the whole stack against mock providers: no AWS credentials, nothing is
# created. Catches dependency cycles, type errors in the Lex bot definition and
# wiring mistakes that `terraform validate` cannot see.
#   terraform -chdir=infra/environments/connect test

mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }

  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "111122223333"
    }
  }

  mock_data "aws_partition" {
    defaults = {
      partition = "aws"
    }
  }
}

mock_provider "awscc" {}

mock_provider "random" {}

variables {
  alert_email = "alerts@example.com"
}

run "wiring" {
  # apply only touches the mock providers, so computed ARNs are known.
  command = apply

  assert {
    condition = (
      toset(keys(module.connect.lex_code_hooks)) == toset(module.connect.lex_locale_ids) &&
      alltrue([for arn in values(module.connect.lex_code_hooks) : arn == aws_lambda_function.agent_turn.arn])
    )
    error_message = "Every Lex locale on the live alias must use agent-turn as its code hook."
  }

  assert {
    condition     = toset(module.connect.lex_locale_ids) == toset(["hi_IN", "en_IN"])
    error_message = "The bot must have the hi_IN and en_IN locales."
  }

  assert {
    condition     = aws_lambda_function.agent_turn.environment[0].variables.VENDOR_FLOW_PARAM == "/klikn/connect/vendor_flow_id"
    error_message = "agent-turn must read the vendor flow id from the SSM parameter that parameters.tf writes."
  }

  assert {
    condition     = aws_ssm_parameter.config["vendor_flow_id"].name == "/klikn/connect/vendor_flow_id"
    error_message = "The vendor flow id parameter name must match VENDOR_FLOW_PARAM."
  }

  assert {
    condition     = !contains(keys(aws_lambda_function.agent_turn.environment[0].variables), "VENDOR_FLOW_ID")
    error_message = "agent-turn must not take a flow id from its environment (dependency cycle)."
  }
}
