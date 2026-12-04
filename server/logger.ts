import crypto from "node:crypto";

export class AppError extends Error {
  status: number;
  code: string;
  stage?: string;
  retryable: boolean;

  constructor(
    message: string,
    status = 500,
    code = "INTERNAL_ERROR",
    stage?: string,
    retryable = status >= 500
  ) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.stage = stage;
    this.retryable = retryable;
  }
}

export function createRequestId(incomingId?: string | null): string {
  const trimmed = incomingId?.trim();
  if (trimmed && trimmed.length <= 128) {
    return trimmed;
  }
  return crypto.randomUUID();
}

function serializeLog(
  level: "info" | "warn" | "error",
  event: string,
  meta?: Record<string, unknown>
): string {
  return JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta || {}),
  });
}

export function logInfo(event: string, meta?: Record<string, unknown>): void {
  console.log(serializeLog("info", event, meta));
}

export function logWarn(event: string, meta?: Record<string, unknown>): void {
  console.warn(serializeLog("warn", event, meta));
}

export function logError(event: string, err: unknown, meta?: Record<string, unknown>): void {
  const errMeta =
    err instanceof Error
      ? {
          errorName: err.name,
          errorMessage: err.message,
          ...(err instanceof AppError
            ? { code: err.code, status: err.status, stage: err.stage, retryable: err.retryable }
            : {}),
        }
      : { errorMessage: String(err) };

  console.error(serializeLog("error", event, { ...errMeta, ...(meta || {}) }));
}
