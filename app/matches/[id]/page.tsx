import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { LiveMatchRefresh } from "@/components/matches/live-match-refresh";
import { KickoffCountdown } from "@/components/matches/kickoff-countdown";
import { PublicYoutubeVideoGallery } from "@/components/media/public-youtube-video-gallery";
import { MatchLineupsLoading, MatchLineupsSection } from "@/components/matches/match-lineups-section";
import { getPublicMatchDetails } from "@/lib/matches/queries";

function formatKickoff(value: string | null) {
  if (!value) return "Date and kickoff to be confirmed";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date and kickoff to be confirmed";
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(date);
}

function eventMinute(minute: number | null, added: number | null) {
  if (minute === null) return "—";
  return `${minute}${added ? `+${added}` : ""}′`;
}

function eventDescription(event: {
  event_type: string;
  player_name: string | null;
  related_player_name: string | null;
  team_side: string | null;
  note: string;
}) {
  if (event.event_type === "score_adjustment") return event.note || "Score correction";
  const name = event.player_name || "Player";
  if (event.event_type === "goal") return `${name} scored`;
  if (event.event_type === "yellow_card") return `${name} · Yellow card`;
  if (event.event_type === "red_card") return `${name} · Red card`;
  if (event.event_type === "substitution") return `${name} replaced by ${event.related_player_name || "substitute"}`;
  return event.note || "Match event";
}

export default async function MatchDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getPublicMatchDetails(id);
  if (!data) notFound();

  const { match, events, lineups, statistics, playerStatistics, photos, highlight, videos, liveEvents, players } = data;
  const live = match.status === "live" || match.status === "half_time";
  const broadcastLive = liveEvents.some(event => event.lifecycle_status === "live");
  const playerById = new Map(players.map(player => [player.id, player]));
  const efccStats = statistics.find(stat => stat.team_side === "efcc");
  const opponentStats = statistics.find(stat => stat.team_side === "opponent");

  return (
    <>
      <SiteHeader />
      <main>
        <section className="match-detail-hero">
          <div className="match-detail-hero-top">
            <Link href="/matches" className="match-back-link">← Match centre</Link>
            <span className={`match-status match-status-${match.status}`}>
              {live ? <i aria-hidden /> : null}
              {match.status.replace("_", " ")}
            </span>
          </div>
          <p className="match-kicker">{data.competition?.name ?? match.competition ?? "EFCC Football Club"}</p>
          {data.competition?.season ? <p className="match-detail-season">{data.competition.season}</p> : null}
          <div className="match-detail-scoreboard">
            <div className="match-detail-team">
              <Image src="/image/club/efcc-logo.webp.webp" alt="EFCC Football Club crest" width={88} height={88} className="match-detail-crest" />
              <span>EFCC FC</span>
              <small>{match.home_away === "home" ? "Home" : "Away"}</small>
            </div>
            <div className="match-detail-score">
              {match.efcc_score !== null && match.opponent_score !== null
                ? <strong>{match.efcc_score}<span>:</span>{match.opponent_score}</strong>
                : <strong className="match-detail-vs">VS</strong>}
              <time dateTime={match.kickoff_at ?? undefined}>{formatKickoff(match.kickoff_at)}</time>
              {match.status === "upcoming" && match.kickoff_at ? <KickoffCountdown kickoffAt={match.kickoff_at} /> : null}
              {match.venue ? <span>{match.venue}</span> : null}
            </div>
            <div className="match-detail-team">
              {match.opponent_crest_media_id ? (
                <Image src={`/api/media/${match.opponent_crest_media_id}`} alt={`${match.opponent} crest`} width={88} height={88} className="match-detail-crest" unoptimized />
              ) : (
                <span className="match-detail-crest match-detail-crest-fallback" aria-label={`${match.opponent} crest unavailable`}>
                  {match.opponent.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span>{match.opponent}</span>
              <small>{match.home_away === "home" ? "Away" : "Home"}</small>
            </div>
          </div>
          {data.competition ? (
            <Link href={`/matches?competition=${encodeURIComponent(data.competition.id)}#league-table`} className="match-detail-competition-link">
              Competition table <span aria-hidden>↗</span>
            </Link>
          ) : null}
          <LiveMatchRefresh
            active={live || broadcastLive}
            message={broadcastLive && !live ? "Broadcast availability is checked every 30 seconds." : "Live match updates are checked every 30 seconds."}
          />
        </section>

        <div className="match-centre-main match-detail-main">
          {liveEvents.length ? (
            <section className="match-content-section" aria-labelledby="match-live-coverage">
              <div className="match-section-heading">
                <div><p className="match-section-kicker">EFCC Live</p><h2 id="match-live-coverage">Broadcast coverage</h2></div>
              </div>
              <div className="grid gap-5">
                {liveEvents.map(event => (
                  <article key={event.id} className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#242424] via-[#111] to-[#5a100b] p-5 text-white shadow-[0_22px_50px_rgba(17,17,17,.22)]">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-lg font-bold">{event.title}</h3>
                      <span className={`rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[.15em] ${event.lifecycle_status === "live" ? "border-red-300/50 bg-red-600/20 text-red-100" : "border-white/20 bg-white/10 text-neutral-200"}`}>
                        Broadcast {event.lifecycle_status === "testing" ? "starting" : event.lifecycle_status}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-neutral-300">{event.description}</p>
                    <p className="mt-2 text-xs text-neutral-400">
                      Match status: {match.status.replace("_", " ")} · Scheduled: {formatKickoff(event.scheduled_start_at)}
                    </p>
                    {event.lifecycle_status === "live" ? (
                      <div className="mt-4 aspect-video overflow-hidden rounded-xl border border-white/15 bg-black">
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(event.youtube_broadcast_id)}`}
                          title={`${event.title} live broadcast`}
                          loading="lazy"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          referrerPolicy="strict-origin-when-cross-origin"
                          allowFullScreen
                          className="h-full w-full"
                        />
                      </div>
                    ) : event.replay_video_id ? (
                      <div className="mt-4 aspect-video overflow-hidden rounded-xl border border-white/15 bg-black">
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(event.replay_video_id)}`}
                          title={`${event.title} replay`}
                          loading="lazy"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          referrerPolicy="strict-origin-when-cross-origin"
                          allowFullScreen
                          className="h-full w-full"
                        />
                      </div>
                    ) : event.lifecycle_status === "ended" ? (
                      <p className="mt-4 rounded-lg border border-white/15 bg-white/5 p-4 text-sm text-neutral-200">
                        The broadcast has ended. The replay will appear here after YouTube confirms processing and staff publish it.
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <section className="match-content-section">
            <div className="match-section-heading">
              <div><p className="match-section-kicker">Matchday timeline</p><h2>Events</h2></div>
            </div>
            {events.length ? (
              <ol className="match-timeline">
                {events.map(event => (
                  <li key={event.id}>
                    <time>{eventMinute(event.minute, event.added_minute)}</time>
                    <span className={`match-event-dot match-event-${event.event_type}`} aria-hidden />
                    <div>
                      <strong>{eventDescription(event)}</strong>
                      <small>{event.team_side === "efcc" ? "EFCC FC" : event.team_side === "opponent" ? match.opponent : "Official update"}</small>
                    </div>
                    {event.event_type === "goal" ? <b className="match-event-score">GOAL</b> : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="match-empty-state">No match events have been recorded.</p>
            )}
          </section>

          <Suspense fallback={<MatchLineupsLoading />}>
            <MatchLineupsSection match={match} lineups={lineups} players={players} />
          </Suspense>

          <section className="match-content-section">
            <div className="match-section-heading">
              <div><p className="match-section-kicker">The numbers</p><h2>Match statistics</h2></div>
            </div>
            {efccStats || opponentStats ? (
              <div className="match-table-wrap">
                <table className="match-table match-statistics-table">
                  <caption className="sr-only">Match statistics for EFCC and their opponent</caption>
                  <thead><tr><th scope="col">Statistic</th><th scope="col">EFCC FC</th><th scope="col">{match.opponent}</th></tr></thead>
                  <tbody>
                    {[
                      ["Shots", efccStats?.shots, opponentStats?.shots],
                      ["Shots on target", efccStats?.shots_on_target, opponentStats?.shots_on_target],
                      ["Possession", efccStats?.possession_percent, opponentStats?.possession_percent],
                      ["Corners", efccStats?.corners, opponentStats?.corners],
                      ["Fouls", efccStats?.fouls, opponentStats?.fouls],
                      ["Offsides", efccStats?.offsides, opponentStats?.offsides],
                      ["Yellow cards", efccStats?.yellow_cards, opponentStats?.yellow_cards],
                      ["Red cards", efccStats?.red_cards, opponentStats?.red_cards],
                    ].map(([label, efcc, opponent]) => (
                      <tr key={String(label)}><th scope="row">{label}</th><td>{efcc ?? "—"}{label === "Possession" && efcc !== null && efcc !== undefined ? "%" : ""}</td><td>{opponent ?? "—"}{label === "Possession" && opponent !== null && opponent !== undefined ? "%" : ""}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="match-empty-state">No match statistics have been published.</p>
            )}

            {playerStatistics.length ? (
              <div className="mt-6">
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wider">EFCC player statistics</h3>
                <div className="match-table-wrap">
                  <table className="match-table">
                    <caption className="sr-only">Individual player statistics</caption>
                    <thead><tr><th scope="col">Player</th><th scope="col">Min</th><th scope="col">G</th><th scope="col">A</th><th scope="col">Shots</th><th scope="col">Passes</th><th scope="col">Tackles</th><th scope="col">Rating</th></tr></thead>
                    <tbody>
                      {playerStatistics.map(stat => (
                        <tr key={stat.id}>
                          <th scope="row">{playerById.get(stat.player_id)?.full_name ?? "Player profile unavailable"}</th>
                          <td>{stat.minutes_played ?? "—"}</td><td>{stat.goals}</td><td>{stat.assists}</td>
                          <td>{stat.shots ?? "—"}</td><td>{stat.passes ?? "—"}</td><td>{stat.tackles ?? "—"}</td><td>{stat.rating ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </section>

          {match.match_summary || match.match_report ? (
            <article className="match-report-detail">
              <p className="match-section-kicker">The match story</p>
              <h2>Match report</h2>
              {match.match_summary ? <p className="match-report-summary">{match.match_summary}</p> : null}
              {match.match_report ? <div className="match-report-body">{match.match_report}</div> : null}
            </article>
          ) : null}

          {photos.length ? (
            <section className="match-content-section">
              <div className="match-section-heading"><div><p className="match-section-kicker">From the gallery</p><h2>Match photographs</h2></div></div>
              <div className="match-photo-grid">
                {photos.map(photo => (
                  <figure key={photo.id}>
                    <Image src={`/api/media/${photo.media_id}`} alt={photo.alt_text} fill sizes="(max-width: 700px) 100vw, 50vw" className="object-cover" unoptimized />
                    {photo.caption ? <figcaption>{photo.caption}</figcaption> : null}
                  </figure>
                ))}
              </div>
            </section>
          ) : null}

          {videos.length ? (
            <section className="match-content-section">
              <div className="match-section-heading"><div><p className="match-section-kicker">Watch the action</p><h2>Match videos</h2></div></div>
              <PublicYoutubeVideoGallery videos={videos} categories={["match_highlights"]} />
            </section>
          ) : highlight?.youtube_video_id ? (
            <section className="match-content-section">
              <div className="match-section-heading"><div><p className="match-section-kicker">Watch the action</p><h2>Video highlights</h2></div></div>
              <a className="match-highlight-link" href={`https://www.youtube.com/watch?v=${encodeURIComponent(highlight.youtube_video_id)}`} target="_blank" rel="noreferrer">
                {highlight.thumbnail_url ? <span className="match-highlight-image" style={{ backgroundImage: `url("${highlight.thumbnail_url.replaceAll('"', "%22")}")` }} /> : <span className="match-highlight-placeholder" aria-hidden>▶</span>}
                <span><strong>{highlight.title}</strong><small>Watch on the official EFCC YouTube channel ↗</small></span>
              </a>
            </section>
          ) : null}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
