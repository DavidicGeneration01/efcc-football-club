import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  readStoreCartSnapshot,
  STORE_CART_UNAVAILABLE_SNAPSHOT,
} from "../lib/store/cart.ts";
import {
  getPaystackEventDedupeKey,
  hashPayload,
  isPaystackAuthorizationUrl,
  isTestPaymentConfiguration,
  isValidPaystackSignature,
  parseCheckoutInput,
  parsePaystackTransaction,
  verifyPaystackTransaction,
} from "../lib/store/paystack-core.ts";

const uuid = "3f1c8b24-9cf9-4c50-8f04-113cedfed0d1";
const variant = "a3f1cb81-995c-4dfc-bc47-91578326b061";

test("checkout parsing accepts only variant IDs and bounded quantities, never prices", () => {
  const parsed = parseCheckoutInput({
    idempotencyKey: uuid,
    shippingMethodId: variant,
    countryCode: "NG",
    customerName: "Customer",
    customerPhone: "",
    addressLine1: "Area 3",
    addressLine2: "",
    city: "Abuja",
    state: "",
    postalCode: "",
    lines: [{ variantId: variant, quantity: 2, unitPriceNgn: 1, amount: 1 }],
  });

  assert.deepEqual(parsed?.lines, [{ variantId: variant, quantity: 2 }]);
  assert.equal("unitPriceNgn" in (parsed?.lines[0] ?? {}), false);
});

test("checkout parsing rejects duplicate variants and excessive quantities", () => {
  const base = {
    idempotencyKey: uuid,
    shippingMethodId: variant,
    countryCode: "NG",
    customerName: "Customer",
    customerPhone: "",
    addressLine1: "Area 3",
    addressLine2: "",
    city: "Abuja",
    state: "",
    postalCode: "",
  };
  assert.equal(parseCheckoutInput({
    ...base,
    lines: [
      { variantId: variant, quantity: 1 },
      { variantId: variant, quantity: 1 },
    ],
  }), null);
  assert.equal(parseCheckoutInput({
    ...base,
    lines: [{ variantId: variant, quantity: 11 }],
  }), null);
});

test("cart snapshots safely handle valid, malformed, and unavailable storage", () => {
  assert.deepEqual(readStoreCartSnapshot(JSON.stringify([
    { variantId: variant, quantity: 2 },
  ])), {
    lines: [{ variantId: variant, quantity: 2 }],
    warning: false,
  });
  assert.deepEqual(readStoreCartSnapshot("{"), { lines: [], warning: true });
  assert.deepEqual(readStoreCartSnapshot(STORE_CART_UNAVAILABLE_SNAPSHOT), {
    lines: [],
    warning: true,
  });
});

test("Paystack signatures are checked over the exact raw body", () => {
  const secret = "sk_test_example";
  const body = '{"event":"charge.success","data":{"id":7}}';
  const signature = createHmac("sha512", secret).update(body).digest("hex");

  assert.equal(isValidPaystackSignature(body, signature, secret), true);
  assert.equal(isValidPaystackSignature(`${body} `, signature, secret), false);
  assert.equal(isValidPaystackSignature(body, "not-a-signature", secret), false);
});

test("webhook identities prefer provider event IDs and are type scoped", () => {
  const bodyHash = hashPayload('{"event":"charge.success"}');
  assert.equal(
    getPaystackEventDedupeKey("charge.success", 42, "ref", bodyHash),
    "charge.success:42",
  );
  assert.equal(
    getPaystackEventDedupeKey("charge.failed", null, "ref", bodyHash),
    "charge.failed:ref",
  );
  assert.notEqual(
    getPaystackEventDedupeKey("charge.success", null, "ref", bodyHash),
    getPaystackEventDedupeKey("charge.failed", null, "ref", bodyHash),
  );
});

test("payment configuration accepts only explicit test mode and test-key prefix", () => {
  assert.equal(isTestPaymentConfiguration("true", "test", "sk_test_value"), true);
  assert.equal(isTestPaymentConfiguration("false", "test", "sk_test_value"), false);
  assert.equal(isTestPaymentConfiguration("true", "live", "sk_live_value"), false);
  assert.equal(isTestPaymentConfiguration("true", "test", "sk_live_value"), false);
});

test("Paystack transaction parsing rejects invalid amount, currency shape, and URLs", () => {
  assert.equal(parsePaystackTransaction({
    reference: "ref",
    status: "success",
    amount: 1500,
    currency: "ngn",
  })?.currency, "NGN");
  assert.equal(parsePaystackTransaction({
    reference: "ref",
    status: "success",
    amount: Number.MAX_SAFE_INTEGER + 1,
    currency: "NGN",
  }), null);
  assert.equal(isPaystackAuthorizationUrl("https://checkout.paystack.com/token"), true);
  assert.equal(isPaystackAuthorizationUrl("https://attacker.example/token"), false);
});

test("server verification requires the exact reference returned by Paystack", async () => {
  const fetcher = async () => new Response(JSON.stringify({
    status: true,
    data: {
      reference: "expected",
      status: "success",
      amount: 120000,
      currency: "NGN",
    },
  }), { status: 200 });

  const verified = await verifyPaystackTransaction("expected", "sk_test_value", fetcher);
  assert.equal(verified.amount, 120000);
  await assert.rejects(
    verifyPaystackTransaction("different", "sk_test_value", fetcher),
    /did not match the reference/,
  );
});
