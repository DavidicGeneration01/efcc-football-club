import Image from "next/image";
import type { PointerEvent as ReactPointerEvent } from "react";

export type SharedPitchPlayer = {
  key: string;
  name: string;
  number: number | null;
  position: string | null;
  leftPercent: number;
  topPercent: number;
};

export type SharedPitchTeam = {
  name: string;
  crestUrl: string | null;
  formation: string | null;
  players: SharedPitchPlayer[];
  unavailableMessage: string | null;
  isHome: boolean;
};

function TeamCrest({ name, logo }: { name: string; logo: string | null }) {
  if (!logo) {
    return <span className="formation-team-crest-fallback" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>;
  }
  return <Image src={logo} alt="" width={32} height={32} className="formation-team-crest" unoptimized />;
}

function TeamBadge({ team }: { team: SharedPitchTeam }) {
  return (
    <div className={`formation-team-badge ${team.isHome ? "formation-team-badge-home" : "formation-team-badge-away"}`}>
      <TeamCrest name={team.name} logo={team.crestUrl} />
      <span className="formation-team-label">
        <strong>{team.name}</strong>
        <small>{team.formation ?? "Formation not supplied"}</small>
      </span>
    </div>
  );
}

export function SharedFormationPitch({
  home,
  away,
  onPlayerMove,
}: {
  home: SharedPitchTeam;
  away: SharedPitchTeam;
  onPlayerMove?: (team: "home" | "away", key: string, leftPercent: number, topPercent: number) => void;
}) {
  function movePlayer(
    event: ReactPointerEvent<HTMLDivElement>,
    team: "home" | "away",
    key: string,
  ) {
    if (!onPlayerMove) return;
    const rect = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const leftPercent = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const topPercent = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    onPlayerMove(team, key, leftPercent, topPercent);
  }

  return (
    <div className="formation-pitch" role="group" aria-label="Horizontal football pitch with both team formations">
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
      {home.players.length ? home.players.map(player => (
        <div
          key={player.key}
          className={`formation-player ${home.isHome ? "formation-player-home" : "formation-player-away"}`}
          style={{ left: `${player.leftPercent}%`, top: `${player.topPercent}%` }}
          title={`${player.name}${player.position ? ` · ${player.position}` : ""}`}
          onPointerDown={event => {
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              movePlayer(event, "home", player.key);
            }
          }}
        >
          <span className="formation-player-shirt">
            <span className="formation-player-number">{player.number ?? "—"}</span>
          </span>
          <span className="formation-player-name">{player.name}</span>
          <span className="sr-only">{home.name}</span>
        </div>
      )) : (
        <p className="formation-empty-side formation-empty-side-home" role="status">
          {home.unavailableMessage ?? "Lineup not provided"}
        </p>
      )}
      {away.players.length ? away.players.map(player => (
        <div
          key={player.key}
          className={`formation-player ${away.isHome ? "formation-player-home" : "formation-player-away"}`}
          style={{ left: `${player.leftPercent}%`, top: `${player.topPercent}%` }}
          title={`${player.name}${player.position ? ` · ${player.position}` : ""}`}
          onPointerDown={event => {
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              movePlayer(event, "away", player.key);
            }
          }}
        >
          <span className="formation-player-shirt">
            <span className="formation-player-number">{player.number ?? "—"}</span>
          </span>
          <span className="formation-player-name">{player.name}</span>
          <span className="sr-only">{away.name}</span>
        </div>
      )) : (
        <p className="formation-empty-side formation-empty-side-away" role="status">
          {away.unavailableMessage ?? "Lineup not provided"}
        </p>
      )}
    </div>
  );
}
