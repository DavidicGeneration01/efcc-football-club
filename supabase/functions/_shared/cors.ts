const allowedHeaders = [
  "authorization",
  "apikey",
  "content-type",
  "x-client-info",
  "x-supabase-api-version",
  "x-supabase-client-platform",
  "x-supabase-client-platform-version",
  "x-supabase-client-runtime",
  "x-supabase-client-runtime-version",
].join(", ");

export function normalizeOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Configured YouTube origin is invalid.");
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Configured YouTube origin must contain only an HTTP or HTTPS origin.");
  }
  return url.origin;
}

export function buildCorsHeaders(
  origin: string | null,
  primaryOrigin: string,
  additionalOrigins: string[],
): HeadersInit {
  const allowedOrigins = new Set([
    normalizeOrigin(primaryOrigin),
    ...additionalOrigins.map(normalizeOrigin),
  ]);
  if (origin && !allowedOrigins.has(origin)) throw new Error("Origin is not allowed.");
  return {
    "access-control-allow-origin": origin ?? normalizeOrigin(primaryOrigin),
    "access-control-allow-headers": allowedHeaders,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-max-age": "600",
    "vary": "Origin",
    "cache-control": "no-store",
  };
}
