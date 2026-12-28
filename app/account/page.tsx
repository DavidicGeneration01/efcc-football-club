import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountFrame } from "@/components/account/account-frame";
import { customerSignOutAction, updateCustomerProfileAction } from "@/app/account/actions";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";

type CustomerOrder = {
  id: string;
  total_ngn: number;
  status: string;
  payment_status: string | null;
  created_at: string;
};

const money = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

export default async function CustomerAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  if (!hasSupabaseEnv()) redirect("/account/login?error=configuration");
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if ((authError && authError.name !== "AuthSessionMissingError") || !authData.user) {
    redirect("/account/login");
  }

  const [{ data: orders, error: orderError }, params] = await Promise.all([
    supabase.from("orders")
      .select("id,total_ngn,status,payment_status,created_at")
      .eq("customer_id", authData.user.id)
      .order("created_at", { ascending: false })
      .limit(25),
    searchParams,
  ]);
  if (orderError) console.error("Could not load customer order history.", orderError.code);
  const customerOrders = (orders ?? []) as CustomerOrder[];
  const displayName = typeof authData.user.user_metadata?.display_name === "string"
    ? authData.user.user_metadata.display_name
    : "";

  return (
    <AccountFrame title="Your account" description="Manage your customer profile and review orders associated with this signed-in account.">
      {params.notice === "profile-updated" ? <p className="mb-6 border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">Your profile was updated.</p> : null}
      {params.notice === "password-updated" ? <p className="mb-6 border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">Your password was updated.</p> : null}
      {params.error === "profile" ? <p className="mb-6 border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">Your profile could not be updated. Check the name and try again.</p> : null}

      <div className="grid gap-6 md:grid-cols-[.8fr_1.2fr]">
        <section className="rounded-sm border border-neutral-200 bg-white p-6 shadow-[0_12px_32px_rgba(17,17,17,.07)]" aria-labelledby="account-profile-heading">
          <h2 id="account-profile-heading" className="text-xl font-extrabold uppercase tracking-tight">Profile</h2>
          <p className="mt-4 break-all text-sm text-neutral-600">{authData.user.email}</p>
          <form action={updateCustomerProfileAction} className="account-form mt-6 space-y-4">
            <label className="block text-xs font-bold uppercase tracking-wider" htmlFor="account-display-name">
              Name
              <input id="account-display-name" name="displayName" type="text" autoComplete="name" minLength={1} maxLength={80} defaultValue={displayName} required className="mt-2 block w-full" />
            </label>
            <button type="submit" className="primary-button">Save profile</button>
          </form>
          <form action={customerSignOutAction} className="mt-7 border-t border-neutral-200 pt-5">
            <button type="submit" className="text-sm font-bold text-[#a71916] underline">Sign out</button>
          </form>
        </section>

        <section className="rounded-sm border border-neutral-200 bg-white p-6 shadow-[0_12px_32px_rgba(17,17,17,.07)]" aria-labelledby="order-history-heading">
          <h2 id="order-history-heading" className="text-xl font-extrabold uppercase tracking-tight">Order history</h2>
          {orderError ? (
            <p className="mt-4 text-sm leading-6 text-neutral-600" role="status">
              Order history could not be loaded. Please try again later.
            </p>
          ) : customerOrders.length ? (
            <ul className="mt-5 divide-y divide-neutral-200">
              {customerOrders.map(order => (
                <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <p className="text-sm font-bold">Order {order.id.slice(0, 8).toUpperCase()}</p>
                    <p className="mt-1 text-xs capitalize text-neutral-600">
                      {new Date(order.created_at).toLocaleDateString()} · {order.status}
                      {order.payment_status ? ` · payment ${order.payment_status}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold">{money.format(order.total_ngn)}</p>
                    <Link href={`/account/orders/${order.id}`} className="text-xs font-bold text-[#a71916] underline">Order details</Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm leading-6 text-neutral-600">
              There are no orders linked to this account yet.
            </p>
          )}
          <Link href="/shop" className="mt-6 inline-block text-xs font-bold uppercase tracking-wider text-[#a71916] underline">Visit official store</Link>
        </section>
      </div>
    </AccountFrame>
  );
}
