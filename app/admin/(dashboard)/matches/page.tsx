import Link from "next/link";
import {
  CompetitionForm,
  CompetitionStandingForm,
  MatchEditorForm,
} from "@/components/admin/match-forms";
import { MatchManagementActions } from "@/components/admin/match-management-actions";
import { getMatchActionErrorMessage } from "@/lib/matches/action-errors";
import { getPotentialDuplicateMatchGroups } from "@/lib/matches/fixture-identity";
import { getAdminCompetitionStandings, getAdminMatchOverview } from "@/lib/matches/queries";
import { calculateStandings } from "@/lib/matches/validation";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";

const notices: Record<string, { tone: "success" | "error"; message: string }> = {
  created: { tone: "success", message: "Match fixture successfully created!" },
  saved: { tone: "success", message: "Match changes saved." },
  status: { tone: "success", message: "Match status updated." },
  archived: { tone: "success", message: "Match archived from public listings. Its record and match history are preserved." },
  restored: { tone: "success", message: "Match restored as a draft." },
  "status-cleanup-pending": { tone: "success", message: "Match status updated. Opponent logo cleanup is queued for retry." },
  "archived-cleanup-pending": { tone: "success", message: "Match archived. Opponent logo cleanup is queued for retry." },
  "competition-saved": { tone: "success", message: "Competition saved." },
  "standing-saved": { tone: "success", message: "Competition table row saved." },
  "standing-removed": { tone: "success", message: "Competition table row removed." },
};

function isPublicMatch(match: {
  published?: boolean;
  publication_status: string;
  published_at: string | null;
  scheduled_publish_at: string | null;
}) {
  const now = Date.now();
  return (match.publication_status === "published" && match.published === true && Boolean(match.published_at) && Date.parse(match.published_at!) <= now)
    || (match.publication_status === "scheduled" && Boolean(match.scheduled_publish_at) && Date.parse(match.scheduled_publish_at!) <= now);
}

export default async function AdminMatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ competition?: string; notice?: string; error?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const params = await searchParams;
  const result = await getAdminMatchOverview();
  const selectedCompetition = result.competitions.find(item => item.id === params.competition)
    ?? result.competitions.find(item => item.standings_mode === "manual")
    ?? null;
  const manualStandings = selectedCompetition?.standings_mode === "manual"
    ? await getAdminCompetitionStandings(selectedCompetition.id)
    : [];
  const automaticStandings = selectedCompetition?.standings_mode === "automatic"
    ? calculateStandings(result.matches.filter(match =>
      match.competition_id === selectedCompetition.id
      && match.status === "full_time"
      && match.efcc_score !== null
      && match.opponent_score !== null
      && isPublicMatch(match)))
    : [];
  const liveCount = result.matches.filter(match => match.status === "live" || match.status === "half_time").length;
  const fixtureCount = result.matches.filter(match => match.status === "upcoming").length;
  const resultCount = result.matches.filter(match => match.status === "full_time").length;
  const draftCount = result.matches.filter(match => match.publication_status === "draft").length;
  const duplicateGroups = getPotentialDuplicateMatchGroups(result.matches);
  const potentialDuplicateIds = new Set(duplicateGroups.flatMap(group => group.map(match => match.id)));
  const notice = params.notice ? notices[params.notice] : undefined;
  const error = getMatchActionErrorMessage(params.error);

  return (
    <div className="match-admin">
      <header className="match-admin-hero">
        <div>
          <p className="match-admin-kicker">Club operations</p>
          <h1>Match Manager</h1>
          <p>Manage verified fixtures, live updates, reports, competition tables and matchday data.</p>
        </div>
        <Link href="/matches" target="_blank" rel="noreferrer" className="match-admin-hero-link">Open public Match Centre ↗</Link>
      </header>

      {notice ? <p className={`mt-5 border p-4 text-sm ${notice.tone === "success" ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800"}`} role="status">{notice.message}</p> : null}
      {error ? <p className="mt-5 border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{error}</p> : null}

      <section className="match-admin-summary-grid" aria-label="Match overview">
        {[
          ["Fixtures", fixtureCount, "Scheduled matches"],
          ["Live", liveCount, "Live or half-time"],
          ["Results", resultCount, "Full-time matches"],
          ["Drafts", draftCount, "Not public"],
        ].map(([label, count, detail]) => (
          <article key={label} className="match-admin-summary-card">
            <span>{label}</span><strong>{count}</strong><small>{detail}</small>
          </article>
        ))}
      </section>

      <section className="match-admin-section" id="fixtures">
        <div className="match-admin-section-heading">
          <div><p className="match-admin-kicker">Fixtures and results</p><h2>Match schedule</h2></div>
          <span>{result.matches.length} matches</span>
        </div>
        {duplicateGroups.length ? (
          <p className="mb-4 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" role="status">
            {duplicateGroups.length} possible duplicate fixture group{duplicateGroups.length === 1 ? "" : "s"} found by matching competition, home/away teams, exact kickoff time and venue. Review each record and its history before archiving; matches are never removed automatically.
          </p>
        ) : null}
        <div className="match-admin-two-col">
          <MatchEditorForm match={null} competitions={result.competitions} videos={result.videos} media={result.media} />
          <div className="match-admin-panel match-admin-list-panel">
            <div className="match-admin-panel-heading">
              <div><p className="match-admin-kicker">Existing records</p><h2>All matches</h2></div>
            </div>
            {result.matches.length ? (
              <div className="match-admin-match-list">
                {result.matches.map(match => (
                  <article key={match.id} className="match-admin-match-row">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3>{match.home_away === "away" ? `${match.opponent} vs EFCC FC` : `EFCC FC vs ${match.opponent}`}</h3>
                        {potentialDuplicateIds.has(match.id) ? (
                          <span className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-amber-900">
                            Possible duplicate · review
                          </span>
                        ) : null}
                        <span className={`match-status match-status-${match.status}`}>{match.status.replace("_", " ")}</span>
                        <span className="match-admin-pub-status">{match.publication_status}</span>
                      </div>
                      <p>
                        {match.competition || "No competition"}
                        {" · "}
                        {match.kickoff_at
                          ? new Date(match.kickoff_at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" })
                          : "Date and kickoff TBC"}
                        {" · "}
                        {match.venue || "Venue TBC"}
                      </p>
                      {match.status === "full_time" ? <strong className="match-admin-list-score">{match.efcc_score ?? "—"} – {match.opponent_score ?? "—"}</strong> : null}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Link href={`/admin/matches/${match.id}`} className="match-admin-edit-link">Manage ↗</Link>
                      <MatchManagementActions match={match} />
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="match-empty-state">No match records yet. Add verified fixture details to get started.</p>
            )}
          </div>
        </div>
      </section>

      <section className="match-admin-section" id="competitions">
        <div className="match-admin-section-heading">
          <div><p className="match-admin-kicker">Seasons and competitions</p><h2>Competition manager</h2></div>
        </div>
        <div className="match-admin-two-col">
          <div className="match-admin-panel">
            <div className="match-admin-panel-heading"><div><p className="match-admin-kicker">Competition directory</p><h2>Add competition</h2></div></div>
            <CompetitionForm />
          </div>
          <div className="match-admin-panel">
            <div className="match-admin-panel-heading"><div><p className="match-admin-kicker">Existing</p><h2>Manage competitions</h2></div></div>
            <div className="space-y-3">
              {result.competitions.map(competition => (
                <details key={competition.id} className="match-admin-competition">
                  <summary><span><strong>{competition.name}</strong><small>{competition.season || "Season not set"} · {competition.publication_status} · {competition.standings_mode} standings</small></span><b>Edit</b></summary>
                  <CompetitionForm competition={competition} />
                </details>
              ))}
              {!result.competitions.length ? <p className="text-sm text-neutral-500">No competitions have been created.</p> : null}
            </div>
          </div>
        </div>
      </section>

      <section className="match-admin-section" id="league-table">
        <div className="match-admin-section-heading">
          <div><p className="match-admin-kicker">Verified team records</p><h2>League tables</h2></div>
        </div>
        <div className="match-admin-panel">
          {result.competitions.length ? (
            <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
              <label className="min-w-[220px] flex-1 text-xs font-bold uppercase tracking-wider">Competition
                <select name="competition" defaultValue={selectedCompetition?.id ?? ""} className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case">
                  {result.competitions.map(competition => <option key={competition.id} value={competition.id}>{competition.name}{competition.season ? ` · ${competition.season}` : ""}</option>)}
                </select>
              </label>
              <button type="submit" className="match-admin-neutral-button">Load table</button>
            </form>
          ) : null}
          {selectedCompetition ? (
            selectedCompetition.standings_mode === "automatic" ? (
              <>
                <p className="mb-4 text-sm text-neutral-600">Calculated from published full-time matches. Scores and positions are derived from recorded results; this table is not manually editable.</p>
                {automaticStandings.length ? (
                  <div className="match-table-wrap"><table className="match-table"><thead><tr><th>Pos</th><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th></tr></thead><tbody>
                    {automaticStandings.map(row => <tr key={row.team_name}><td>{row.position}</td><th>{row.team_name}</th><td>{row.played}</td><td>{row.won}</td><td>{row.drawn}</td><td>{row.lost}</td><td>{row.goals_for}</td><td>{row.goals_against}</td><td>{row.goal_difference}</td><td>{row.points}</td></tr>)}
                  </tbody></table></div>
                ) : <p className="match-empty-state">No published full-time results are available to calculate standings.</p>}
              </>
            ) : (
              <>
                <p className="mb-4 text-sm text-neutral-600">Manual standings are staff-managed. Verify every value against the official competition table before publication.</p>
                <div className="space-y-3">
                  {manualStandings.map(standing => <CompetitionStandingForm key={standing.id} competition={selectedCompetition} standing={standing} media={result.media} />)}
                  <CompetitionStandingForm competition={selectedCompetition} media={result.media} />
                </div>
              </>
            )
          ) : <p className="match-empty-state">Create a competition before entering standings.</p>}
        </div>
      </section>
    </div>
  );
}
