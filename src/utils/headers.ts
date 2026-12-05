import type { IncomingHttpHeaders } from "node:http";
import { fromNodeHeaders } from "better-auth/node";

/**
 * Converts an Express / Node header bag into a WHATWG `Headers` object, which
 * is what every `auth.api.*` call expects.
 */
export function toWebHeaders(headers: IncomingHttpHeaders): Headers {
  return fromNodeHeaders(headers);
}
