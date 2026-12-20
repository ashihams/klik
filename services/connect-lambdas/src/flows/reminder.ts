import {
  actionIds,
  disconnect,
  equals,
  flowDocument,
  invokeLambda,
  loop,
  message,
  onError,
  renderTemplate,
  setLanguage,
  setVoice,
  type FlowAction,
} from "./common.js";

/**
 * Outbound reminder call, started by the reminder worker with the contact
 * attributes reminderId and prompt (the reminder text and the 1/2 menu, already
 * in the user's language). Keypad 1 = done, 2 = snooze, 9 = repeat.
 */
export const REMINDER_FLOW_VARS = [
  "language_code",
  "voice_id",
  "voice_engine",
  "reminder_result_arn",
] as const;

const ID = actionIds("8b2e3c30", [
  "setLanguage",
  "setVoice",
  "menuLoop",
  "ask",
  "done",
  "snooze",
  "noInput",
  "say",
  "disconnect",
] as const);

export function buildReminderFlow(): object {
  const actions: FlowAction[] = [
    setLanguage(ID.setLanguage, ID.setVoice),
    setVoice(ID.setVoice, ID.menuLoop),
    loop(ID.menuLoop, 3, ID.ask, ID.noInput),
    {
      Identifier: ID.ask,
      Type: "GetParticipantInput",
      Parameters: {
        Text: "$.Attributes.prompt",
        StoreInput: "False",
        InputTimeLimitSeconds: "8",
      },
      Transitions: {
        NextAction: ID.menuLoop,
        Conditions: [equals("1", ID.done), equals("2", ID.snooze), equals("9", ID.menuLoop)],
        Errors: [
          { NextAction: ID.menuLoop, ErrorType: "InputTimeLimitExceeded" },
          { NextAction: ID.menuLoop, ErrorType: "NoMatchingCondition" },
          ...onError(ID.noInput),
        ],
      },
    },
    invokeLambda(ID.done, "reminder_result_arn", { digit: "1" }, ID.say, ID.disconnect),
    invokeLambda(ID.snooze, "reminder_result_arn", { digit: "2" }, ID.say, ID.disconnect),
    invokeLambda(
      ID.noInput,
      "reminder_result_arn",
      { digit: "none" },
      ID.disconnect,
      ID.disconnect,
    ),
    message(ID.say, "$.External.say", ID.disconnect),
    disconnect(ID.disconnect),
  ];
  return flowDocument(ID.setLanguage, actions);
}

export function renderReminderFlowTemplate(): string {
  return renderTemplate(buildReminderFlow());
}
