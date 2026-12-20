import { z } from "zod";

/**
 * The part of the Amazon Connect "Invoke AWS Lambda function" event this
 * project reads. Connect sends much more; unknown keys are ignored.
 */
const endpointSchema = z
  .object({
    Address: z.string().optional(),
    Type: z.string().optional(),
  })
  .nullish();

export const connectEventSchema = z.object({
  Name: z.literal("ContactFlowEvent").optional(),
  Details: z.object({
    ContactData: z.object({
      ContactId: z.string(),
      Channel: z.string().optional(),
      InitiationMethod: z.string().optional(),
      LanguageCode: z.string().optional(),
      CustomerEndpoint: endpointSchema,
      SystemEndpoint: endpointSchema,
      Attributes: z.record(z.string(), z.string()).optional(),
    }),
    Parameters: z.record(z.string(), z.string()).optional(),
  }),
});

export type ConnectEvent = z.infer<typeof connectEventSchema>;

/** Connect "Invoke AWS Lambda function" with STRING_MAP validation needs flat strings. */
export type StringMap = Record<string, string>;

export function parseConnectEvent(input: unknown): ConnectEvent {
  return connectEventSchema.parse(input);
}

/**
 * Outbound contacts (a reminder callback) reach the user on the customer
 * endpoint as well, so the caller's number is always the customer endpoint.
 */
export function callerPhone(event: ConnectEvent): string | undefined {
  const address = event.Details.ContactData.CustomerEndpoint?.Address;
  return address && address.startsWith("+") ? address : undefined;
}
