import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function unavailable() {
  return new Response("Club image is temporarily unavailable", {
    status: 503,
    headers: { "Cache-Control": "no-store" }
  });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!uuidPattern.test(id)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: official, error: officialError } = await supabase
    .from("club_officials")
    .select("id")
    .eq("portrait_media_id", id)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .is("archived_at", null)
    .limit(1)
    .maybeSingle();
  if (officialError) {
    console.error("Could not verify the published club portrait.", officialError);
    return unavailable();
  }

  const allowedScopes = new Set<string>(["club_content"]);
  let isPublishedAssociation = Boolean(official);
  if (official) allowedScopes.add("club_official_photo");
  if (!isPublishedAssociation) {
    const { data: historyImage, error: historyError } = await supabase
      .from("club_history_media")
      .select("id, milestone:club_history_milestones!inner(id)")
      .eq("media_id", id)
      .eq("milestone.publication_status", "published")
      .not("milestone.published_at", "is", null)
      .lte("milestone.published_at", new Date().toISOString())
      .limit(1)
      .maybeSingle();
    if (historyError) {
      console.error("Could not verify the published club history image.", historyError);
      return unavailable();
    }
    isPublishedAssociation = Boolean(historyImage);
    if (historyImage) allowedScopes.add("club_history_photo");
  }

  if (!isPublishedAssociation) {
    const { data: honour, error: honourError } = await supabase
      .from("trophies")
      .select("id")
      .eq("photo_media_id", id)
      .eq("published", true)
      .limit(1)
      .maybeSingle();
    if (honourError) {
      console.error("Could not verify the published honour image.", honourError);
      return unavailable();
    }
    isPublishedAssociation = Boolean(honour);
    if (honour) allowedScopes.add("honour_photo");
  }
  if (!isPublishedAssociation) return new Response("Not found", { status: 404 });

  const { data: media, error: mediaError } = await supabase
    .from("media_items")
    .select("storage_path")
    .eq("id", id)
    .in("usage_scope", [...allowedScopes])
    .eq("media_type", "image")
    .maybeSingle();
  if (mediaError) {
    console.error("Could not load the published club image.", mediaError);
    return unavailable();
  }
  if (!media?.storage_path) return new Response("Not found", { status: 404 });

  const { data: file, error: downloadError } = await supabase.storage
    .from("efcc-media")
    .download(media.storage_path);
  if (downloadError || !file) {
    console.error("Could not download the club image.", downloadError);
    return unavailable();
  }

  const extension = media.storage_path.split(".").pop()?.toLowerCase();
  const contentType =
    file.type && file.type.startsWith("image/")
      ? file.type
      : extension === "png"
        ? "image/png"
        : extension === "webp"
          ? "image/webp"
          : "image/jpeg";

  return new Response(await file.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600"
    }
  });
}
