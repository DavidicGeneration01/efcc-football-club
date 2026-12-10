import Image from "next/image";
import Link from "next/link";
import type { MatchRecord } from "@/lib/matches/types";
import { KickoffCountdown } from "@/components/matches/kickoff-countdown";

const efccCrest = "/image/club/efcc-logo.webp.webp";

function formatKickoff(value: string | null) {
  if (!value) return "Date and kickoff to be confirmed";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date and kickoff to be confirmed";
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(date);
}

function statusLabel(status: MatchRecord["status"]) {
  return status.replace("_", " ");
}

function Crest({ src, label, fallback }: { src: string | null; label: string; fallback: string }) {
  return (
    <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-full border border-neutral-200 bg-white p-2 shadow-[inset_0_1px_2px_rgba(0,0,0,.06)] sm:size-16">
      {src
        ? <Image src={src} alt={label} fill sizes="64px" className="object-contain p-2" />
        : <span className="text-lg font-extrabold text-neutral-500" aria-label={`${label} unavailable`}>{fallback.slice(0, 1).toUpperCase()}</span>}
    </span>
  );
}

export function MatchCard({
  match,
  competitionName,
}: {
  match: MatchRecord;
  competitionName?: string | null;
}) {
  const hasScore = match.efcc_score !== null && match.opponent_score !== null;
  const result = match.status === "full_time" || match.status === "live" || match.status === "half_time";

  return (
    <article className="match-card group">
      <div className="match-card-topline">
        <span>{competitionName || match.competition || "Club match"}</span>
        <span className={`match-status match-status-${match.status}`}>
          {match.status === "live" || match.status === "half_time" ? <i aria-hidden /> : null}
          {statusLabel(match.status)}
        </span>
      </div>
      <div className="match-card-teams">
        <div className="match-card-team">
          <Crest src={efccCrest} label="EFCC Football Club crest" fallback="E" />
          <span>EFCC FC</span>
        </div>
        <div className="match-card-score">
          {result && hasScore
            ? <strong>{match.efcc_score}<span>:</span>{match.opponent_score}</strong>
            : <strong className="match-card-vs">VS</strong>}
          <span>{match.home_away === "home" ? "Home" : match.home_away === "away" ? "Away" : "Venue TBC"}</span>
        </div>
        <div className="match-card-team match-card-opponent">
          <Crest src={match.opponent_crest_media_id ? `/api/media/${match.opponent_crest_media_id}` : null} label={`${match.opponent} crest`} fallback={match.opponent} />
          <span>{match.opponent}</span>
        </div>
      </div>
      <div className="match-card-meta">
        <time dateTime={match.kickoff_at ?? undefined}>{formatKickoff(match.kickoff_at)}</time>
        {match.venue ? <span>{match.venue}</span> : null}
        {match.status === "upcoming" && match.kickoff_at ? <KickoffCountdown kickoffAt={match.kickoff_at} /> : null}
      </div>
      <Link href={`/matches/${match.id}`} className="match-card-link">
        Match details <span aria-hidden>↗</span>
      </Link>
    </article>
  );
}

