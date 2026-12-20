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

# The hashicorp/aws provider cannot build a Lex V2 locale, create a bot alias or
# associate a Lex V2 alias with Connect, so the bot uses the hashicorp/awscc
# provider (Cloud Control API), which can.
locals {
  # One free-form slot. agent-turn answers every turn by eliciting it again, so all
  # speech and key presses reach the Lambda. The DTMF length here is the default;
  # agent-turn raises it per turn with session attributes (PIN entry).
  utterance_slot = {
    for locale in keys(var.lex_locales) : locale => {
      name           = "utterance"
      slot_type_name = "AMAZON.FreeFormInput"
      value_elicitation_setting = {
        slot_constraint = "Optional"
        prompt_specification = {
          max_retries     = 0
          allow_interrupt = true
          message_groups_list = [{
            message = { plain_text_message = { value = local.slot_prompts[locale] } }
          }]
          prompt_attempts_specification = {
            Initial = {
              allow_interrupt = true
              allowed_input_types = {
                allow_audio_input = true
                allow_dtmf_input  = true
              }
              audio_and_dtmf_input_specification = {
                start_timeout_ms = var.input_start_timeout_ms
                audio_specification = {
                  end_timeout_ms = 800
                  max_length_ms  = 15000
                }
                dtmf_specification = {
                  deletion_character = "*"
                  end_character      = "#"
                  end_timeout_ms     = 3000
                  max_length         = 1
                }
              }
              text_input_specification = {
                start_timeout_ms = var.input_start_timeout_ms
              }
            }
          }
        }
      }
    }
  }

  bot_locales = [
    for locale in sort(keys(var.lex_locales)) : {
      locale_id                = locale
      nlu_confidence_threshold = var.nlu_confidence_threshold
      voice_settings = {
        voice_id = var.lex_locales[locale].voice_id
        engine   = var.lex_locales[locale].engine
      }
      intents = concat(
        [
          for intent in sort(keys(local.intents)) : {
            name                  = intent
            sample_utterances     = [for text in local.intents[intent][locale] : { utterance = text }]
            dialog_code_hook      = { enabled = true }
            fulfillment_code_hook = { enabled = true }
            slot_priorities       = [{ priority = 1, slot_name = "utterance" }]
            slots                 = [local.utterance_slot[locale]]
          } if contains(keys(local.intents[intent]), locale)
        ],
        # If Lex still picks the fallback intent, its code hook sends the turn to
        # agent-turn, which answers with the Converse intent.
        [{
          name                    = "FallbackIntent"
          description             = "Default fallback intent."
          parent_intent_signature = "AMAZON.FallbackIntent"
          fulfillment_code_hook   = { enabled = true }
        }],
      )
    }
  ]
}

resource "awscc_lex_bot" "this" {
  name                        = "${var.name}-bot"
  description                 = "Klikn Hindi voice assistant on Amazon Connect."
  role_arn                    = aws_iam_role.lex.arn
  idle_session_ttl_in_seconds = 300
  auto_build_bot_locales      = true
  data_privacy                = { child_directed = false }
  bot_locales                 = local.bot_locales
  bot_tags                    = [for key, value in var.tags : { key = key, value = value }]

  depends_on = [aws_iam_role_policy.lex]
}

# A Lex version is immutable. Any change to the bot definition publishes a new
# version; the alias moves to it before the old one is deleted.
resource "terraform_data" "bot_definition" {
  input = sha1(jsonencode(local.bot_locales))
}

resource "awscc_lex_bot_version" "this" {
  bot_id      = awscc_lex_bot.this.bot_id
  description = "Definition ${substr(terraform_data.bot_definition.output, 0, 12)}"
  bot_version_locale_specification = [
    for locale in sort(keys(var.lex_locales)) : {
      locale_id                  = locale
      bot_version_locale_details = { source_bot_version = "DRAFT" }
    }
  ]

  lifecycle {
    create_before_destroy = true
    replace_triggered_by  = [terraform_data.bot_definition]
  }
}

resource "awscc_lex_bot_alias" "live" {
  bot_id         = awscc_lex_bot.this.bot_id
  bot_alias_name = "live"
  description    = "Alias used by the Connect flows. Every turn goes to the agent-turn code hook."
  bot_version    = awscc_lex_bot_version.this.bot_version
  bot_alias_locale_settings = [
    for locale in sort(keys(var.lex_locales)) : {
      locale_id = locale
      bot_alias_locale_setting = {
        enabled = true
        code_hook_specification = {
          lambda_code_hook = {
            lambda_arn                  = var.code_hook_lambda_arn
            code_hook_interface_version = "1.0"
          }
        }
      }
    }
  ]
  sentiment_analysis_settings = { detect_sentiment = false }
  bot_alias_tags              = [for key, value in var.tags : { key = key, value = value }]
}

resource "awscc_connect_integration_association" "lex" {
  instance_id      = aws_connect_instance.this.arn
  integration_type = "LEX_BOT"
  integration_arn  = awscc_lex_bot_alias.live.arn
}
