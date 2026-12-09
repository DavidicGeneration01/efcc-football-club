"use server";

import { redirect } from "next/navigation";
import { getSiteUrl } from "@/lib/site-url";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

function accountOrigin() {
  return getSiteUrl().toString().replace(/\/$/, "");
}

function safeStoreReturnTo(value: FormDataEntryValue | null) {
  return value === "/shop" ? "/shop" : "/account";
}

function accountRedirect(path: string, values: Record<string, string>, returnTo: string) {
  const query = new URLSearchParams(values);
  if (returnTo === "/shop") query.set("next", returnTo);
  return `${path}?${query.toString()}`;
}

function validEmail(value: FormDataEntryValue | null): value is string {
  return typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export async function customerSignUpAction(formData: FormData) {
  const email = formData.get("email");
  const password = formData.get("password");
  const confirmPassword = formData.get("confirmPassword");
  const displayName = formData.get("displayName");
  const returnTo = safeStoreReturnTo(formData.get("next"));
  if (!hasSupabaseEnv()) redirect(accountRedirect("/account/sign-up", { error: "configuration" }, returnTo));
  if (
    !validEmail(email) ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128 ||
    typeof confirmPassword !== "string" ||
    password !== confirmPassword ||
    typeof displayName !== "string" ||
    displayName.trim().length < 1 ||
    displayName.trim().length > 80
  ) {
    redirect(accountRedirect("/account/sign-up", { error: "invalid" }, returnTo));
  }

  const redirectUrl = new URL("/auth/callback", accountOrigin());
  redirectUrl.searchParams.set(
    "next",
    returnTo === "/shop"
      ? "/account/login?verified=1&next=%2Fshop"
      : "/account/login?verified=1",
  );
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: { display_name: displayName.trim() },
      emailRedirectTo: redirectUrl.toString(),
    },
  });
  if (error) {
    console.error("Customer account signup failed.", error.status ?? "unknown");
    redirect(accountRedirect("/account/sign-up", { error: "unavailable" }, returnTo));
  }
  if (data.session) redirect(returnTo);
  redirect(accountRedirect("/account/login", { notice: "check-email" }, returnTo));
}

export async function customerSignInAction(formData: FormData) {
  const email = formData.get("email");
  const password = formData.get("password");
  const returnTo = safeStoreReturnTo(formData.get("next"));
  if (!hasSupabaseEnv()) redirect(accountRedirect("/account/login", { error: "configuration" }, returnTo));
  if (!validEmail(email) || typeof password !== "string" || password.length === 0) {
    redirect(accountRedirect("/account/login", { error: "credentials" }, returnTo));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) redirect(accountRedirect("/account/login", { error: "credentials" }, returnTo));
  redirect(returnTo);
}

export async function customerSignOutAction() {
  if (!hasSupabaseEnv()) redirect("/");
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw error;
  redirect("/account/login?notice=signed-out");
}

export async function requestPasswordRecoveryAction(formData: FormData) {
  const email = formData.get("email");
  if (!validEmail(email)) redirect("/account/forgot-password?error=invalid");
  if (!hasSupabaseEnv()) redirect("/account/forgot-password?error=configuration");

  const redirectUrl = new URL("/auth/callback", accountOrigin());
  redirectUrl.searchParams.set("next", "/account/update-password");
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: redirectUrl.toString(),
  });
  if (error) {
    console.error("Password recovery request failed.", error.status ?? "unknown");
    redirect("/account/forgot-password?error=send");
  }
  redirect("/account/forgot-password?notice=sent");
}

export async function updateCustomerPasswordAction(formData: FormData) {
  const password = formData.get("password");
  const confirmPassword = formData.get("confirmPassword");
  if (!hasSupabaseEnv()) redirect("/account/update-password?error=configuration");
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128 ||
    password !== confirmPassword
  ) {
    redirect("/account/update-password?error=invalid");
  }

  const supabase = await createClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) redirect("/account/login?error=recovery");
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    console.error("Customer password update failed.", error.status ?? "unknown");
    redirect("/account/update-password?error=update");
  }
  redirect("/account?notice=password-updated");
}

export async function updateCustomerProfileAction(formData: FormData) {
  if (!hasSupabaseEnv()) redirect("/account/login?error=configuration");
  const displayName = formData.get("displayName");
  if (
    typeof displayName !== "string" ||
    displayName.trim().length < 1 ||
    displayName.trim().length > 80
  ) {
    redirect("/account?error=profile");
  }

  const supabase = await createClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) redirect("/account/login");
  const { error } = await supabase.auth.updateUser({
    data: { display_name: displayName.trim() },
  });
  if (error) {
    console.error("Customer profile update failed.", error.status ?? "unknown");
    redirect("/account?error=profile");
  }
  redirect("/account?notice=profile-updated");
}
