const TTL_MS = 24 * 60 * 60 * 1000;

interface CacheEntry {
  expiresAt: number;
  value: unknown;
}

export class TtlCache {
  private readonly store = new Map<string, CacheEntry>();

  constructor(
    private readonly ttlMs = TTL_MS,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set(key: string, value: unknown): void {
    this.store.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }
}

export function cacheKey(parts: unknown[]): string {
  return JSON.stringify(parts);
}
