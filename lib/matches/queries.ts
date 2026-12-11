import { createClient } from "@/lib/supabase/server";
import { calculateStandings } from "@/lib/matches/validation";
import type {
  CompetitionRecord,
  MatchEventRecord,
  MatchLineupRecord,
  MatchLiveEventRecord,
  MatchMediaRecord,
  MatchPlayerStatisticsRecord,
  MatchRecord,
  MatchStatisticsRecord,
  MatchVideoRecord,
  StandingsRecord,
} from "@/lib/matches/types";

const matchFields = [
  "id", "opponent", "competition", "competition_id", "venue", "kickoff_at",
  "home_team_id", "away_team_id", "api_football_fixture_id",
  "api_football_home_team_id", "api_football_away_team_id",
  "efcc_coach_name", "opponent_coach_name",
  "home_away", "efcc_score", "opponent_score", "status", "match_report",
  "match_summary", "opponent_crest_media_id", "highlight_video_item_id",
  "efcc_formation", "opponent_formation", "featured_fixture", "featured_result",
  "published", "publication_status", "scheduled_publish_at", "published_at",
].join(",");

const publicMatchFields = [
  "id", "opponent", "competition", "competition_id", "venue", "kickoff_at",
  "api_football_fixture_id", "api_football_home_team_id", "api_football_away_team_id",
  "efcc_coach_name", "opponent_coach_name",
  "home_away", "efcc_score", "opponent_score", "status", "match_report",
  "match_summary", "opponent_crest_media_id", "highlight_video_item_id",
  "efcc_formation", "opponent_formation", "featured_fixture", "featured_result",
  "publication_status", "scheduled_publish_at", "published_at",
].join(",");

const eventFields = [
  "id", "match_id", "event_type", "team_side", "minute", "added_minute",
  "player_id", "player_name", "related_player_id", "related_player_name", "note",
].join(",");

const lineupFields = [
  "id", "match_id", "team_side", "player_id", "player_name", "shirt_number",
  "position", "is_starter", "is_captain", "display_order",
  "grid_position",
].join(",");

const statisticFields = [
  "id", "match_id", "team_side", "shots", "shots_on_target",
  "possession_percent", "corners", "fouls", "offsides", "yellow_cards", "red_cards",
].join(",");

const playerStatisticFields = [
  "id", "match_id", "player_id", "minutes_played", "goals", "assists",
  "shots", "passes", "tackles", "rating",
].join(",");

const mediaFields = "id,match_id,media_id,caption,alt_text,display_order";
type PublicMatchVideoRecord = Omit<MatchVideoRecord, "category"> & { category: "match_highlights" };

export class MatchQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MatchQueryError";
  }
}

export function isPublicAtThisTime(match: MatchRecord, now = Date.now()) {
  if (match.publication_status === "published") {
    return match.published !== false && Boolean(match.published_at) && Date.parse(match.published_at!) <= now;
  }
  return match.publication_status === "scheduled"
    && Boolean(match.scheduled_publish_at)
    && Date.parse(match.scheduled_publish_at!) <= now;
}

async function keepPublishedCrests<T extends MatchRecord>(supabase: Awaited<ReturnType<typeof createClient>>, matches: T[]) {
  const mediaIds = [...new Set(matches.flatMap(match => match.opponent_crest_media_id ? [match.opponent_crest_media_id] : []))];
  if (!mediaIds.length) return matches;
  const { data, error } = await supabase
    .from("media_items")
    .select("id,usage_scope,published")
    .in("id", mediaIds)
    .eq("media_type", "image")
    .in("usage_scope", ["library", "opponent_match_crest"]);
  if (error) throw new MatchQueryError(`Could not verify published opponent crests: ${error.message}`);
  const visibleIds = new Set((data ?? [])
    .filter(media => media.usage_scope === "opponent_match_crest"
      || (media.usage_scope === "library" && media.published))
    .map(media => media.id));
  return matches.map(match => ({
    ...match,
    opponent_crest_media_id: match.opponent_crest_media_id && visibleIds.has(match.opponent_crest_media_id)
      ? match.opponent_crest_media_id
      : null,
  }));
}

export async function getPublicMatches(competitionId?: string) {
  const supabase = await createClient();
  let query = supabase
    .from("matches")
    .select(publicMatchFields)
    .in("publication_status", ["published", "scheduled"])
    .order("kickoff_at", { ascending: true, nullsFirst: false })
    .limit(200);
  if (competitionId) query = query.eq("competition_id", competitionId);
  const { data, error } = await query.overrideTypes<MatchRecord[], { merge: false }>();
  if (error) throw new MatchQueryError(`Could not load published matches: ${error.message}`);
  return keepPublishedCrests(supabase, (data ?? []).filter(match => isPublicAtThisTime(match)));
}

export async function getPublicCompetitions() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("competitions")
    .select("id,name,slug,season,competition_type,standings_mode,publication_status,published_at")
    .eq("publication_status", "published")
    .order("name", { ascending: true });
  if (error) throw new MatchQueryError(`Could not load published competitions: ${error.message}`);
  return (data ?? []) as CompetitionRecord[];
}

export async function getPublicCompetitionStandings(competitionId: string): Promise<StandingsRecord[]> {
  const competitions = await getPublicCompetitions();
  const competition = competitions.find(item => item.id === competitionId);
  if (!competition) return [];
  if (competition.standings_mode === "automatic") {
    const matches = await getPublicMatches(competitionId);
    return calculateStandings(matches.filter(match =>
      match.status === "full_time"
      && match.efcc_score !== null
      && match.opponent_score !== null
    )).map(row => ({ ...row, competition_id: competitionId }));
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("competition_standings")
    .select("id,competition_id,team_name,crest_media_id,position,played,won,drawn,lost,goals_for,goals_against,points,calculation_method")
    .eq("competition_id", competitionId)
    .order("position", { ascending: true });
  if (error) throw new MatchQueryError(`Could not load competition standings: ${error.message}`);
  return (data ?? []).map(row => ({
    ...row,
    goal_difference: row.goals_for - row.goals_against,
  })) as StandingsRecord[];
}

export async function getPublicPlayerLeaders() {
  const matches = await getPublicMatches();
  const matchIds = matches.filter(match => match.status === "full_time").map(match => match.id);
  if (!matchIds.length) return [];
  const supabase = await createClient();
  const { data: stats, error: statsError } = await supabase
    .from("match_player_statistics")
    .select("player_id,goals,assists")
    .in("match_id", matchIds)
    .overrideTypes<Array<{ player_id: string; goals: number; assists: number }>, { merge: false }>();
  if (statsError) throw new MatchQueryError(`Could not load player match statistics: ${statsError.message}`);
  const totals = new Map<string, { goals: number; assists: number }>();
  for (const stat of stats ?? []) {
    const total = totals.get(stat.player_id) ?? { goals: 0, assists: 0 };
    total.goals += stat.goals;
    total.assists += stat.assists;
    totals.set(stat.player_id, total);
  }
  const playerIds = [...totals.keys()];
  if (!playerIds.length) return [];
  const { data: players, error: playersError } = await supabase
    .from("players")
    .select("id,full_name,slug,shirt_number")
    .in("id", playerIds)
    .eq("publication_status", "published")
    .is("archived_at", null);
  if (playersError) throw new MatchQueryError(`Could not load player profiles for match statistics: ${playersError.message}`);
  return (players ?? [])
    .map(player => ({ ...player, ...totals.get(player.id)! }))
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.full_name.localeCompare(b.full_name))
    .slice(0, 10);
}

export async function getPublicMatchDetails(id: string) {
  const supabase = await createClient();
  const { data: matchData, error: matchError } = await supabase
    .from("matches")
    .select(publicMatchFields)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<MatchRecord, { merge: false }>();
  if (matchError) throw new MatchQueryError(`Could not load match details: ${matchError.message}`);
  const match = matchData;
  if (!match || !isPublicAtThisTime(match)) return null;

  const [
    competitionResult,
    eventsResult,
    lineupsResult,
    statsResult,
    playerStatsResult,
    mediaResult,
    videoResult,
    matchVideosResult,
    livestreamsResult,
  ] =
    await Promise.all([
      match.competition_id
        ? supabase.from("competitions").select("id,name,slug,season,competition_type,standings_mode,publication_status,published_at").eq("id", match.competition_id).eq("publication_status", "published").maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from("match_events").select(eventFields).eq("match_id", id).order("minute", { ascending: true, nullsFirst: false }).order("added_minute", { ascending: true, nullsFirst: false }).overrideTypes<MatchEventRecord[], { merge: false }>(),
      supabase.from("match_lineups").select(lineupFields).eq("match_id", id).order("team_side").order("is_starter", { ascending: false }).order("display_order").overrideTypes<MatchLineupRecord[], { merge: false }>(),
      supabase.from("match_statistics").select(statisticFields).eq("match_id", id).order("team_side").overrideTypes<MatchStatisticsRecord[], { merge: false }>(),
      supabase.from("match_player_statistics").select(playerStatisticFields).eq("match_id", id).order("goals", { ascending: false }).overrideTypes<MatchPlayerStatisticsRecord[], { merge: false }>(),
      supabase.from("match_media").select(mediaFields).eq("match_id", id).order("display_order").overrideTypes<MatchMediaRecord[], { merge: false }>(),
      match.highlight_video_item_id
        ? supabase.from("public_video_library").select("id,youtube_video_id,category,title,description,thumbnail_url,thumbnail_source,thumbnail_media_id,display_order,published_at,match_video_type").eq("id", match.highlight_video_item_id).maybeSingle().overrideTypes<MatchVideoRecord, { merge: false }>()
        : Promise.resolve({ data: null, error: null }),
      supabase.from("public_video_library")
        .select("id,youtube_video_id,category,title,description,thumbnail_url,thumbnail_source,thumbnail_media_id,display_order,published_at,match_video_type")
        .eq("match_id", id)
        .eq("category", "match_highlights")
        .order("display_order", { ascending: true })
        .order("published_at", { ascending: false })
        .overrideTypes<PublicMatchVideoRecord[], { merge: false }>(),
      supabase.from("public_livestream_events")
        .select("id,youtube_broadcast_id,title,description,scheduled_start_at,lifecycle_status,actual_start_at,actual_end_at,match_id,replay_video_id,replay_title,replay_thumbnail_url,replay_thumbnail_source,replay_thumbnail_media_id,replay_processing_status")
        .eq("match_id", id)
        .order("scheduled_start_at", { ascending: false })
        .overrideTypes<MatchLiveEventRecord[], { merge: false }>(),
    ]);

  const results = [
    competitionResult, eventsResult, lineupsResult, statsResult, playerStatsResult,
    mediaResult, videoResult, matchVideosResult, livestreamsResult,
  ];
  const failure = results.find(result => result.error);
  if (failure?.error) throw new MatchQueryError(`Could not load match content: ${failure.error.message}`);
  const playerIds = [...new Set([
    ...(lineupsResult.data ?? []).map(row => row.player_id),
    ...(playerStatsResult.data ?? []).map(row => row.player_id),
  ].filter((playerId): playerId is string => Boolean(playerId)))];
  const playerResult = playerIds.length
    ? await supabase.from("players").select("id,full_name,slug,shirt_number").in("id", playerIds).eq("publication_status", "published").is("archived_at", null)
    : { data: [], error: null };
  if (playerResult.error) throw new MatchQueryError(`Could not load players for match details: ${playerResult.error.message}`);
  const visiblePlayerIds = new Set((playerResult.data ?? []).map(player => player.id));
  const photoIds = [...new Set([
    ...(mediaResult.data ?? []).map(photo => photo.media_id),
    ...(match.opponent_crest_media_id ? [match.opponent_crest_media_id] : []),
  ])];
  const visibleMediaResult = photoIds.length
    ? await supabase.from("media_items")
      .select("id,usage_scope,published")
      .in("id", photoIds)
      .in("usage_scope", ["library", "opponent_match_crest"])
      .eq("media_type", "image")
    : { data: [], error: null };
  if (visibleMediaResult.error) throw new MatchQueryError(`Could not verify published match photographs: ${visibleMediaResult.error.message}`);
  const visibleMediaIds = new Set((visibleMediaResult.data ?? [])
    .filter(media => media.usage_scope === "opponent_match_crest"
      || (media.usage_scope === "library" && media.published))
    .map(media => media.id));
  const publicMatch = {
    ...match,
    opponent_crest_media_id: match.opponent_crest_media_id && visibleMediaIds.has(match.opponent_crest_media_id)
      ? match.opponent_crest_media_id
      : null,
  };

  return {
    match: publicMatch,
    competition: competitionResult.data as CompetitionRecord | null,
    events: eventsResult.data ?? [],
    lineups: (lineupsResult.data ?? []).filter(row => row.player_id === null || visiblePlayerIds.has(row.player_id)),
    statistics: statsResult.data ?? [],
    playerStatistics: (playerStatsResult.data ?? []).filter(row => visiblePlayerIds.has(row.player_id)),
    photos: (mediaResult.data ?? []).filter(photo => visibleMediaIds.has(photo.media_id)),
    highlight: videoResult.data as MatchVideoRecord | null,
    videos: matchVideosResult.data ?? [],
    liveEvents: livestreamsResult.data ?? [],
    players: playerResult.data ?? [],
  };
}

export async function getHomepageMatches(): Promise<{
  fixture: MatchRecord | null;
  result: MatchRecord | null;
  live: MatchRecord[];
}> {
  const matches = await getPublicMatches();
  const now = Date.now();
  const upcoming = matches
    .filter(match => match.status === "upcoming" && match.kickoff_at && Date.parse(match.kickoff_at) >= now)
    .sort((a, b) => Date.parse(a.kickoff_at!) - Date.parse(b.kickoff_at!));
  const completed = matches
    .filter(match => match.status === "full_time" && match.efcc_score !== null && match.opponent_score !== null)
    .sort((a, b) => {
      const aKickoff = a.kickoff_at ? Date.parse(a.kickoff_at) : Number.NEGATIVE_INFINITY;
      const bKickoff = b.kickoff_at ? Date.parse(b.kickoff_at) : Number.NEGATIVE_INFINITY;
      return (Number.isFinite(bKickoff) ? bKickoff : Number.NEGATIVE_INFINITY)
        - (Number.isFinite(aKickoff) ? aKickoff : Number.NEGATIVE_INFINITY);
    });
  return {
    fixture: upcoming.find(match => match.featured_fixture) ?? upcoming[0] ?? null,
    result: matches.find(match => match.featured_result && match.status === "full_time") ?? completed[0] ?? null,
    live: matches.filter(match => match.status === "live" || match.status === "half_time"),
  };
}

export async function getAdminMatchOverview() {
  const supabase = await createClient();
  const matches: MatchRecord[] = [];
  const batchSize = 200;
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await supabase.from("matches")
      .select(matchFields)
      .order("kickoff_at", { ascending: false, nullsFirst: false })
      .range(offset, offset + batchSize - 1)
      .overrideTypes<MatchRecord[], { merge: false }>();
    if (error) throw new MatchQueryError(`Could not load match administration: ${error.message}`);
    matches.push(...(data ?? []));
    if ((data?.length ?? 0) < batchSize) break;
  }
  const [competitionsResult, videosResult, playersResult, mediaResult] = await Promise.all([
    supabase.from("competitions").select("id,name,slug,season,competition_type,standings_mode,publication_status,published_at").order("name", { ascending: true }),
    supabase.from("video_library_items").select("id,youtube_video_id,category,match_video_type,title,description,thumbnail_url,thumbnail_source,thumbnail_media_id,display_order,published_at").not("youtube_video_id", "is", null).order("created_at", { ascending: false }).limit(100),
    supabase.from("players").select("id,full_name,shirt_number,position").eq("publication_status", "published").is("archived_at", null).order("full_name"),
    supabase.from("media_items").select("id,title,category").eq("usage_scope", "library").eq("media_type", "image").eq("published", true).order("created_at", { ascending: false }).limit(100),
  ]);
  if (competitionsResult.error) throw new MatchQueryError(`Could not load competitions: ${competitionsResult.error.message}`);
  const failure = [videosResult, playersResult, mediaResult].find(result => result.error);
  if (failure?.error) throw new MatchQueryError(`Could not load match references: ${failure.error.message}`);
  return {
    matches,
    competitions: (competitionsResult.data ?? []) as CompetitionRecord[],
    videos: (videosResult.data ?? []) as MatchVideoRecord[],
    players: playersResult.data ?? [],
    media: mediaResult.data ?? [],
  };
}

export async function getAdminCompetitionStandings(competitionId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("competition_standings")
    .select("id,competition_id,team_name,crest_media_id,position,played,won,drawn,lost,goals_for,goals_against,points,calculation_method")
    .eq("competition_id", competitionId)
    .order("position", { ascending: true });
  if (error) throw new MatchQueryError(`Could not load competition standings: ${error.message}`);
  return (data ?? []).map(row => ({
    ...row,
    goal_difference: row.goals_for - row.goals_against,
  })) as StandingsRecord[];
}

export async function getAdminMatchDetails(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("matches").select(matchFields).eq("id", id).maybeSingle().overrideTypes<MatchRecord, { merge: false }>();
  if (error) throw new MatchQueryError(`Could not load match: ${error.message}`);
  if (!data) return null;

  let mediaQuery = supabase.from("media_items").select("id,title,category,usage_scope")
    .eq("usage_scope", "library")
    .eq("media_type", "image")
    .eq("published", true)
    .order("created_at", { ascending: false })
    .limit(100);
  if (data.opponent_crest_media_id) {
    mediaQuery = supabase.from("media_items").select("id,title,category,usage_scope")
      .or(`usage_scope.eq.library,and(usage_scope.eq.opponent_match_crest,id.eq.${data.opponent_crest_media_id})`)
      .eq("media_type", "image")
      .order("created_at", { ascending: false })
      .limit(100);
  }
  const [events, lineups, stats, playerStats, photos, videos, players, media, competitions] = await Promise.all([
    supabase.from("match_events").select(eventFields).eq("match_id", id).order("created_at", { ascending: false }).limit(100).overrideTypes<MatchEventRecord[], { merge: false }>(),
    supabase.from("match_lineups").select(lineupFields).eq("match_id", id).order("team_side").order("is_starter", { ascending: false }).order("display_order").overrideTypes<MatchLineupRecord[], { merge: false }>(),
    supabase.from("match_statistics").select(statisticFields).eq("match_id", id).order("team_side").overrideTypes<MatchStatisticsRecord[], { merge: false }>(),
    supabase.from("match_player_statistics").select(playerStatisticFields).eq("match_id", id).order("goals", { ascending: false }).overrideTypes<MatchPlayerStatisticsRecord[], { merge: false }>(),
    supabase.from("match_media").select(mediaFields).eq("match_id", id).order("display_order").overrideTypes<MatchMediaRecord[], { merge: false }>(),
    supabase.from("video_library_items").select("id,youtube_video_id,category,match_video_type,title,description,thumbnail_url,thumbnail_source,thumbnail_media_id,display_order,published_at").not("youtube_video_id", "is", null).order("created_at", { ascending: false }).limit(100),
    supabase.from("players").select("id,full_name,shirt_number,position").eq("publication_status", "published").is("archived_at", null).order("full_name"),
    mediaQuery,
    supabase.from("competitions").select("id,name,slug,season,competition_type,standings_mode,publication_status,published_at").order("name"),
  ]);
  const results = [events, lineups, stats, playerStats, photos, videos, players, media, competitions];
  const failure = results.find(result => result.error);
  if (failure?.error) throw new MatchQueryError(`Could not load match management details: ${failure.error.message}`);

  return {
    match: data,
    events: events.data ?? [],
    lineups: lineups.data ?? [],
    statistics: stats.data ?? [],
    playerStatistics: playerStats.data ?? [],
    photos: photos.data ?? [],
    videos: (videos.data ?? []) as MatchVideoRecord[],
    players: players.data ?? [],
    media: (media.data ?? []).map(({ id: mediaId, title, category }) => ({ id: mediaId, title, category })),
    competitions: (competitions.data ?? []) as CompetitionRecord[],
  };
}

export async function getAdminMatchMediaChoices() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_items")
    .select("id,title,category")
    .eq("usage_scope", "library")
    .eq("media_type", "image")
    .eq("published", true)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new MatchQueryError(`Could not load published match images: ${error.message}`);
  return (data ?? []) as Array<{ id: string; title: string; category: string | null }>;
}
