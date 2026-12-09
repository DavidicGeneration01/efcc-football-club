import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { env, youtubeRequest } from "./youtube.ts";

export async function associateConfirmedReplay(
  service: SupabaseClient,
  userId: string,
  token: string,
  event: { id: string; youtube_broadcast_id: string; match_id: string | null; replay_video_item_id: string | null },
) {
  const response = await youtubeRequest(
    token,
    `https://www.googleapis.com/youtube/v3/videos?part=id%2Csnippet%2Cstatus%2CprocessingDetails%2CcontentDetails&id=${encodeURIComponent(event.youtube_broadcast_id)}`,
  );
  const result = await response.json();
  if (!response.ok) throw new Error("YouTube archive status could not be checked.");
  const replay = result.items?.[0];
  if (!replay) return { archiveStatus: "unavailable", videoItemId: null as string | null };
  if (replay.snippet?.channelId !== env("YOUTUBE_CHANNEL_ID")) {
    throw new Error("YouTube returned a recording that is not on the configured EFCC channel.");
  }

  const { data: existingVideo, error: existingError } = await service.from("video_library_items")
    .select("id,youtube_video_id,category,match_video_type,match_id,thumbnail_url,thumbnail_source,thumbnail_media_id,cms_status,published_at,processing_status")
    .eq("youtube_video_id", replay.id)
    .maybeSingle();
  if (existingError) throw new Error("Could not check whether the livestream archive is already managed.");
  if (existingVideo && event.match_id && existingVideo.match_id && existingVideo.match_id !== event.match_id) {
    throw new Error("This YouTube archive is already associated with a different match.");
  }
  if (event.replay_video_item_id && existingVideo && event.replay_video_item_id !== existingVideo.id) {
    throw new Error("This livestream already has a different archive associated with it.");
  }

  const processing = replay.processingDetails?.processingStatus === "succeeded"
    ? "succeeded"
    : replay.processingDetails?.processingStatus === "failed" || replay.processingDetails?.processingStatus === "terminated"
      ? "failed"
      : "processing";
  const visibility = replay.status?.privacyStatus ?? "private";
  const publishable = processing === "succeeded" && visibility === "public" && replay.status?.embeddable !== false;
  const youtubeThumbnailUrl = [
    replay.snippet.thumbnails?.maxres?.url,
    replay.snippet.thumbnails?.standard?.url,
    replay.snippet.thumbnails?.high?.url,
    replay.snippet.thumbnails?.medium?.url,
    replay.snippet.thumbnails?.default?.url,
  ].find((url: unknown): url is string => typeof url === "string" && url.startsWith("https://")) ?? null;
  const keepCustomThumbnail = !youtubeThumbnailUrl
    && existingVideo?.thumbnail_source === "custom"
    && Boolean(existingVideo.thumbnail_media_id);
  const thumbnailSource = keepCustomThumbnail ? "custom" : youtubeThumbnailUrl ? "youtube" : "none";
  const videoFields = {
    youtube_channel_id: replay.snippet.channelId,
    title: replay.snippet.title,
    description: replay.snippet.description ?? "",
    thumbnail_url: thumbnailSource === "youtube" ? youtubeThumbnailUrl : null,
    thumbnail_source: thumbnailSource,
    thumbnail_media_id: keepCustomThumbnail ? existingVideo?.thumbnail_media_id : null,
    match_id: event.match_id ?? existingVideo?.match_id ?? null,
    youtube_verified_at: new Date().toISOString(),
    visibility,
    processing_status: processing,
    cms_status: existingVideo?.cms_status === "published" && publishable ? "published" : "draft",
    published_at: existingVideo?.cms_status === "published" && publishable
      ? existingVideo.published_at ?? new Date().toISOString()
      : null,
    updated_by: userId,
  };
  let videoItemId = existingVideo?.id;
  if (existingVideo) {
    const { error } = await service.from("video_library_items")
      .update(videoFields)
      .eq("id", existingVideo.id);
    if (error) throw new Error("Could not refresh the confirmed livestream archive.");
  } else {
    const { data, error } = await service.from("video_library_items")
      .insert({
        ...videoFields,
        youtube_video_id: replay.id,
        category: "live_replay",
        match_video_type: null,
        display_order: 0,
        uploaded_by: userId,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error("Could not save the confirmed livestream archive.");
    videoItemId = data.id;
  }

  if (event.replay_video_item_id !== videoItemId) {
    const { error } = await service.from("livestream_events")
      .update({ replay_video_item_id: videoItemId, updated_by: userId })
      .eq("id", event.id);
    if (error) throw new Error("The archive was saved but could not be associated with its livestream.");
  }
  return {
    archiveStatus: processing === "succeeded" ? "linked" : processing === "failed" ? "failed" : "processing",
    videoItemId,
  };
}
