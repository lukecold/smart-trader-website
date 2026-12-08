import { useAuthStore } from "@/stores/auth";

interface ApiResponse<T> {
  code: number;
  msg: string;
  data: T;
}

const BASE_URL = "/api/v1";

// Recursively convert snake_case object keys to camelCase.
function camelize(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

function camelizeKeys(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(camelizeKeys);
  }
  if (obj !== null && typeof obj === "object") {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([key, val]) => [
        camelize(key),
        camelizeKeys(val),
      ])
    );
  }
  return obj;
}

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<ApiResponse<T>> {
  // Inject session token if available
  const { sessionToken, clearAuth } = useAuthStore.getState();
  const authHeader: Record<string, string> = sessionToken
    ? { Authorization: `Bearer ${sessionToken}` }
    : {};

  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...authHeader,
      ...options?.headers,
    },
    ...options,
  });

  // Session expired or invalid — clear local auth state
  if (res.status === 401) {
    clearAuth();
    throw new Error("Authentication required");
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  }

  const json = await res.json();
  return camelizeKeys(json) as ApiResponse<T>;
}

// Headers for a streaming (SSE) request sent with fetch directly: JSON content type
// plus the session token, which chat and backtests need.
export function streamHeaders(): Record<string, string> {
  const { sessionToken } = useAuthStore.getState();
  return {
    "Content-Type": "application/json",
    ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
  };
}

// Throws the server's reason when a streaming request was refused instead of
// answered with a stream. A refusal arrives as a JSON envelope ({code, msg}), with
// HTTP 401 for a missing session and HTTP 200 otherwise.
export async function assertStream(res: Response): Promise<void> {
  if (res.status === 401) {
    useAuthStore.getState().clearAuth();
    throw new Error("Please sign in again");
  }
  const isJson = (res.headers.get("content-type") ?? "").includes("application/json");
  if (res.ok && res.body && !isJson) return;
  const body = await res.json().catch(() => null);
  throw new Error(body?.msg || `HTTP ${res.status}`);
}

export const api = {
  get: <T>(path: string) => request<T>(path),

  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    }),

  delete: <T>(path: string) =>
    request<T>(path, { method: "DELETE" }),
};
