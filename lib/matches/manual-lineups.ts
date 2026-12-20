import type {
  ApiFootballPlayer,
  ApiFootballTeamLineup,
  PositionedApiFootballPlayer,
} from "@/lib/matches/api-football-lineups";
import {
  formationSlots,
  gridPositionToPercent,
  parseFormation,
} from "./formations.ts";
import type { MatchLineupRecord } from "@/lib/matches/types";

export type ManualLineupInput = {
  teamSide: "efcc" | "opponent";
  teamName: string;
  logo: string | null;
  formation: string | null;
  coach: string | null;
  lineups: MatchLineupRecord[];
  playerNames: Map<string, string>;
  isHome: boolean;
  lineupType?: "possible" | "confirmed" | "current";
};

function playerName(row: MatchLineupRecord, playerNames: Map<string, string>) {
  return row.player_id
    ? playerNames.get(row.player_id) ?? row.player_name ?? null
    : row.player_name;
}

function parseManualPlayer(
  row: MatchLineupRecord,
  playerNames: Map<string, string>,
): ApiFootballPlayer | null {
  const name = playerName(row, playerNames);
  if (!name) return null;
  return {
    id: null,
    name,
    number: row.shirt_number,
    position: row.position,
    grid: row.grid_position,
  };
}

export function buildManualTeamLineup({
  teamSide,
  teamName,
  logo,
  formation,
  coach,
  lineups,
  playerNames,
  isHome,
  lineupType = "confirmed",
}: ManualLineupInput): ApiFootballTeamLineup {
  const teamRows = lineups.filter(row => row.team_side === teamSide
    && (row.lineup_type ?? "confirmed") === lineupType);
  const starters = teamRows.filter(row => row.is_starter);
  const substitutes = teamRows.filter(row => !row.is_starter);
  const slots = formationSlots(formation);
  const validFormation = parseFormation(formation) !== null;
  const validGridPositions = starters.every(row => row.grid_position !== null);
  const uniqueGridPositions = new Set(starters.map(row => row.grid_position)).size === starters.length;
  const validSlotGridPositions = slots
    ? starters.every(row => slots.some(slot => slot.grid === row.grid_position))
    : false;
  const parsedStartingXI = starters
    .map(row => parseManualPlayer(row, playerNames))
    .filter((player): player is ApiFootballPlayer => player !== null);
  const positionedPlayers: PositionedApiFootballPlayer[] = [];
  let startingStatus: ApiFootballTeamLineup["startingStatus"] = "missing";

  if (starters.length > 0 && starters.length !== 11) {
    startingStatus = "invalid-xi";
  } else if (starters.length === 11 && parsedStartingXI.length === 11
    && validFormation && validGridPositions && uniqueGridPositions && validSlotGridPositions) {
    for (const row of starters) {
      const player = parseManualPlayer(row, playerNames);
      const position = typeof row.pitch_x === "number" && typeof row.pitch_y === "number"
        ? { leftPercent: row.pitch_x, topPercent: row.pitch_y }
        : gridPositionToPercent(row.grid_position, formation, isHome);
      if (!player || !position) {
        startingStatus = "grid-unavailable";
        break;
      }
      positionedPlayers.push({ ...player, ...position });
    }
    if (positionedPlayers.length === 11) startingStatus = "ready";
  } else if (starters.length === 11) {
    startingStatus = "grid-unavailable";
  }

  return {
    providerTeamId: 0,
    providerName: teamName,
    logo,
    formation,
    coach,
    startingXI: parsedStartingXI,
    formationPlayers: startingStatus === "ready" ? positionedPlayers : [],
    startingStatus,
    substitutes: substitutes
      .map(row => parseManualPlayer(row, playerNames))
      .filter((player): player is ApiFootballPlayer => player !== null),
  };
}
