import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { PublicYoutubeVideoGallery, type PublicVideoRecord } from "@/components/media/public-youtube-video-gallery";

export async function PublicYoutubeMedia() {
  if (!hasSupabaseEnv()) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.from("public_video_library")
    .select("id,youtube_video_id,category,title,description,thumbnail_url,thumbnail_source,thumbnail_media_id,display_order,published_at")
    .in("category", ["training", "match_highlights"])
    .order("display_order", { ascending: true })
    .order("published_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Could not load published YouTube videos.", error);
    return <p className="section-content text-sm text-red-800" role="alert">Published videos could not be loaded.</p>;
  }

  return <PublicYoutubeVideoGallery videos={(data ?? []) as PublicVideoRecord[]} />;
}
