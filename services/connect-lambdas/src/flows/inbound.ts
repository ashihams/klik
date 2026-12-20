import { t, type SupportedLanguage } from "@klikn/shared";
import {
  actionIds,
  disconnect,
  equals,
  flowDocument,
  invokeLambda,
  lexAttributes,
  loop,
  message,
  onError,
  renderTemplate,
  setLanguage,
  setVoice,
  tfVar,
  type FlowAction,
} from "./common.js";

/**
 * Inbound flow for the claimed number. The Lex bot runs the conversation; when
 * its code hook closes the turn, the session attribute `action` picks the next
 * step: transfer (contact, emergency or shop), hold (shop Q&A in progress) or hangup.
 */
export const INBOUND_FLOW_VARS = [
  "language_code",
  "voice_id",
  "voice_engine",
  "profile_lookup_arn",
  "vendor_events_arn",
  "lex_bot_alias_arn",
  "transfer_ring_seconds",
] as const;

const ID = actionIds("6f0c1a10", [
  "setLanguage",
  "setVoice",
  "profileLookup",
  "bot",
  "checkAction",
  "transfer",
  "transferFailedBot",
  "retryLoop",
  "resumeBot",
  "holdLoop",
  "holdStatus",
  "checkHold",
  "holdMessage",
  "vendorBot",
  "goodbye",
  "error",
  "disconnect",
] as const);

function bot(id: string, text: string): FlowAction {
  return {
    Identifier: id,
    Type: "ConnectParticipantWithLexBot",
    Parameters: {
      Text: text,
      LexV2Bot: { AliasArn: tfVar("lex_bot_alias_arn") },
      LexSessionAttributes: lexAttributes({
        role: "user",
        phone: "$.CustomerEndpoint.Address",
        known: "$.External.known",
        userName: "$.External.name",
      }),
    },
    Transitions: {
      NextAction: ID.checkAction,
      Errors: [
        { NextAction: ID.checkAction, ErrorType: "NoMatchingCondition" },
        { NextAction: ID.retryLoop, ErrorType: "InputTimeLimitExceeded" },
        { NextAction: ID.error, ErrorType: "NoMatchingError" },
      ],
    },
  };
}

export function buildInboundFlow(language: SupportedLanguage = "hi"): object {
  const actions: FlowAction[] = [
    setLanguage(ID.setLanguage, ID.setVoice),
    setVoice(ID.setVoice, ID.profileLookup),
    invokeLambda(ID.profileLookup, "profile_lookup_arn", {}, ID.bot, ID.bot),
    bot(ID.bot, t(language, "greeting")),
    {
      Identifier: ID.checkAction,
      Type: "Compare",
      Parameters: { ComparisonValue: "$.Lex.SessionAttributes.action" },
      Transitions: {
        NextAction: ID.retryLoop,
        Conditions: [
          equals("transfer", ID.transfer),
          equals("hold", ID.holdLoop),
          equals("hangup", ID.disconnect),
        ],
        Errors: [
          { NextAction: ID.retryLoop, ErrorType: "NoMatchingCondition" },
          ...onError(ID.retryLoop),
        ],
      },
    },
    {
      Identifier: ID.transfer,
      Type: "TransferParticipantToThirdParty",
      Parameters: {
        ThirdPartyPhoneNumber: "$.Lex.SessionAttributes.transferTo",
        ThirdPartyConnectionTimeLimitSeconds: tfVar("transfer_ring_seconds"),
        ContinueFlowExecution: "True",
      },
      Transitions: {
        NextAction: ID.disconnect,
        Errors: [
          { NextAction: ID.transferFailedBot, ErrorType: "CallFailed" },
          { NextAction: ID.transferFailedBot, ErrorType: "ConnectionTimeLimitExceeded" },
          ...onError(ID.transferFailedBot),
        ],
      },
    },
    bot(ID.transferFailedBot, t(language, "transferFailed")),
    loop(ID.retryLoop, 3, ID.resumeBot, ID.goodbye),
    bot(ID.resumeBot, t(language, "notUnderstood")),
    loop(ID.holdLoop, 40, ID.holdStatus, ID.goodbye),
    invokeLambda(ID.holdStatus, "vendor_events_arn", { action: "status" }, ID.checkHold, ID.error),
    {
      Identifier: ID.checkHold,
      Type: "Compare",
      Parameters: { ComparisonValue: "$.External.status" },
      Transitions: {
        NextAction: ID.vendorBot,
        Conditions: [equals("pending", ID.holdMessage)],
        Errors: [
          { NextAction: ID.vendorBot, ErrorType: "NoMatchingCondition" },
          ...onError(ID.vendorBot),
        ],
      },
    },
    message(ID.holdMessage, "$.External.say", ID.holdLoop),
    bot(ID.vendorBot, "$.External.say"),
    message(ID.goodbye, t(language, "goodbye"), ID.disconnect),
    message(ID.error, t(language, "connectError"), ID.disconnect),
    disconnect(ID.disconnect),
  ];
  return flowDocument(ID.setLanguage, actions);
}

export function renderInboundFlowTemplate(): string {
  return renderTemplate(buildInboundFlow("hi"));
}
