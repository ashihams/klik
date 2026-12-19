import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { withRetry } from "@klikn/shared";

let cachedToken: string | undefined;

export async function loadTwilioAuthToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  const name = process.env.TWILIO_AUTH_TOKEN_PARAM;
  if (!name) throw new Error("TWILIO_AUTH_TOKEN_PARAM is not set");
  const client = new SSMClient({ region: process.env.APP_REGION });
  const result = await withRetry(
    () => client.send(new GetParameterCommand({ Name: name, WithDecryption: true })),
    { timeoutMs: 3000, retries: 2 },
  );
  const value = result.Parameter?.Value;
  if (!value) throw new Error("Twilio auth token parameter is empty");
  cachedToken = value;
  return value;
}
