import {
  accessToken,
  createServiceClient,
  env,
  managementScope,
  youtubeRequest,
  writeActionLog,
} from "../_shared/youtube.ts";

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function durationSeconds(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) : null;
}

Deno.serve(async request => {
  if (request.method !== "POST") return new Response("Method not allowed.", { status: 405 });
  const expected = `Bearer ${env("YOUTUBE_RECONCILE_SECRET")}`;
  if (!constantTimeEqual(request.headers.get("authorization") ?? "", expected)) {
    return new Response("Unauthorized.", { status: 401 });
  }

  const service = createServiceClient();
  const { data: connection, error: connectionError } = await service
    .from("youtube_channel_connections")
    .select("management_refresh_token_ciphertext")
    .eq("youtube_channel_id", env("YOUTUBE_CHANNEL_ID"))
    .maybeSingle();
  if (connectionError || !connection?.management_refresh_token_ciphertext) {
    console.error("YouTube reconciliation could not load the management connection.", connectionError?.code);
    return new Response("YouTube management connection is unavailable.", { status: 503 });
  }

  const token = await accessToken(connection.management_refresh_token_ciphertext, [managementScope]);
  const result = { videosChecked: 0, videosUpdated: 0, broadcastsChecked: 0, broadcastsUpdated: 0, failures: 0 };
  const { data: videos, error: videosError } = await service
    .from("video_library_items")
    .select("id,youtube_video_id")
    .not("youtube_video_id", "is", null)
    .in("processing_status", ["pending", "processing"])
    .order("updated_at", { ascending: true })
    .limit(50);
  if (videosError) throw new Error("Could not load videos for YouTube reconciliation.");

  for (const video of videos ?? []) {
    result.videosChecked += 1;
    try {
      const response = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/videos?part=snippet%2Cstatus%2CprocessingDetails%2CcontentDetails&id=${encodeURIComponent(video.youtube_video_id)}`,
      );
      const data = await response.json();
      const item = data.items?.[0];
      if (!response.ok || !item || item.snippet?.channelId !== env("YOUTUBE_CHANNEL_ID")) {
        throw new Error("video_verification_failed");
      }
      const processing = item.processingDetails?.processingStatus;
      const status = processing === "succeeded" ? "succeeded"
        : processing === "failed" || processing === "terminated" ? "failed"
        : "processing";
      const { error } = await service.from("video_library_items")
        .update({
          processing_status: status,
          thumbnail_url: item.snippet.thumbnails?.high?.url ?? item.snippet.thumbnails?.default?.url ?? null,
          visibility: item.status?.privacyStatus ?? "private",
          duration_seconds: durationSeconds(item.contentDetails?.duration),
          cms_status: status === "succeeded" ? undefined : "draft",
          published_at: status === "succeeded" ? undefined : null,
        })
        .eq("id", video.id);
      if (error) throw new Error("video_metadata_update_failed");
      result.videosUpdated += 1;
    } catch (error) {
      result.failures += 1;
      await writeActionLog(service, {
        actorId: null, action: "video_reconciliation", targetType: "video",
        targetId: video.youtube_video_id, outcome: "failure", errorCode: "reconciliation_failed",
      });
      console.error("YouTube video reconciliation failed.", error instanceof Error ? error.message : "unknown");
    }
  }

  const { data: events, error: eventsError } = await service
    .from("livestream_events")
    .select("id,youtube_broadcast_id")
    .not("youtube_broadcast_id", "is", null)
    .in("lifecycle_status", ["scheduled", "ready", "testing", "live"])
    .order("last_synced_at", { ascending: true, nullsFirst: true })
    .limit(50);
  if (eventsError) throw new Error("Could not load livestreams for YouTube reconciliation.");

  for (const event of events ?? []) {
    result.broadcastsChecked += 1;
    try {
      const response = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/liveBroadcasts?part=status%2Csnippet&id=${encodeURIComponent(event.youtube_broadcast_id)}`,
      );
      const data = await response.json();
      const broadcast = data.items?.[0];
      if (!response.ok || !broadcast) throw new Error("broadcast_lookup_failed");
      const statusMap: Record<string, string> = {
        ready: "ready", testing: "testing", live: "live", complete: "ended",
        revoked: "failed", failed: "failed",
      };
      const lifecycleStatus = statusMap[broadcast.status?.lifeCycleStatus] ?? "scheduled";
      const { error } = await service.from("livestream_events")
        .update({
          lifecycle_status: lifecycleStatus,
          actual_start_at: broadcast.snippet?.actualStartTime ?? null,
          actual_end_at: broadcast.snippet?.actualEndTime ?? null,
          last_synced_at: new Date().toISOString(),
        })
        .eq("id", event.id);
      if (error) throw new Error("broadcast_status_update_failed");
      result.broadcastsUpdated += 1;
    } catch (error) {
      result.failures += 1;
      await writeActionLog(service, {
        actorId: null, action: "livestream_reconciliation", targetType: "livestream",
        targetId: event.youtube_broadcast_id, outcome: "failure", errorCode: "reconciliation_failed",
      });
      console.error("YouTube livestream reconciliation failed.", error instanceof Error ? error.message : "unknown");
    }
  }

  return new Response(JSON.stringify(result), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
});
