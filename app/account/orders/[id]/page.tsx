import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountFrame } from "@/components/account/account-frame";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";

type OrderDetails = {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  delivery_address: string;
  total_ngn: number;
  status: string;
  payment_status: string | null;
  delivery_fee_kobo: number | null;
  needs_stock_review: boolean;
  paid_at: string | null;
  created_at: string;
  order_items: Array<{
    id: string;
    product_name: string;
    quantity: number;
    unit_price_ngn: number;
  }>;
};

const money = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

export default async function CustomerOrderDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) notFound();
  if (!hasSupabaseEnv()) redirect("/account/login?error=configuration");

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if ((authError && authError.name !== "AuthSessionMissingError") || !authData.user) redirect("/account/login");

  const { data, error } = await supabase.from("orders")
    .select("id,customer_name,customer_email,customer_phone,delivery_address,total_ngn,status,payment_status,delivery_fee_kobo,needs_stock_review,paid_at,created_at,order_items(id,product_name,quantity,unit_price_ngn)")
    .eq("id", id)
    .eq("customer_id", authData.user.id)
    .maybeSingle();
  if (error) {
    console.error("Could not load customer order details.", error.code);
    return (
      <AccountFrame title="Order details" description="Order details are available to the customer account that placed the order.">
        <p className="rounded-sm border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="status">
          Order details could not be loaded. Please try again later.
        </p>
        <Link href="/account" className="mt-5 inline-block text-sm font-bold text-[#a71916] underline">Back to your account</Link>
      </AccountFrame>
    );
  }
  if (!data) notFound();
  const order = data as OrderDetails;

  return (
    <AccountFrame title="Order details" description={`Order ${order.id.slice(0, 8).toUpperCase()} · ${new Date(order.created_at).toLocaleDateString()}`}>
      <div className="rounded-sm border border-neutral-200 bg-white p-6 shadow-[0_12px_32px_rgba(17,17,17,.07)] sm:p-8">
        <div className="flex flex-wrap justify-between gap-4 border-b border-neutral-200 pb-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Order status</p>
            <p className="mt-1 font-bold capitalize">{order.status}</p>
            {order.status === "completed" ? (
              <p className="mt-1 text-xs text-neutral-600">Delivery confirmed</p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Order total</p>
            <p className="mt-1 font-bold">{money.format(order.total_ngn)}</p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 border-b border-neutral-200 pb-5 sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Payment status</p>
            <p className="mt-1 text-sm font-semibold capitalize">{order.payment_status ?? "Not recorded"}</p>
            {order.paid_at ? (
              <p className="mt-1 text-xs text-neutral-500">Paid {new Date(order.paid_at).toLocaleString()}</p>
            ) : null}
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Delivery fee</p>
            <p className="mt-1 text-sm font-semibold">
              {order.delivery_fee_kobo === null ? "Not recorded" : money.format(order.delivery_fee_kobo / 100)}
            </p>
          </div>
        </div>
        {order.needs_stock_review ? (
          <p className="mt-5 border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950" role="status">
            Payment was received. The club is reviewing stock availability before dispatch.
          </p>
        ) : null}
        <h2 className="mt-6 text-lg font-extrabold uppercase">Items</h2>
        {order.order_items.length ? (
          <ul className="mt-3 divide-y divide-neutral-200">
            {order.order_items.map(item => (
              <li key={item.id} className="flex justify-between gap-4 py-3 text-sm">
                <span>{item.product_name} <span className="text-neutral-500">× {item.quantity}</span></span>
                <span className="shrink-0 font-semibold">{money.format(item.unit_price_ngn * item.quantity)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-neutral-600">No line items are available for this order.</p>}
        <h2 className="mt-7 border-t border-neutral-200 pt-5 text-lg font-extrabold uppercase">Delivery details</h2>
        <p className="mt-3 text-sm font-semibold">{order.customer_name}</p>
        <p className="mt-1 break-all text-sm text-neutral-700">{order.customer_email}</p>
        {order.customer_phone ? <p className="mt-1 text-sm text-neutral-700">{order.customer_phone}</p> : null}
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-neutral-700">{order.delivery_address}</p>
        <Link href="/account" className="mt-7 inline-block text-sm font-bold text-[#a71916] underline">Back to your account</Link>
      </div>
    </AccountFrame>
  );
}
