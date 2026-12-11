"use client";

import { useActionState, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { subscribeNewsletter } from "@/app/newsletter/actions";
import type { NewsletterFormState } from "@/lib/newsletter/validation";

const initialState: NewsletterFormState = { status: "idle", message: "" };
const storageKey = "efcc-newsletter-prompt-v1";

export function NewsletterPrompt() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [state, formAction, pending] = useActionState(subscribeNewsletter, initialState);

  useEffect(() => {
    if (pathname.startsWith("/admin") || pathname.startsWith("/account") || pathname.startsWith("/auth")) {
      queueMicrotask(() => {
        setVisible(false);
        setReady(true);
      });
      return;
    }
    let alreadyHandled = false;
    try {
      alreadyHandled = localStorage.getItem(storageKey) === "dismissed" ||
        localStorage.getItem(storageKey) === "subscribed";
    } catch (error) {
      console.warn("Could not read newsletter prompt preference.", error);
    }
    queueMicrotask(() => setReady(true));
    if (alreadyHandled) return;
    const timer = window.setTimeout(() => setVisible(true), 12000);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    if (state.status !== "success") return;
    try {
      localStorage.setItem(storageKey, "subscribed");
    } catch (error) {
      console.warn("Could not persist newsletter signup state.", error);
    }
    const timer = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [state.status, state.message]);

  function dismiss() {
    try {
      localStorage.setItem(storageKey, "dismissed");
    } catch (error) {
      console.warn("Could not persist newsletter dismissal.", error);
    }
    setVisible(false);
  }

  if (!ready || pathname.startsWith("/admin") || pathname.startsWith("/account") || pathname.startsWith("/auth") || !visible) return null;

  return (
    <aside className="newsletter-prompt" aria-labelledby="newsletter-prompt-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#b51f17]">From the club</p>
          <h2 id="newsletter-prompt-title" className="mt-1 text-lg font-extrabold">EFCC updates</h2>
        </div>
        <button type="button" onClick={dismiss} aria-label="Dismiss newsletter signup" className="rounded-sm px-2 py-1 text-xl leading-none text-neutral-500 hover:bg-neutral-100">×</button>
      </div>
      <p className="mt-2 text-sm leading-6 text-neutral-600">Opt in for future club news by email. Delivery setup is pending, and this choice is separate from cookie preferences.</p>
      {state.status === "success" ? (
        <p className="mt-4 text-sm leading-6 text-neutral-800" role="status">{state.message}</p>
      ) : (
        <form action={formAction} className="mt-4 space-y-3">
          <label htmlFor="newsletter-email" className="block text-xs font-bold uppercase tracking-wider">
            Email address
            <input id="newsletter-email" name="email" type="email" autoComplete="email" maxLength={254} required className="mt-2 block w-full" />
          </label>
          <label className="flex items-start gap-2 text-xs leading-5 text-neutral-700">
            <input name="consent" type="checkbox" value="yes" required className="mt-1" />
            <span>I agree to receive EFCC Football Club updates by email.</span>
          </label>
          {state.message ? <p className="text-xs leading-5 text-red-800" role="alert">{state.message}</p> : null}
          <button type="submit" disabled={pending} className="w-full rounded-sm bg-[#da291c] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#a71916] disabled:opacity-60">
            {pending ? "Submitting…" : "Subscribe"}
          </button>
        </form>
      )}
    </aside>
  );
}
