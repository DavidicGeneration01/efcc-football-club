import { PaystackApiError } from "@/lib/store/paystack-core";
import { createStorePaymentProvider } from "@/lib/store/payment-provider";
import {
  authorizeStoreMutation,
  isRecord,
  isStoreOrderId,
} from "@/lib/store/admin-api";
import {
  createStoreServiceClient,
  getPaystackTestSecret,
  isTestPaymentConfigured,
  jsonResponse,
  readStoreErrorCode,
} from "@/lib/store/server";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isStoreOrderId(id)) return jsonResponse({ error: "Order not found." }, 404);
  const auth = await authorizeStoreMutation(request);
  if (auth.response) return auth.response;
  if (!isTestPaymentConfigured()) {
    return jsonResponse({ error: "Paystack refunds are not enabled in test mode." }, 503);
  }

  try {
    const serviceClient = createStoreServiceClient();
    const { data: order, error: orderError } = await serviceClient
      .from("orders")
      .select("payment_reference")
      .eq("id", id)
      .maybeSingle();
    if (orderError) {
      console.error("Could not load order for refund.", orderError.code ?? "unknown");
      return jsonResponse({ error: "Refund eligibility could not be verified." }, 503);
    }
    if (!order?.payment_reference) {
      return jsonResponse({ error: "This order has no Paystack payment reference." }, 409);
    }
    const { data: requestData, error: requestError } = await serviceClient.rpc(
      "paystack_begin_refund",
      { p_reference: order.payment_reference },
    );
    if (requestError) {
      console.error("Could not reserve Paystack refund request.", requestError.code ?? "unknown");
      return jsonResponse({ error: "Refund status could not be verified." }, 503);
    }
    if (!isRecord(requestData) || typeof requestData.outcome !== "string") {
      return jsonResponse({ error: "Refund status returned an invalid result." }, 503);
    }
    if (requestData.outcome !== "requested") {
      const messages: Record<string, string> = {
        already_refunded: "This order has already been refunded.",
        refund_in_progress: "A refund is already being processed; do not submit it again.",
        refund_requires_review: "The provider reported a refund issue; reconcile it before retrying.",
        not_refundable: "This order is not eligible for a Paystack refund.",
        unknown_reference: "Order not found.",
      };
      return jsonResponse(
        { error: messages[requestData.outcome] ?? "Refund cannot be started." },
        409,
      );
    }
    if (
      typeof requestData.payment_reference !== "string" ||
      typeof requestData.amount_kobo !== "number" ||
      !Number.isSafeInteger(requestData.amount_kobo) ||
      requestData.amount_kobo <= 0
    ) {
      console.error("Paystack refund request returned invalid order values.");
      return jsonResponse({ error: "Refund request could not be confirmed." }, 503);
    }

    const providerRefund = await createStorePaymentProvider(
      "paystack",
      getPaystackTestSecret(),
    ).refund(
      requestData.payment_reference,
      requestData.amount_kobo,
      id,
    );

    const { data: recorded, error: recordError } = await serviceClient.rpc(
      "paystack_record_refund",
      {
        p_reference: requestData.payment_reference,
        p_refund_reference: providerRefund.id,
        p_provider_status: providerRefund.status,
        p_amount_kobo: providerRefund.amountKobo,
      },
    );
    if (recordError || !isRecord(recorded) || typeof recorded.outcome !== "string") {
      console.error("Could not record provider refund result.", recordError?.code ?? "invalid_result");
      return jsonResponse({ error: "Provider refund status requires reconciliation." }, 503);
    }
    return jsonResponse({ success: true, outcome: recorded.outcome });
  } catch (error) {
    if (error instanceof PaystackApiError) {
      console.error("Paystack refund request failed; reconcile provider status before retrying.", error.status);
    } else {
      console.error("Unexpected Paystack refund failure.", readStoreErrorCode(error));
    }
    return jsonResponse(
      { error: "Refund status is unknown. Reconcile it with Paystack before retrying." },
      503,
    );
  }
}
