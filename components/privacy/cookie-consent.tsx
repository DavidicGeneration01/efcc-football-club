"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type Consent = {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  savedAt: string;
};

const storageKey = "efcc-cookie-consent-v1";

function isConsent(value: unknown): value is Consent {
  if (!value || typeof value !== "object") return false;
  const consent = value as Partial<Consent>;
  return consent.necessary === true &&
    typeof consent.analytics === "boolean" &&
    typeof consent.marketing === "boolean" &&
    typeof consent.savedAt === "string";
}

export function CookieConsent() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<Consent | null>(null);
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (isConsent(parsed)) {
          queueMicrotask(() => {
            setConsent(parsed);
            setAnalytics(parsed.analytics);
            setMarketing(parsed.marketing);
          });
        }
      }
    } catch (error) {
      console.warn("Could not read EFCC cookie preferences.", error);
    }
    queueMicrotask(() => setReady(true));

    const openFromLink = () => {
      if (window.location.hash === "#cookie-settings") {
        setSettingsOpen(true);
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      }
    };
    const openFromSettingsButton = () => setSettingsOpen(true);
    openFromLink();
    window.addEventListener("hashchange", openFromLink);
    window.addEventListener("efcc:open-cookie-settings", openFromSettingsButton);
    return () => {
      window.removeEventListener("hashchange", openFromLink);
      window.removeEventListener("efcc:open-cookie-settings", openFromSettingsButton);
    };
  }, []);

  function savePreferences(nextAnalytics: boolean, nextMarketing: boolean) {
    const next: Consent = {
      necessary: true,
      analytics: nextAnalytics,
      marketing: nextMarketing,
      savedAt: new Date().toISOString(),
    };
    setConsent(next);
    setAnalytics(nextAnalytics);
    setMarketing(nextMarketing);
    setSettingsOpen(false);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch (error) {
      console.warn("Could not persist EFCC cookie preferences.", error);
    }
  }

  if (!ready || pathname.startsWith("/admin") || (consent && !settingsOpen)) return null;

  return (
    <aside id="cookie-settings" className="club-consent" aria-labelledby="cookie-consent-heading">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#b51f17]">Your privacy</p>
          <h2 id="cookie-consent-heading" className="mt-1 text-lg font-extrabold">Cookie preferences</h2>
        </div>
        {consent ? (
          <button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close cookie settings" className="rounded-sm px-2 py-1 text-xl leading-none text-neutral-500 hover:bg-neutral-100">×</button>
        ) : null}
      </div>
      <p className="mt-2 text-sm leading-6 text-neutral-600">
        Necessary session technology supports site features. Optional analytics and marketing storage stay off unless you choose them.
      </p>
      {settingsOpen ? (
        <div className="mt-4 space-y-3 border-t border-neutral-200 pt-4">
          <label className="flex items-center justify-between gap-4 text-sm">
            <span><span className="block font-bold">Necessary</span><span className="text-xs text-neutral-600">Always active for site functionality.</span></span>
            <input type="checkbox" checked disabled aria-label="Necessary cookies always active" />
          </label>
          <label className="flex items-center justify-between gap-4 text-sm">
            <span><span className="block font-bold">Analytics</span><span className="text-xs text-neutral-600">Optional audience measurement.</span></span>
            <input type="checkbox" checked={analytics} onChange={event => setAnalytics(event.currentTarget.checked)} />
          </label>
          <label className="flex items-center justify-between gap-4 text-sm">
            <span><span className="block font-bold">Marketing</span><span className="text-xs text-neutral-600">Optional marketing-related storage.</span></span>
            <input type="checkbox" checked={marketing} onChange={event => setMarketing(event.currentTarget.checked)} />
          </label>
        </div>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-2">
        {settingsOpen ? (
          <button type="button" onClick={() => savePreferences(analytics, marketing)} className="rounded-sm bg-[#da291c] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#a71916]">Save settings</button>
        ) : null}
        <button type="button" onClick={() => savePreferences(true, true)} className="rounded-sm bg-[#da291c] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#a71916]">Accept</button>
        <button type="button" onClick={() => savePreferences(false, false)} className="rounded-sm border border-neutral-300 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider hover:bg-neutral-50">Reject optional</button>
        {!settingsOpen ? (
          <button type="button" onClick={() => setSettingsOpen(true)} className="rounded-sm border border-neutral-300 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider hover:bg-neutral-50">Settings</button>
        ) : null}
      </div>
    </aside>
  );
}
