export interface RetryOptions {
  timeoutMs: number;
  retries?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions): Promise<T> {
  const retries = options.retries ?? 2;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await Promise.race([
        operation(),
        sleep(options.timeoutMs).then(() => {
          throw new Error(`Timed out after ${options.timeoutMs}ms`);
        }),
      ]);
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
      const jitter = Math.floor(Math.random() * 100);
      await sleep(100 * 2 ** attempt + jitter);
    }
  }
  throw lastError;
}
