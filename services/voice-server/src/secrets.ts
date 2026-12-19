import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { withRetry } from "@klikn/shared";

export async function loadTwilioAuthToken(): Promise<string | undefined> {
  if (process.env.TWILIO_AUTH_TOKEN) {
    return process.env.TWILIO_AUTH_TOKEN;
  }

  const name = process.env.TWILIO_AUTH_TOKEN_PARAM ?? "/klikn/twilio/auth_token";
  if (process.env.NODE_ENV === "test") {
    return undefined;
  }

  try {
    const client = new SSMClient({ region: process.env.APP_REGION ?? "ap-northeast-1" });
    const result = await withRetry(
      () => client.send(new GetParameterCommand({ Name: name, WithDecryption: true })),
      { timeoutMs: 3000, retries: 2 },
    );
    return result.Parameter?.Value;
  } catch {
    return undefined;
  }
}
