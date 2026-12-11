export type MatchStatus =
  | "upcoming"
  | "live"
  | "half_time"
  | "full_time"
  | "postponed"
  | "cancelled";

export type MatchPublicationStatus = "draft" | "scheduled" | "published" | "archived";
export type CompetitionType = "league" | "cup" | "friendly" | "other";
export type StandingsMode = "manual" | "automatic";

export type CompetitionRecord = {
  id: string;
  name: string;
  slug: string;
  season: string | null;
  competition_type: CompetitionType;
  standings_mode: StandingsMode;
  publication_status: "draft" | "published" | "archived";
  published_at: string | null;
};

export type MatchRecord = {
  id: string;
  opponent: string;
  home_team_id?: string | null;
  away_team_id?: string | null;
  api_football_fixture_id?: number | null;
  api_football_home_team_id?: number | null;
  api_football_away_team_id?: number | null;
  efcc_coach_name?: string | null;
  opponent_coach_name?: string | null;
  competition: string | null;
  competition_id: string | null;
  venue: string | null;
  kickoff_at: string | null;
  home_away: "home" | "away" | null;
  efcc_score: number | null;
  opponent_score: number | null;
  status: MatchStatus;
  match_report: string | null;
  match_summary: string;
  opponent_crest_media_id: string | null;
  highlight_video_item_id: string | null;
  efcc_formation: string | null;
  opponent_formation: string | null;
  featured_fixture: boolean;
  featured_result: boolean;
  published?: boolean;
  publication_status: MatchPublicationStatus;
  scheduled_publish_at: string | null;
  published_at: string | null;
};

export type MatchEventRecord = {
  id: string;
  match_id: string;
  event_type: "goal" | "yellow_card" | "red_card" | "substitution" | "score_adjustment";
  team_side: "efcc" | "opponent" | null;
  minute: number | null;
  added_minute: number | null;
  player_id: string | null;
  player_name: string | null;
  related_player_id: string | null;
  related_player_name: string | null;
  note: string;
};

export type StandingsRecord = {
  id?: string;
  competition_id: string;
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
  calculation_method: "manual" | "automatic";
};

export type MatchMediaRecord = {
  id: string;
  match_id: string;
  media_id: string;
  caption: string;
  alt_text: string;
  display_order: number;
};

export type MatchStatisticsRecord = {
  id: string;
  match_id: string;
  team_side: "efcc" | "opponent";
  shots: number | null;
  shots_on_target: number | null;
  possession_percent: number | null;
  corners: number | null;
  fouls: number | null;
  offsides: number | null;
  yellow_cards: number | null;
  red_cards: number | null;
};

export type MatchPlayerStatisticsRecord = {
  id: string;
  match_id: string;
  player_id: string;
  minutes_played: number | null;
  goals: number;
  assists: number;
  shots: number | null;
  passes: number | null;
  tackles: number | null;
  rating: number | null;
};

export type MatchLineupRecord = {
  id: string;
  match_id: string;
  team_side: "efcc" | "opponent";
  player_id: string | null;
  player_name: string | null;
  shirt_number: number | null;
  position: string | null;
  is_starter: boolean;
  is_captain: boolean;
  grid_position: string | null;
  display_order: number;
};

export type MatchMediaChoice = {
  id: string;
  title: string;
  category: string | null;
};

export type MatchVideoRecord = {
  id: string;
  youtube_video_id: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  thumbnail_source: "youtube" | "custom" | "none";
  thumbnail_media_id: string | null;
  display_order: number;
  published_at: string;
  category: "training" | "match_highlights" | "live_replay";
  match_video_type: "highlights" | "full_match" | "other" | null;
};

export type MatchLiveEventRecord = {
  id: string;
  youtube_broadcast_id: string;
  title: string;
  description: string;
  scheduled_start_at: string;
  lifecycle_status: "scheduled" | "ready" | "testing" | "live" | "ended";
  actual_start_at: string | null;
  actual_end_at: string | null;
  match_id: string;
  replay_video_id: string | null;
  replay_title: string | null;
  replay_thumbnail_url: string | null;
  replay_thumbnail_source: "youtube" | "custom" | "none" | null;
  replay_thumbnail_media_id: string | null;
  replay_processing_status: string | null;
};
