import { YoutubeAdmin } from "@/components/admin/youtube-admin";
import { mediaStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminVideosPage({
  searchParams,
}: {
  searchParams: Promise<{ youtube?: string }>;
}) {
  await requireStaffRole(mediaStaffRoles, "/admin");
  const supabase = await createClient();
  const [{ data: videos, error: videosError }, { data: events, error: eventsError }, params] = await Promise.all([
    supabase.from("video_library_items")
      .select("id,youtube_video_id,category,title,description,thumbnail_url,visibility,cms_status,processing_status,uploaded_by,created_at,published_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("livestream_events")
      .select("id,youtube_broadcast_id,title,description,scheduled_start_at,scheduled_end_at,visibility,cms_status,lifecycle_status,replay_video_item_id")
      .order("scheduled_start_at", { ascending: false })
      .limit(100),
    searchParams,
  ]);
  if (videosError) throw new Error(`Could not load YouTube videos: ${videosError.message}`);
  if (eventsError) throw new Error(`Could not load livestream events: ${eventsError.message}`);

  return (
    <YoutubeAdmin
      initialVideos={videos ?? []}
      initialEvents={events ?? []}
      notice={params.youtube}
    />
  );
}
