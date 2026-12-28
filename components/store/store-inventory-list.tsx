"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export type StoreInventoryVariant = {
  id: string;
  productName: string;
  sku: string | null;
  size: string | null;
  colour: string | null;
  stockQuantity: number;
  reservedQuantity: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function StoreInventoryList({ variants }: { variants: StoreInventoryVariant[] }) {
  const router = useRouter();
  const [deltas, setDeltas] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");

  async function adjust(event: FormEvent<HTMLFormElement>, variantId: string) {
    event.preventDefault();
    const delta = Number(deltas[variantId]);
    const reason = reasons[variantId]?.trim() ?? "";
    if (!Number.isSafeInteger(delta) || delta === 0 || !reason) {
      setMessages(current => ({ ...current, [variantId]: "Enter a non-zero quantity and an audit reason." }));
      return;
    }

    setBusyId(variantId);
    setMessages(current => ({ ...current, [variantId]: "" }));
    try {
      const response = await fetch(`/api/admin/store/inventory/${variantId}/adjust`, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ delta, reason }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !isRecord(result)) {
        setMessages(current => ({
          ...current,
          [variantId]: isRecord(result) && typeof result.error === "string"
            ? result.error
            : "Inventory could not be adjusted.",
        }));
        return;
      }
      setMessages(current => ({ ...current, [variantId]: "Inventory adjustment recorded." }));
      setDeltas(current => ({ ...current, [variantId]: "" }));
      setReasons(current => ({ ...current, [variantId]: "" }));
      router.refresh();
    } catch {
      setMessages(current => ({
        ...current,
        [variantId]: "The request could not be completed. Check the inventory before retrying.",
      }));
    } finally {
      setBusyId("");
    }
  }

  if (!variants.length) {
    return <p className="border border-dashed border-neutral-300 bg-white p-5 text-sm text-neutral-600">No product variants are available.</p>;
  }

  return (
    <div className="space-y-3">
      {variants.map(variant => (
        <article key={variant.id} className="border border-neutral-200 bg-white p-4">
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">{variant.productName}</h3>
              <p className="mt-1 text-xs text-neutral-600">
                {[variant.sku, variant.size, variant.colour].filter(Boolean).join(" · ") || "Variant"}
              </p>
            </div>
            <p className="text-xs font-semibold text-neutral-700">
              In stock {variant.stockQuantity} · Reserved {variant.reservedQuantity} · Available {variant.stockQuantity - variant.reservedQuantity}
            </p>
          </div>
          <form onSubmit={event => void adjust(event, variant.id)} className="mt-4 grid gap-3 sm:grid-cols-[140px_1fr_auto]">
            <label className="text-xs font-bold uppercase tracking-wider">
              Change quantity
              <input
                type="number"
                required
                step={1}
                min={-100000}
                max={100000}
                value={deltas[variant.id] ?? ""}
                onChange={event => setDeltas(current => ({ ...current, [variant.id]: event.target.value }))}
                className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
              />
            </label>
            <label className="text-xs font-bold uppercase tracking-wider">
              Audit reason
              <input
                type="text"
                required
                maxLength={1000}
                value={reasons[variant.id] ?? ""}
                onChange={event => setReasons(current => ({ ...current, [variant.id]: event.target.value }))}
                className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
              />
            </label>
            <button
              type="submit"
              disabled={busyId === variant.id}
              className="self-end bg-[#da291c] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50"
            >
              Adjust stock
            </button>
          </form>
          {messages[variant.id] ? (
            <p className="mt-3 text-xs text-neutral-700" role="status">{messages[variant.id]}</p>
          ) : null}
        </article>
      ))}
    </div>
  );
}
