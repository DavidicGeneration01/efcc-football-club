import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isTestPaymentConfiguration } from "@/lib/store/paystack-core";

export class StoreConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreConfigurationError";
  }
}

export function isTestPaymentConfigured() {
  return isTestPaymentConfiguration(
    process.env.STORE_CHECKOUT_ENABLED,
    process.env.PAYSTACK_MODE,
    process.env.PAYSTACK_SECRET_KEY,
  );
}

export function getPaystackTestSecret() {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (process.env.PAYSTACK_MODE !== "test" || !secret?.startsWith("sk_test_")) {
    throw new StoreConfigurationError(
      "Paystack is restricted to test credentials; live mode is not supported.",
    );
  }
  return secret;
}

export function createStoreServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new StoreConfigurationError(
      "Store server access requires the Supabase URL and server-only service role key.",
    );
  }

  return createSupabaseClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export async function requireStoreApiRole() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    if (error.name === "AuthSessionMissingError") return { status: "unauthenticated" as const };
    console.error("Could not verify Store API session.", error.code ?? "unknown");
    return { status: "unavailable" as const };
  }
  if (!data.user) return { status: "unauthenticated" as const };

  const { data: isStoreStaff, error: roleError } = await supabase.rpc("has_store_role");
  if (roleError) {
    console.error("Could not verify Store API role.", roleError.code ?? "unknown");
    return { status: "unavailable" as const };
  }
  if (!isStoreStaff) return { status: "forbidden" as const };
  return { status: "authorized" as const, supabase, user: data.user };
}

export function sameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function readStoreErrorCode(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return "unknown";
}
