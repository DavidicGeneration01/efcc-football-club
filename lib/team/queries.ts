import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { RosterStatus, SquadGroup } from "@/lib/team/validation";

const pageSize = 12;

export type PlayerPublicationStatus = "draft" | "published";
export type PlayerListFilter =
  | "all"
  | "current"
  | "former"
  | "needs_review"
  | "draft"
  | "published"
  | "archived"
  | "squad_first_team"
  | "squad_academy"
  | "squad_u18"
  | "squad_on_loan"
  | "squad_unassigned";

export type PlayerRecord = {
  id: string;
  full_name: string;
  slug: string;
  shirt_number: number | null;
  position: string | null;
  nationality: string | null;
  biography: string | null;
  photo_url: string | null;
  photo_media_id: string | null;
  photo_position_x: number | null;
  photo_position_y: number | null;
  photo_zoom: number | null;
  is_active: boolean;
  roster_status: RosterStatus;
  squad_group: SquadGroup | null;
  publication_status: PlayerPublicationStatus;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PublicPlayerRecord = Pick<
  PlayerRecord,
  | "id"
  | "full_name"
  | "slug"
  | "shirt_number"
  | "position"
  | "nationality"
  | "biography"
  | "photo_url"
  | "photo_media_id"
  | "photo_position_x"
  | "photo_position_y"
  | "photo_zoom"
  | "is_active"
  | "roster_status"
  | "squad_group"
  | "publication_status"
  | "published_at"
>;

export type TeamStaffRecord = {
  id: string;
  full_name: string;
  slug: string;
  role_title: string;
  biography: string | null;
  photo_url: string | null;
  photo_media_id: string | null;
  photo_position_x: number | null;
  photo_position_y: number | null;
  photo_zoom: number | null;
  display_order: number;
  publication_status: PlayerPublicationStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PublicTeamStaffRecord = Pick<
  TeamStaffRecord,
  | "id"
  | "full_name"
  | "slug"
  | "role_title"
  | "biography"
  | "photo_url"
  | "photo_media_id"
  | "photo_position_x"
  | "photo_position_y"
  | "photo_zoom"
  | "display_order"
  | "publication_status"
  | "published_at"
>;

const adminPlayerFields = "id,full_name,slug,shirt_number,position,nationality,biography,photo_url,photo_media_id,photo_position_x,photo_position_y,photo_zoom,is_active,roster_status,squad_group,publication_status,published_at,archived_at,created_at,updated_at";
const publicPlayerFields = "id,full_name,slug,shirt_number,position,nationality,biography,photo_url,photo_media_id,photo_position_x,photo_position_y,photo_zoom,is_active,roster_status,squad_group,publication_status,published_at";
const adminTeamStaffFields = "id,full_name,slug,role_title,biography,photo_url,photo_media_id,photo_position_x,photo_position_y,photo_zoom,display_order,publication_status,published_at,created_at,updated_at";
const publicTeamStaffFields = "id,full_name,slug,role_title,biography,photo_url,photo_media_id,photo_position_x,photo_position_y,photo_zoom,display_order,publication_status,published_at";

export class PlayerQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlayerQueryError";
  }
}

export async function getAdminPlayers({
  search = "",
  filter = "all",
  page = 1
}: {
  search?: string;
  filter?: PlayerListFilter;
  page?: number;
}) {
  const safePage = Number.isSafeInteger(page) && page > 0 ? Math.min(page, 10000) : 1;
  const safeSearch = search.trim().slice(0, 100).replace(/[%_]/g, "\\$&");
  const supabase = await createClient();
  let query = supabase
    .from("players")
    .select(adminPlayerFields, { count: "exact" })
    .order("updated_at", { ascending: false })
    .range((safePage - 1) * pageSize, safePage * pageSize - 1);

  if (safeSearch) query = query.ilike("full_name", `%${safeSearch}%`);
  if (filter === "archived") {
    query = query.not("archived_at", "is", null);
  } else if (filter !== "all") {
    query = query.is("archived_at", null);
    if (filter === "current" || filter === "former" || filter === "needs_review") {
      query = query.eq("roster_status", filter);
    } else if (filter === "draft" || filter === "published") {
      query = query.eq("publication_status", filter);
    } else if (filter === "squad_unassigned") {
      query = query.is("squad_group", null);
    } else {
      query = query.eq("squad_group", filter.slice("squad_".length));
    }
  }

  const { data, count, error } = await query;
  if (error) throw new PlayerQueryError(`Could not load players: ${error.message}`);

  return {
    players: data as PlayerRecord[],
    total: count ?? 0,
    page: safePage,
    pageSize
  };
}

async function getAdminPhotoUrls(mediaIds: string[], scopes: string[]) {
  if (!mediaIds.length) return new Map<string, string>();

  const supabase = await createClient();
  const { data: mediaItems, error } = await supabase
    .from("media_items")
    .select("id,storage_path")
    .in("id", mediaIds)
    .in("usage_scope", scopes)
    .eq("media_type", "image");
  if (error) throw new PlayerQueryError(`Could not load team photo previews: ${error.message}`);

  const photoUrls = new Map<string, string>();
  const results = await Promise.all((mediaItems ?? []).map(async media => {
    if (!media.storage_path) return null;
    const { data, error: signedError } = await supabase.storage
      .from("efcc-media")
      .createSignedUrl(media.storage_path, 120);
    if (signedError) {
      console.error(`Could not create an admin preview for team media ${media.id}.`, signedError);
      return null;
    }
    return [media.id, data.signedUrl] as const;
  }));
  for (const result of results) {
    if (result) photoUrls.set(result[0], result[1]);
  }
  return photoUrls;
}

export async function getAdminPlayerPhotoUrls(players: PlayerRecord[]) {
  return getAdminPhotoUrls(players
    .map(player => player.photo_media_id)
    .filter((id): id is string => Boolean(id)), ["player_photo"]);
}

export async function getAdminTeamStaffPhotoUrls(staff: TeamStaffRecord[]) {
  return getAdminPhotoUrls(staff
    .map(member => member.photo_media_id)
    .filter((id): id is string => Boolean(id)), ["player_photo", "team_staff_photo"]);
}

export async function getAdminPlayer(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("players")
    .select(adminPlayerFields)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new PlayerQueryError(`Could not load the player: ${error.message}`);
  return data as PlayerRecord | null;
}

export async function getPublishedPlayers(
  rosterStatus: "current" | "former",
  squadGroup?: SquadGroup
) {
  const supabase = await createClient();
  let query = supabase
    .from("players")
    .select(publicPlayerFields)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .eq("roster_status", rosterStatus)
    .eq("is_active", rosterStatus === "current")
    .is("archived_at", null)
    .not("squad_group", "is", null)
    .order("shirt_number", { ascending: true, nullsFirst: false })
    .order("full_name", { ascending: true });
  if (squadGroup) query = query.eq("squad_group", squadGroup);
  const { data, error } = await query;

  if (error) throw new PlayerQueryError(`Could not load the ${rosterStatus} squad: ${error.message}`);
  return data as PublicPlayerRecord[];
}

export const getPublishedPlayerBySlug = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("players")
    .select(publicPlayerFields)
    .eq("slug", slug)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .is("archived_at", null)
    .not("squad_group", "is", null)
    .in("roster_status", ["current", "former"])
    .maybeSingle();

  if (error) throw new PlayerQueryError(`Could not load the player profile: ${error.message}`);
  if (!data) return null;
  if ((data.roster_status === "current") !== data.is_active) return null;
  return data as PublicPlayerRecord;
});

export async function getPublishedTeamStaff() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_staff")
    .select(publicTeamStaffFields)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("display_order", { ascending: true })
    .order("full_name", { ascending: true });

  if (error) throw new PlayerQueryError(`Could not load team staff: ${error.message}`);
  return data as PublicTeamStaffRecord[];
}

export const getPublishedTeamStaffBySlug = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_staff")
    .select(publicTeamStaffFields)
    .eq("slug", slug)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .maybeSingle();

  if (error) throw new PlayerQueryError(`Could not load the team staff profile: ${error.message}`);
  return data as PublicTeamStaffRecord | null;
});

export async function getAdminTeamStaff() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_staff")
    .select(adminTeamStaffFields)
    .order("display_order", { ascending: true })
    .order("updated_at", { ascending: false });

  if (error) throw new PlayerQueryError(`Could not load team staff: ${error.message}`);
  return data as TeamStaffRecord[];
}

export async function getAdminTeamStaffMember(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_staff")
    .select(adminTeamStaffFields)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new PlayerQueryError(`Could not load the team staff profile: ${error.message}`);
  return data as TeamStaffRecord | null;
}

export const PLAYER_PAGE_SIZE = pageSize;
