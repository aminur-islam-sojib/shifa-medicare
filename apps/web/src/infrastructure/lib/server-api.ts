import { cookies } from "next/headers";

export interface ServerApiOptions extends RequestInit {
  /**
   * Forward incoming Next.js request cookies to the Express server.
   * Defaults to true. Set to false for public ISR/static endpoints.
   */
  forwardCookies?: boolean;
  next?: {
    revalidate?: number | false;
    tags?: string[];
  };
}

export class ServerApiError extends Error {
  status: number;
  data?: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = "ServerApiError";
    this.status = status;
    this.data = data;
  }
}

export function getApiServerBaseUrl(): string {
  return (process.env.API_SERVER_URL || "http://127.0.0.1:4000").replace(
    /\/+$/,
    "",
  );
}

/**
 * Shared HTTP helper for Server Components and Server Actions calling the
 * Express backend (`server/`). Forwards session cookies by default.
 */
export async function serverApiFetch<T = unknown>(
  path: string,
  options: ServerApiOptions = {},
): Promise<T> {
  const { forwardCookies = true, headers: inputHeaders, ...rest } = options;
  const headers = new Headers(inputHeaders);

  if (forwardCookies && !headers.has("cookie")) {
    const cookieStore = await cookies();
    const serialized = cookieStore
      .getAll()
      .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
      .join("; ");
    if (serialized) {
      headers.set("cookie", serialized);
    }
  }

  if (rest.body && typeof rest.body === "string" && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiServerBaseUrl()}${normalizedPath}`;

  const res = await fetch(url, {
    ...rest,
    headers,
    cache: rest.cache ?? (rest.next?.revalidate !== undefined ? undefined : "no-store"),
  });

  const isJson = res.headers.get("content-type")?.includes("application/json");
  const payload = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      (payload &&
        typeof payload === "object" &&
        "error" in payload &&
        typeof (payload as { error?: unknown }).error === "string" &&
        (payload as { error: string }).error) ||
      (payload &&
        typeof payload === "object" &&
        "message" in payload &&
        typeof (payload as { message?: unknown }).message === "string" &&
        (payload as { message: string }).message) ||
      `API request failed with status ${res.status}`;
    throw new ServerApiError(res.status, message, payload);
  }

  return payload as T;
}
