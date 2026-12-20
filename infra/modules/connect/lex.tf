data "aws_iam_policy_document" "lex_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lexv2.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "lex" {
  name               = "${var.name}-lex"
  assume_role_policy = data.aws_iam_policy_document.lex_assume.json
  tags               = var.tags
}

# Lex needs Polly for the bot's spoken replies.
data "aws_iam_policy_document" "lex" {
  statement {
    actions   = ["polly:SynthesizeSpeech"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "lex" {
  name   = "${var.name}-lex-polly"
  role   = aws_iam_role.lex.id
  policy = data.aws_iam_policy_document.lex.json
}

resource "aws_lexv2models_bot" "this" {
  name                        = "${var.name}-bot"
  description                 = "Klikn Hindi voice assistant on Amazon Connect."
  role_arn                    = aws_iam_role.lex.arn
  idle_session_ttl_in_seconds = 300
  type                        = "Bot"
  tags                        = var.tags

  data_privacy {
    child_directed = false
  }

  depends_on = [aws_iam_role_policy.lex]
}

resource "aws_lexv2models_bot_locale" "this" {
  for_each = var.lex_locales

  bot_id                           = aws_lexv2models_bot.this.id
  bot_version                      = "DRAFT"
  locale_id                        = each.key
  n_lu_intent_confidence_threshold = var.nlu_confidence_threshold

  voice_settings {
    voice_id = each.value.voice_id
    engine   = each.value.engine
  }
}

# Every intent hands the dialog and fulfillment to the Lambda code hook set on
# the bot alias (scripts/connect/release-bot.sh).
resource "aws_lexv2models_intent" "this" {
  for_each = local.intent_locales

  bot_id      = aws_lexv2models_bot.this.id
  bot_version = aws_lexv2models_bot_locale.this[each.value.locale].bot_version
  locale_id   = aws_lexv2models_bot_locale.this[each.value.locale].locale_id
  name        = each.value.intent

  dynamic "sample_utterance" {
    for_each = each.value.utterances
    content {
      utterance = sample_utterance.value
    }
  }

  dialog_code_hook {
    enabled = true
  }

  fulfillment_code_hook {
    enabled = true
  }
}
