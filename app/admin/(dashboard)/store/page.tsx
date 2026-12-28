import Link from "next/link";
import { StoreOrderList, type StoreOrderView } from "@/components/store/store-order-list";
import { StoreInventoryList, type StoreInventoryVariant } from "@/components/store/store-inventory-list";
import { requireStoreRole } from "@/lib/auth/require-store-role";
import { createClient } from "@/lib/supabase/server";
import { isTestPaymentConfigured } from "@/lib/store/server";

type OrderRow = Omit<StoreOrderView, "items" | "stockReviewReason" | "returnStatus" | "hasShipped">;
type ItemRow = {
  id: string;
  order_id: string;
  product_name: string;
  quantity: number;
  unit_price_ngn: number;
  sku: string | null;
};
type ReviewRow = { order_id: string; reason: string };
type ReturnRow = { order_id: string; inspection_status: string };
type HistoryRow = { order_id: string; to_status: string };
type VariantInventoryRow = {
  id: string;
  product_id: string;
  size: string | null;
  colour: string | null;
  sku: string | null;
  stock_quantity: number;
  reserved_quantity: number;
};
type ProductNameRow = { id: string; name: string };

const orderStatuses = [
  "pending",
  "paid",
  "processing",
  "shipped",
  "completed",
  "cancelled",
  "refunded",
] as const;
const orderPageSize = 25;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function orderPageHref(page: number, status: string, search: string) {
  const params = new URLSearchParams({ page: String(page) });
  if (status) params.set("status", status);
  if (search) params.set("q", search);
  return `/admin/store?${params.toString()}`;
}

export default async function AdminStorePage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string | string[];
    status?: string | string[];
    q?: string | string[];
  }>;
}) {
  await requireStoreRole();
  const supabase = await createClient();
  const params = await searchParams;
  const requestedPage = Math.min(
    10000,
    Math.max(1, Number.parseInt(firstParam(params.page), 10) || 1),
  );
  const rawStatus = firstParam(params.status);
  const status = orderStatuses.find(value => value === rawStatus) ?? "";
  const search = firstParam(params.q)
    .replace(/[^a-zA-Z0-9@._+\-\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  const loadOrders = (pageNumber: number) => {
    let query = supabase
      .from("orders")
      .select("id,customer_name,customer_email,customer_phone,delivery_address,total_ngn,status,payment_status,refund_status,needs_stock_review,created_at", { count: "exact" })
      .order("created_at", { ascending: false });
    if (status) query = query.eq("status", status);
    if (search) {
      query = query.or(
        `customer_name.ilike.%${search}%,customer_email.ilike.%${search}%`,
      );
    }
    return query.range(
      (pageNumber - 1) * orderPageSize,
      pageNumber * orderPageSize - 1,
    );
  };
  let orderResult = await loadOrders(requestedPage);
  let orderData = orderResult.data;
  const orderError = orderResult.error;
  const orderCount = orderResult.count;

  if (orderError) {
    console.error("Could not load Store orders.", orderError.code ?? "unknown");
    return (
      <section>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Store operations</p>
        <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight">Orders</h1>
        <p className="mt-5 border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="alert">
          Orders could not be loaded. Verify the Store migrations and staff policies before retrying.
        </p>
      </section>
    );
  }

  const totalOrders = orderCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalOrders / orderPageSize));
  const currentPage = Math.min(requestedPage, totalPages);
  if (currentPage !== requestedPage) {
    orderResult = await loadOrders(currentPage);
    if (orderResult.error) {
      console.error("Could not load Store orders.", orderResult.error.code ?? "unknown");
      return (
        <section>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Store operations</p>
          <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight">Orders</h1>
          <p className="mt-5 border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="alert">
            Orders could not be loaded. Verify the Store migrations and staff policies before retrying.
          </p>
        </section>
      );
    }
    orderData = orderResult.data;
  }
  const currentOrders = (orderData ?? []) as OrderRow[];
  const orderIds = currentOrders.map(order => order.id);
  let itemRows: ItemRow[] = [];
  let reviewRows: ReviewRow[] = [];
  let returnRows: ReturnRow[] = [];
  let historyRows: HistoryRow[] = [];
  const [{ data: inventoryData, error: inventoryError }, { data: productData, error: productError }] = await Promise.all([
    supabase
      .from("product_variants")
      .select("id,product_id,size,colour,sku,stock_quantity,reserved_quantity")
      .order("product_id", { ascending: true })
      .limit(500),
    supabase.from("products").select("id,name").limit(500),
  ]);
  if (inventoryError || productError) {
    const error = inventoryError ?? productError;
    console.error("Could not load Store inventory.", error?.code ?? "unknown");
  }
  const inventoryRows = (inventoryData ?? []) as VariantInventoryRow[];
  const productRows = (productData ?? []) as ProductNameRow[];
  const productNames = new Map(productRows.map(product => [product.id, product.name]));
  const inventoryVariants: StoreInventoryVariant[] = inventoryRows.map(variant => ({
    id: variant.id,
    productName: productNames.get(variant.product_id) ?? "Unavailable product",
    sku: variant.sku,
    size: variant.size,
    colour: variant.colour,
    stockQuantity: variant.stock_quantity,
    reservedQuantity: variant.reserved_quantity,
  }));

  if (orderIds.length) {
    const [items, reviews, returns, history] = await Promise.all([
      supabase
        .from("order_items")
        .select("id,order_id,product_name,quantity,unit_price_ngn,sku")
        .in("order_id", orderIds),
      supabase
        .from("order_stock_reviews")
        .select("order_id,reason")
        .in("order_id", orderIds),
      supabase
        .from("store_order_returns")
        .select("order_id,inspection_status")
        .in("order_id", orderIds),
      supabase
        .from("store_order_status_history")
        .select("order_id,to_status")
        .in("order_id", orderIds),
    ]);
    const auxiliaryError = items.error ?? reviews.error ?? returns.error ?? history.error;
    if (auxiliaryError) {
      console.error("Could not load Store order details.", auxiliaryError.code ?? "unknown");
      return (
        <section>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Store operations</p>
          <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight">Orders</h1>
          <p className="mt-5 border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="alert">
            Order details could not be loaded. Confirm that all Store migrations and read policies are installed.
          </p>
        </section>
      );
    }
    itemRows = (items.data ?? []) as ItemRow[];
    reviewRows = (reviews.data ?? []) as ReviewRow[];
    returnRows = (returns.data ?? []) as ReturnRow[];
    historyRows = (history.data ?? []) as HistoryRow[];
  }

  const orderViews: StoreOrderView[] = currentOrders.map(order => ({
    ...order,
    items: itemRows.filter(item => item.order_id === order.id),
    stockReviewReason: reviewRows.find(item => item.order_id === order.id)?.reason ?? null,
    returnStatus: returnRows.find(item => item.order_id === order.id)?.inspection_status ?? null,
    hasShipped: historyRows.some(item =>
      item.order_id === order.id && ["shipped", "completed"].includes(item.to_status),
    ),
  }));

  return (
    <section>
      <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Store operations</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold uppercase tracking-tight">Orders</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Payment verification, stock review, fulfilment, delivery confirmation, refunds, and return inspection.
          </p>
        </div>
        <Link
          href="/admin/store/products"
          className="border border-neutral-300 px-4 py-2 text-xs font-bold uppercase tracking-wider hover:border-[#da291c] hover:text-[#da291c]"
        >
          Manage products
        </Link>
      </div>
      <form method="get" className="mt-6 grid gap-3 border border-neutral-200 bg-white p-4 sm:grid-cols-[1fr_220px_auto]">
        <label className="text-xs font-bold uppercase tracking-wider">
          Customer search
          <input
            type="search"
            name="q"
            maxLength={100}
            defaultValue={search}
            className="mt-2 block w-full border border-neutral-300 px-3 py-2 text-sm font-medium normal-case"
          />
        </label>
        <label className="text-xs font-bold uppercase tracking-wider">
          Order status
          <select
            name="status"
            defaultValue={status}
            className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2 text-sm font-medium normal-case"
          >
            <option value="">All statuses</option>
            {orderStatuses.map(value => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="self-end bg-[#da291c] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white"
        >
          Filter orders
        </button>
      </form>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-600">
        <span>{totalOrders} matching orders · Page {currentPage} of {totalPages}</span>
        <nav aria-label="Order pages" className="flex gap-2">
          <Link
            aria-disabled={currentPage <= 1}
            tabIndex={currentPage <= 1 ? -1 : undefined}
            href={orderPageHref(Math.max(1, currentPage - 1), status, search)}
            className={`border px-3 py-2 ${currentPage <= 1 ? "pointer-events-none border-neutral-200 text-neutral-400" : "border-neutral-300 text-neutral-800"}`}
          >
            Previous
          </Link>
          <Link
            aria-disabled={currentPage >= totalPages}
            tabIndex={currentPage >= totalPages ? -1 : undefined}
            href={orderPageHref(Math.min(totalPages, currentPage + 1), status, search)}
            className={`border px-3 py-2 ${currentPage >= totalPages ? "pointer-events-none border-neutral-200 text-neutral-400" : "border-neutral-300 text-neutral-800"}`}
          >
            Next
          </Link>
        </nav>
      </div>
      <div className="mt-7">
        <StoreOrderList
          orders={orderViews}
          refundsEnabled={isTestPaymentConfigured()}
        />
      </div>
      <section className="mt-12" aria-labelledby="store-inventory-heading">
        <div className="mb-5">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Inventory control</p>
          <h2 id="store-inventory-heading" className="mt-2 text-2xl font-extrabold uppercase tracking-tight">Stock</h2>
          <p className="mt-2 text-sm text-neutral-600">
            Adjustments are recorded with an audit reason and cannot reduce stock below reserved quantities.
          </p>
        </div>
        {inventoryError || productError ? (
          <p className="border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="alert">
            Inventory could not be loaded. Verify the Store schema and staff policies before changing stock.
          </p>
        ) : (
          <StoreInventoryList variants={inventoryVariants} />
        )}
      </section>
      {!isTestPaymentConfigured() ? (
        <p className="mt-5 border border-neutral-200 bg-neutral-50 p-4 text-xs leading-5 text-neutral-600">
          Paystack test checkout and refund requests are disabled. No live payment or refund requests can be initiated by this dashboard.
        </p>
      ) : null}
    </section>
  );
}
