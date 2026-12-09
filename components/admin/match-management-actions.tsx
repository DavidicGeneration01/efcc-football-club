"use client";

import { useFormStatus } from "react-dom";
import {
  archiveMatchAction,
  restoreMatchAction,
} from "@/app/admin/(dashboard)/matches/actions";
import type { MatchRecord } from "@/lib/matches/types";

function ActionButton({
  pendingLabel,
  children,
  tone,
}: {
  pendingLabel: string;
  children: string;
  tone: "archive" | "restore";
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`min-h-9 rounded-sm border px-3 py-2 text-[10px] font-bold uppercase tracking-wider disabled:cursor-wait disabled:opacity-60 ${
        tone === "archive"
          ? "border-red-200 text-red-800 hover:bg-red-50"
          : "border-green-200 text-green-800 hover:bg-green-50"
      }`}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

export function MatchManagementActions({ match }: { match: MatchRecord }) {
  const opponent = match.opponent;
  const kickoff = match.kickoff_at
    ? new Date(match.kickoff_at).toLocaleString("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Lagos",
      })
    : "date and kickoff TBC";
  const label = `${match.home_away === "away" ? opponent : "EFCC FC"} vs ${match.home_away === "away" ? "EFCC FC" : opponent}, ${match.competition || "Club match"}, ${kickoff}, ${match.venue || "venue TBC"}`;

  if (match.publication_status === "archived") {
    return (
      <form action={restoreMatchAction}>
        <input type="hidden" name="match_id" value={match.id} />
        <ActionButton tone="restore" pendingLabel="Restoring…">Restore to draft</ActionButton>
      </form>
    );
  }

  return (
    <form
      action={archiveMatchAction}
      onSubmit={event => {
        if (!window.confirm(`Archive this match from public listings?\n\n${label}\n\nThe match record and related history will be preserved and can be restored.`)) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="match_id" value={match.id} />
      <ActionButton tone="archive" pendingLabel="Archiving…">Archive match</ActionButton>
    </form>
  );
}
