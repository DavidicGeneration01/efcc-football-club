import { CustomerAuthPage } from "@/components/account/customer-auth-page";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export default async function CustomerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string; verified?: string; next?: string }>;
}) {
  const params = await searchParams;
  return (
    <CustomerAuthPage
      mode="signin"
      configured={hasSupabaseEnv()}
      error={params.error}
      notice={params.notice}
      verified={params.verified}
      returnTo={params.next === "/shop" ? params.next : undefined}
    />
  );
}
