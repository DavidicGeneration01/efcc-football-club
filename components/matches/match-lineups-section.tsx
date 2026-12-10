import Image from "next/image";
import { getApiFootballLineups } from "@/lib/matches/api-football";
import type {
  ApiFootballTeamLineup,
  PositionedApiFootballPlayer,
} from "@/lib/matches/api-football-lineups";
import type { MatchLineupRecord, MatchRecord } from "@/lib/matches/types";

type MatchLineupsSectionProps = {
  match: MatchRecord;
  lineups: MatchLineupRecord[];
  players: Array<{ id: string; full_name: string }>;
};

type TeamDisplay = {
  name: string;
  logo: string | null;
  lineup: ApiFootballTeamLineup | null;
  isHome: boolean;
};

function TeamCrest({ name, logo }: { name: string; logo: string | null }) {
  if (!logo) {
    return <span className="formation-team-crest-fallback" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>;
  }
  return <Image src={logo} alt="" width={32} height={32} className="formation-team-crest" unoptimized />;
}

function TeamBadge({ team }: { team: TeamDisplay }) {
  const formation = team.lineup?.startingStatus === "ready"
    ? team.lineup.formation ?? "Formation not supplied"
    : "Formation unavailable";
  return (
    <div className={`formation-team-badge ${team.isHome ? "formation-team-badge-home" : "formation-team-badge-away"}`}>
      <TeamCrest name={team.name} logo={team.logo} />
      <span className="formation-team-label">
        <strong>{team.name}</strong>
        <small>{formation}</small>
      </span>
    </div>
  );
}

function teamUnavailableMessage(team: ApiFootballTeamLineup | null) {
  if (!team) return "Lineup not provided";
  if (team.startingStatus === "missing") return "Starting XI not provided";
  if (team.startingStatus === "invalid-xi") return "A complete starting XI is not available";
  if (team.startingStatus === "grid-unavailable") return "Formation coordinates are incomplete";
  return null;
}

function FormationPlayers({
  players,
  teamName,
}: {
  players: PositionedApiFootballPlayer[];
  teamName: string;
}) {
  return (
    <>
      {players.map((player, index) => (
        <div
          key={player.id ?? `${player.name}-${index}`}
          className="formation-player"
          style={{ left: `${player.leftPercent}%`, top: `${player.topPercent}%` }}
          title={`${player.name}${player.position ? ` · ${player.position}` : ""}`}
        >
          <span className="formation-player-number">{player.number ?? "—"}</span>
          <span className="formation-player-name">{player.name}</span>
          <span className="sr-only">{teamName}</span>
        </div>
      ))}
    </>
  );
}

function FormationPitch({ home, away }: { home: TeamDisplay; away: TeamDisplay }) {
  return (
    <div className="formation-pitch" role="group" aria-label="Vertical football pitch with both team formations">
      <div className="formation-field-markings" aria-hidden>
        <span className="formation-field-boundary" />
        <span className="formation-halfway-line" />
        <span className="formation-centre-circle" />
        <span className="formation-centre-spot" />
        <span className="formation-penalty-area formation-penalty-area-home" />
        <span className="formation-goal-area formation-goal-area-home" />
        <span className="formation-penalty-area formation-penalty-area-away" />
        <span className="formation-goal-area formation-goal-area-away" />
      </div>
      <TeamBadge team={home} />
      <TeamBadge team={away} />
      {home.lineup?.startingStatus === "ready" ? (
        <FormationPlayers players={home.lineup.formationPlayers} teamName={home.name} />
      ) : (
        <p className="formation-empty-side formation-empty-side-home" role="status">
          {teamUnavailableMessage(home.lineup)}
        </p>
      )}
      {away.lineup?.startingStatus === "ready" ? (
        <FormationPlayers players={away.lineup.formationPlayers} teamName={away.name} />
      ) : (
        <p className="formation-empty-side formation-empty-side-away" role="status">
          {teamUnavailableMessage(away.lineup)}
        </p>
      )}
    </div>
  );
}

function SubstituteColumn({ team }: { team: TeamDisplay }) {
  return (
    <section className="formation-substitute-column" aria-label={`${team.name} substitutes and coach`}>
      <header>
        <TeamCrest name={team.name} logo={team.logo} />
        <h3>{team.name}</h3>
      </header>
      {!team.lineup ? (
        <p className="formation-support-empty">Substitutes unavailable.</p>
      ) : team.lineup.substitutes.length ? (
        <ul className="formation-substitute-list">
          {team.lineup.substitutes.map((player, index) => (
            <li key={player.id ?? `${player.name}-${index}`}>
              <span className="formation-substitute-number">{player.number ?? "—"}</span>
              <span><strong>{player.name}</strong><small>{player.position ?? "Position unavailable"}</small></span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="formation-support-empty">No substitutes listed.</p>
      )}
      <div className="formation-coach">
        <span>Head coach</span>
        <strong>{team.lineup?.coach ?? "Coach information unavailable"}</strong>
      </div>
    </section>
  );
}

function RecordedLineups({
  match,
  lineups,
  players,
}: {
  match: MatchRecord;
  lineups: MatchLineupRecord[];
  players: Array<{ id: string; full_name: string }>;
}) {
  const playerById = new Map(players.map(player => [player.id, player.full_name]));
  const efccAtHome = match.home_away === "home";
  const homeSide = match.home_away
    ? (efccAtHome ? "efcc" : "opponent")
    : null;
  const awaySide = match.home_away
    ? (efccAtHome ? "opponent" : "efcc")
    : null;
  const recordedTeams = [
    {
      name: homeSide === "efcc" ? "EFCC FC" : homeSide === "opponent" ? match.opponent : "Home team",
      formation: homeSide === "efcc" ? match.efcc_formation : homeSide === "opponent" ? match.opponent_formation : null,
      players: homeSide ? lineups.filter(player => player.team_side === homeSide) : [],
    },
    {
      name: awaySide === "efcc" ? "EFCC FC" : awaySide === "opponent" ? match.opponent : "Away team",
      formation: awaySide === "efcc" ? match.efcc_formation : awaySide === "opponent" ? match.opponent_formation : null,
      players: awaySide ? lineups.filter(player => player.team_side === awaySide) : [],
    },
  ];

  if (!lineups.length) return null;
  return (
    <div className="formation-recorded">
      <h3>Club-recorded lineup details</h3>
      <p>These manually recorded names are shown separately because no verified API-Football formation coordinates are available.</p>
      <div className="formation-recorded-grid">
        {recordedTeams.map(team => (
          <section key={team.name}>
            <header><strong>{team.name}</strong><span>{team.formation ?? "Formation not supplied"}</span></header>
            {team.players.length ? (
              <ol>
                {team.players.map(player => (
                  <li key={player.id}>
                    <span className="formation-substitute-number">{player.shirt_number ?? "—"}</span>
                    <span><strong>{player.player_id ? playerById.get(player.player_id) ?? player.player_name ?? "Player" : player.player_name ?? "Player"}{player.is_captain ? " (C)" : ""}</strong>
                      <small>{player.position ?? (player.is_starter ? "Starter" : "Substitute")}</small></span>
                    <small className="formation-recorded-tag">{player.is_starter ? "XI" : "SUB"}</small>
                  </li>
                ))}
              </ol>
            ) : <p className="formation-support-empty">No club-recorded lineup.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}

function statusMessage(status: Awaited<ReturnType<typeof getApiFootballLineups>>["status"]) {
  if (status === "not-linked") return "An API-Football fixture and both provider team IDs must be linked by an administrator.";
  if (status === "unconfigured") return "Official API-Football lineups are not configured on this server.";
  if (status === "not-published") return "Official lineups have not been published for this fixture yet.";
  if (status === "unmatched") return "No lineup matched the configured API-Football home and away team IDs.";
  if (status === "rate-limited") return "Official lineups are temporarily unavailable because the provider limit was reached.";
  if (status === "unavailable") return "The official lineup service is temporarily unavailable.";
  return null;
}

export async function MatchLineupsSection({ match, lineups, players }: MatchLineupsSectionProps) {
  const result = await getApiFootballLineups({
    fixtureId: match.api_football_fixture_id ?? null,
    homeTeamId: match.api_football_home_team_id ?? null,
    awayTeamId: match.api_football_away_team_id ?? null,
    matchStatus: match.status,
  });
  const efccAtHome = match.home_away === "home";
  const homeIsEfcc = match.home_away === null ? null : efccAtHome;
  const awayIsEfcc = match.home_away === null ? null : !efccAtHome;
  const home: TeamDisplay = {
    name: homeIsEfcc === true ? "EFCC FC" : homeIsEfcc === false ? match.opponent : "Home team",
    logo: homeIsEfcc === true
      ? "/image/club/efcc-logo.webp.webp"
      : homeIsEfcc === false && match.opponent_crest_media_id
        ? `/api/media/${match.opponent_crest_media_id}`
        : result.home?.logo ?? null,
    lineup: result.home,
    isHome: true,
  };
  const away: TeamDisplay = {
    name: awayIsEfcc === true ? "EFCC FC" : awayIsEfcc === false ? match.opponent : "Away team",
    logo: awayIsEfcc === true
      ? "/image/club/efcc-logo.webp.webp"
      : awayIsEfcc === false && match.opponent_crest_media_id
        ? `/api/media/${match.opponent_crest_media_id}`
        : result.away?.logo ?? null,
    lineup: result.away,
    isHome: false,
  };
  const message = statusMessage(result.status);
  const needsManualLineupFallback = lineups.length > 0 && (
    result.status !== "ready"
    || result.home?.startingStatus !== "ready"
    || result.away?.startingStatus !== "ready"
  );

  return (
    <section className="match-content-section" aria-labelledby="match-lineups-title">
      <div className="match-section-heading">
        <div><p className="match-section-kicker">The teams</p><h2 id="match-lineups-title">Lineups</h2></div>
      </div>
      {message ? <p className="formation-status-message" role="status">{message}</p> : null}
      {!result.home && !result.away ? (
        <p className="match-empty-state">Lineup formations are unavailable for this fixture.</p>
      ) : null}
      <FormationPitch home={home} away={away} />
      <div className="formation-support-panel">
        <h3>Substitutes &amp; coaching staff</h3>
        <div className="formation-support-columns">
          <SubstituteColumn team={home} />
          <SubstituteColumn team={away} />
        </div>
      </div>
      <section className="formation-referee" aria-labelledby="formation-referee-title">
        <h3 id="formation-referee-title">Referee</h3>
        <p>Referee information is not available in the match details.</p>
      </section>
      {needsManualLineupFallback ? <RecordedLineups match={match} lineups={lineups} players={players} /> : null}
    </section>
  );
}

export function MatchLineupsLoading() {
  return (
    <section className="match-content-section" aria-labelledby="match-lineups-loading" aria-busy="true">
      <div className="match-section-heading">
        <div><p className="match-section-kicker">The teams</p><h2 id="match-lineups-loading">Lineups</h2></div>
      </div>
      <div className="formation-loading-pitch" role="status">Loading team lineups…</div>
    </section>
  );
}
