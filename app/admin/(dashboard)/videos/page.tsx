import { YoutubeAdmin } from "@/components/admin/youtube-admin";
import { mediaStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function loadAdminVideos(supabase: Awaited<ReturnType<typeof createClient>>) {
  const pageSize = 100;
  const videos = [];

  for (let offset = 0; ; offset += pageSize) {
    const page = await supabase.from("video_library_items")
      .select("id,youtube_video_id,category,match_video_type,title,description,thumbnail_url,thumbnail_source,thumbnail_media_id,match_id,display_order,visibility,cms_status,processing_status,youtube_verified_at,created_at,published_at")
      .in("category", ["training", "match_highlights"])
      .order("category", { ascending: true })
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (page.error) return { data: null, error: page.error };
    videos.push(...(page.data ?? []));
    if ((page.data ?? []).length < pageSize) return { data: videos, error: null };
  }
}

export default async function AdminVideosPage({
  searchParams,
}: {
  searchParams: Promise<{ youtube?: string }>;
}) {
  const staffRole = await requireStaffRole(mediaStaffRoles, "/admin");
  const supabase = await createClient();
  const [
    { data: videos, error: videosError },
    params,
  ] = await Promise.all([
    loadAdminVideos(supabase),
    searchParams,
  ]);
  if (videosError) throw new Error(`Could not load YouTube videos: ${videosError.message}`);

  const matchResult = staffRole === "media_manager"
    ? { data: [], error: null }
    : await supabase.from("matches")
      .select("id,opponent,kickoff_at")
      .order("kickoff_at", { ascending: false, nullsFirst: false })
      .limit(200);
  if (matchResult.error) throw new Error(`Could not load match choices for video associations: ${matchResult.error.message}`);

  return (
    <YoutubeAdmin
      initialVideos={videos ?? []}
      initialMatches={matchResult.data ?? []}
      notice={params.youtube}
    />
  );
}
