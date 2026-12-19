export function streamTwiml(streamUrl: string, from: string): string {
  const safeUrl = escapeXml(streamUrl);
  const safeFrom = escapeXml(from);
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${safeUrl}"><Parameter name="from" value="${safeFrom}"/></Stream></Connect></Response>`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
