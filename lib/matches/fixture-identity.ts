import type { MatchRecord } from "@/lib/matches/types";

function normalized(value: string | null | undefined) {
  return value?.trim().toLocaleLowerCase("en") ?? "";
}

function fixtureIdentity(match: MatchRecord) {
  if (!match.kickoff_at) return null;
  const kickoff = Date.parse(match.kickoff_at);
  if (!Number.isFinite(kickoff)) return null;

  const opponentIdentity = `name:${normalized(match.opponent)}`;
  const homeIdentity = match.home_team_id && match.away_team_id
    ? `team:${match.home_team_id}`
    : match.home_away === "away" ? opponentIdentity : "team:efcc";
  const awayIdentity = match.home_team_id && match.away_team_id
    ? `team:${match.away_team_id}`
    : match.home_away === "away" ? "team:efcc" : opponentIdentity;
  const competitionIdentity = match.competition_id
    ? `competition:${match.competition_id}`
    : `name:${normalized(match.competition)}`;

  return JSON.stringify([
    competitionIdentity,
    homeIdentity,
    awayIdentity,
    kickoff,
    normalized(match.venue),
  ]);
}

export function getPotentialDuplicateMatchGroups(matches: MatchRecord[]) {
  const groups = new Map<string, MatchRecord[]>();
  for (const match of matches) {
    const identity = fixtureIdentity(match);
    if (!identity) continue;
    const group = groups.get(identity) ?? [];
    group.push(match);
    groups.set(identity, group);
  }
  return [...groups.values()].filter(group => group.length > 1);
}
