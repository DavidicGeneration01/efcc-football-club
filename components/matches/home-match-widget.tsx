import Image from "next/image";
import Link from "next/link";
import type { MatchRecord } from "@/lib/matches/types";

function formatTime(value: string | null) {
  if (!value) return "Kickoff TBC";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Kickoff TBC";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  }).format(date);
}

function WidgetCard({ match, type }: { match: MatchRecord; type: "fixture" | "result" }) {
  return (
    <Link href={`/matches/${match.id}`} className="home-match-card">
      <span className="home-match-card-label">
        {type === "fixture" ? "Next fixture" : "Latest result"}
        {match.status === "live" || match.status === "half_time" ? <i aria-hidden>LIVE</i> : null}
      </span>
      <span className="home-match-card-teams">
        <span><Image src="/image/club/efcc-logo.webp.webp" alt="" width={32} height={36} />EFCC FC</span>
        <b>{type === "result" ? `${match.efcc_score ?? "—"} – ${match.opponent_score ?? "—"}` : "VS"}</b>
        <span>{match.opponent_crest_media_id ? <Image src={`/api/media/${match.opponent_crest_media_id}`} alt="" width={32} height={36} unoptimized /> : <i className="home-match-crest-fallback" aria-hidden>{match.opponent.slice(0, 1)}</i>}{match.opponent}</span>
      </span>
      <span className="home-match-card-meta">{formatTime(match.kickoff_at)}{match.venue ? ` · ${match.venue}` : ""}</span>
      <span className="home-match-card-action">Match details <b aria-hidden>↗</b></span>
    </Link>
  );
}

export function HomeMatchWidget({
  fixture,
  result,
  live,
  unavailable,
}: {
  fixture: MatchRecord | null;
  result: MatchRecord | null;
  live: MatchRecord[];
  unavailable: boolean;
}) {
  const liveMatch = live[0] ?? null;
  const fixtureCard = liveMatch ?? fixture;
  return (
    <section className="home-match-widget" aria-label="Featured match information">
      <div className="home-match-widget-cards">
        {fixtureCard ? <WidgetCard match={fixtureCard} type="fixture" /> : null}
        {result && result.id !== fixtureCard?.id ? <WidgetCard match={result} type="result" /> : null}
        {!fixtureCard && !result ? (
          <p className="home-match-empty" role="status">
            {unavailable ? "Match updates are temporarily unavailable." : "No fixtures or results have been published yet."}
          </p>
        ) : null}
      </div>
      <Link href="/matches" className="home-match-centre-link">Open Match Centre <span aria-hidden>↗</span></Link>
    </section>
  );
}
