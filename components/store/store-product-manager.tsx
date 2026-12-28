"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  storeProductStatuses,
  type StoreProductStatus,
} from "@/lib/store/product-input";

export type StoreProductCategory = { id: string; name: string };
export type StoreProductMedia = { id: string; title: string };
export type StoreProductVariantAdminView = {
  id: string;
  size: string | null;
  colour: string | null;
  sku: string | null;
  priceKobo: number | null;
  stockQuantity: number;
  reservedQuantity: number;
  active: boolean;
  displayOrder: number;
};
export type StoreProductAdminView = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  shortDescription: string | null;
  priceNgn: number | null;
  promoPriceNgn: number | null;
  categoryId: string | null;
  status: StoreProductStatus | null;
  active: boolean;
  featured: boolean;
  newArrival: boolean;
  primaryMediaId: string | null;
  imageAlt: string;
  variants: StoreProductVariantAdminView[];
};

type VariantDraft = {
  id: string | null;
  size: string;
  colour: string;
  sku: string;
  priceNgn: string;
  stockQuantity: number;
  reservedQuantity: number;
  active: boolean;
  displayOrder: number;
};
type ProductDraft = {
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  priceNgn: string;
  promoPriceNgn: string;
  categoryId: string;
  status: StoreProductStatus | "";
  active: boolean;
  featured: boolean;
  newArrival: boolean;
  primaryMediaId: string;
  imageAlt: string;
  variants: VariantDraft[];
};

function blankProduct(): ProductDraft {
  return {
    name: "",
    slug: "",
    description: "",
    shortDescription: "",
    priceNgn: "",
    promoPriceNgn: "",
    categoryId: "",
    status: "draft",
    active: false,
    featured: false,
    newArrival: false,
    primaryMediaId: "",
    imageAlt: "",
    variants: [],
  };
}

function productDraft(product: StoreProductAdminView): ProductDraft {
  return {
    name: product.name,
    slug: product.slug,
    description: product.description ?? "",
    shortDescription: product.shortDescription ?? "",
    priceNgn: product.priceNgn === null ? "" : String(product.priceNgn),
    promoPriceNgn: product.promoPriceNgn === null ? "" : String(product.promoPriceNgn),
    categoryId: product.categoryId ?? "",
    status: product.status ?? "",
    active: product.active,
    featured: product.featured,
    newArrival: product.newArrival,
    primaryMediaId: product.primaryMediaId ?? "",
    imageAlt: product.imageAlt,
    variants: product.variants.map(variant => ({
      id: variant.id,
      size: variant.size ?? "",
      colour: variant.colour ?? "",
      sku: variant.sku ?? "",
      priceNgn: variant.priceKobo === null ? "" : (variant.priceKobo / 100).toFixed(2),
      stockQuantity: variant.stockQuantity,
      reservedQuantity: variant.reservedQuantity,
      active: variant.active,
      displayOrder: variant.displayOrder,
    })),
  };
}

function slugFromName(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 160);
}

function numberOrNull(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

function koboOrNull(value: string) {
  if (!value.trim()) return null;
  const match = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return Number.NaN;
  const kobo = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || 0);
  return Number.isSafeInteger(kobo) ? kobo : Number.NaN;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isProductStatus(value: string): value is StoreProductStatus {
  return storeProductStatuses.some(status => status === value);
}

export function StoreProductManager({
  products,
  categories,
  media,
}: {
  products: StoreProductAdminView[];
  categories: StoreProductCategory[];
  media: StoreProductMedia[];
}) {
  const router = useRouter();
  const [productId, setProductId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProductDraft>(() => blankProduct());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function startNew() {
    setProductId(null);
    setDraft(blankProduct());
    setMessage("");
  }

  function editProduct(product: StoreProductAdminView) {
    setProductId(product.id);
    setDraft(productDraft(product));
    setMessage("");
  }

  function updateVariant(index: number, patch: Partial<VariantDraft>) {
    setDraft(current => ({
      ...current,
      variants: current.variants.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, ...patch } : variant,
      ),
    }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.status) {
      setMessage("Choose a publication status before saving this product.");
      return;
    }
    const priceNgn = numberOrNull(draft.priceNgn);
    const promoPriceNgn = numberOrNull(draft.promoPriceNgn);
    const variants = draft.variants.map(variant => ({
      id: variant.id,
      size: variant.size,
      colour: variant.colour,
      sku: variant.sku,
      priceKobo: koboOrNull(variant.priceNgn),
      active: variant.active,
      displayOrder: variant.displayOrder,
    }));
    if (
      Number.isNaN(priceNgn) ||
      Number.isNaN(promoPriceNgn) ||
      variants.some(variant => Number.isNaN(variant.priceKobo))
    ) {
      setMessage("Use whole NGN prices and valid variant amounts.");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        productId ? `/api/admin/store/products/${productId}` : "/api/admin/store/products",
        {
          method: productId ? "PATCH" : "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...draft,
            priceNgn,
            promoPriceNgn,
            categoryId: draft.categoryId || null,
            primaryMediaId: draft.primaryMediaId || null,
            variants,
          }),
        },
      );
      const result: unknown = await response.json();
      if (!response.ok || !isRecord(result) || typeof result.id !== "string") {
        setMessage(
          isRecord(result) && typeof result.error === "string"
            ? result.error
            : "The product could not be saved.",
        );
        return;
      }
      setProductId(result.id);
      setMessage("Product saved.");
      router.refresh();
    } catch {
      setMessage("The request could not be completed. Check the product before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(250px,.7fr)_minmax(0,1.3fr)]">
      <aside>
        <button
          type="button"
          onClick={startNew}
          className="w-full bg-[#da291c] px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-white"
        >
          Create draft product
        </button>
        <div className="mt-4 space-y-2">
          {products.length ? products.map(product => (
            <button
              key={product.id}
              type="button"
              onClick={() => editProduct(product)}
              aria-current={product.id === productId ? "true" : undefined}
              className={`w-full border p-4 text-left ${product.id === productId ? "border-[#da291c] bg-red-50" : "border-neutral-200 bg-white"}`}
            >
              <span className="block text-sm font-bold">{product.name}</span>
              <span className="mt-1 block text-xs capitalize text-neutral-600">
                {product.status ?? "unclassified"} · {product.variants.length} variants
              </span>
            </button>
          )) : (
            <p className="border border-dashed border-neutral-300 p-4 text-sm text-neutral-600">
              No products are available yet.
            </p>
          )}
        </div>
      </aside>

      <form onSubmit={event => void save(event)} className="space-y-6 border border-neutral-200 bg-white p-5 sm:p-7">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">
            {productId ? "Edit product" : "New product"}
          </p>
          <h2 className="mt-2 text-xl font-extrabold uppercase tracking-tight">
            {draft.name || "Product details"}
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-bold uppercase tracking-wider">
            Product name
            <input
              required
              minLength={2}
              maxLength={120}
              value={draft.name}
              onChange={event => setDraft(current => ({
                ...current,
                name: event.target.value,
                slug: productId ? current.slug : slugFromName(event.target.value),
              }))}
              className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
            />
          </label>
          <label className="text-xs font-bold uppercase tracking-wider">
            URL slug
            <input
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              maxLength={160}
              value={draft.slug}
              onChange={event => setDraft(current => ({ ...current, slug: event.target.value }))}
              className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
            />
          </label>
          <label className="text-xs font-bold uppercase tracking-wider">
            Regular price (NGN)
            <input
              type="number"
              min={0}
              max={2147483647}
              step={1}
              value={draft.priceNgn}
              onChange={event => setDraft(current => ({ ...current, priceNgn: event.target.value }))}
              className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
            />
          </label>
          <label className="text-xs font-bold uppercase tracking-wider">
            Promotional price (NGN)
            <input
              type="number"
              min={0}
              max={2147483647}
              step={1}
              value={draft.promoPriceNgn}
              onChange={event => setDraft(current => ({ ...current, promoPriceNgn: event.target.value }))}
              className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
            />
          </label>
          <label className="text-xs font-bold uppercase tracking-wider">
            Category
            <select
              value={draft.categoryId}
              onChange={event => setDraft(current => ({ ...current, categoryId: event.target.value }))}
              className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2 text-sm font-medium normal-case"
            >
              <option value="">No category</option>
              {categories.map(category => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold uppercase tracking-wider">
            Publication status
            <select
              value={draft.status}
              onChange={event => {
                const status = event.target.value;
                if (isProductStatus(status)) {
                  setDraft(current => ({ ...current, status }));
                } else {
                  setDraft(current => ({ ...current, status: "" }));
                }
              }}
              className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2 text-sm font-medium normal-case"
            >
              <option value="" disabled>Choose status</option>
              {storeProductStatuses.map(status => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-bold uppercase tracking-wider">
            Short description
            <textarea
              maxLength={320}
              rows={2}
              value={draft.shortDescription}
              onChange={event => setDraft(current => ({ ...current, shortDescription: event.target.value }))}
              className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
            />
          </label>
          <label className="text-xs font-bold uppercase tracking-wider">
            Description
            <textarea
              maxLength={5000}
              rows={2}
              value={draft.description}
              onChange={event => setDraft(current => ({ ...current, description: event.target.value }))}
              className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-bold uppercase tracking-wider">
            Primary library image
            <select
              value={draft.primaryMediaId}
              onChange={event => setDraft(current => ({ ...current, primaryMediaId: event.target.value }))}
              className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2 text-sm font-medium normal-case"
            >
              <option value="">Keep current image / no image</option>
              {media.map(image => (
                <option key={image.id} value={image.id}>{image.title}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold uppercase tracking-wider">
            Image alt text
            <input
              maxLength={255}
              value={draft.imageAlt}
              onChange={event => setDraft(current => ({ ...current, imageAlt: event.target.value }))}
              className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
            />
          </label>
        </div>

        <fieldset className="flex flex-wrap gap-5 border-y border-neutral-200 py-4 text-sm">
          {([
            ["active", "Active for sale"],
            ["featured", "Featured"],
            ["newArrival", "New arrival"],
          ] as const).map(([field, label]) => (
            <label key={field} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft[field]}
                onChange={event => setDraft(current => ({ ...current, [field]: event.target.checked }))}
                className="accent-[#da291c]"
              />
              {label}
            </label>
          ))}
        </fieldset>

        <section aria-labelledby="product-variants-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 id="product-variants-heading" className="text-sm font-extrabold uppercase tracking-wider">Variants</h3>
              <p className="mt-1 text-xs text-neutral-600">
                Stock counts are read-only here. Adjust stock on the Orders and stock page to keep an audit trail.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDraft(current => ({
                ...current,
                variants: [...current.variants, {
                  id: null,
                  size: "",
                  colour: "",
                  sku: "",
                  priceNgn: "",
                  stockQuantity: 0,
                  reservedQuantity: 0,
                  active: true,
                  displayOrder: current.variants.length,
                }],
              }))}
              className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase tracking-wider"
            >
              Add variant
            </button>
          </div>
          <div className="mt-4 space-y-4">
            {draft.variants.map((variant, index) => (
              <fieldset key={variant.id ?? `new-${index}`} className="grid gap-3 border border-neutral-200 p-4 sm:grid-cols-2">
                <legend className="px-2 text-xs font-bold uppercase tracking-wider">
                  {variant.sku || `Variant ${index + 1}`}
                </legend>
                <label className="text-xs font-bold uppercase tracking-wider">
                  Size
                  <input
                    maxLength={80}
                    value={variant.size}
                    onChange={event => updateVariant(index, { size: event.target.value })}
                    className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
                  />
                </label>
                <label className="text-xs font-bold uppercase tracking-wider">
                  Colour
                  <input
                    maxLength={80}
                    value={variant.colour}
                    onChange={event => updateVariant(index, { colour: event.target.value })}
                    className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
                  />
                </label>
                <label className="text-xs font-bold uppercase tracking-wider">
                  SKU
                  <input
                    maxLength={100}
                    value={variant.sku}
                    onChange={event => updateVariant(index, { sku: event.target.value })}
                    className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
                  />
                </label>
                <label className="text-xs font-bold uppercase tracking-wider">
                  Variant price (NGN, optional)
                  <input
                    type="number"
                    min="0.01"
                    max="90071992547409.91"
                    step="0.01"
                    value={variant.priceNgn}
                    onChange={event => updateVariant(index, { priceNgn: event.target.value })}
                    className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={variant.active}
                    onChange={event => updateVariant(index, { active: event.target.checked })}
                    className="accent-[#da291c]"
                  />
                  Available for sale
                </label>
                <p className="self-center text-xs text-neutral-600">
                  Stock {variant.stockQuantity} · Reserved {variant.reservedQuantity}
                  {!variant.id ? " · New variants start at zero stock" : ""}
                </p>
                {!variant.id ? (
                  <button
                    type="button"
                    onClick={() => setDraft(current => ({
                      ...current,
                      variants: current.variants.filter((_, variantIndex) => variantIndex !== index),
                    }))}
                    className="justify-self-start text-xs font-bold uppercase text-neutral-600 underline"
                  >
                    Remove unsaved variant
                  </button>
                ) : null}
              </fieldset>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-4 border-t border-neutral-200 pt-5">
          <button
            type="submit"
            disabled={busy}
            className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50"
          >
            {busy ? "Saving..." : productId ? "Save product" : "Create product"}
          </button>
          <p className="text-xs text-neutral-500">
            Publishing is explicit and fails unless the required price, active SKU variant, and image are present.
          </p>
          {message ? <p role="status" className="w-full text-sm text-neutral-700">{message}</p> : null}
        </div>
      </form>
    </div>
  );
}
