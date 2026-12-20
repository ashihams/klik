import { t, type SupportedLanguage } from "@klikn/shared";

/**
 * Builds the inbound contact flow in the Amazon Connect Flow language
 * (Version 2019-10-30). The output is a Terraform template: ${...} values are
 * filled by templatefile() in infra/modules/connect.
 *
 * Action types and parameters follow the Amazon Connect Developer Guide:
 * UpdateContactData, UpdateContactTextToSpeechVoice, InvokeLambdaFunction,
 * ConnectParticipantWithLexBot, MessageParticipant, DisconnectParticipant.
 */

export const INBOUND_FLOW_VARS = [
  "language_code",
  "voice_id",
  "voice_engine",
  "profile_lookup_arn",
  "lex_bot_alias_arn",
] as const;

type FlowVar = (typeof INBOUND_FLOW_VARS)[number];

function tfVar(name: FlowVar): string {
  return "${" + name + "}";
}

const ID = {
  setLanguage: "6f0c1a10-0000-4000-8000-000000000001",
  setVoice: "6f0c1a10-0000-4000-8000-000000000002",
  profileLookup: "6f0c1a10-0000-4000-8000-000000000003",
  bot: "6f0c1a10-0000-4000-8000-000000000004",
  goodbye: "6f0c1a10-0000-4000-8000-000000000005",
  error: "6f0c1a10-0000-4000-8000-000000000006",
  disconnect: "6f0c1a10-0000-4000-8000-000000000007",
} as const;

function onError(next: string) {
  return [{ NextAction: next, ErrorType: "NoMatchingError" }];
}

export function buildInboundFlow(language: SupportedLanguage = "hi"): object {
  const actions = [
    {
      Identifier: ID.setLanguage,
      Type: "UpdateContactData",
      Parameters: { LanguageCode: tfVar("language_code"), TargetContact: "Current" },
      Transitions: { NextAction: ID.setVoice, Errors: onError(ID.setVoice) },
    },
    {
      Identifier: ID.setVoice,
      Type: "UpdateContactTextToSpeechVoice",
      Parameters: {
        TextToSpeechVoice: tfVar("voice_id"),
        TextToSpeechEngine: tfVar("voice_engine"),
      },
      Transitions: { NextAction: ID.profileLookup, Errors: onError(ID.profileLookup) },
    },
    {
      Identifier: ID.profileLookup,
      Type: "InvokeLambdaFunction",
      Parameters: {
        LambdaFunctionARN: tfVar("profile_lookup_arn"),
        InvocationTimeLimitSeconds: "8",
        InvocationType: "SYNCHRONOUS",
        ResponseValidation: { ResponseType: "STRING_MAP" },
      },
      Transitions: { NextAction: ID.bot, Errors: onError(ID.bot) },
    },
    {
      Identifier: ID.bot,
      Type: "ConnectParticipantWithLexBot",
      Parameters: {
        Text: t(language, "connectGreeting"),
        LexV2Bot: { AliasArn: tfVar("lex_bot_alias_arn") },
        LexSessionAttributes: {
          known: "$.External.known",
          userName: "$.External.name",
          city: "$.External.city",
          area: "$.External.area",
          hasContacts: "$.External.hasContacts",
        },
      },
      Transitions: {
        NextAction: ID.goodbye,
        Errors: [
          { NextAction: ID.goodbye, ErrorType: "NoMatchingCondition" },
          { NextAction: ID.goodbye, ErrorType: "InputTimeLimitExceeded" },
          { NextAction: ID.error, ErrorType: "NoMatchingError" },
        ],
      },
    },
    {
      Identifier: ID.goodbye,
      Type: "MessageParticipant",
      Parameters: { Text: t(language, "connectGoodbye") },
      Transitions: { NextAction: ID.disconnect, Errors: onError(ID.disconnect) },
    },
    {
      Identifier: ID.error,
      Type: "MessageParticipant",
      Parameters: { Text: t(language, "connectError") },
      Transitions: { NextAction: ID.disconnect, Errors: onError(ID.disconnect) },
    },
    {
      Identifier: ID.disconnect,
      Type: "DisconnectParticipant",
      Parameters: {},
      Transitions: {},
    },
  ];

  return {
    Version: "2019-10-30",
    StartAction: ID.setLanguage,
    Metadata: {
      EntryPointPosition: { x: 40, y: 40 },
      ActionMetadata: Object.fromEntries(
        actions.map((action, index) => [
          action.Identifier,
          { Position: { x: 240 * (index + 1), y: 40 } },
        ]),
      ),
    },
    Actions: actions,
  };
}

export function renderInboundFlowTemplate(): string {
  return `${JSON.stringify(buildInboundFlow("hi"), null, 2)}\n`;
}
