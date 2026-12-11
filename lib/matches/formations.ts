export type FormationRole = "Goalkeeper" | "Defender" | "Midfielder" | "Forward";

export type FormationSlot = {
  grid: string;
  role: FormationRole;
  label: string;
};

export const FORMATION_PRESETS = [
  "4-3-3",
  "4-4-2",
  "4-2-3-1",
  "3-5-2",
  "3-4-3",
  "4-1-4-1",
  "5-3-2",
] as const;

export function parseFormation(value: string | null | undefined): number[] | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d+(?:-\d+){1,5}$/.test(trimmed)) return null;
  const counts = trimmed.split("-").map(Number);
  if (counts.some(count => !Number.isSafeInteger(count) || count < 1 || count > 5)) {
    return null;
  }
  if (counts.reduce((total, count) => total + count, 0) !== 10) return null;
  return counts;
}

export function formationSlots(value: string | null | undefined): FormationSlot[] | null {
  const lines = parseFormation(value);
  if (!lines) return null;
  const slots: FormationSlot[] = [{
    grid: "1:1",
    role: "Goalkeeper",
    label: "Goalkeeper",
  }];

  lines.forEach((count, lineIndex) => {
    const role: FormationRole = lineIndex === 0
      ? "Defender"
      : lineIndex === lines.length - 1
        ? "Forward"
        : "Midfielder";
    for (let column = 1; column <= count; column += 1) {
      slots.push({
        grid: `${lineIndex + 2}:${column}`,
        role,
        label: role,
      });
    }
  });
  return slots;
}

export function parseGridPosition(value: string | null | undefined): { row: number; column: number } | null {
  if (typeof value !== "string") return null;
  const match = /^([1-9]\d*):([1-9]\d*)$/.exec(value);
  if (!match) return null;
  const row = Number(match[1]);
  const column = Number(match[2]);
  if (!Number.isSafeInteger(row) || !Number.isSafeInteger(column)) return null;
  return { row, column };
}

export function gridPositionToPercent(
  grid: string | null | undefined,
  formation: string | null | undefined,
  isHome: boolean,
): { leftPercent: number; topPercent: number } | null {
  const coordinate = parseGridPosition(grid);
  const lines = parseFormation(formation);
  if (!coordinate || !lines) return null;
  const rowCount = lines.length + 1;
  if (coordinate.row < 1 || coordinate.row > rowCount) return null;
  const lineIndex = coordinate.row - 2;
  const lineCount = lineIndex < 0 ? 1 : lines[lineIndex];
  if (!lineCount || coordinate.column < 1 || coordinate.column > lineCount) return null;
  const depthProgress = (coordinate.row - 1) / (rowCount - 1);
  const horizontalProgress = lineCount === 1
    ? 0.5
    : (coordinate.column - 1) / (lineCount - 1);
  return {
    leftPercent: isHome
      ? 7 + depthProgress * 39
      : 93 - depthProgress * 39,
    topPercent: 22 + horizontalProgress * 56,
  };
}
