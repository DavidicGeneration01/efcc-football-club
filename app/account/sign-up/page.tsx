import { CustomerAuthPage } from "@/components/account/customer-auth-page";
import { hasSupabaseEnv } from "@/lib/supabase/env";

export default async function CustomerSignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  return (
    <CustomerAuthPage
      mode="register"
      configured={hasSupabaseEnv()}
      error={error}
      returnTo={next === "/shop" ? next : undefined}
    />
  );
}
