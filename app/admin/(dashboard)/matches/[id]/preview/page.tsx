import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdminMatchDetails } from "@/lib/matches/queries";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";

export default async function AdminMatchPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const { id } = await params;
  const data = await getAdminMatchDetails(id);
  if (!data) notFound();

  const { match } = data;
  const scoreAvailable = match.efcc_score !== null && match.opponent_score !== null;

  return (
    <div className="match-admin">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/admin/matches/${match.id}`} className="text-xs font-bold uppercase tracking-wider text-[#a71916] hover:underline">← Back to match editor</Link>
        <span className="match-admin-pub-status">Staff preview · {match.publication_status}</span>
      </div>
      <section className="match-detail-hero">
        <p className="match-kicker">{match.competition || "Club match"}</p>
        <h1 className="sr-only">Preview: EFCC FC vs {match.opponent}</h1>
        <div className="match-detail-scoreboard">
          <div className="match-detail-team">
            <Image src="/image/club/efcc-logo.webp.webp" alt="EFCC Football Club crest" width={76} height={76} className="match-detail-crest" />
            <span>EFCC FC</span>
            <small>{match.home_away === "away" ? "Away" : "Home"}</small>
          </div>
          <div className="match-detail-score">
            {scoreAvailable
              ? <strong>{match.efcc_score}<span>:</span>{match.opponent_score}</strong>
              : <strong className="match-detail-vs">VS</strong>}
            <time dateTime={match.kickoff_at ?? undefined}>
              {match.kickoff_at
                ? new Intl.DateTimeFormat("en-NG", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(match.kickoff_at))
                : "Date and kickoff to be confirmed"}
            </time>
            {match.venue ? <span>{match.venue}</span> : null}
          </div>
          <div className="match-detail-team">
            {match.opponent_crest_media_id
              ? <Image src={`/api/media/${match.opponent_crest_media_id}`} alt={`${match.opponent} crest`} width={76} height={76} className="match-detail-crest" unoptimized />
              : <span className="match-detail-crest match-detail-crest-fallback" aria-label={`${match.opponent} crest unavailable`}>{match.opponent.slice(0, 1).toUpperCase()}</span>}
            <span>{match.opponent}</span>
            <small>{match.home_away === "away" ? "Home" : "Away"}</small>
          </div>
        </div>
        <span className={`match-status match-status-${match.status}`}>{match.status.replace("_", " ")}</span>
      </section>

      <div className="match-centre-main match-detail-main">
        {match.match_summary || match.match_report ? (
          <article className="match-report-detail">
            <p className="match-section-kicker">The match story</p>
            <h2>Match report</h2>
            {match.match_summary ? <p className="match-report-summary">{match.match_summary}</p> : null}
            {match.match_report ? <div className="match-report-body">{match.match_report}</div> : null}
          </article>
        ) : <p className="match-empty-state">No match report or summary has been added.</p>}

        <section className="match-content-section">
          <div className="match-section-heading"><div><p className="match-section-kicker">Matchday timeline</p><h2>Events</h2></div></div>
          {data.events.length ? (
            <ol className="match-timeline">
              {data.events.map(event => (
                <li key={event.id}>
                  <time>{event.minute === null ? "—" : `${event.minute}${event.added_minute ? `+${event.added_minute}` : ""}′`}</time>
                  <span className={`match-event-dot match-event-${event.event_type}`} aria-hidden />
                  <div>
                    <strong>{event.event_type === "goal" ? `${event.player_name} scored` : event.event_type === "score_adjustment" ? event.note : event.event_type === "substitution" ? `${event.player_name} replaced by ${event.related_player_name}` : `${event.player_name} · ${event.event_type.replace("_", " ")}`}</strong>
                    <small>{event.team_side === "efcc" ? "EFCC FC" : event.team_side === "opponent" ? match.opponent : "Official update"}</small>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="match-empty-state">No match events have been recorded.</p>}
        </section>
      </div>
    </div>
  );
}
