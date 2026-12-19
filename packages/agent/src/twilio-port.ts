export interface CreateVendorCallInput {
  to: string;
  from: string;
  streamUrl: string;
  checkId: string;
  statusCallback: string;
  timeoutSec: number;
}

export interface SendSmsInput {
  to: string;
  from: string;
  body: string;
}

export interface TwilioPort {
  createVendorCall(input: CreateVendorCallInput): Promise<string>;
  updateCallTwiml(callSid: string, twiml: string): Promise<void>;
  hangup(callSid: string): Promise<void>;
  sendSms(input: SendSmsInput): Promise<void>;
}

export function vendorStreamTwiml(streamUrl: string, checkId: string): string {
  const safeUrl = escapeXml(streamUrl);
  const safeId = escapeXml(checkId);
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${safeUrl}"><Parameter name="role" value="vendor"/><Parameter name="checkId" value="${safeId}"/></Stream></Connect></Response>`;
}

export function conferenceTwiml(checkId: string, maxSeconds: number): string {
  const room = escapeXml(`check-${checkId}`);
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial timeLimit="${maxSeconds}"><Conference>${room}</Conference></Dial></Response>`;
}

export function dialNumberTwiml(number: string, actionUrl: string, timeoutSec: number): string {
  const safeNumber = escapeXml(number);
  const safeAction = escapeXml(actionUrl);
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial timeout="${timeoutSec}" action="${safeAction}" method="POST"><Number>${safeNumber}</Number></Dial></Response>`;
}

export function reminderStreamTwiml(streamUrl: string, reminderId: string): string {
  const safeUrl = escapeXml(streamUrl);
  const safeId = escapeXml(reminderId);
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${safeUrl}"><Parameter name="role" value="reminder"/><Parameter name="reminderId" value="${safeId}"/></Stream></Connect></Response>`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
