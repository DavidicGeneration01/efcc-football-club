import {
  PaystackApiError,
  getPaystackEventDedupeKey,
  hashPayload,
  isValidPaystackSignature,
} from "@/lib/store/paystack-core";
import { createStorePaymentProvider } from "@/lib/store/payment-provider";
import {
  getPaystackTestSecret,
  createStoreServiceClient,
  jsonResponse,
  readStoreErrorCode,
} from "@/lib/store/server";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 65_536) {
    return jsonResponse({ error: "Webhook payload is too large." }, 413);
  }

  let rawBody: string;
  let payload: unknown;
  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > 65_536) {
      return jsonResponse({ error: "Webhook payload is too large." }, 413);
    }
    rawBody = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Webhook payload is invalid." }, 400);
  }

  let secret: string;
  try {
    secret = getPaystackTestSecret();
  } catch {
    console.error("Paystack webhook is not configured for test mode.");
    return jsonResponse({ error: "Webhook processing is not configured." }, 503);
  }
  if (!isValidPaystackSignature(rawBody, request.headers.get("x-paystack-signature"), secret)) {
    return jsonResponse({ error: "Webhook signature is invalid." }, 401);
  }
  if (
    !isRecord(payload) ||
    typeof payload.event !== "string" ||
    payload.event.length < 1 ||
    payload.event.length > 100 ||
    !isRecord(payload.data)
  ) {
    return jsonResponse({ error: "Webhook event is invalid." }, 400);
  }

  const eventType = payload.event;
  const eventData = payload.data;
  const reference = typeof eventData.reference === "string" ? eventData.reference : null;
  const payloadHash = hashPayload(rawBody);
  const dedupeKey = getPaystackEventDedupeKey(
    eventType,
    eventData.id,
    reference,
    payloadHash,
  );
  let amount: number | null =
    typeof eventData.amount === "number" && Number.isSafeInteger(eventData.amount)
      ? eventData.amount
      : null;
  let currency = typeof eventData.currency === "string"
    ? eventData.currency.toUpperCase()
    : null;

  if (eventType === "charge.success" || eventType === "charge.failed") {
    if (!reference || !amount || !currency) {
      return jsonResponse({ error: "Charge event is missing transaction details." }, 400);
    }

    try {
      const verified = await createStorePaymentProvider("paystack", secret).verify(reference);
      const expectedStatus = eventType === "charge.success" ? "success" : "failed";
      if (
        !verified ||
        verified.reference !== reference ||
        verified.status !== expectedStatus ||
        verified.amount !== amount ||
        verified.currency !== currency ||
        verified.currency !== "NGN"
      ) {
        console.error("Paystack charge event did not match transaction verification.");
        return jsonResponse({ error: "Charge verification did not match." }, 422);
      }
      amount = verified.amount;
      currency = verified.currency;
    } catch (error) {
      if (error instanceof PaystackApiError) {
        console.error("Paystack webhook transaction verification failed.", error.status);
      } else {
        console.error("Paystack webhook transaction verification failed.");
      }
      return jsonResponse({ error: "Transaction verification is temporarily unavailable." }, 503);
    }
  }

  if (eventType === "refund.processed" || eventType === "refund.failed") {
    const expectedStatus = eventType === "refund.processed" ? "processed" : "failed";
    if (
      !reference ||
      !amount ||
      typeof eventData.status !== "string" ||
      eventData.status.toLowerCase() !== expectedStatus
    ) {
      return jsonResponse({ error: "Refund event is missing verified details." }, 400);
    }
  }

  try {
    const serviceClient = createStoreServiceClient();
    const { data, error } = await serviceClient.rpc("paystack_process_payment_event", {
      p_dedupe_key: dedupeKey,
      p_event_type: eventType,
      p_reference: reference,
      p_amount_kobo: amount,
      p_currency: currency,
      p_payload_hash: payloadHash,
    });
    if (error) {
      console.error("Could not process Paystack event.", error.code ?? "unknown");
      return jsonResponse({ error: "Webhook processing is temporarily unavailable." }, 503);
    }
    if (!isRecord(data) || typeof data.outcome !== "string") {
      console.error("Paystack event processor returned an invalid result.");
      return jsonResponse({ error: "Webhook processing is temporarily unavailable." }, 503);
    }

    return jsonResponse({ received: true, outcome: data.outcome });
  } catch (error) {
    console.error("Unexpected Paystack webhook failure.", readStoreErrorCode(error));
    return jsonResponse({ error: "Webhook processing is temporarily unavailable." }, 503);
  }
}
