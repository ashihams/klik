/**
 * Shared pieces of the Amazon Connect Flow language (Version 2019-10-30).
 * Flow output is a Terraform template: ${...} values are filled by templatefile()
 * in infra/modules/connect, and every name must be in the flow's VARS list.
 *
 * Action types and parameters follow the Amazon Connect Developer Guide (Flow
 * language actions): UpdateContactData, UpdateContactTextToSpeechVoice,
 * InvokeLambdaFunction, ConnectParticipantWithLexBot, Compare, Loop,
 * GetParticipantInput, TransferParticipantToThirdParty, MessageParticipant,
 * DisconnectParticipant.
 */

export interface FlowError {
  NextAction: string;
  ErrorType: string;
}

export interface FlowCondition {
  NextAction: string;
  Condition: { Operator: "Equals"; Operands: string[] };
}

export interface FlowAction {
  Identifier: string;
  Type: string;
  Parameters: Record<string, unknown>;
  Transitions: {
    NextAction?: string;
    Conditions?: FlowCondition[];
    Errors?: FlowError[];
  };
}

export function tfVar(name: string): string {
  return "${" + name + "}";
}

/** Stable, readable action ids: <flow prefix>-0000-4000-8000-<index>. */
export function actionIds<const T extends readonly string[]>(
  prefix: string,
  names: T,
): Record<T[number], string> {
  return Object.fromEntries(
    names.map((name, index) => [
      name,
      `${prefix}-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    ]),
  ) as Record<T[number], string>;
}

export function onError(next: string): FlowError[] {
  return [{ NextAction: next, ErrorType: "NoMatchingError" }];
}

export function equals(value: string, next: string): FlowCondition {
  return { NextAction: next, Condition: { Operator: "Equals", Operands: [value] } };
}

export function setLanguage(id: string, next: string): FlowAction {
  return {
    Identifier: id,
    Type: "UpdateContactData",
    Parameters: { LanguageCode: tfVar("language_code"), TargetContact: "Current" },
    Transitions: { NextAction: next, Errors: onError(next) },
  };
}

export function setVoice(id: string, next: string): FlowAction {
  return {
    Identifier: id,
    Type: "UpdateContactTextToSpeechVoice",
    Parameters: {
      TextToSpeechVoice: tfVar("voice_id"),
      TextToSpeechEngine: tfVar("voice_engine"),
    },
    Transitions: { NextAction: next, Errors: onError(next) },
  };
}

export function invokeLambda(
  id: string,
  arnVar: string,
  attributes: Record<string, string>,
  next: string,
  onFailure: string,
): FlowAction {
  return {
    Identifier: id,
    Type: "InvokeLambdaFunction",
    Parameters: {
      LambdaFunctionARN: tfVar(arnVar),
      InvocationTimeLimitSeconds: "8",
      InvocationType: "SYNCHRONOUS",
      ResponseValidation: { ResponseType: "STRING_MAP" },
      ...(Object.keys(attributes).length > 0 ? { LambdaInvocationAttributes: attributes } : {}),
    },
    Transitions: { NextAction: next, Errors: onError(onFailure) },
  };
}

export function message(id: string, text: string, next: string): FlowAction {
  return {
    Identifier: id,
    Type: "MessageParticipant",
    Parameters: { Text: text },
    Transitions: { NextAction: next, Errors: onError(next) },
  };
}

export function loop(id: string, count: number, again: string, done: string): FlowAction {
  return {
    Identifier: id,
    Type: "Loop",
    Parameters: { LoopCount: String(count) },
    Transitions: {
      NextAction: done,
      Conditions: [equals("ContinueLooping", again), equals("DoneLooping", done)],
      Errors: onError(done),
    },
  };
}

export function disconnect(id: string): FlowAction {
  return { Identifier: id, Type: "DisconnectParticipant", Parameters: {}, Transitions: {} };
}

export function flowDocument(start: string, actions: FlowAction[]): object {
  return {
    Version: "2019-10-30",
    StartAction: start,
    Metadata: {
      EntryPointPosition: { x: 40, y: 40 },
      ActionMetadata: Object.fromEntries(
        actions.map((action, index) => [
          action.Identifier,
          { Position: { x: 240 * ((index % 6) + 1), y: 40 + 200 * Math.floor(index / 6) } },
        ]),
      ),
    },
    Actions: actions,
  };
}

export function renderTemplate(flow: object): string {
  return `${JSON.stringify(flow, null, 2)}\n`;
}

/** Session attributes every Lex block passes; Lambda reads contactId, phone and role. */
export function lexAttributes(extra: Record<string, string>): Record<string, string> {
  return {
    contactId: "$.ContactId",
    action: "",
    transferTo: "",
    "x-amz-lex:allow-interrupt:*:*": "true",
    ...extra,
  };
}
