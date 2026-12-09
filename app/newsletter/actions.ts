"use server";

import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  normalizeNewsletterEmail,
  type NewsletterFormState,
} from "@/lib/newsletter/validation";

export async function subscribeNewsletter(
  _previousState: NewsletterFormState,
  formData: FormData
): Promise<NewsletterFormState> {
  if (formData.get("consent") !== "yes") {
    return { status: "error", message: "Please confirm you want to receive club updates." };
  }
  const email = normalizeNewsletterEmail(formData.get("email"));
  if (!email) {
    return { status: "error", message: "Enter a valid email address." };
  }
  if (!hasSupabaseEnv()) {
    return { status: "error", message: "Newsletter signup is temporarily unavailable." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("newsletter_subscriptions").insert({ email });
  if (error?.code === "23505") {
    return { status: "success", message: "Thanks for your interest. Newsletter email delivery is not configured yet." };
  }
  if (error) {
    console.error("Could not save newsletter subscription.", error.code);
    return { status: "error", message: "We could not save your signup. Please try again later." };
  }

  return { status: "success", message: "Thanks for your interest. Newsletter email delivery is not configured yet." };
}
