import { TranslateClient, TranslateTextCommand } from "@aws-sdk/client-translate";
import { withRetry } from "@klikn/shared";
import { cacheKey, TtlCache } from "./cache.js";

export class TranslateHelper {
  private readonly client: TranslateClient;

  constructor(
    region: string,
    private readonly cache = new TtlCache(),
  ) {
    this.client = new TranslateClient({ region });
  }

  async toHindi(text: string): Promise<string> {
    const trimmed = text.trim();
    if (!trimmed) return trimmed;
    const key = cacheKey(["translate", "hi", trimmed]);
    const cached = this.cache.get<string>(key);
    if (cached) return cached;
    const result = await withRetry(
      () =>
        this.client.send(
          new TranslateTextCommand({
            Text: trimmed,
            SourceLanguageCode: "auto",
            TargetLanguageCode: "hi",
          }),
        ),
      { timeoutMs: 4000, retries: 2 },
    );
    const translated = result.TranslatedText ?? trimmed;
    this.cache.set(key, translated);
    return translated;
  }
}
