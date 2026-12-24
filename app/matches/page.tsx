import Image from "next/image";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { MatchCard } from "@/components/matches/match-card";
import { LiveMatchRefresh } from "@/components/matches/live-match-refresh";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  getPublicCompetitions,
  getPublicCompetitionStandings,
  getPublicMatches,
  getPublicPlayerLeaders,
  MatchQueryError,
} from "@/lib/matches/queries";
import type { CompetitionRecord, MatchRecord, StandingsRecord } from "@/lib/matches/types";

type MatchCentreData = {
  matches: MatchRecord[];
  competitions: CompetitionRecord[];
  standings: StandingsRecord[];
  playerLeaders: Awaited<ReturnType<typeof getPublicPlayerLeaders>>;
  selectedCompetition: CompetitionRecord | null;
};

async function loadMatchCentre(competitionId?: string): Promise<MatchCentreData> {
  const [matches, competitions, playerLeaders] = await Promise.all([
    getPublicMatches(),
    getPublicCompetitions(),
    getPublicPlayerLeaders(),
  ]);
  const selectedCompetition = competitions.find(item => item.id === competitionId) ?? competitions[0] ?? null;
  const standings = selectedCompetition
    ? await getPublicCompetitionStandings(selectedCompetition.id)
    : [];
  return { matches, competitions, standings, playerLeaders, selectedCompetition };
}

function Table({ rows }: { rows: StandingsRecord[] }) {
  return (
    <div className="match-table-wrap">
      <table className="match-table">
        <caption className="sr-only">Competition standings</caption>
        <thead>
          <tr>
            <th scope="col">Pos</th>
            <th scope="col">Club</th>
            <th scope="col">P</th>
            <th scope="col">W</th>
            <th scope="col">D</th>
            <th scope="col">L</th>
            <th scope="col">GF</th>
            <th scope="col">GA</th>
            <th scope="col">GD</th>
            <th scope="col">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id ?? `${row.competition_id}-${row.team_name}`}>
              <td>{row.position}</td>
              <th scope="row">
                <span className="match-table-team">
                  {row.crest_media_id
                    ? <Image src={`/api/media/${row.crest_media_id}`} alt="" width={24} height={24} unoptimized />
                    : <span aria-hidden>{row.team_name.slice(0, 1).toUpperCase()}</span>}
                  {row.team_name}
                </span>
              </th>
              <td>{row.played}</td><td>{row.won}</td><td>{row.drawn}</td><td>{row.lost}</td>
              <td>{row.goals_for}</td><td>{row.goals_against}</td><td>{row.goal_difference}</td><td>{row.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function MatchCentrePage({
  searchParams,
}: {
  searchParams: Promise<{ competition?: string }>;
}) {
  const params = await searchParams;
  let data: MatchCentreData | null = null;
  let unavailable = !hasSupabaseEnv();
  if (!unavailable) {
    try {
      data = await loadMatchCentre(params.competition);
    } catch (error) {
      if (!(error instanceof MatchQueryError)) throw error;
      console.error("Could not load the public Match Centre.", error);
      unavailable = true;
    }
  }

  const matches = data?.matches ?? [];
  const fixtures = matches.filter(match => match.status === "upcoming" || match.status === "postponed");
  const results = matches
    .filter(match => match.status === "full_time")
    .sort((a, b) => {
      const aKickoff = a.kickoff_at ? Date.parse(a.kickoff_at) : Number.NEGATIVE_INFINITY;
      const bKickoff = b.kickoff_at ? Date.parse(b.kickoff_at) : Number.NEGATIVE_INFINITY;
      return (Number.isFinite(bKickoff) ? bKickoff : Number.NEGATIVE_INFINITY)
        - (Number.isFinite(aKickoff) ? aKickoff : Number.NEGATIVE_INFINITY);
    });
  const reports = results.filter(match => Boolean(match.match_report?.trim()));
  const live = matches.some(match => match.status === "live" || match.status === "half_time");
  const competitionNames = new Map((data?.competitions ?? []).map(item => [item.id, `${item.name}${item.season ? ` · ${item.season}` : ""}`]));

  return (
    <>
      <SiteHeader />
      <main>
        <section className="match-centre-hero">
          <Image
            src="/image/club/match-center.jpeg"
            alt=""
            fill
            sizes="100vw"
            className="absolute inset-0 object-cover"
          />
          <div className="match-centre-hero-inner">
            <p className="match-kicker">EFCC FOOTBALL CLUB · ABUJA</p>
            <h1>Match centre</h1>
            <p>Fixtures, results, verified competition standings and matchday stories.</p>
            <div className="match-centre-hero-actions">
              <a href="#fixtures">Upcoming fixtures <span aria-hidden>↓</span></a>
              <a href="#results">Latest results <span aria-hidden>↘</span></a>
            </div>
          </div>
          <div className="match-centre-hero-score" aria-hidden="true">
            <span>EFCC</span><i>VS</i><span>FC</span>
          </div>
        </section>

        <div className="match-centre-main">
          {unavailable ? (
            <p className="match-empty-state" role="status">
              Match data is temporarily unavailable. The public Match Centre will show fixtures once match management is configured and verified.
            </p>
          ) : null}
          <LiveMatchRefresh active={live} />

          <section id="fixtures" className="match-content-section">
            <div className="match-section-heading">
              <div><p className="match-section-kicker">Plan your matchday</p><h2>Fixtures</h2></div>
              <span>{fixtures.length} upcoming</span>
            </div>
            {fixtures.length ? (
              <div className="match-card-grid">
                {fixtures.map(match => (
                  <MatchCard key={match.id} match={match} competitionName={match.competition_id ? competitionNames.get(match.competition_id) : null} />
                ))}
              </div>
            ) : !unavailable ? (
              <p className="match-empty-state">No upcoming fixtures have been published yet.</p>
            ) : null}
          </section>

          <section id="results" className="match-content-section">
            <div className="match-section-heading">
              <div><p className="match-section-kicker">The final whistle</p><h2>Results</h2></div>
              <span>{results.length} published</span>
            </div>
            {results.length ? (
              <div className="match-card-grid">
                {results.map(match => (
                  <MatchCard key={match.id} match={match} competitionName={match.competition_id ? competitionNames.get(match.competition_id) : null} />
                ))}
              </div>
            ) : !unavailable ? (
              <p className="match-empty-state">No results have been published yet.</p>
            ) : null}
          </section>

          <section id="reports" className="match-content-section">
            <div className="match-section-heading">
              <div><p className="match-section-kicker">From the touchline</p><h2>Match reports</h2></div>
              <Link href="#results">Browse results <span aria-hidden>↗</span></Link>
            </div>
            {reports.length ? (
              <div className="match-report-grid">
                {reports.map(match => (
                  <article key={match.id} className="match-report-card">
                    <p className="match-section-kicker">{match.competition || "EFCC match report"}</p>
                    <h3>EFCC FC {match.efcc_score} – {match.opponent_score} {match.opponent}</h3>
                    <p>{match.match_summary || match.match_report?.slice(0, 220)}</p>
                    <Link href={`/matches/${match.id}`}>Read match report <span aria-hidden>↗</span></Link>
                  </article>
                ))}
              </div>
            ) : !unavailable ? (
              <p className="match-empty-state">Published match reports will appear here when available.</p>
            ) : null}
          </section>

          <section id="league-table" className="match-content-section">
            <div className="match-section-heading">
              <div><p className="match-section-kicker">Competition standings</p><h2>League table</h2></div>
              {data?.selectedCompetition?.standings_mode === "automatic" ? (
                <span>Calculated from published full-time results</span>
              ) : data?.selectedCompetition ? (
                <span>Verified staff-entered standings</span>
              ) : null}
            </div>
            {data?.competitions.length ? (
              <nav className="match-competition-tabs" aria-label="Select competition">
                {data.competitions.map(competition => (
                  <Link
                    key={competition.id}
                    href={`/matches?competition=${encodeURIComponent(competition.id)}#league-table`}
                    aria-current={data.selectedCompetition?.id === competition.id ? "page" : undefined}
                    className={data.selectedCompetition?.id === competition.id ? "is-active" : ""}
                  >
                    {competition.name}{competition.season ? ` · ${competition.season}` : ""}
                  </Link>
                ))}
              </nav>
            ) : null}
            {data?.standings.length ? (
              <Table rows={data.standings} />
            ) : !unavailable ? (
              <p className="match-empty-state">
                {data?.selectedCompetition
                  ? "No verified standings have been entered or calculated for this competition."
                  : "No published competition standings are available yet."}
              </p>
            ) : null}
          </section>

          <section id="statistics" className="match-content-section">
            <div className="match-section-heading">
              <div><p className="match-section-kicker">Numbers from the pitch</p><h2>Match statistics</h2></div>
              <span>Only staff-recorded data</span>
            </div>
            {data?.playerLeaders.length ? (
              <div className="match-stat-leaders">
                {data.playerLeaders.map((player, index) => (
                  <Link key={player.id} href={`/team/${player.slug}`} className="match-stat-leader">
                    <span className="match-stat-rank">{String(index + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1">
                      <strong>{player.full_name}</strong>
                      <small>{player.goals} goals · {player.assists} assists</small>
                    </span>
                    <b>{player.goals}</b>
                  </Link>
                ))}
              </div>
            ) : !unavailable ? (
              <p className="match-empty-state">Player statistics will be shown when verified match data is recorded.</p>
            ) : null}
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
