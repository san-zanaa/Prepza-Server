import { env, isProduction } from "../config/env.js";

type Level = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

/** Keys whose values must never reach a log line, at any depth. */
const REDACT_KEYS = new Set([
  "password",
  "newpassword",
  "currentpassword",
  "confirmpassword",
  "passwordhash",
  "secret",
  "token",
  "accesstoken",
  "refreshtoken",
  "authorization",
  "cookie",
  "set-cookie",
  "sessiontoken",
  "sessionid",
  "apikey",
  "privatekey",
  "credentials",
]);

const MAX_VALUE_LENGTH = 2000;

/**
 * Deep-copies a value while replacing anything that looks like a credential
 * with `[REDACTED]`. Best-effort by design: the goal is that a careless
 * `log.info(req)` can never leak a session cookie or a password.
 */
function redact(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
  if (depth > 6) return "[Depth limit]";
  if (value === null || value === undefined) return value;

  if (typeof value === "string") {
    return value.length > MAX_VALUE_LENGTH ? `${value.slice(0, MAX_VALUE_LENGTH)}…[truncated]` : value;
  }
  if (typeof value !== "object") return value;

  if (seen.has(value as object)) return "[Circular]";
  seen.add(value as object);

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: isProduction ? undefined : value.stack,
      cause: redact(value.cause, seen, depth + 1),
    };
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => redact(item, seen, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (REDACT_KEYS.has(key.toLowerCase())) {
      out[key] = "[REDACTED]";
    } else {
      out[key] = redact(item, seen, depth + 1);
    }
  }
  return out;
}

function write(level: Level, bindings: Record<string, unknown>, message: string, extra?: unknown): void {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[isProduction ? "info" : "debug"]) return;

  const record: Record<string, unknown> = {
    time: new Date().toISOString(),
    level,
    msg: message,
    ...bindings,
  };
  if (extra !== undefined) record.detail = redact(extra);

  const line = JSON.stringify(record, (_key, value: unknown) =>
    typeof value === "string" && value.startsWith("[REDACTED]") ? value : redact(value)
  );

  if (level === "error" || level === "warn") process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
}

export interface Logger {
  debug(message: string, detail?: unknown): void;
  info(message: string, detail?: unknown): void;
  warn(message: string, detail?: unknown): void;
  error(message: string, detail?: unknown): void;
  child(bindings: Record<string, unknown>): Logger;
}

export function createLogger(bindings: Record<string, unknown> = {}): Logger {
  return {
    debug: (message, detail) => write("debug", bindings, message, detail),
    info: (message, detail) => write("info", bindings, message, detail),
    warn: (message, detail) => write("warn", bindings, message, detail),
    error: (message, detail) => write("error", bindings, message, detail),
    child: (extra) => createLogger({ ...bindings, ...extra }),
  };
}

export const logger = createLogger({ service: "prepza-server", env: env.NODE_ENV });
