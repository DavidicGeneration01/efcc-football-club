import { getSiteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";
import {
  isPaystackAuthorizationUrl,
  PaystackApiError,
  parseCheckoutInput,
} from "@/lib/store/paystack-core";
import { createStorePaymentProvider } from "@/lib/store/payment-provider";
import {
  StoreConfigurationError,
  createStoreServiceClient,
  getPaystackTestSecret,
  isTestPaymentConfigured,
  jsonResponse,
  readStoreErrorCode,
  sameOriginRequest,
} from "@/lib/store/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getAddress(input: NonNullable<ReturnType<typeof parseCheckoutInput>>) {
  return [
    input.addressLine1,
    input.addressLine2,
    input.city,
    input.state,
    input.postalCode,
    input.countryCode,
  ].filter(Boolean).join(", ");
}

export async function POST(request: Request) {
  if (!sameOriginRequest(request)) {
    return jsonResponse({ error: "The checkout request was rejected." }, 403);
  }
  if (!isTestPaymentConfigured()) {
    return jsonResponse({ error: "Secure checkout is not enabled." }, 503);
  }
  if (!hasSupabaseEnv()) {
    return jsonResponse({ error: "Secure checkout is not configured." }, 503);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 16_384) {
    return jsonResponse({ error: "Checkout details are too large." }, 413);
  }

  let rawBody: string;
  let payload: unknown;
  try {
    rawBody = await request.text();
    if (rawBody.length > 16_384) {
      return jsonResponse({ error: "Checkout details are too large." }, 413);
    }
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Checkout details are invalid." }, 400);
  }

  const input = parseCheckoutInput(payload);
  if (!input) {
    return jsonResponse({ error: "Complete the delivery details and check your items." }, 400);
  }

  const sessionClient = await createClient();
  const { data: authData, error: authError } = await sessionClient.auth.getUser();
  if (authError) {
    if (authError.name === "AuthSessionMissingError") {
      return jsonResponse({ error: "Sign in before checkout." }, 401);
    }
    console.error("Could not verify checkout customer.", authError.code ?? "unknown");
    return jsonResponse({ error: "Customer verification is temporarily unavailable." }, 503);
  }
  if (!authData.user?.email) {
    return jsonResponse({ error: "A verified customer account is required." }, 401);
  }

  try {
    const serviceClient = createStoreServiceClient();
    const { data: created, error: createError } = await serviceClient.rpc(
      "paystack_create_pending_order",
      {
        p_customer_id: authData.user.id,
        p_customer_name: input.customerName,
        p_customer_email: authData.user.email,
        p_customer_phone: input.customerPhone || null,
        p_delivery_address: getAddress(input),
        p_shipping_method_id: input.shippingMethodId,
        p_country_code: input.countryCode,
        p_lines: input.lines.map(line => ({
          variant_id: line.variantId,
          quantity: line.quantity,
        })),
        p_reservation_minutes: 15,
        p_idempotency_key: input.idempotencyKey,
      },
    );
    if (createError) {
      console.error("Could not create checkout order.", createError.code ?? "unknown");
      return jsonResponse(
        { error: "An item or delivery option changed. Review your cart and try again." },
        409,
      );
    }
    if (!isRecord(created) || typeof created.payment_reference !== "string") {
      console.error("Checkout order creation returned an invalid result.");
      return jsonResponse({ error: "Checkout could not be started." }, 503);
    }

    const reference = created.payment_reference;
    const { data: claim, error: claimError } = await serviceClient.rpc(
      "paystack_claim_initialization",
      { p_reference: reference },
    );
    if (claimError) {
      console.error("Could not claim Paystack initialization.", claimError.code ?? "unknown");
      return jsonResponse({ error: "Payment setup is temporarily unavailable." }, 503);
    }
    if (!isRecord(claim)) {
      return jsonResponse({ error: "Payment setup returned an invalid result." }, 503);
    }
    if (claim.outcome === "ready" && isPaystackAuthorizationUrl(claim.authorization_url)) {
      return jsonResponse({
        orderId: claim.order_id,
        authorizationUrl: claim.authorization_url,
      });
    }
    if (claim.outcome === "in_progress") {
      return jsonResponse({ error: "Payment setup is already in progress. Retry shortly." }, 202);
    }
    if (
      claim.outcome !== "claimed" ||
      typeof claim.amount_kobo !== "number" ||
      !Number.isSafeInteger(claim.amount_kobo) ||
      claim.amount_kobo <= 0 ||
      claim.currency !== "NGN" ||
      claim.customer_email !== authData.user.email
    ) {
      return jsonResponse({ error: "This order is no longer available for payment." }, 409);
    }

    const callbackUrl = new URL("/api/store/paystack/callback", getSiteUrl()).toString();
    const provider = createStorePaymentProvider("paystack", getPaystackTestSecret());
    const providerData = await provider.initialize({
      email: authData.user.email,
      amountKobo: claim.amount_kobo,
      reference,
      currency: "NGN",
      callbackUrl,
      orderId: String(claim.order_id),
    });

    const { data: saved, error: saveError } = await serviceClient.rpc(
      "paystack_save_authorization",
      {
        p_reference: reference,
        p_authorization_url: providerData.authorizationUrl,
      },
    );
    if (saveError || !isRecord(saved) || saved.outcome !== "ready") {
      console.error("Could not persist Paystack authorization.", saveError?.code ?? "invalid_result");
      return jsonResponse({ error: "Payment setup could not be confirmed. Retry shortly." }, 503);
    }

    return jsonResponse({
      orderId: saved.order_id,
      authorizationUrl: saved.authorization_url,
    });
  } catch (error) {
    if (error instanceof StoreConfigurationError) {
      console.error("Store checkout configuration is incomplete.");
      return jsonResponse({ error: "Secure checkout is not configured." }, 503);
    }
    if (error instanceof PaystackApiError) {
      console.error("Paystack initialization failed.", error.status);
      return jsonResponse(
        { error: "Paystack could not confirm a payment session. Retry shortly." },
        502,
      );
    }
    console.error("Unexpected checkout failure.", readStoreErrorCode(error));
    return jsonResponse({ error: "Checkout could not be completed." }, 500);
  }
}
