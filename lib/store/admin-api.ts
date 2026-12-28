import { jsonResponse, requireStoreApiRole, sameOriginRequest } from "@/lib/store/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function authorizeStoreMutation(request: Request) {
  if (!sameOriginRequest(request)) {
    return { response: jsonResponse({ error: "The request was rejected." }, 403) };
  }

  const authorization = await requireStoreApiRole();
  if (authorization.status === "unauthenticated") {
    return { response: jsonResponse({ error: "Sign in to continue." }, 401) };
  }
  if (authorization.status === "forbidden") {
    return { response: jsonResponse({ error: "Store staff access is required." }, 403) };
  }
  if (authorization.status === "unavailable") {
    return { response: jsonResponse({ error: "Staff access could not be verified." }, 503) };
  }
  return { authorization };
}

export function isStoreOrderId(value: string) {
  return uuidPattern.test(value);
}

export async function readJsonBody(request: Request, limit = 4096): Promise<unknown | null> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > limit) return null;
  try {
    const text = await request.text();
    if (text.length > limit) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
