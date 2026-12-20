import Link from "next/link";
import { notFound } from "next/navigation";
import {
  MatchEditorForm,
  MatchEventForm,
  MatchSubstitutionForm,
  MatchTacticalChangeForm,
  MatchPhotoForm,
  MatchPhotoList,
  MatchScoreForm,
  MatchStatisticsForms,
  MatchStatusControls,
  PlayerStatisticsForm,
} from "@/components/admin/match-forms";
import { MatchLineupManager } from "@/components/admin/match-lineup-manager";
import { featureMatchAction } from "@/app/admin/(dashboard)/matches/actions";
import { getMatchActionErrorMessage } from "@/lib/matches/action-errors";
import { getAdminMatchDetails, isPublicAtThisTime } from "@/lib/matches/queries";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";

const notices: Record<string, string> = {
  created: "Match fixture successfully created!",
  saved: "Match details saved.",
  status: "Match status updated.",
  "status-cleanup-pending": "Match status updated. Opponent logo cleanup is queued for retry.",
  score: "Score corrected. The adjustment has been recorded.",
  event: "Match event recorded.",
  lineup: "Match lineup updated.",
  substitution: "Substitution recorded and current lineup updated.",
  "tactical-change": "Tactical change recorded.",
  statistics: "Match statistics saved.",
  "player-statistics": "Player match statistics saved.",
  photo: "Media Library image linked to the match.",
  "photo-removed": "Image unlinked from the match. The media item remains in the library.",
  featured: "Featured match selection updated.",
};

function eventText(event: {
  event_type: string;
  player_name: string | null;
  related_player_name: string | null;
  team_side: string | null;
  minute: number | null;
  added_minute: number | null;
  note: string;
}) {
  const minute = event.minute === null ? "" : `${event.minute}${event.added_minute ? `+${event.added_minute}` : ""}′ · `;
  const side = event.team_side === "efcc" ? "EFCC FC" : event.team_side === "opponent" ? "Opponent" : "Match";
  const action = event.event_type === "goal"
    ? `${event.player_name} scored`
    : event.event_type === "yellow_card"
      ? `${event.player_name} · Yellow card`
      : event.event_type === "red_card"
        ? `${event.player_name} · Red card`
        : event.event_type === "substitution"
          ? `${event.player_name} replaced by ${event.related_player_name}`
          : event.note;
  return `${minute}${side} · ${action}`;
}

export default async function AdminMatchDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const data = await getAdminMatchDetails(id);
  if (!data) notFound();

  const { match } = data;
  const notice = query.notice ? notices[query.notice] : undefined;
  const error = getMatchActionErrorMessage(query.error);
  const publicMatch = isPublicAtThisTime(match);

  return (
    <div className="match-admin">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/matches" className="text-xs font-bold uppercase tracking-wider text-[#a71916] hover:underline">← Match Manager</Link>
        <span className={`match-status match-status-${match.status}`}>{match.status.replace("_", " ")}</span>
      </div>
      <header className="match-admin-hero match-admin-detail-hero">
        <div>
          <p className="match-admin-kicker">{match.competition || "Club match"}</p>
          <h1>EFCC FC <span>{match.efcc_score !== null && match.opponent_score !== null ? `${match.efcc_score}–${match.opponent_score}` : "vs"}</span> {match.opponent}</h1>
          <p>{match.venue || "Venue not supplied"} · {match.kickoff_at ? new Date(match.kickoff_at).toLocaleString("en-NG", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Lagos" }) : "Date and kickoff TBC"}</p>
        </div>
        {publicMatch ? <Link href={`/matches/${match.id}`} target="_blank" rel="noreferrer" className="match-admin-hero-link">View public match ↗</Link> : null}
      </header>

      {notice ? <p className="mb-5 border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">{notice}</p> : null}
      {error ? <p className="mb-5 border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{error}</p> : null}

      <section className="match-admin-section">
        <div className="match-admin-section-heading"><div><p className="match-admin-kicker">Live match controls</p><h2>Matchday operations</h2></div></div>
        <div className="match-admin-panel space-y-6">
          <div><h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider">Status controls</h3><MatchStatusControls match={match} /></div>
          <div className="border-t border-neutral-200 pt-5"><h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider">Current score · corrections are audited</h3><MatchScoreForm match={match} /></div>
          <div className="border-t border-neutral-200 pt-5"><h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider">Record event</h3><MatchEventForm match={match} players={data.players} /></div>
          <div className="border-t border-neutral-200 pt-5">
            <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider">Feature on homepage</h3>
            <div className="flex flex-wrap gap-3">
              {match.status === "upcoming" ? (
                <form action={featureMatchAction}><input type="hidden" name="match_id" value={match.id} /><input type="hidden" name="kind" value="fixture" /><button className="match-admin-neutral-button" type="submit">{match.featured_fixture ? "Featured fixture ✓" : "Feature as next match"}</button></form>
              ) : null}
              {match.status === "full_time" ? (
                <form action={featureMatchAction}><input type="hidden" name="match_id" value={match.id} /><input type="hidden" name="kind" value="result" /><button className="match-admin-neutral-button" type="submit">{match.featured_result ? "Featured result ✓" : "Feature latest result"}</button></form>
              ) : null}
              {!publicMatch ? <p className="text-xs text-neutral-500">Publish the match before featuring it publicly.</p> : null}
            </div>
          </div>
        </div>
      </section>

      <section className="match-admin-section">
        <div className="match-admin-section-heading"><div><p className="match-admin-kicker">Event log</p><h2>Goals, cards and substitutions</h2></div><span>{data.events.length} recent events</span></div>
        <div className="match-admin-panel">
          {data.events.length ? (
            <ol className="divide-y divide-neutral-200">
              {data.events.map(event => <li key={event.id} className="py-3 text-sm text-neutral-700">{eventText(event)}</li>)}
            </ol>
          ) : <p className="text-sm text-neutral-500">No match events recorded.</p>}
        </div>
      </section>

      <section className="match-admin-section">
        <div className="match-admin-section-heading"><div><p className="match-admin-kicker">Starting XI and bench</p><h2>Lineups and formations</h2></div></div>
        <div className="match-admin-panel space-y-5">
          <MatchLineupManager match={match} lineups={data.lineups} players={data.players} />
        </div>
      </section>

      <section className="match-admin-section">
        <div className="match-admin-section-heading"><div><p className="match-admin-kicker">Match-day changes</p><h2>Substitutions and tactics</h2></div></div>
        <div className="match-admin-panel space-y-6">
          <MatchSubstitutionForm match={match} lineups={data.lineups} />
          <div className="border-t border-neutral-200 pt-5">
            <MatchTacticalChangeForm match={match} />
          </div>
        </div>
      </section>

      <section className="match-admin-section">
        <div className="match-admin-section-heading"><div><p className="match-admin-kicker">Match data</p><h2>Team and player statistics</h2></div></div>
        <div className="match-admin-panel space-y-6">
          <MatchStatisticsForms matchId={match.id} statistics={data.statistics} />
          <div className="border-t border-neutral-200 pt-5">
            <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider">Individual EFCC player statistics</h3>
            <div className="space-y-5">
              {data.playerStatistics.map(stat => (
                <PlayerStatisticsForm key={stat.id} matchId={match.id} players={data.players} initial={stat} />
              ))}
              <PlayerStatisticsForm matchId={match.id} players={data.players} />
            </div>
          </div>
        </div>
      </section>

      <section className="match-admin-section">
        <div className="match-admin-section-heading"><div><p className="match-admin-kicker">Photography</p><h2>Match images</h2></div></div>
        <div className="match-admin-panel space-y-5">
          <p className="text-sm leading-6 text-neutral-600">Link existing published photographs from the shared Media Library. Files are not duplicated.</p>
          <MatchPhotoForm matchId={match.id} media={data.media} />
          <div className="border-t border-neutral-200 pt-3"><MatchPhotoList matchId={match.id} photos={data.photos} media={data.media} /></div>
        </div>
      </section>

      <section className="match-admin-section">
        <div className="match-admin-section-heading"><div><p className="match-admin-kicker">Report and video</p><h2>Match content</h2></div></div>
        <MatchEditorForm match={match} competitions={data.competitions} videos={data.videos} media={data.media} />
      </section>
    </div>
  );
}
