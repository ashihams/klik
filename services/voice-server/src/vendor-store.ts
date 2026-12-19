import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { MemoryVendorStore, type VendorCheck, type VendorStore } from "@klikn/agent";
import { withRetry } from "@klikn/shared";

export class DynamoVendorStore implements VendorStore {
  private readonly client: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    region: string,
  ) {
    this.client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async put(check: VendorCheck): Promise<void> {
    await withRetry(
      () => this.client.send(new PutCommand({ TableName: this.table, Item: check })),
      { timeoutMs: 3000, retries: 2 },
    );
  }

  async get(checkId: string): Promise<VendorCheck | undefined> {
    const result = await withRetry(
      () => this.client.send(new GetCommand({ TableName: this.table, Key: { checkId } })),
      { timeoutMs: 3000, retries: 2 },
    );
    return result.Item as VendorCheck | undefined;
  }

  async getByVendorCallSid(callSid: string): Promise<VendorCheck | undefined> {
    const result = await withRetry(
      () =>
        this.client.send(
          new QueryCommand({
            TableName: this.table,
            IndexName: "vendorCallSid",
            KeyConditionExpression: "vendorCallSid = :sid",
            ExpressionAttributeValues: { ":sid": callSid },
            Limit: 1,
          }),
        ),
      { timeoutMs: 3000, retries: 2 },
    );
    return result.Items?.[0] as VendorCheck | undefined;
  }
}

export function createVendorStore(): VendorStore {
  const table = process.env.TABLE_VENDOR_CHECKS;
  if (!table || process.env.NODE_ENV === "test") {
    return new MemoryVendorStore();
  }
  const region = process.env.APP_REGION;
  if (!region) return new MemoryVendorStore();
  return new DynamoVendorStore(table, region);
}
