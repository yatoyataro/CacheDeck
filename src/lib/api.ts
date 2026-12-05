import { clearAuthTokenCache, getAuthToken } from "./auth";

export class ApiError extends Error {
  status: number;
  code?: string;
  stage?: string;
  requestId?: string;
  retryable?: boolean;

  constructor(
    message: string,
    status: number,
    details?: { code?: string; stage?: string; requestId?: string; retryable?: boolean }
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = details?.code;
    this.stage = details?.stage;
    this.requestId = details?.requestId;
    this.retryable = details?.retryable;
  }
}

function fallbackMessageForStatus(status: number, statusText: string): string {
  if (status === 504) {
    return "The server timed out while processing your request. Try the Fast preset or fewer cards and retry.";
  }
  if (status === 502 || status === 503) {
    return "The server is temporarily unavailable. Please try again in a moment.";
  }
  if (status === 413) {
    return "The uploaded file is too large for the server limit.";
  }
  return `Request failed (${status}${statusText ? ` ${statusText}` : ""})`;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
  _retried = false
): Promise<T> {
  const token = await getAuthToken();
  const headers = new Headers(options.headers);

  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!isFormData && !headers.has("Content-Type") && options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
      credentials: "include",
    });
  } catch (err) {
    const netErr = new ApiError(
      "Network error — could not reach the server. Check your connection and try again.",
      0,
      { code: "NETWORK_ERROR", retryable: true }
    );
    console.error("[CacheDeck API]", {
      path,
      status: 0,
      code: netErr.code,
      message: err instanceof Error ? err.message : netErr.message,
    });
    throw netErr;
  }

  if (response.status === 401 && !_retried && token) {
    clearAuthTokenCache();
    const freshHeaders = new Headers(options.headers);
    freshHeaders.delete("Authorization");
    return apiFetch<T>(path, { ...options, headers: freshHeaders }, true);
  }

  const text = await response.text();
  let parsed: any = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const requestId =
      (typeof parsed?.requestId === "string" && parsed.requestId) ||
      response.headers.get("x-request-id") ||
      undefined;
    const code = typeof parsed?.code === "string" ? parsed.code : undefined;
    const stage = typeof parsed?.stage === "string" ? parsed.stage : undefined;
    const retryable =
      typeof parsed?.retryable === "boolean"
        ? parsed.retryable
        : response.status >= 500 || response.status === 429;
    const message =
      parsed?.error ||
      parsed?.message ||
      fallbackMessageForStatus(response.status, response.statusText);

    console.error("[CacheDeck API]", {
      path,
      status: response.status,
      code,
      stage,
      requestId,
      message,
    });

    throw new ApiError(message, response.status, {
      code,
      stage,
      requestId,
      retryable,
    });
  }

  return (parsed ?? (text as unknown)) as T;
}
