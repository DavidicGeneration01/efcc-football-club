import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type CheckoutLine = {
  variantId: string;
  quantity: number;
};

export type CheckoutInput = {
  idempotencyKey: string;
  shippingMethodId: string;
  countryCode: string;
  customerName: string;
  customerPhone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  lines: CheckoutLine[];
};

export type PaystackTransaction = {
  reference: string;
  status: string;
  amount: number;
  currency: string;
  authorizationUrl?: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validText(value: unknown, maxLength: number, required = false): value is string {
  return typeof value === "string" &&
    value.length <= maxLength &&
    (!required || value.trim().length > 0) &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}

export function parseCheckoutInput(value: unknown): CheckoutInput | null {
  if (!isRecord(value) || !Array.isArray(value.lines)) return null;
  if (
    typeof value.idempotencyKey !== "string" ||
    !uuidPattern.test(value.idempotencyKey) ||
    typeof value.shippingMethodId !== "string" ||
    !uuidPattern.test(value.shippingMethodId) ||
    typeof value.countryCode !== "string" ||
    !/^[A-Z]{2}$/.test(value.countryCode) ||
    !validText(value.customerName, 80, true) ||
    !validText(value.customerPhone, 32) ||
    !validText(value.addressLine1, 160, true) ||
    !validText(value.addressLine2, 160) ||
    !validText(value.city, 80, true) ||
    !validText(value.state, 80) ||
    !validText(value.postalCode, 20) ||
    value.lines.length < 1 ||
    value.lines.length > 20
  ) {
    return null;
  }

  const lines: CheckoutLine[] = [];
  const variants = new Set<string>();
  for (const line of value.lines) {
    if (
      !isRecord(line) ||
      typeof line.variantId !== "string" ||
      !uuidPattern.test(line.variantId) ||
      typeof line.quantity !== "number" ||
      !Number.isSafeInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 10 ||
      variants.has(line.variantId)
    ) {
      return null;
    }
    variants.add(line.variantId);
    lines.push({ variantId: line.variantId, quantity: line.quantity });
  }

  return {
    idempotencyKey: value.idempotencyKey,
    shippingMethodId: value.shippingMethodId,
    countryCode: value.countryCode,
    customerName: value.customerName.trim(),
    customerPhone: value.customerPhone.trim(),
    addressLine1: value.addressLine1.trim(),
    addressLine2: value.addressLine2.trim(),
    city: value.city.trim(),
    state: value.state.trim(),
    postalCode: value.postalCode.trim(),
    lines,
  };
}

export function isValidPaystackSignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): boolean {
  if (!signature || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(expected, supplied);
}

export function hashPayload(rawBody: string): string {
  return createHash("sha256").update(rawBody).digest("hex");
}

export function getPaystackEventDedupeKey(
  eventType: string,
  eventId: unknown,
  reference: string | null,
  payloadHash: string,
): string {
  const identity = typeof eventId === "string" && eventId.length > 0 && eventId.length <= 128
    ? eventId
    : typeof eventId === "number" && Number.isSafeInteger(eventId)
      ? String(eventId)
      : reference || payloadHash;
  return `${eventType}:${identity}`.slice(0, 512);
}

export function isTestPaymentConfiguration(
  enabled: string | undefined,
  mode: string | undefined,
  secret: string | undefined,
) {
  return enabled === "true" && mode === "test" && Boolean(secret?.startsWith("sk_test_"));
}

export function parsePaystackTransaction(value: unknown): PaystackTransaction | null {
  if (
    !isRecord(value) ||
    typeof value.reference !== "string" ||
    value.reference.length < 1 ||
    value.reference.length > 128 ||
    typeof value.status !== "string" ||
    typeof value.amount !== "number" ||
    !Number.isSafeInteger(value.amount) ||
    value.amount <= 0 ||
    typeof value.currency !== "string"
  ) {
    return null;
  }

  const result: PaystackTransaction = {
    reference: value.reference,
    status: value.status.toLowerCase(),
    amount: value.amount,
    currency: value.currency.toUpperCase(),
  };
  if (typeof value.authorization_url === "string") {
    result.authorizationUrl = value.authorization_url;
  }
  return result;
}

export function isPaystackAuthorizationUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "checkout.paystack.com" &&
      !url.username &&
      !url.password;
  } catch {
    return false;
  }
}

export class PaystackApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "PaystackApiError";
  }
}

export async function requestPaystack(
  path: string,
  secret: string,
  method: "GET" | "POST",
  body?: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  const response = await fetcher(`https://api.paystack.co${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new PaystackApiError("Paystack returned an invalid response.", response.status);
  }

  if (!response.ok || !isRecord(payload) || payload.status !== true) {
    throw new PaystackApiError("Paystack request was not successful.", response.status);
  }
  return payload.data;
}

export async function verifyPaystackTransaction(
  reference: string,
  secret: string,
  fetcher: typeof fetch = fetch,
): Promise<PaystackTransaction> {
  const data = await requestPaystack(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    secret,
    "GET",
    undefined,
    fetcher,
  );
  const transaction = parsePaystackTransaction(data);
  if (!transaction || transaction.reference !== reference) {
    throw new PaystackApiError("Paystack transaction verification did not match the reference.", 502);
  }
  return transaction;
}
