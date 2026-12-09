export type ApiFootballPlayer = {
  id: number | null;
  name: string;
  number: number | null;
  position: string | null;
  grid: string | null;
};

export type PositionedApiFootballPlayer = ApiFootballPlayer & {
  leftPercent: number;
  topPercent: number;
};

export type ApiFootballTeamLineup = {
  providerTeamId: number;
  providerName: string;
  logo: string | null;
  formation: string | null;
  coach: string | null;
  startingXI: ApiFootballPlayer[];
  formationPlayers: PositionedApiFootballPlayer[];
  startingStatus: "ready" | "missing" | "invalid-xi" | "grid-unavailable";
  substitutes: ApiFootballPlayer[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeText(value: unknown, maxLength = 120): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= maxLength ? trimmed : null;
}

function safeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 99
    ? value
    : null;
}

function safeLogo(value: unknown): string | null {
  const candidate = safeText(value, 2048);
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function parsePlayer(entry: unknown): ApiFootballPlayer | null {
  if (!isRecord(entry) || !isRecord(entry.player)) return null;
  const player = entry.player;
  const name = safeText(player.name);
  if (!name) return null;
  return {
    id: typeof player.id === "number" && Number.isSafeInteger(player.id) && player.id > 0
      ? player.id
      : null,
    name,
    number: safeNumber(player.number),
    position: safeText(player.pos, 40),
    grid: safeText(player.grid, 24),
  };
}

function parseGrid(value: string | null): { row: number; column: number } | null {
  if (!value) return null;
  const match = /^([1-9]\d*):([1-9]\d*)$/.exec(value);
  if (!match) return null;
  const row = Number(match[1]);
  const column = Number(match[2]);
  if (!Number.isSafeInteger(row) || !Number.isSafeInteger(column)) return null;
  return { row, column };
}

function positionPlayers(
  players: ApiFootballPlayer[],
  isHome: boolean,
): PositionedApiFootballPlayer[] | null {
  const grids = players.map(player => parseGrid(player.grid));
  const coordinates = grids.filter(
    (grid): grid is { row: number; column: number } => grid !== null,
  );
  if (coordinates.length !== players.length) return null;
  const occupied = new Set<string>();
  for (const grid of coordinates) {
    const key = `${grid.row}:${grid.column}`;
    if (occupied.has(key)) return null;
    occupied.add(key);
  }

  const rows = [...new Set(coordinates.map(grid => grid.row))].sort((a, b) => a - b);
  if (rows.length < 2) return null;
  const rowIndices = new Map(rows.map((row, index) => [row, index]));

  return players.map((player, index) => {
    const grid = coordinates[index];
    const rowIndex = rowIndices.get(grid.row)!;
    const rowPlayers = coordinates
      .filter(coordinate => coordinate.row === grid.row)
      .sort((a, b) => a.column - b.column);
    const columnIndex = rowPlayers.findIndex(coordinate => coordinate.column === grid.column);
    const horizontalProgress = rowPlayers.length < 2 ? 0.5 : columnIndex / (rowPlayers.length - 1);
    const verticalProgress = rows.length < 2 ? 0.5 : rowIndex / (rows.length - 1);
    return {
      ...player,
      leftPercent: 14 + horizontalProgress * 72,
      topPercent: isHome
        ? 7 + verticalProgress * 39
        : 93 - verticalProgress * 39,
    };
  });
}

function parseTeamLineup(value: unknown, expectedTeamId: number, isHome: boolean): ApiFootballTeamLineup | null {
  if (!isRecord(value) || !isRecord(value.team)
    || value.team.id !== expectedTeamId) return null;

  const teamName = safeText(value.team.name) ?? (isHome ? "Home team" : "Away team");
  const startingEntries = Array.isArray(value.startXI) ? value.startXI : [];
  const startingXI = startingEntries
    .map(parsePlayer)
    .filter((player): player is ApiFootballPlayer => player !== null);
  const substitutes = (Array.isArray(value.substitutes) ? value.substitutes : [])
    .map(parsePlayer)
    .filter((player): player is ApiFootballPlayer => player !== null);
  const positionedPlayers = startingEntries.length === 11 && startingXI.length === 11
    ? positionPlayers(startingXI, isHome)
    : null;
  const startingStatus: ApiFootballTeamLineup["startingStatus"] = startingEntries.length === 0
    ? "missing"
    : startingEntries.length !== 11 || startingXI.length !== 11
      ? "invalid-xi"
      : positionedPlayers
        ? "ready"
        : "grid-unavailable";

  return {
    providerTeamId: expectedTeamId,
    providerName: teamName,
    logo: safeLogo(value.team.logo),
    formation: safeText(value.formation, 32),
    coach: isRecord(value.coach) ? safeText(value.coach.name) : null,
    startingXI,
    formationPlayers: positionedPlayers ?? [],
    startingStatus,
    substitutes,
  };
}

export function mapApiFootballLineups(
  payload: unknown,
  expectedTeamIds: { home: number; away: number },
): { home: ApiFootballTeamLineup | null; away: ApiFootballTeamLineup | null } {
  if (!isRecord(payload) || !Array.isArray(payload.response)
    || !Number.isSafeInteger(expectedTeamIds.home)
    || !Number.isSafeInteger(expectedTeamIds.away)
    || expectedTeamIds.home <= 0
    || expectedTeamIds.away <= 0
    || expectedTeamIds.home === expectedTeamIds.away) {
    return { home: null, away: null };
  }

  const seen = new Set<number>();
  const duplicates = new Set<number>();
  const entries = new Map<number, unknown>();
  for (const value of payload.response) {
    if (!isRecord(value) || !isRecord(value.team)
      || typeof value.team.id !== "number" || !Number.isSafeInteger(value.team.id)) continue;
    if (seen.has(value.team.id)) duplicates.add(value.team.id);
    seen.add(value.team.id);
    entries.set(value.team.id, value);
  }

  const getTeam = (teamId: number, isHome: boolean) => (
    duplicates.has(teamId) ? null : parseTeamLineup(entries.get(teamId), teamId, isHome)
  );
  return {
    home: getTeam(expectedTeamIds.home, true),
    away: getTeam(expectedTeamIds.away, false),
  };
}
