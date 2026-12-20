import {
  actionIds,
  disconnect,
  flowDocument,
  invokeLambda,
  lexAttributes,
  renderTemplate,
  setLanguage,
  setVoice,
  tfVar,
  type FlowAction,
} from "./common.js";

/**
 * Outbound flow for the shop Q&A call, started by StartOutboundVoiceContact
 * with the contact attribute checkId. vendor-events marks the check answered,
 * arms the VENDOR_QA_MAX_SECONDS cap and returns the disclosure to speak.
 */
export const VENDOR_FLOW_VARS = [
  "language_code",
  "voice_id",
  "voice_engine",
  "vendor_events_arn",
  "lex_bot_alias_arn",
] as const;

const ID = actionIds("7a1d2b20", [
  "setLanguage",
  "setVoice",
  "answered",
  "bot",
  "disconnect",
] as const);

export function buildVendorFlow(): object {
  const actions: FlowAction[] = [
    setLanguage(ID.setLanguage, ID.setVoice),
    setVoice(ID.setVoice, ID.answered),
    invokeLambda(ID.answered, "vendor_events_arn", { action: "answered" }, ID.bot, ID.disconnect),
    {
      Identifier: ID.bot,
      Type: "ConnectParticipantWithLexBot",
      Parameters: {
        Text: "$.External.prompt",
        LexV2Bot: { AliasArn: tfVar("lex_bot_alias_arn") },
        LexSessionAttributes: lexAttributes({ role: "vendor", checkId: "$.Attributes.checkId" }),
      },
      Transitions: {
        NextAction: ID.disconnect,
        Errors: [
          { NextAction: ID.disconnect, ErrorType: "NoMatchingCondition" },
          { NextAction: ID.disconnect, ErrorType: "InputTimeLimitExceeded" },
          { NextAction: ID.disconnect, ErrorType: "NoMatchingError" },
        ],
      },
    },
    disconnect(ID.disconnect),
  ];
  return flowDocument(ID.setLanguage, actions);
}

export function renderVendorFlowTemplate(): string {
  return renderTemplate(buildVendorFlow());
}
