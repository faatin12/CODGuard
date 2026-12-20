// Every request goes to a relative /api/... path; next.config.ts rewrites it to the Django server.

export class ApiError extends Error {
  constructor(
    readonly status: number,
    /** Backend error code, e.g. "order_closed"; "validation" or "server" when there is none. */
    readonly code: string,
    /** Validation messages per field (400 responses). */
    readonly fields: Record<string, string[]> = {},
  ) {
    super(code);
  }
}

function csrfToken() {
  return document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1];
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: "same-origin", ...init });
  } catch {
    throw new ApiError(0, "network");
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (res.ok && body !== null) return body as T;

  if (res.status === 401 && !["/login", "/signup"].includes(window.location.pathname)) {
    // A full load also drops cached data from the ended session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
  if (typeof body?.error === "string") throw new ApiError(res.status, body.error);
  if (res.status === 400 && body) throw new ApiError(400, "validation", body);
  throw new ApiError(res.status, res.status === 404 ? "not_found" : "server");
}

export function get<T>(path: string) {
  return request<T>(path);
}

export async function send<T>(path: string, body?: unknown, method = "POST") {
  if (!csrfToken()) await request("/api/auth/csrf");
  return request<T>(path, {
    method,
    headers: {
      // For a file upload the browser sets the content type itself, with the boundary.
      ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      "X-CSRFToken": csrfToken() ?? "",
    },
    body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
  });
}
