import { DeleteMessageCommand, ReceiveMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { createLogger, withRetry } from "@klikn/shared";
import { z } from "zod";
import type { VendorHub } from "./hub.js";

const log = createLogger();

const eventSchema = z.object({
  callSid: z.string().min(1),
  callStatus: z.string().min(1),
  answeredBy: z.string().optional(),
});

export function startStatusConsumer(hub: VendorHub, queueUrl: string, region: string): void {
  const client = new SQSClient({ region });
  const loop = async () => {
    while (true) {
      try {
        const result = await withRetry(
          () =>
            client.send(
              new ReceiveMessageCommand({
                QueueUrl: queueUrl,
                MaxNumberOfMessages: 5,
                WaitTimeSeconds: 10,
                VisibilityTimeout: 30,
              }),
            ),
          { timeoutMs: 15_000, retries: 2 },
        );
        for (const message of result.Messages ?? []) {
          try {
            const parsed = eventSchema.parse(JSON.parse(message.Body ?? "{}") as unknown);
            await hub.onStatus(parsed);
          } catch (error) {
            log.error(
              { err: error instanceof Error ? error.message : "bad status event" },
              "status event failed",
            );
          }
          if (message.ReceiptHandle) {
            await client.send(
              new DeleteMessageCommand({
                QueueUrl: queueUrl,
                ReceiptHandle: message.ReceiptHandle,
              }),
            );
          }
        }
      } catch (error) {
        log.error(
          { err: error instanceof Error ? error.message : "sqs poll failed" },
          "status consumer error",
        );
      }
    }
  };
  void loop();
}
