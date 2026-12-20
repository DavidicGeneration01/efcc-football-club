import { formationSlots, parseFormation, parseGridPosition } from "./formations.ts";

export type MatchLineupPayload = {
  team_side: "efcc" | "opponent";
  player_id: string | null;
  player_name: string | null;
  shirt_number: number | null;
  position: string | null;
  grid_position: string | null;
  pitch_x: number | null;
  pitch_y: number | null;
  is_starter: boolean;
  is_captain: boolean;
  display_order: number;
};

export type MatchLineupValidationResult =
  | { success: true; data: MatchLineupPayload[] }
  | { success: false; message: string };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown, maxLength: number): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length <= maxLength ? trimmed : null;
}

export function parseLineupPayload(
  value: unknown,
  playerIds: Set<string>,
  formations: { efcc: string | null; opponent: string | null },
): MatchLineupValidationResult {
  if (!Array.isArray(value)) {
    return { success: false, message: "Lineup data is invalid." };
  }
  const parsed: MatchLineupPayload[] = [];
  const seenPlayerIds = new Set<string>();
  const seenShirts = new Map<"efcc" | "opponent", Set<number>>();
  const seenGridPositions = new Map<"efcc" | "opponent", Set<string>>();
  const captainCounts = new Map<"efcc" | "opponent", number>();
  const starterCounts = new Map<"efcc" | "opponent", number>();

  for (const entry of value) {
    if (!isRecord(entry)) {
      return { success: false, message: "A lineup player is invalid." };
    }
    const teamSide = entry.team_side;
    if (teamSide !== "efcc" && teamSide !== "opponent") {
      return { success: false, message: "Choose a valid team for every lineup player." };
    }
    const playerId = entry.player_id === null || entry.player_id === undefined || entry.player_id === ""
      ? null
      : entry.player_id;
    const playerName = optionalText(entry.player_name, 160);
    if (teamSide === "efcc") {
      if (typeof playerId !== "string" || !uuidPattern.test(playerId) || !playerIds.has(playerId)) {
        return { success: false, message: "Select a valid EFCC player for every EFCC lineup row." };
      }
    } else if (playerId !== null || !playerName) {
      return { success: false, message: "Enter a player name for every opponent lineup row." };
    }
    if (typeof entry.shirt_number !== "number"
      || !Number.isSafeInteger(entry.shirt_number)
      || entry.shirt_number < 1
      || entry.shirt_number > 999) {
      return { success: false, message: "Every lineup player needs a shirt number from 1 to 999." };
    }
    const position = optionalText(entry.position, 40);
    if (entry.position !== null && entry.position !== undefined && entry.position !== "" && position === null) {
      return { success: false, message: "A player position is too long." };
    }
    const gridPosition = optionalText(entry.grid_position, 24);
    if (entry.grid_position !== null && entry.grid_position !== undefined && entry.grid_position !== "" && gridPosition === null) {
      return { success: false, message: "A formation position is invalid." };
    }
    if (typeof entry.is_starter !== "boolean" || typeof entry.is_captain !== "boolean"
      || typeof entry.display_order !== "number"
      || !Number.isSafeInteger(entry.display_order)
      || entry.display_order < 0
      || entry.display_order > 100) {
      return { success: false, message: "A lineup player has invalid starter, captain or order data." };
    }
    if (entry.is_captain && !entry.is_starter) {
      return { success: false, message: "A captain must be part of the starting XI." };
    }

    const playerKey = teamSide === "efcc" ? playerId : playerName;
    if (playerKey && seenPlayerIds.has(`${teamSide}:${playerKey}`)) {
      return { success: false, message: "A player cannot be assigned twice to the same team." };
    }
    if (playerKey) seenPlayerIds.add(`${teamSide}:${playerKey}`);

    const shirts = seenShirts.get(teamSide) ?? new Set<number>();
    if (shirts.has(entry.shirt_number)) {
      return { success: false, message: "Shirt numbers must be unique within each team." };
    }
    shirts.add(entry.shirt_number);
    seenShirts.set(teamSide, shirts);

    if (entry.is_captain) {
      const count = (captainCounts.get(teamSide) ?? 0) + 1;
      if (count > 1) return { success: false, message: "Only one captain is allowed per team." };
      captainCounts.set(teamSide, count);
    }
    if (entry.is_starter) {
      const count = (starterCounts.get(teamSide) ?? 0) + 1;
      if (count > 11) return { success: false, message: "A starting XI cannot contain more than 11 players." };
      starterCounts.set(teamSide, count);
      if (!gridPosition || !parseGridPosition(gridPosition)) {
        return { success: false, message: "Every starting player needs a formation position." };
      }
      const grids = seenGridPositions.get(teamSide) ?? new Set<string>();
      if (grids.has(gridPosition)) {
        return { success: false, message: "A formation position cannot be assigned twice." };
      }
      grids.add(gridPosition);
      seenGridPositions.set(teamSide, grids);
    } else if (gridPosition) {
      return { success: false, message: "Substitutes must not be assigned pitch positions." };
    }

    parsed.push({
      team_side: teamSide,
      player_id: teamSide === "efcc" ? playerId as string : null,
      player_name: teamSide === "opponent" ? playerName : null,
      shirt_number: entry.shirt_number,
      position,
      grid_position: entry.is_starter ? gridPosition : null,
      pitch_x: typeof entry.pitch_x === "number" && entry.pitch_x >= 0 && entry.pitch_x <= 100
        ? entry.pitch_x : null,
      pitch_y: typeof entry.pitch_y === "number" && entry.pitch_y >= 0 && entry.pitch_y <= 100
        ? entry.pitch_y : null,
      is_starter: entry.is_starter,
      is_captain: entry.is_captain,
      display_order: entry.display_order,
    });
  }

  for (const teamSide of ["efcc", "opponent"] as const) {
    const formation = formations[teamSide];
    const starters = parsed.filter(row => row.team_side === teamSide && row.is_starter);
    if (starters.length > 0 && !parseFormation(formation)) {
      return { success: false, message: "Select a valid formation for each team with a starting XI." };
    }
    if (starters.length === 11) {
      const slots = formationSlots(formation);
      if (!slots || starters.some(row => !slots.some(slot => slot.grid === row.grid_position))) {
        return { success: false, message: "A starting XI contains an invalid formation position." };
      }
    }
  }
  return { success: true, data: parsed };
}
