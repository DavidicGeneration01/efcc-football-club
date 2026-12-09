import { redirect } from "next/navigation";
import { AccountFrame } from "@/components/account/account-frame";
import { updateCustomerPasswordAction } from "@/app/account/actions";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export default async function UpdatePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!hasSupabaseEnv()) redirect("/account/login?error=configuration");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if ((error && error.name !== "AuthSessionMissingError") || !data.user) {
    redirect("/account/login?error=recovery");
  }
  const params = await searchParams;

  return (
    <AccountFrame title="Choose a new password" description="Set a new password for your EFCC customer account.">
      <section className="account-form rounded-sm border border-neutral-200 bg-white p-6 shadow-[0_12px_32px_rgba(17,17,17,.07)] sm:p-9">
        {params.error === "invalid" ? <p className="mb-5 text-sm text-red-800" role="alert">Passwords must match and contain at least 12 characters.</p> : null}
        {params.error === "update" ? <p className="mb-5 text-sm text-red-800" role="alert">The password could not be updated. Request a new recovery link and try again.</p> : null}
        <form action={updateCustomerPasswordAction} className="space-y-5">
          <label className="block text-xs font-bold uppercase tracking-wider" htmlFor="new-password">
            New password
            <input id="new-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className="mt-2 block w-full" />
          </label>
          <label className="block text-xs font-bold uppercase tracking-wider" htmlFor="confirm-password">
            Confirm new password
            <input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className="mt-2 block w-full" />
          </label>
          <button type="submit" className="primary-button mt-1">Update password</button>
        </form>
      </section>
    </AccountFrame>
  );
}
