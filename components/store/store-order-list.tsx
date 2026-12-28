"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export type StoreOrderView = {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  delivery_address: string;
  total_ngn: number;
  status: string;
  payment_status: string | null;
  refund_status: string | null;
  needs_stock_review: boolean;
  created_at: string;
  items: Array<{
    id: string;
    product_name: string;
    quantity: number;
    unit_price_ngn: number;
    sku: string | null;
  }>;
  stockReviewReason: string | null;
  returnStatus: string | null;
  hasShipped: boolean;
};

const money = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  maximumFractionDigits: 0,
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function StoreOrderList({
  orders,
  refundsEnabled,
}: {
  orders: StoreOrderView[];
  refundsEnabled: boolean;
}) {
  const router = useRouter();
  const [busyOrder, setBusyOrder] = useState("");
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [returnNotes, setReturnNotes] = useState<Record<string, string>>({});
  const [returnAccepted, setReturnAccepted] = useState<Record<string, boolean>>({});

  async function mutate(orderId: string, url: string, body: Record<string, unknown>) {
    setBusyOrder(orderId);
    setMessages(current => ({ ...current, [orderId]: "" }));
    try {
      const response = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result: unknown = await response.json();
      if (!response.ok || !isRecord(result)) {
        setMessages(current => ({
          ...current,
          [orderId]: isRecord(result) && typeof result.error === "string"
            ? result.error
            : "The order could not be updated.",
        }));
        return;
      }
      setMessages(current => ({
        ...current,
        [orderId]: typeof result.outcome === "string"
          ? result.outcome.replace(/_/g, " ")
          : "Order updated.",
      }));
      router.refresh();
    } catch {
      setMessages(current => ({
        ...current,
        [orderId]: "The request could not be completed. Check the order status before retrying.",
      }));
    } finally {
      setBusyOrder("");
    }
  }

  if (!orders.length) {
    return (
      <p className="border border-dashed border-neutral-300 bg-white p-6 text-sm text-neutral-600">
        No orders are available.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      {orders.map(order => {
        const nextStatus = order.status === "paid"
          ? "processing"
          : order.status === "processing" && !order.needs_stock_review
            ? "shipped"
            : order.status === "shipped"
              ? "completed"
              : null;
        const returnAlreadyRecorded = order.returnStatus !== null;
        return (
          <article key={order.id} className="border border-neutral-200 bg-white p-5 shadow-[0_8px_24px_rgba(17,17,17,.05)] sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Order {order.id.slice(0, 8).toUpperCase()}
                </p>
                <h3 className="mt-1 text-lg font-extrabold capitalize">{order.status}</h3>
                <p className="mt-1 text-xs text-neutral-500">{new Date(order.created_at).toLocaleString()}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Total</p>
                <p className="mt-1 text-lg font-extrabold">{money.format(order.total_ngn)}</p>
              </div>
            </div>

            <div className="grid gap-5 py-5 md:grid-cols-2">
              <section>
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500">Customer</h4>
                <p className="mt-2 text-sm font-semibold">{order.customer_name}</p>
                <p className="mt-1 break-all text-sm text-neutral-700">{order.customer_email}</p>
                {order.customer_phone ? <p className="mt-1 text-sm text-neutral-700">{order.customer_phone}</p> : null}
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-neutral-600">{order.delivery_address}</p>
              </section>
              <section>
                <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500">Payment</h4>
                <p className="mt-2 text-sm font-semibold capitalize">{order.payment_status ?? "Not recorded"}</p>
                {order.refund_status ? (
                  <p className="mt-1 text-sm capitalize text-neutral-600">Refund {order.refund_status}</p>
                ) : null}
                <ul className="mt-3 space-y-2 text-sm">
                  {order.items.map(item => (
                    <li key={item.id} className="flex justify-between gap-3">
                      <span>{item.product_name} × {item.quantity}{item.sku ? ` (${item.sku})` : ""}</span>
                      <span className="shrink-0 font-semibold">{money.format(item.unit_price_ngn * item.quantity)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {order.needs_stock_review ? (
              <div className="border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-bold text-amber-950">Payment received — stock review required</p>
                <p className="mt-1 text-sm leading-6 text-amber-900">
                  {order.stockReviewReason ?? "Confirm that every ordered variant can be fulfilled before resolving."}
                </p>
                <button
                  type="button"
                  disabled={busyOrder === order.id}
                  onClick={() => void mutate(order.id, `/api/admin/store/orders/${order.id}/stock-review`, {})}
                  className="mt-3 border border-amber-800 px-4 py-2 text-xs font-bold uppercase tracking-wider text-amber-950 disabled:opacity-50"
                >
                  Resolve and fulfill
                </button>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-3">
              {nextStatus ? (
                <button
                  type="button"
                  disabled={busyOrder === order.id}
                  onClick={() => void mutate(
                    order.id,
                    `/api/admin/store/orders/${order.id}/status`,
                    { status: nextStatus },
                  )}
                  className="bg-[#da291c] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50"
                >
                  {nextStatus === "processing"
                    ? "Start processing"
                    : nextStatus === "shipped"
                      ? "Mark shipped"
                      : "Confirm delivery"}
                </button>
              ) : null}
              {order.payment_status === "paid" && !order.refund_status ? (
                <button
                  type="button"
                  disabled={!refundsEnabled || busyOrder === order.id}
                  onClick={() => {
                    if (window.confirm("Request a full Paystack refund? Inventory will not be restored unless a physical return is later received and accepted.")) {
                      void mutate(order.id, `/api/admin/store/orders/${order.id}/refund`, {});
                    }
                  }}
                  className="border border-neutral-400 px-4 py-2 text-xs font-bold uppercase tracking-wider text-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Request full refund
                </button>
              ) : null}
              {order.refund_status === "requested" || order.refund_status === "processing" ? (
                <p className="self-center text-xs text-amber-800">
                  Refund is pending. Do not submit it again; reconcile with Paystack if it remains pending.
                </p>
              ) : null}
              {order.refund_status === "failed" ? (
                <p className="self-center text-xs text-red-800">
                  Provider reported a refund failure. Reconcile manually before any retry.
                </p>
              ) : null}
            </div>

            {order.status === "refunded" && order.refund_status === "confirmed" && order.hasShipped ? (
              <div className="mt-5 border-t border-neutral-200 pt-5">
                <h4 className="text-sm font-bold uppercase">Returned goods inspection</h4>
                {returnAlreadyRecorded ? (
                  <p className="mt-2 text-sm capitalize text-neutral-600">
                    Return recorded: {order.returnStatus}.
                  </p>
                ) : (
                  <form
                    className="mt-3 space-y-3"
                    onSubmit={event => {
                      event.preventDefault();
                      void mutate(order.id, `/api/admin/store/orders/${order.id}/return`, {
                        accepted: returnAccepted[order.id] === true,
                        notes: returnNotes[order.id] ?? "",
                      });
                    }}
                  >
                    <p className="text-xs leading-5 text-neutral-600">
                      Record only after inspecting the physical return. Leave acceptance unchecked for damaged or unsuitable goods; rejected returns are never restocked. A refund alone never restores inventory.
                    </p>
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={returnAccepted[order.id] ?? false}
                        onChange={event => setReturnAccepted(current => ({
                          ...current,
                          [order.id]: event.target.checked,
                        }))}
                        className="mt-1 accent-[#da291c]"
                      />
                      The full return was received, inspected, and accepted for restock.
                    </label>
                    <label className="block text-xs font-bold uppercase tracking-wider">
                      Inspection notes
                      <textarea
                        required
                        minLength={3}
                        maxLength={1000}
                        value={returnNotes[order.id] ?? ""}
                        onChange={event => setReturnNotes(current => ({
                          ...current,
                          [order.id]: event.target.value,
                        }))}
                        rows={3}
                        className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={busyOrder === order.id}
                      className="border border-neutral-400 px-4 py-2 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                    >
                      {returnAccepted[order.id] ? "Record inspection and restock" : "Record rejected return"}
                    </button>
                  </form>
                )}
              </div>
            ) : null}

            {messages[order.id] ? (
              <p className="mt-4 border-t border-neutral-200 pt-3 text-sm text-neutral-700" role="status">
                {messages[order.id]}
              </p>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
