"use client";

import { useEffect, useState } from "react";

function formatRemaining(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return days
    ? `${days}d ${hours}h ${minutes}m`
    : `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

export function KickoffCountdown({ kickoffAt }: { kickoffAt: string }) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const kickoff = Date.parse(kickoffAt);
    if (!Number.isFinite(kickoff)) return;
    const update = () => setRemaining(Math.max(0, kickoff - Date.now()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [kickoffAt]);

  return (
    <p className="text-xs font-semibold tabular-nums text-[#b51f17]" role="status" aria-label="Time until kickoff">
      {remaining === null ? "Kickoff countdown loading" : remaining > 0 ? `Kickoff in ${formatRemaining(remaining)}` : "Scheduled kickoff time has passed"}
    </p>
  );
}
