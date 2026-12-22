import { ERRORS, type ErrorCode, type ProtocolError } from "@bgp/protocol";

/** An expected failure that is safe to report to the client. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly reason?: string,
  ) {
    super(ERRORS[code].message);
    this.name = "AppError";
  }
}

export function protocolError(code: ErrorCode, reason?: string): ProtocolError {
  return { code, message: ERRORS[code].message, ...(reason === undefined ? {} : { reason }) };
}

/**
 * What may be logged about an unexpected error. Messages are left out: database
 * errors quote query parameters, which include seeds, states and token hashes.
 */
export function describeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { name: typeof error };
  const { code, cause } = error as Error & { code?: unknown };
  const frames = error.stack?.split("\n").filter((line) => /^\s+at /.test(line));
  return {
    name: error.constructor.name,
    ...(typeof code === "string" ? { code } : {}),
    ...(cause instanceof Error ? { cause: describeError(cause) } : {}),
    stack: frames?.join("\n"),
  };
}
