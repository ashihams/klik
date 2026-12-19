import { Writable } from "node:stream";
import pino, { type DestinationStream, type Logger } from "pino";
import { maskPhone, maskPhonesInText } from "./phone.js";

const SECRET_KEY = /pin|secret|token|password|authorization/i;

function maskDeep(value: unknown, key?: string): unknown {
  if (key && SECRET_KEY.test(key)) {
    return "[redacted]";
  }
  if (typeof value === "string") {
    if (key && /phone/i.test(key)) {
      return maskPhone(value);
    }
    return maskPhonesInText(value);
  }
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === null ||
    value === undefined
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => maskDeep(item));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
      out[childKey] = maskDeep(child, childKey);
    }
    return out;
  }
  return value;
}

export interface LoggerOptions {
  level?: string;
  destination?: DestinationStream;
  bindings?: Record<string, unknown>;
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const logger = pino(
    {
      level: options.level ?? process.env.LOG_LEVEL ?? "info",
      hooks: {
        logMethod(inputArgs, method) {
          const masked = inputArgs.map((arg) => maskDeep(arg));
          return method.apply(this, masked as Parameters<typeof method>);
        },
      },
    },
    options.destination,
  );
  if (!options.bindings) {
    return logger;
  }
  return logger.child(maskDeep(options.bindings) as Record<string, unknown>);
}

/** In-memory destination for tests. Writes are synchronous. */
export function memoryLogStream(): { stream: DestinationStream; lines: () => string[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  return { stream, lines: () => chunks };
}
