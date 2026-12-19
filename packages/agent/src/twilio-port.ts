export interface CreateVendorCallInput {
  to: string;
  from: string;
  streamUrl: string;
  checkId: string;
  statusCallback: string;
  timeoutSec: number;
}

export interface TwilioPort {
  createVendorCall(input: CreateVendorCallInput): Promise<string>;
  updateCallTwiml(callSid: string, twiml: string): Promise<void>;
  hangup(callSid: string): Promise<void>;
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

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
