"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function LiveMatchRefresh({
  active,
  message = "Live scores refresh automatically every 30 seconds.",
}: {
  active: boolean;
  message?: string;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => router.refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, [active, router]);

  return active ? (
    <p className="text-xs font-semibold text-neutral-500" role="status">
      {message}
    </p>
  ) : null;
}
