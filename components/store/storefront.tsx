"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  getServerStoreCartSnapshot,
  getStoreCartSnapshot,
  readStoreCartSnapshot,
  subscribeToStoreCartUpdates,
  type StoreCartLine,
  updateStoreCart,
} from "@/lib/store/cart";

export type StoreProduct = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  imageAlt: string;
  variants: Array<{
    id: string;
    label: string;
    available: number;
    unitPriceNgn: number;
  }>;
};

export type StoreShippingMethod = {
  id: string;
  name: string;
  feeNgn: number;
  supportedCountryCodes: string[];
  estimatedDelivery: string | null;
};

const money = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  maximumFractionDigits: 0,
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPaystackCheckoutUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "checkout.paystack.com";
  } catch {
    return false;
  }
}

export function Storefront({
  products,
  shippingMethods,
  signedIn,
  checkoutEnabled,
  paymentState,
}: {
  products: StoreProduct[];
  shippingMethods: StoreShippingMethod[];
  signedIn: boolean;
  checkoutEnabled: boolean;
  paymentState: string;
}) {
  const cartSnapshot = useSyncExternalStore(
    subscribeToStoreCartUpdates,
    getStoreCartSnapshot,
    getServerStoreCartSnapshot,
  );
  const { lines: cart, warning: storageReadWarning } = useMemo(
    () => readStoreCartSnapshot(cartSnapshot),
    [cartSnapshot],
  );
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [shippingMethodId, setShippingMethodId] = useState(() =>
    shippingMethods.find(method =>
      method.supportedCountryCodes.length === 0 ||
      method.supportedCountryCodes.includes("NG"),
    )?.id ?? "",
  );
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [message, setMessage] = useState("");
  const [storageWriteWarning, setStorageWriteWarning] = useState(false);
  const storageWarning = storageReadWarning || storageWriteWarning;

  const nigeriaShippingMethods = useMemo(
    () => shippingMethods.filter(method =>
      method.supportedCountryCodes.length === 0 ||
      method.supportedCountryCodes.includes("NG"),
    ),
    [shippingMethods],
  );
  const cartDetails = useMemo(() => cart.flatMap(line => {
    for (const product of products) {
      const variant = product.variants.find(item => item.id === line.variantId);
      if (variant) return [{ line, product, variant }];
    }
    return [];
  }), [cart, products]);
  const selectedShipping = nigeriaShippingMethods.find(method => method.id === shippingMethodId);
  const estimatedTotal = cartDetails.reduce(
    (total, item) => total + item.variant.unitPriceNgn * item.line.quantity,
    selectedShipping?.feeNgn ?? 0,
  );

  function changeCart(update: (current: StoreCartLine[]) => StoreCartLine[]) {
    const saved = updateStoreCart(update);
    setStorageWriteWarning(!saved);
  }

  function addVariant(product: StoreProduct) {
    const variantId = selectedVariants[product.id] ?? product.variants[0]?.id;
    const variant = product.variants.find(item => item.id === variantId);
    if (!variant || variant.available < 1) {
      setMessage("That option is currently unavailable.");
      return;
    }
    changeCart(current => {
      const existing = current.find(line => line.variantId === variant.id);
      if (existing && existing.quantity >= Math.min(10, variant.available)) return current;
      return existing
        ? current.map(line => line.variantId === variant.id
          ? { ...line, quantity: line.quantity + 1 }
          : line)
        : [...current, { variantId: variant.id, quantity: 1 }];
    });
    setMessage("");
  }

  function changeQuantity(variantId: string, amount: number) {
    const product = products.find(item => item.variants.some(variant => variant.id === variantId));
    const variant = product?.variants.find(item => item.id === variantId);
    if (!variant) return;
    changeCart(current => current.flatMap(line => {
      if (line.variantId !== variantId) return [line];
      const next = line.quantity + amount;
      if (next < 1) return [];
      if (next > Math.min(10, variant.available)) return [line];
      return [{ ...line, quantity: next }];
    }));
  }

  async function startCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!checkoutEnabled || !signedIn || !cartDetails.length || !selectedShipping) return;

    const formData = new FormData(event.currentTarget);
    const key = idempotencyKey || window.crypto.randomUUID();
    setIdempotencyKey(key);
    setCheckoutPending(true);
    try {
      const response = await fetch("/api/store/checkout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: key,
          shippingMethodId: selectedShipping.id,
          countryCode: "NG",
          customerName: formData.get("customerName"),
          customerPhone: formData.get("customerPhone"),
          addressLine1: formData.get("addressLine1"),
          addressLine2: formData.get("addressLine2"),
          city: formData.get("city"),
          state: formData.get("state"),
          postalCode: formData.get("postalCode"),
          lines: cartDetails.map(item => ({
            variantId: item.variant.id,
            quantity: item.line.quantity,
          })),
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !isRecord(result)) {
        setMessage(
          isRecord(result) && typeof result.error === "string"
            ? result.error
            : "Checkout could not be started. Please try again.",
        );
        return;
      }
      if (!isPaystackCheckoutUrl(result.authorizationUrl)) {
        setMessage("The payment provider returned an invalid checkout destination.");
        return;
      }
      window.location.assign(result.authorizationUrl);
    } catch {
      setMessage("Checkout could not be reached. Your cart is saved; retry shortly.");
    } finally {
      setCheckoutPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      {paymentState === "failed" ? (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="status">
          <p>The previous payment was verified as failed. You can start a new checkout attempt.</p>
          <button
            type="button"
            onClick={() => {
              setIdempotencyKey("");
              setMessage("");
            }}
            className="font-bold underline"
          >
            Start a new attempt
          </button>
        </div>
      ) : null}
      {storageWarning ? (
        <p className="mb-5 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" role="status">
          This browser could not save your cart locally. Keep this page open while shopping.
        </p>
      ) : null}

      <div className="grid gap-10 lg:grid-cols-[1.4fr_.8fr]">
        <section aria-labelledby="store-catalogue-heading">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Published catalogue</p>
              <h2 id="store-catalogue-heading" className="mt-2 text-2xl font-extrabold uppercase tracking-tight">Products</h2>
            </div>
            <p className="text-xs text-neutral-500">{products.length} {products.length === 1 ? "product" : "products"}</p>
          </div>
          {products.length ? (
            <div className="grid gap-5 sm:grid-cols-2">
              {products.map(product => {
                const selectedId = selectedVariants[product.id] ?? product.variants[0]?.id ?? "";
                const selected = product.variants.find(variant => variant.id === selectedId);
                return (
                  <article key={product.id} className="overflow-hidden border border-neutral-200 bg-white">
                    <div className="relative aspect-[4/3] bg-neutral-100">
                      {product.imageUrl ? (
                        <Image
                          src={product.imageUrl}
                          alt={product.imageAlt}
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 35vw"
                          className="object-cover"
                        />
                      ) : (
                        <div className="grid h-full place-items-center bg-[#161616] text-xs font-bold uppercase tracking-[.16em] text-neutral-400">
                          EFCC product image
                        </div>
                      )}
                    </div>
                    <div className="border-t-2 border-[#da291c] p-5">
                      <h3 className="text-lg font-extrabold uppercase">{product.name}</h3>
                      {product.description ? (
                        <p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600">{product.description}</p>
                      ) : null}
                      {selected ? (
                        <p className="mt-4 text-lg font-extrabold">{money.format(selected.unitPriceNgn)}</p>
                      ) : (
                        <p className="mt-4 text-sm text-neutral-500">No saleable variant is configured.</p>
                      )}
                      <label className="mt-4 block text-xs font-bold uppercase tracking-wider" htmlFor={`variant-${product.id}`}>
                        Option
                        <select
                          id={`variant-${product.id}`}
                          value={selectedId}
                          onChange={event => setSelectedVariants(current => ({
                            ...current,
                            [product.id]: event.target.value,
                          }))}
                          disabled={!product.variants.length}
                          className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-medium normal-case"
                        >
                          {product.variants.length ? product.variants.map(variant => (
                            <option key={variant.id} value={variant.id} disabled={variant.available < 1}>
                              {variant.label}{variant.available < 1 ? " — unavailable" : ""}
                            </option>
                          )) : <option value="">Unavailable</option>}
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => addVariant(product)}
                        disabled={!selected || selected.available < 1}
                        className="mt-4 w-full bg-[#da291c] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-[#a71916] disabled:cursor-not-allowed disabled:bg-neutral-300"
                      >
                        {selected && selected.available > 0 ? "Add to cart" : "Unavailable"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="border border-dashed border-neutral-300 bg-neutral-50 p-8">
              <h3 className="text-lg font-extrabold uppercase">No products are available yet</h3>
              <p className="mt-2 text-sm leading-6 text-neutral-600">
                Products will appear here after an authorized administrator publishes them.
              </p>
            </div>
          )}
        </section>

        <aside className="h-fit border border-neutral-200 bg-white p-5 sm:p-6" aria-labelledby="cart-heading">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Secure checkout</p>
          <h2 id="cart-heading" className="mt-2 text-2xl font-extrabold uppercase tracking-tight">Your cart</h2>
          {cartDetails.length ? (
            <ul className="mt-5 divide-y divide-neutral-200">
              {cartDetails.map(({ line, product, variant }) => (
                <li key={line.variantId} className="py-4">
                  <div className="flex justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold">{product.name}</p>
                      <p className="mt-1 text-xs text-neutral-500">{variant.label}</p>
                    </div>
                    <p className="shrink-0 text-sm font-bold">{money.format(variant.unitPriceNgn * line.quantity)}</p>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <button
                      type="button"
                      aria-label={`Decrease ${product.name} quantity`}
                      onClick={() => changeQuantity(line.variantId, -1)}
                      className="grid size-8 place-items-center border border-neutral-300 text-lg"
                    >−</button>
                    <span className="min-w-5 text-center text-sm font-semibold">{line.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Increase ${product.name} quantity`}
                      onClick={() => changeQuantity(line.variantId, 1)}
                      className="grid size-8 place-items-center border border-neutral-300 text-lg"
                    >+</button>
                    <button
                      type="button"
                      onClick={() => changeCart(current => current.filter(item => item.variantId !== line.variantId))}
                      className="ml-auto text-xs font-bold uppercase tracking-wider text-[#a71916] underline"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 border border-dashed border-neutral-300 p-4 text-sm text-neutral-600">
              Your cart is empty.
            </p>
          )}

          {message ? <p className="mt-4 border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">{message}</p> : null}
          {cartDetails.length ? (
            <>
              <label className="mt-5 block text-xs font-bold uppercase tracking-wider" htmlFor="shipping-method">
                Delivery method
                <select
                  id="shipping-method"
                  value={shippingMethodId}
                  onChange={event => setShippingMethodId(event.target.value)}
                  className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-medium normal-case"
                  required
                >
                  {nigeriaShippingMethods.length ? nigeriaShippingMethods.map(method => (
                    <option key={method.id} value={method.id}>
                      {method.name} · {money.format(method.feeNgn)}
                    </option>
                  )) : <option value="">No delivery method configured</option>}
                </select>
              </label>

              {signedIn ? (
                <form onSubmit={startCheckout} className="mt-5 space-y-4">
                  <label className="block text-xs font-bold uppercase tracking-wider">
                    Recipient name
                    <input name="customerName" required maxLength={80} autoComplete="name" className="mt-2 block w-full border border-neutral-300 px-3 py-3 text-sm font-medium normal-case" />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wider">
                    Phone
                    <input name="customerPhone" type="tel" maxLength={32} autoComplete="tel" className="mt-2 block w-full border border-neutral-300 px-3 py-3 text-sm font-medium normal-case" />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wider">
                    Address
                    <input name="addressLine1" required maxLength={160} autoComplete="address-line1" className="mt-2 block w-full border border-neutral-300 px-3 py-3 text-sm font-medium normal-case" />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wider">
                    Address line 2 <span className="font-normal normal-case text-neutral-500">(optional)</span>
                    <input name="addressLine2" maxLength={160} autoComplete="address-line2" className="mt-2 block w-full border border-neutral-300 px-3 py-3 text-sm font-medium normal-case" />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-bold uppercase tracking-wider">
                      City
                      <input name="city" required maxLength={80} autoComplete="address-level2" className="mt-2 block w-full border border-neutral-300 px-3 py-3 text-sm font-medium normal-case" />
                    </label>
                    <label className="block text-xs font-bold uppercase tracking-wider">
                      State
                      <input name="state" maxLength={80} autoComplete="address-level1" className="mt-2 block w-full border border-neutral-300 px-3 py-3 text-sm font-medium normal-case" />
                    </label>
                  </div>
                  <label className="block text-xs font-bold uppercase tracking-wider">
                    Postal code <span className="font-normal normal-case text-neutral-500">(optional)</span>
                    <input name="postalCode" maxLength={20} autoComplete="postal-code" className="mt-2 block w-full border border-neutral-300 px-3 py-3 text-sm font-medium normal-case" />
                  </label>
                  <div className="border-t border-neutral-200 pt-4">
                    <div className="flex justify-between gap-3 text-xs text-neutral-600">
                      <span>Estimated total</span>
                      <span className="font-bold text-neutral-950">{money.format(estimatedTotal)}</span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-neutral-500">
                      The server recalculates item prices, delivery fees, and stock before creating an order.
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={
                      !checkoutEnabled ||
                      checkoutPending ||
                      !cartDetails.length ||
                      !selectedShipping ||
                      !nigeriaShippingMethods.length
                    }
                    className="w-full bg-[#da291c] px-4 py-4 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-[#a71916] disabled:cursor-not-allowed disabled:bg-neutral-300"
                  >
                    {checkoutPending ? "Preparing checkout…" : checkoutEnabled ? "Continue to Paystack" : "Checkout unavailable"}
                  </button>
                  {!checkoutEnabled ? (
                    <p className="text-xs leading-5 text-neutral-500">
                      Customer checkout is currently disabled. No payment request will be sent.
                    </p>
                  ) : null}
                </form>
              ) : (
                <div className="mt-5 border-t border-neutral-200 pt-5">
                  <p className="text-sm leading-6 text-neutral-600">Sign in to continue with the secure checkout.</p>
                  <Link href="/account/login?next=%2Fshop" className="mt-4 inline-flex bg-[#da291c] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white">
                    Sign in to checkout
                  </Link>
                </div>
              )}
            </>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
