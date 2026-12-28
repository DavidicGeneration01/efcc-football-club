import { getSiteUrl } from "@/lib/site-url";
import { PaystackApiError } from "@/lib/store/paystack-core";
import { createStorePaymentProvider } from "@/lib/store/payment-provider";
import {
  createStoreServiceClient,
  getPaystackTestSecret,
  readStoreErrorCode,
} from "@/lib/store/server";

export const runtime = "nodejs";

function redirectToStore(state: string, orderId?: string) {
  const destination = orderId
    ? new URL(`/account/orders/${encodeURIComponent(orderId)}?payment=${state}`, getSiteUrl())
    : new URL(`/shop?payment=${state}`, getSiteUrl());
  return Response.redirect(destination, 303);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: Request) {
  const reference = new URL(request.url).searchParams.get("reference");
  if (!reference || !/^[0-9a-f]{64}$/i.test(reference)) {
    return redirectToStore("unverified");
  }

  try {
    const secret = getPaystackTestSecret();
    const transaction = await createStorePaymentProvider("paystack", secret).verify(reference);
    if (
      transaction.reference !== reference ||
      transaction.currency !== "NGN"
    ) {
      return redirectToStore("unverified");
    }

    const serviceClient = createStoreServiceClient();
    let result: unknown = null;
    if (transaction.status === "success") {
      const response = await serviceClient.rpc("paystack_mark_order_paid", {
        p_reference: reference,
        p_amount_kobo: transaction.amount,
        p_currency: transaction.currency,
      });
      if (response.error) {
        console.error("Could not record verified Paystack success.", response.error.code ?? "unknown");
        return redirectToStore("processing");
      }
      result = response.data;
    } else if (transaction.status === "failed") {
      const response = await serviceClient.rpc("paystack_mark_order_failed", {
        p_reference: reference,
      });
      if (response.error) {
        console.error("Could not record verified Paystack failure.", response.error.code ?? "unknown");
        return redirectToStore("processing");
      }
      result = response.data;
    } else {
      const { data, error } = await serviceClient
        .from("orders")
        .select("id")
        .eq("payment_reference", reference)
        .maybeSingle();
      if (error) {
        console.error("Could not load pending payment order.", error.code ?? "unknown");
        return redirectToStore("processing");
      }
      return redirectToStore("pending", data?.id);
    }

    if (isRecord(result) && typeof result.order_id === "string") {
      const state = result.outcome === "paid" ||
        result.outcome === "paid_needs_review" ||
        result.outcome === "already_paid"
        ? "success"
        : result.outcome === "failed" || result.outcome === "already_failed"
          ? "failed"
          : "unverified";
      return redirectToStore(state, result.order_id);
    }
    return redirectToStore("unverified");
  } catch (error) {
    if (error instanceof PaystackApiError) {
      console.error("Paystack callback verification failed.", error.status);
    } else {
      console.error("Unexpected Paystack callback failure.", readStoreErrorCode(error));
    }
    return redirectToStore("processing");
  }
}
