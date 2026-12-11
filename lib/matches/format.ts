export type MatchDateStyle = "full" | "long" | "medium" | "short" | "compact";

export function formatMatchKickoff(
  value: string | null,
  dateStyle: MatchDateStyle = "medium",
): string {
  if (!value) return "Date and kickoff to be confirmed";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date and kickoff to be confirmed";
  if (dateStyle === "compact") {
    return new Intl.DateTimeFormat("en-NG", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Lagos",
    }).format(date);
  }
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle,
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(date);
}
