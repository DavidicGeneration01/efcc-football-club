import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders } from "./cors.ts";
import {
  hasRequiredScopes,
  managementScope,
  parseGrantedScopes,
  uploadScope,
} from "./oauth-scopes.ts";

export {
  uploadScope,
  managementScope,
  youtubeScopes,
  parseGrantedScopes,
  hasRequiredScopes,
} from "./oauth-scopes.ts";
export const mediaRoles = ["super_admin", "admin", "media_manager"];
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required function secret: ${name}`);
  return value;
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function corsHeaders(request: Request): HeadersInit {
  const primaryOrigin = env("EFCC_SITE_URL");
  const additionalOrigins = (Deno.env.get("EFCC_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean)
  return buildCorsHeaders(request.headers.get("origin"), primaryOrigin, additionalOrigins);
}

export function handleOptions(request: Request): Response | null {
  if (request.method !== "OPTIONS") return null;
  try {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  } catch {
    return new Response(null, { status: 403 });
  }
}

export function createServiceClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function requireStaff(request: Request): Promise<{
  userId: string;
  role: string;
  service: SupabaseClient;
}> {
  const authorization = request.headers.get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new Error("Authentication is required.");
  const userClient = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${match[1]}` } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(match[1]);
  if (authError || !authData.user) throw new Error("Authentication is invalid or expired.");
  const { data: roleRecord, error: roleError } = await userClient
    .from("user_roles")
    .select("role")
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (roleError) throw new Error("Could not verify staff permissions.");
  if (!roleRecord || !mediaRoles.includes(roleRecord.role)) {
    throw new Error("This operation is restricted to authorised media staff.");
  }
  return { userId: authData.user.id, role: roleRecord.role, service: createServiceClient() };
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const value: unknown = await request.json();
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("A JSON object is required.");
  }
  return value as Record<string, unknown>;
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function bytesToBase64(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function encryptionKey(): Promise<CryptoKey> {
  const raw = base64ToBytes(env("YOUTUBE_TOKEN_ENCRYPTION_KEY"));
  if (raw.byteLength !== 32) throw new Error("YOUTUBE_TOKEN_ENCRYPTION_KEY must be base64-encoded 32-byte key material.");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(), encoder.encode(value));
  return `${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(encrypted))}`;
}

export async function decryptSecret(value: string): Promise<string> {
  const [iv, encrypted] = value.split(".");
  if (!iv || !encrypted) throw new Error("Stored secret is malformed.");
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(iv) },
    await encryptionKey(),
    base64ToBytes(encrypted),
  );
  return decoder.decode(clear);
}

export async function writeActionLog(
  service: SupabaseClient,
  input: {
    actorId: string | null;
    action: string;
    targetType: "video" | "upload" | "livestream" | "connection";
    targetId?: string;
    outcome: "success" | "failure";
    errorCode?: string;
    requestId?: string;
  },
): Promise<void> {
  const { error } = await service.from("youtube_action_logs").insert({
    actor_id: input.actorId,
    action: input.action,
    target_type: input.targetType,
    target_id: input.targetId ?? null,
    outcome: input.outcome,
    error_code: input.errorCode ?? null,
    request_id: input.requestId ?? null,
  });
  if (error) console.error("Could not persist YouTube action audit record.", error.code);
}

export async function getConnection(service: SupabaseClient) {
  const { data, error } = await service
    .from("youtube_channel_connections")
    .select("*")
    .eq("youtube_channel_id", env("YOUTUBE_CHANNEL_ID"))
    .maybeSingle();
  if (error) throw new Error("Could not read the YouTube connection.");
  if (!data) throw new Error("The official EFCC YouTube channel is not connected.");
  return data;
}

export async function accessToken(
  encryptedRefreshToken: string,
  scopes: readonly string[],
): Promise<{ token: string; expiresAt: number }> {
  const refreshToken = await decryptSecret(encryptedRefreshToken);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const result = await response.json();
  if (!response.ok || typeof result.access_token !== "string") {
    throw new Error("Google access could not be refreshed; reconnect the channel.");
  }
  if (typeof result.scope === "string") {
    const granted = parseGrantedScopes(result.scope);
    if (!hasRequiredScopes(granted, scopes)) {
      throw new Error("The channel connection is missing a required YouTube permission.");
    }
    if (scopes.includes(uploadScope) && granted.some(scope =>
      scope === managementScope || scope === "https://www.googleapis.com/auth/youtube"
    )) {
      throw new Error("The browser upload grant contains broader channel-management permissions; reconnect upload-only authorization.");
    }
  }
  return {
    token: result.access_token,
    expiresAt: Date.now() + Number(result.expires_in ?? 3600) * 1000,
  };
}

export async function youtubeRequest(
  token: string,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}

export function errorResponse(error: unknown, headers: HeadersInit = {}): Response {
  const message = error instanceof Error ? error.message : "The request could not be completed.";
  const isConfigurationError = message.startsWith("Missing required function secret:")
    || message.includes("must be base64-encoded 32-byte key material");
  const isChannelConnectionError = message.includes("channel is not connected")
    || message.includes("channel-management connection is unavailable");
  const status = isConfigurationError ? 500
    : message.includes("Authentication") ? 401
    : message.includes("restricted") || message.includes("Origin") ? 403
    : isChannelConnectionError ? 409
    : message.includes("required") || message.includes("invalid") ? 400
    : 500;
  if (status >= 500) {
    console.error("YouTube Edge Function request failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return json({
      error: "The YouTube management service encountered an error. Please try again.",
    }, status, headers);
  }
  return json({ error: message }, status, headers);
}

export const textEncoder = encoder;
export const textDecoder = decoder;
