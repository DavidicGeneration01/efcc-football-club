import type {
  CompetitionType,
  MatchPublicationStatus,
  MatchStatus,
  StandingsMode,
} from "@/lib/matches/types";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedMatchStatuses: MatchStatus[] = [
  "upcoming", "live", "half_time", "full_time", "postponed", "cancelled",
];
const allowedPublicationStatuses: MatchPublicationStatus[] = [
  "draft", "scheduled", "published", "archived",
];

export type MatchInput = {
  opponent: string;
  apiFootballFixtureId: number | null;
  apiFootballHomeTeamId: number | null;
  apiFootballAwayTeamId: number | null;
  competition: string | null;
  competitionId: string | null;
  venue: string | null;
  kickoffAt: string | null;
  homeAway: "home" | "away";
  efccScore: number | null;
  opponentScore: number | null;
  status: MatchStatus;
  matchSummary: string;
  matchReport: string;
  opponentCrestMediaId: string | null;
  highlightVideoItemId: string | null;
  efccFormation: string | null;
  opponentFormation: string | null;
  publicationStatus: MatchPublicationStatus;
  scheduledPublishAt: string | null;
};

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; message: string };

export function mapEfccOpponentScoresToHomeAway(
  efccScore: number | null,
  opponentScore: number | null,
  homeAway: "home" | "away",
) {
  return homeAway === "home"
    ? { home_score: efccScore, away_score: opponentScore }
    : { home_score: opponentScore, away_score: efccScore };
}

function text(value: FormDataEntryValue | null, max: number) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : null;
}

function optionalUuid(value: FormDataEntryValue | null) {
  if (value === null || value === "") return { valid: true as const, value: null };
  if (typeof value !== "string" || !uuidPattern.test(value)) return { valid: false as const, value: null };
  return { valid: true as const, value };
}

function optionalScore(value: FormDataEntryValue | null) {
  if (value === null || value === "") return { valid: true as const, value: null };
  if (typeof value !== "string" || !/^\d{1,2}$/.test(value)) return { valid: false as const, value: null };
  const score = Number(value);
  return { valid: score <= 99, value: score <= 99 ? score : null };
}

function optionalProviderId(value: FormDataEntryValue | null) {
  if (value === null || value === "") return { valid: true as const, value: null as number | null };
  if (typeof value !== "string" || !/^\d{1,10}$/.test(value)) {
    return { valid: false as const, value: null };
  }
  const parsed = Number(value);
  const valid = Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2_147_483_647;
  return { valid, value: valid ? parsed : null };
}

function parseDate(value: FormDataEntryValue | null) {
  if (value === null || value === "") return { valid: true as const, value: null };
  if (typeof value !== "string") return { valid: false as const, value: null };
  const localDateTime = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  let dateValue = value;
  if (localDateTime) {
    const [, year, month, day, hour, minute] = localDateTime.map(Number) as [number, number, number, number, number, number];
    const calendarDate = new Date(Date.UTC(year, month - 1, day));
    if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1
      || calendarDate.getUTCDate() !== day || hour > 23 || minute > 59) {
      return { valid: false as const, value: null };
    }
    dateValue = `${value}:00+01:00`;
  }
  if (!Number.isFinite(Date.parse(dateValue))) return { valid: false as const, value: null };
  return { valid: true as const, value: new Date(dateValue).toISOString() };
}

export function parseMatchInput(formData: FormData): ValidationResult<MatchInput> {
  const opponent = text(formData.get("opponent"), 160);
  const competition = text(formData.get("competition") ?? "", 160);
  const venue = text(formData.get("venue") ?? "", 180);
  const matchSummary = text(formData.get("match_summary") ?? "", 5000);
  const matchReport = text(formData.get("match_report") ?? "", 20000);
  const efccFormation = text(formData.get("efcc_formation") ?? "", 32);
  const opponentFormation = text(formData.get("opponent_formation") ?? "", 32);
  const competitionId = optionalUuid(formData.get("competition_id"));
  const opponentCrestMediaId = optionalUuid(formData.get("opponent_crest_media_id"));
  const highlightVideoItemId = optionalUuid(formData.get("highlight_video_item_id"));
  const kickoffAt = parseDate(formData.get("kickoff_at"));
  const scheduledPublishAt = parseDate(formData.get("scheduled_publish_at"));
  const efccScore = optionalScore(formData.get("efcc_score"));
  const opponentScore = optionalScore(formData.get("opponent_score"));
  const apiFootballFixtureId = optionalProviderId(formData.get("api_football_fixture_id"));
  const apiFootballHomeTeamId = optionalProviderId(formData.get("api_football_home_team_id"));
  const apiFootballAwayTeamId = optionalProviderId(formData.get("api_football_away_team_id"));
  const homeAway = formData.get("home_away");
  const status = formData.get("status");
  const publicationStatus = formData.get("publication_status");

  if (!opponent || opponent.length < 1) return { success: false, message: "Enter the opposing team name." };
  if (competition === null || venue === null || matchSummary === null || matchReport === null
    || efccFormation === null || opponentFormation === null) {
    return { success: false, message: "One or more text fields exceed the permitted length." };
  }
  if (!competitionId.valid || !opponentCrestMediaId.valid || !highlightVideoItemId.valid) {
    return { success: false, message: "Select a valid competition, crest, or video reference." };
  }
  if (!kickoffAt.valid || !scheduledPublishAt.valid) {
    return { success: false, message: "Enter valid match and publication dates." };
  }
  if (!efccScore.valid || !opponentScore.valid) {
    return { success: false, message: "Scores must be whole numbers from 0 to 99." };
  }
  if (!apiFootballFixtureId.valid || !apiFootballHomeTeamId.valid || !apiFootballAwayTeamId.valid) {
    return { success: false, message: "Enter valid positive API-Football fixture and team IDs." };
  }
  const providerIds = [
    apiFootballFixtureId.value,
    apiFootballHomeTeamId.value,
    apiFootballAwayTeamId.value,
  ];
  if (providerIds.some(value => value !== null) && providerIds.some(value => value === null)) {
    return { success: false, message: "Enter all three API-Football IDs together, or leave all three blank." };
  }
  if (apiFootballHomeTeamId.value !== null
    && apiFootballHomeTeamId.value === apiFootballAwayTeamId.value) {
    return { success: false, message: "API-Football home and away team IDs must be different." };
  }
  if (homeAway !== "home" && homeAway !== "away") {
    return { success: false, message: "Choose whether EFCC is playing at home or away." };
  }
  if (typeof status !== "string" || !allowedMatchStatuses.includes(status as MatchStatus)) {
    return { success: false, message: "Choose a valid match status." };
  }
  if (typeof publicationStatus !== "string"
    || !allowedPublicationStatuses.includes(publicationStatus as MatchPublicationStatus)) {
    return { success: false, message: "Choose a valid publication status." };
  }
  if (publicationStatus === "scheduled" && !scheduledPublishAt.value) {
    return { success: false, message: "Set a publication date and time for scheduled content." };
  }
  if (publicationStatus !== "scheduled" && scheduledPublishAt.value) {
    return { success: false, message: "A publication date is only valid for scheduled content." };
  }

  return {
    success: true,
    data: {
      opponent,
      apiFootballFixtureId: apiFootballFixtureId.value,
      apiFootballHomeTeamId: apiFootballHomeTeamId.value,
      apiFootballAwayTeamId: apiFootballAwayTeamId.value,
      competition: competition || null,
      competitionId: competitionId.value,
      venue: venue || null,
      kickoffAt: kickoffAt.value,
      homeAway,
      efccScore: efccScore.value,
      opponentScore: opponentScore.value,
      status: status as MatchStatus,
      matchSummary,
      matchReport,
      opponentCrestMediaId: opponentCrestMediaId.value,
      highlightVideoItemId: highlightVideoItemId.value,
      efccFormation: efccFormation || null,
      opponentFormation: opponentFormation || null,
      publicationStatus: publicationStatus as MatchPublicationStatus,
      scheduledPublishAt: scheduledPublishAt.value,
    },
  };
}

export function parseCompetitionInput(formData: FormData): ValidationResult<{
  id: string | null;
  name: string;
  slug: string;
  season: string | null;
  type: CompetitionType;
  standingsMode: StandingsMode;
  publicationStatus: "draft" | "published" | "archived";
}> {
  const id = optionalUuid(formData.get("id"));
  const name = text(formData.get("name"), 160);
  const slugInput = text(formData.get("slug"), 180);
  const season = text(formData.get("season"), 80);
  const type = formData.get("competition_type");
  const standingsMode = formData.get("standings_mode");
  const publicationStatus = formData.get("publication_status");
  const slug = (slugInput ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  if (!id.valid || !name || name.length < 1 || season === null || slugInput === null || !slug) {
    return { success: false, message: "Enter a competition name and valid URL slug." };
  }
  if (!["league", "cup", "friendly", "other"].includes(String(type))) {
    return { success: false, message: "Choose a valid competition type." };
  }
  if (standingsMode !== "manual" && standingsMode !== "automatic") {
    return { success: false, message: "Choose manual or automatic standings." };
  }
  if (!["draft", "published", "archived"].includes(String(publicationStatus))) {
    return { success: false, message: "Choose a valid competition publication status." };
  }

  return {
    success: true,
    data: {
      id: id.value,
      name,
      slug,
      season: season || null,
      type: type as CompetitionType,
      standingsMode,
      publicationStatus: publicationStatus as "draft" | "published" | "archived",
    },
  };
}

export function calculateStandings(matches: Array<{
  opponent: string;
  home_away: "home" | "away" | null;
  efcc_score: number | null;
  opponent_score: number | null;
  opponent_crest_media_id?: string | null;
}>): Array<{
  team_name: string;
  crest_media_id: string | null;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_difference: number;
  points: number;
  calculation_method: "automatic";
}> {
  const teams = new Map<string, {
    team_name: string;
    crest_media_id: string | null;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goals_for: number;
    goals_against: number;
    points: number;
  }>();
  const getTeam = (name: string, crest: string | null = null) => {
    let team = teams.get(name);
    if (!team) {
      team = { team_name: name, crest_media_id: crest, played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, points: 0 };
      teams.set(name, team);
    } else if (!team.crest_media_id && crest) {
      team.crest_media_id = crest;
    }
    return team;
  };

  for (const match of matches) {
    if (!match.home_away || match.efcc_score === null || match.opponent_score === null) continue;
    const efcc = getTeam("EFCC FC");
    const opponent = getTeam(match.opponent, match.opponent_crest_media_id ?? null);
    efcc.played += 1;
    opponent.played += 1;
    efcc.goals_for += match.efcc_score;
    efcc.goals_against += match.opponent_score;
    opponent.goals_for += match.opponent_score;
    opponent.goals_against += match.efcc_score;
    if (match.efcc_score === match.opponent_score) {
      efcc.drawn += 1;
      opponent.drawn += 1;
      efcc.points += 1;
      opponent.points += 1;
    } else if (match.efcc_score > match.opponent_score) {
      efcc.won += 1;
      opponent.lost += 1;
      efcc.points += 3;
    } else {
      opponent.won += 1;
      efcc.lost += 1;
      opponent.points += 3;
    }
  }

  return [...teams.values()]
    .sort((a, b) =>
      b.points - a.points
      || (b.goals_for - b.goals_against) - (a.goals_for - a.goals_against)
      || b.goals_for - a.goals_for
      || a.team_name.localeCompare(b.team_name))
    .map((team, index) => ({
      ...team,
      position: index + 1,
      goal_difference: team.goals_for - team.goals_against,
      calculation_method: "automatic" as const,
    }));
}
