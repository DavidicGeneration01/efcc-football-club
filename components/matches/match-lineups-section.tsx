import Image from "next/image";
import { getApiFootballLineups } from "@/lib/matches/api-football";
import type { ApiFootballTeamLineup } from "@/lib/matches/api-football-lineups";
import { buildManualTeamLineup } from "@/lib/matches/manual-lineups";
import {
  SharedFormationPitch,
  type SharedPitchTeam,
} from "@/components/matches/shared-formation-pitch";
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

function teamUnavailableMessage(team: ApiFootballTeamLineup | null) {
  if (!team) return "Lineup not provided";
  if (team.startingStatus === "missing") return "Starting XI not provided";
  if (team.startingStatus === "invalid-xi") return "A complete starting XI is not available";
  if (team.startingStatus === "grid-unavailable") return "Formation coordinates are incomplete";
  return null;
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
  const playerNames = new Map(players.map(player => [player.id, player.full_name]));
  const efccLineup = buildManualTeamLineup({
    teamSide: "efcc",
    teamName: "EFCC FC",
    logo: "/image/club/efcc-logo.webp.webp",
    formation: match.efcc_formation,
    coach: match.efcc_coach_name ?? null,
    lineups,
    playerNames,
    isHome: efccAtHome,
    lineupType: "current",
  });
  const efccConfirmedFallback = buildManualTeamLineup({
    teamSide: "efcc",
    teamName: "EFCC FC",
    logo: "/image/club/efcc-logo.webp.webp",
    formation: match.efcc_formation,
    coach: match.efcc_coach_name ?? null,
    lineups,
    playerNames,
    isHome: efccAtHome,
    lineupType: "confirmed",
  });
  const opponentLineup = buildManualTeamLineup({
    teamSide: "opponent",
    teamName: match.opponent,
    logo: match.opponent_crest_media_id ? `/api/media/${match.opponent_crest_media_id}` : null,
    formation: match.opponent_formation,
    coach: match.opponent_coach_name ?? null,
    lineups,
    playerNames,
    isHome: !efccAtHome,
    lineupType: "current",
  });
  const opponentConfirmedFallback = buildManualTeamLineup({
    teamSide: "opponent",
    teamName: match.opponent,
    logo: match.opponent_crest_media_id ? `/api/media/${match.opponent_crest_media_id}` : null,
    formation: match.opponent_formation,
    coach: match.opponent_coach_name ?? null,
    lineups,
    playerNames,
    isHome: !efccAtHome,
    lineupType: "confirmed",
  });
  const home: TeamDisplay = {
    name: homeIsEfcc === true ? "EFCC FC" : homeIsEfcc === false ? match.opponent : "Home team",
    logo: homeIsEfcc === true
      ? "/image/club/efcc-logo.webp.webp"
      : homeIsEfcc === false && match.opponent_crest_media_id
        ? `/api/media/${match.opponent_crest_media_id}`
        : result.home?.logo ?? null,
    lineup: result.home?.startingStatus === "ready"
      ? result.home
      : efccAtHome
        ? (efccLineup.startingStatus === "ready" ? efccLineup : efccConfirmedFallback)
        : (opponentLineup.startingStatus === "ready" ? opponentLineup : opponentConfirmedFallback),
    isHome: true,
  };
  const away: TeamDisplay = {
    name: awayIsEfcc === true ? "EFCC FC" : awayIsEfcc === false ? match.opponent : "Away team",
    logo: awayIsEfcc === true
      ? "/image/club/efcc-logo.webp.webp"
      : awayIsEfcc === false && match.opponent_crest_media_id
        ? `/api/media/${match.opponent_crest_media_id}`
        : result.away?.logo ?? null,
    lineup: result.away?.startingStatus === "ready"
      ? result.away
      : efccAtHome
        ? (opponentLineup.startingStatus === "ready" ? opponentLineup : opponentConfirmedFallback)
        : (efccLineup.startingStatus === "ready" ? efccLineup : efccConfirmedFallback),
    isHome: false,
  };
  const homeReady = home.lineup?.startingStatus === "ready";
  const awayReady = away.lineup?.startingStatus === "ready";
  const sharedHome: SharedPitchTeam = {
    name: home.name,
    crestUrl: home.logo,
    formation: home.lineup?.formation ?? null,
    players: homeReady ? home.lineup!.formationPlayers.map((player, index) => ({
      key: player.id ? String(player.id) : `${player.name}-${index}`,
      name: player.name,
      number: player.number,
      position: player.position,
      leftPercent: player.leftPercent,
      topPercent: player.topPercent,
    })) : [],
    unavailableMessage: teamUnavailableMessage(home.lineup),
    isHome: true,
  };
  const sharedAway: SharedPitchTeam = {
    name: away.name,
    crestUrl: away.logo,
    formation: away.lineup?.formation ?? null,
    players: awayReady ? away.lineup!.formationPlayers.map((player, index) => ({
      key: player.id ? String(player.id) : `${player.name}-${index}`,
      name: player.name,
      number: player.number,
      position: player.position,
      leftPercent: player.leftPercent,
      topPercent: player.topPercent,
    })) : [],
    unavailableMessage: teamUnavailableMessage(away.lineup),
    isHome: false,
  };

  return (
    <section className="match-content-section" aria-labelledby="match-lineups-title">
      <div className="match-section-heading">
        <div><p className="match-section-kicker">The teams</p><h2 id="match-lineups-title">Lineups</h2></div>
      </div>
      {!homeReady && !awayReady ? (
        <p className="match-empty-state">Lineup formations are unavailable for this fixture.</p>
      ) : null}
      <SharedFormationPitch home={sharedHome} away={sharedAway} />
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
