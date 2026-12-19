import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { MemoryNavStore, type NavSession, type NavStore } from "@klikn/agent";
import { withRetry } from "@klikn/shared";

export class DynamoNavStore implements NavStore {
  private readonly client: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    region: string,
  ) {
    this.client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async put(session: NavSession): Promise<void> {
    await withRetry(
      () => this.client.send(new PutCommand({ TableName: this.table, Item: session })),
      { timeoutMs: 3000, retries: 2 },
    );
  }

  async get(phone: string): Promise<NavSession | undefined> {
    const result = await withRetry(
      () => this.client.send(new GetCommand({ TableName: this.table, Key: { phone } })),
      { timeoutMs: 3000, retries: 2 },
    );
    return result.Item as NavSession | undefined;
  }
}

export function createNavStore(): NavStore {
  const table = process.env.TABLE_NAV_SESSIONS;
  if (!table || process.env.NODE_ENV === "test") return new MemoryNavStore();
  const region = process.env.APP_REGION;
  if (!region) return new MemoryNavStore();
  return new DynamoNavStore(table, region);
}
