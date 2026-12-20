# Call cap: waits, then stops the contact. agent-turn starts it for every
# transfer (DEMO_MAX_BRIDGE_SECONDS + ring time); vendor-events starts it when a
# shop answers (VENDOR_QA_MAX_SECONDS). Connect has no per-call time limit of its own.
data "aws_iam_policy_document" "sfn_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["states.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "call_cap" {
  name               = "${local.name}-call-cap"
  assume_role_policy = data.aws_iam_policy_document.sfn_assume.json
}

data "aws_iam_policy_document" "call_cap" {
  statement {
    actions   = ["connect:StopContact"]
    resources = local.connect_contacts
  }
}

resource "aws_iam_role_policy" "call_cap" {
  name   = "stop-contact"
  role   = aws_iam_role.call_cap.id
  policy = data.aws_iam_policy_document.call_cap.json
}

resource "aws_sfn_state_machine" "call_cap" {
  name     = "${local.name}-call-cap"
  role_arn = aws_iam_role.call_cap.arn
  type     = "STANDARD"

  definition = jsonencode({
    Comment = "Stop a Connect contact after a fixed number of seconds."
    StartAt = "Wait"
    States = {
      Wait = {
        Type        = "Wait"
        SecondsPath = "$.seconds"
        Next        = "Stop"
      }
      Stop = {
        Type     = "Task"
        Resource = "arn:${local.partition}:states:::aws-sdk:connect:stopContact"
        Parameters = {
          "InstanceId.$" = "$.instanceId"
          "ContactId.$"  = "$.contactId"
        }
        # The caller usually hung up already; StopContact then fails and that is fine.
        Catch = [{ ErrorEquals = ["States.ALL"], Next = "Done" }]
        End   = true
      }
      Done = { Type = "Succeed" }
    }
  })
}
