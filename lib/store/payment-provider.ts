import {
  PaystackApiError,
  isPaystackAuthorizationUrl,
  requestPaystack,
  verifyPaystackTransaction,
  type PaystackTransaction,
} from "@/lib/store/paystack-core";

export type InitializePaymentInput = {
  email: string;
  amountKobo: number;
  reference: string;
  currency: "NGN";
  callbackUrl: string;
  orderId: string;
};

export type ProviderRefund = {
  id: string;
  status: "pending" | "processing" | "processed" | "failed";
  amountKobo: number;
};

export interface StorePaymentProvider {
  initialize(input: InitializePaymentInput): Promise<{ reference: string; authorizationUrl: string }>;
  verify(reference: string): Promise<PaystackTransaction>;
  refund(reference: string, amountKobo: number, orderId: string): Promise<ProviderRefund>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function providerRefundId(value: unknown) {
  if (typeof value === "string" && value.length > 0 && value.length <= 128) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  return null;
}

function isProviderRefundStatus(value: string): value is ProviderRefund["status"] {
  return value === "pending" ||
    value === "processing" ||
    value === "processed" ||
    value === "failed";
}

class PaystackProvider implements StorePaymentProvider {
  constructor(private readonly secret: string) {}

  async initialize(input: InitializePaymentInput) {
    const response = await requestPaystack(
      "/transaction/initialize",
      this.secret,
      "POST",
      {
        email: input.email,
        amount: input.amountKobo,
        reference: input.reference,
        currency: input.currency,
        callback_url: input.callbackUrl,
        metadata: { order_id: input.orderId },
      },
    );
    if (
      !isRecord(response) ||
      response.reference !== input.reference ||
      !isPaystackAuthorizationUrl(response.authorization_url)
    ) {
      throw new PaystackApiError("Paystack initialization returned invalid data.", 502);
    }
    return {
      reference: input.reference,
      authorizationUrl: response.authorization_url,
    };
  }

  verify(reference: string) {
    return verifyPaystackTransaction(reference, this.secret);
  }

  async refund(reference: string, amountKobo: number, orderId: string) {
    const response = await requestPaystack(
      "/refund",
      this.secret,
      "POST",
      {
        transaction: reference,
        amount: amountKobo,
        customer_note: "EFCC Football Club order refund",
        merchant_note: `EFCC order ${orderId}`,
      },
    );
    const id = isRecord(response) ? providerRefundId(response.id) : null;
    const status = isRecord(response) && typeof response.status === "string"
      ? response.status.toLowerCase()
      : "";
    const amount = isRecord(response) ? response.amount : null;
    if (!id || !isProviderRefundStatus(status) || amount !== amountKobo) {
      throw new PaystackApiError("Paystack refund returned invalid data.", 502);
    }
    return {
      id,
      status,
      amountKobo,
    };
  }
}

export function createStorePaymentProvider(
  provider: string,
  secret: string,
): StorePaymentProvider {
  if (provider === "paystack") return new PaystackProvider(secret);
  throw new Error(`Unsupported store payment provider: ${provider}`);
}

