import { SendTaskSuccessCommand, SFNClient } from "@aws-sdk/client-sfn";
import { withRetry } from "@klikn/shared";

export async function completeReminderTask(
  taskToken: string | undefined,
  confirmed: boolean,
): Promise<void> {
  if (!taskToken) return;
  const region = process.env.APP_REGION;
  if (!region) return;
  const client = new SFNClient({ region });
  try {
    await withRetry(
      () =>
        client.send(
          new SendTaskSuccessCommand({
            taskToken,
            output: JSON.stringify({ confirmed }),
          }),
        ),
      { timeoutMs: 3000, retries: 2 },
    );
  } catch {
    // The status webhook or a timeout may already have completed this token.
  }
}
