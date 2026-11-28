import { createClient } from "@/lib/supabase/server";
import type {
  ClubHistoryMedia,
  ClubHistoryMilestone,
  ClubHonour,
  ClubOfficial,
  ClubOfficialStatus,
  ClubProfile,
  PublicClubHistoryMilestone,
  PublicClubOfficial,
  PublicClubProfile
} from "@/lib/club/types";

export const CLUB_ADMIN_PAGE_SIZE = 25;

const profileFields =
  "id,club_name,introduction,historical_background,vision,mission,core_values,philosophy,publication_status,published_at,updated_at";
const publicProfileFields =
  "id,club_name,introduction,historical_background,vision,mission,core_values,philosophy,publication_status,published_at";
const officialFields =
  "id,full_name,slug,leadership_group,role_title,department,responsibilities,introduction,biography,appointment_date,tenure,public_email,public_phone,social_links,display_order,portrait_media_id,publication_status,published_at,archived_at,created_at,updated_at";
const publicOfficialFields =
  "id,full_name,slug,leadership_group,role_title,department,responsibilities,introduction,biography,appointment_date,tenure,public_email,public_phone,social_links,display_order,portrait_media_id,publication_status,published_at,archived_at";
const milestoneFields =
  "id,title,date_label,description,display_order,publication_status,published_at,created_at,updated_at";
const publicMilestoneFields =
  "id,title,date_label,description,display_order,publication_status,published_at";
const honourFields =
  "id,name,competition,achievement_year,description,image_url,photo_media_id,published,created_at";

async function mediaPreviewUrls(mediaIds: string[]) {
  const ids = [...new Set(mediaIds.filter(Boolean))];
  if (!ids.length) return new Map<string, string>();

  const supabase = await createClient();
  const { data: media, error } = await supabase
    .from("media_items")
    .select("id,storage_path")
    .in("id", ids)
    .in("usage_scope", [
      "club_content",
      "club_official_photo",
      "club_history_photo",
      "honour_photo"
    ])
    .eq("media_type", "image");
  if (error) throw new Error(`Could not load club media previews: ${error.message}`);

  const previews = await Promise.all((media ?? []).map(async item => {
    const { data, error: signedError } = await supabase.storage
      .from("efcc-media")
      .createSignedUrl(item.storage_path, 120);
    if (signedError) throw new Error(`Could not create a club media preview: ${signedError.message}`);
    return [item.id, data.signedUrl] as const;
  }));
  return new Map(previews);
}

export async function getPublicClubProfile(): Promise<PublicClubProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_profile_content")
    .select(publicProfileFields)
    .eq("id", "main")
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error(`Could not load the published club profile: ${error.message}`);
  return data as PublicClubProfile | null;
}

export async function getAdminClubProfile(): Promise<ClubProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_profile_content")
    .select(profileFields)
    .eq("id", "main")
    .maybeSingle();
  if (error) throw new Error(`Could not load the club profile: ${error.message}`);
  return data as ClubProfile | null;
}

export async function getPublicClubOfficials(): Promise<PublicClubOfficial[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_officials")
    .select(publicOfficialFields)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .is("archived_at", null)
    .order("leadership_group")
    .order("display_order")
    .order("full_name");
  if (error) throw new Error(`Could not load published club officials: ${error.message}`);
  return (data ?? []) as PublicClubOfficial[];
}

export async function getPublicClubOfficialBySlug(slug: string): Promise<PublicClubOfficial | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_officials")
    .select(publicOfficialFields)
    .eq("slug", slug)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw new Error(`Could not load the published club official: ${error.message}`);
  return data as PublicClubOfficial | null;
}

export async function getAdminClubOfficial(id: string): Promise<ClubOfficial | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_officials")
    .select(officialFields)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the club official: ${error.message}`);
  return data as ClubOfficial | null;
}

export async function getAdminClubOfficials(
  search: string,
  status: "all" | ClubOfficialStatus,
  group: "all" | ClubOfficial["leadership_group"],
  page = 1
): Promise<{ officials: ClubOfficial[]; total: number }> {
  const supabase = await createClient();
  let query = supabase
    .from("club_officials")
    .select(officialFields, { count: "exact" })
    .order("display_order")
    .order("full_name")
    .range((page - 1) * CLUB_ADMIN_PAGE_SIZE, page * CLUB_ADMIN_PAGE_SIZE - 1);
  if (status !== "all") query = query.eq("publication_status", status);
  if (group !== "all") query = query.eq("leadership_group", group);

  const term = search.trim().replace(/[%_,]/g, "").slice(0, 100);
  if (term) query = query.ilike("full_name", `%${term}%`);

  const { data, count, error } = await query;
  if (error) throw new Error(`Could not load club officials: ${error.message}`);
  return { officials: (data ?? []) as ClubOfficial[], total: count ?? 0 };
}

export async function getPublicClubHistory(): Promise<PublicClubHistoryMilestone[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_history_milestones")
    .select(publicMilestoneFields)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("display_order")
    .order("date_label");
  if (error) throw new Error(`Could not load published club history: ${error.message}`);
  const milestones = (data ?? []) as PublicClubHistoryMilestone[];
  return attachHistoryImages(milestones, false);
}

export async function getAdminClubHistory(
  status: "all" | "draft" | "published",
  page = 1
): Promise<{ milestones: ClubHistoryMilestone[]; total: number }> {
  const supabase = await createClient();
  let query = supabase
    .from("club_history_milestones")
    .select(milestoneFields, { count: "exact" })
    .order("display_order")
    .order("date_label")
    .range((page - 1) * CLUB_ADMIN_PAGE_SIZE, page * CLUB_ADMIN_PAGE_SIZE - 1);
  if (status !== "all") query = query.eq("publication_status", status);
  const { data, count, error } = await query;
  if (error) throw new Error(`Could not load club history: ${error.message}`);
  return { milestones: (data ?? []) as ClubHistoryMilestone[], total: count ?? 0 };
}

export async function getAdminClubMilestone(id: string): Promise<ClubHistoryMilestone | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_history_milestones")
    .select(milestoneFields)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the club milestone: ${error.message}`);
  if (!data) return null;
  const [milestone] = await attachHistoryImages([data as ClubHistoryMilestone], true);
  return milestone;
}

async function attachHistoryImages<T extends Pick<ClubHistoryMilestone, "id">>(
  milestones: T[],
  includePreview: boolean
): Promise<Array<T & { images?: ClubHistoryMedia[] }>> {
  if (!milestones.length) return milestones;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_history_media")
    .select("id,milestone_id,media_id,caption,alt_text,display_order")
    .in("milestone_id", milestones.map(item => item.id))
    .order("display_order");
  if (error) throw new Error(`Could not load club history photographs: ${error.message}`);

  const photos = (data ?? []) as ClubHistoryMedia[];
  const previewMap = includePreview
    ? await mediaPreviewUrls(photos.map(photo => photo.media_id))
    : new Map<string, string>();
  const byMilestone = new Map<string, ClubHistoryMedia[]>();
  for (const photo of photos) {
    const list = byMilestone.get(photo.milestone_id) ?? [];
    list.push({
      ...photo,
      preview_url: includePreview ? previewMap.get(photo.media_id) : undefined
    });
    byMilestone.set(photo.milestone_id, list);
  }
  return milestones.map(item => ({ ...item, images: byMilestone.get(item.id) ?? [] }));
}

export async function getAdminClubOfficialsWithPreviews(officials: ClubOfficial[]) {
  const previews = await mediaPreviewUrls(
    officials.map(official => official.portrait_media_id ?? "")
  );
  return officials.map(official => ({
    ...official,
    portrait_preview_url: official.portrait_media_id
      ? previews.get(official.portrait_media_id) ?? null
      : null
  }));
}

export async function getAdminClubOfficialWithPreview(id: string) {
  const official = await getAdminClubOfficial(id);
  if (!official?.portrait_media_id) return official ? { ...official, portrait_preview_url: null } : null;
  const previews = await mediaPreviewUrls([official.portrait_media_id]);
  return {
    ...official,
    portrait_preview_url: previews.get(official.portrait_media_id) ?? null
  };
}

export async function getAdminClubHonours(
  status: "all" | "draft" | "published",
  page = 1
): Promise<{ honours: ClubHonour[]; total: number }> {
  const supabase = await createClient();
  let query = supabase
    .from("trophies")
    .select(honourFields, { count: "exact" })
    .order("achievement_year", { ascending: false })
    .order("name")
    .range((page - 1) * CLUB_ADMIN_PAGE_SIZE, page * CLUB_ADMIN_PAGE_SIZE - 1);
  if (status === "published") query = query.eq("published", true);
  if (status === "draft") query = query.eq("published", false);
  const { data, count, error } = await query;
  if (error) throw new Error(`Could not load honours: ${error.message}`);
  return { honours: (data ?? []) as ClubHonour[], total: count ?? 0 };
}

export async function getAdminClubHonour(id: string): Promise<ClubHonour | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trophies")
    .select(honourFields)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the honour: ${error.message}`);
  return data as ClubHonour | null;
}

export async function getAdminClubHonourWithPreview(id: string) {
  const honour = await getAdminClubHonour(id);
  if (!honour?.photo_media_id) return honour ? { ...honour, photo_preview_url: null } : null;
  const previews = await mediaPreviewUrls([honour.photo_media_id]);
  return {
    ...honour,
    photo_preview_url: previews.get(honour.photo_media_id) ?? null
  };
}

export async function getPublicClubHonours(): Promise<ClubHonour[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trophies")
    .select(honourFields)
    .eq("published", true)
    .order("achievement_year", { ascending: false })
    .order("name");
  if (error) throw new Error(`Could not load published honours: ${error.message}`);
  return (data ?? []) as ClubHonour[];
}

export function getClubOfficialStatusLabel(status: ClubOfficialStatus) {
  return status === "published" ? "Published" : status === "archived" ? "Archived" : "Draft";
}