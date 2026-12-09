import {
  accessToken,
  corsHeaders,
  env,
  errorResponse,
  getConnection,
  handleOptions,
  json,
  managementScope,
  readJson,
  requireStaff,
  writeActionLog,
  youtubeRequest,
} from "../_shared/youtube.ts";
import { associateConfirmedReplay } from "../_shared/live-archive.ts";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const keyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getStreamReadiness(token: string, streamId: string) {
  const response = await youtubeRequest(
    token,
    `https://www.googleapis.com/youtube/v3/liveStreams?part=status&id=${encodeURIComponent(streamId)}`,
  );
  const result = await response.json();
  const stream = result.items?.[0];
  if (!response.ok || !stream) throw new Error("YouTube stream readiness could not be verified.");
  const streamStatus = stream.status?.streamStatus ?? "unknown";
  const healthStatus = stream.status?.healthStatus?.status ?? "noData";
  return {
    streamReady: streamStatus === "active" && ["good", "ok"].includes(healthStatus),
    streamStatus,
    healthStatus,
  };
}

async function getManagementToken(connection: Awaited<ReturnType<typeof getConnection>>) {
  if (!connection.management_refresh_token_ciphertext) {
    throw new Error("Connect and verify the EFCC YouTube channel first.");
  }
  return accessToken(connection.management_refresh_token_ciphertext, [managementScope]);
}

Deno.serve(async request => {
  const options = handleOptions(request);
  if (options) return options;
  let headers: HeadersInit = { "cache-control": "no-store" };
  let auditService: import("https://esm.sh/@supabase/supabase-js@2").SupabaseClient | null = null;
  let auditUserId: string | null = null;
  let auditAction = "unknown";
  try {
    headers = { ...corsHeaders(request), "cache-control": "no-store" };
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, headers);
    const { userId, role, service } = await requireStaff(request);
    auditService = service;
    auditUserId = userId;
    const body = await readJson(request);
    const action = body.action;
    auditAction = typeof action === "string" ? action : "unknown";

    if (action === "create") {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const startAt = typeof body.scheduledStartAt === "string" ? Date.parse(body.scheduledStartAt) : NaN;
      const matchId = body.matchId === undefined || body.matchId === "" || body.matchId === null ? null : body.matchId;
      const visibility = body.visibility;
      const creationKey = body.creationKey;
      if (title.length < 1 || title.length > 100 || description.length > 5000 ||
        !Number.isFinite(startAt) || startAt <= Date.now() ||
        (matchId !== null && (typeof matchId !== "string" || !uuidPattern.test(matchId))) ||
        !["private", "unlisted", "public"].includes(String(visibility)) ||
        typeof creationKey !== "string" || !keyPattern.test(creationKey)) {
        return json({ error: "Enter a valid title, future start time, description, and visibility." }, 400, headers);
      }
      if (role === "media_manager" && matchId !== null) {
        return json({ error: "Your staff role cannot associate broadcasts with Match Centre records." }, 403, headers);
      }

      const { data: existingEvent, error: existingError } = await service.from("livestream_events")
        .select("id,youtube_broadcast_id,youtube_stream_id,title,scheduled_start_at,visibility,lifecycle_status,last_error_code")
        .eq("creation_key", creationKey)
        .maybeSingle();
      if (existingError) throw new Error("Could not check for a duplicate livestream request.");
      if (existingEvent?.youtube_broadcast_id) {
        if (existingEvent.last_error_code === "stream_bind_failed" && existingEvent.youtube_stream_id) {
          const connection = await getConnection(service);
          const token = await getManagementToken(connection);
          const bindResponse = await youtubeRequest(
            token.token,
            `https://www.googleapis.com/youtube/v3/liveBroadcasts/bind?part=id%2CcontentDetails&id=${encodeURIComponent(existingEvent.youtube_broadcast_id)}&streamId=${encodeURIComponent(existingEvent.youtube_stream_id)}`,
            { method: "POST" },
          );
          if (!bindResponse.ok) throw new Error("YouTube has not bound the reusable OBS stream; retry after checking stream readiness.");
          const { error } = await service.from("livestream_events")
            .update({ lifecycle_status: "scheduled", last_error_code: null })
            .eq("id", existingEvent.id);
          if (error) throw new Error("Stream binding succeeded but the EFCC status could not be updated.");
          return json({ event: { ...existingEvent, lifecycle_status: "scheduled" }, duplicate: true }, 200, headers);
        }
        return json({ event: existingEvent, duplicate: true }, 200, headers);
      }
      if (existingEvent) {
        return json({
          error: "This livestream request is still being reconciled. Refresh its status before trying again.",
        }, 409, headers);
      }

      const connection = await getConnection(service);
      const token = await getManagementToken(connection);
      if (matchId) {
        const { data: match, error: matchError } = await service.from("matches")
          .select("id")
          .eq("id", matchId)
          .maybeSingle();
        if (matchError) throw new Error("Could not verify the selected match.");
        if (!match) return json({ error: "The selected match no longer exists." }, 400, headers);
      }
      const { data: event, error: createRecordError } = await service.from("livestream_events")
        .insert({
          creation_key: creationKey,
          title,
          description,
          scheduled_start_at: new Date(startAt).toISOString(),
          match_id: matchId,
          visibility,
          cms_status: "draft",
          lifecycle_status: "creating",
          created_by: userId,
          updated_by: userId,
        })
        .select("id")
        .single();
      if (createRecordError || !event) {
        if (createRecordError?.code === "23505") {
          return json({ error: "This livestream request is already being processed." }, 409, headers);
        }
        throw new Error("Could not create the livestream management record.");
      }
      const insertResponse = await youtubeRequest(
        token.token,
        "https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet%2Cstatus%2CcontentDetails",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            snippet: { title, description, scheduledStartTime: new Date(startAt).toISOString() },
            status: { privacyStatus: visibility },
            contentDetails: { enableAutoStart: false, enableAutoStop: false },
          }),
        },
      );
      const broadcast = await insertResponse.json();
      if (!insertResponse.ok || typeof broadcast.id !== "string") {
        console.error("YouTube broadcast creation failed.", insertResponse.status, broadcast.error?.errors?.[0]?.reason);
        await service.from("livestream_events")
          .update({ lifecycle_status: "failed", last_error_code: "broadcast_creation_failed" })
          .eq("id", event.id);
        throw new Error("YouTube could not create the livestream event.");
      }

      const streamId = env("YOUTUBE_REUSABLE_STREAM_ID");
      const { error: saveBroadcastError } = await service.from("livestream_events")
        .update({ youtube_broadcast_id: broadcast.id, youtube_stream_id: streamId })
        .eq("id", event.id);
      if (saveBroadcastError) {
        console.error("YouTube broadcast was created but its ID was not recorded.", saveBroadcastError.code);
        throw new Error("The broadcast exists but its EFCC record could not be saved; reconcile before retrying.");
      }
      const bindResponse = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/liveBroadcasts/bind?part=id%2CcontentDetails&id=${encodeURIComponent(broadcast.id)}&streamId=${encodeURIComponent(streamId)}`,
        { method: "POST" },
      );
      if (!bindResponse.ok) {
        const detail = await bindResponse.text();
        console.error("Could not bind the reusable OBS stream.", bindResponse.status, detail.slice(0, 500));
        await service.from("livestream_events")
          .update({ lifecycle_status: "failed", last_error_code: "stream_bind_failed" })
          .eq("id", event.id);
        throw new Error("The broadcast exists but the approved reusable OBS stream could not be bound. Reconcile it before retrying.");
      }

      const { data: savedEvent, error } = await service.from("livestream_events")
        .update({ lifecycle_status: "scheduled" })
        .eq("id", event.id)
        .select("id,youtube_broadcast_id,title,scheduled_start_at,visibility,lifecycle_status")
        .single();
      if (error || !savedEvent) throw new Error("YouTube broadcast was created but its EFCC status was not saved; reconcile before retrying.");
      await writeActionLog(service, {
        actorId: userId, action: "livestream_created", targetType: "livestream",
        targetId: broadcast.id, outcome: "success",
      });
      return json({ event: savedEvent }, 200, headers);
    }

    if (action === "update") {
      const eventId = body.eventId;
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const matchId = body.matchId === undefined || body.matchId === "" || body.matchId === null ? null : body.matchId;
      if (typeof eventId !== "string" || !uuidPattern.test(eventId) ||
        title.length < 1 || title.length > 100 || description.length > 5000 ||
        (matchId !== null && (typeof matchId !== "string" || !uuidPattern.test(matchId)))) {
        return json({ error: "Livestream details are invalid." }, 400, headers);
      }
      const { data: event, error: readError } = await service.from("livestream_events")
        .select("id,youtube_broadcast_id,lifecycle_status,match_id")
        .eq("id", eventId)
        .maybeSingle();
      if (readError || !event?.youtube_broadcast_id) throw new Error("Livestream event not found.");
      if (event.lifecycle_status === "live" || event.lifecycle_status === "ended") {
        return json({ error: "Titles and descriptions cannot be changed while live or after the event ends." }, 409, headers);
      }
      if (role === "media_manager" && matchId !== event.match_id) {
        return json({ error: "Your staff role cannot change Match Centre associations." }, 403, headers);
      }
      if (matchId) {
        const { data: match, error: matchError } = await service.from("matches")
          .select("id")
          .eq("id", matchId)
          .maybeSingle();
        if (matchError) throw new Error("Could not verify the selected match.");
        if (!match) return json({ error: "The selected match no longer exists." }, 400, headers);
      }
      const connection = await getConnection(service);
      const token = await getManagementToken(connection);
      const existingResponse = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet%2Cstatus&id=${encodeURIComponent(event.youtube_broadcast_id)}`,
      );
      const existingData = await existingResponse.json();
      const current = existingData.items?.[0];
      if (!existingResponse.ok || !current) throw new Error("YouTube broadcast could not be verified.");
      const updateResponse = await youtubeRequest(
        token.token,
        "https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet%2Cstatus",
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            id: event.youtube_broadcast_id,
            snippet: {
              title,
              description,
              scheduledStartTime: current.snippet.scheduledStartTime,
              ...(current.snippet.scheduledEndTime
                ? { scheduledEndTime: current.snippet.scheduledEndTime } : {}),
            },
            status: { privacyStatus: current.status?.privacyStatus ?? "private" },
          }),
        },
      );
      if (!updateResponse.ok) throw new Error("YouTube rejected the livestream metadata update.");
      const { error } = await service.from("livestream_events")
        .update({ title, description, match_id: matchId, updated_by: userId })
        .eq("id", eventId);
      if (error) throw new Error("Could not update the EFCC livestream record.");
      await writeActionLog(service, {
        actorId: userId, action: "livestream_updated", targetType: "livestream",
        targetId: event.youtube_broadcast_id, outcome: "success",
      });
      return json({ saved: true }, 200, headers);
    }

    if (action === "setVisibility" || action === "publish" || action === "unpublish") {
      const eventId = body.eventId;
      if (typeof eventId !== "string" || !uuidPattern.test(eventId)) {
        return json({ error: "A valid livestream event is required." }, 400, headers);
      }
      const { data: event, error: readError } = await service.from("livestream_events")
        .select("id,youtube_broadcast_id,visibility,lifecycle_status,cms_status")
        .eq("id", eventId)
        .maybeSingle();
      if (readError || !event) throw new Error("Livestream event not found.");
      if (action === "publish" && event.visibility !== "public") {
        return json({ error: "Only public YouTube broadcasts can be published on the EFCC website." }, 409, headers);
      }
      let visibility = event.visibility;
      if (action === "setVisibility") {
        if (body.visibility !== "private" && body.visibility !== "unlisted" && body.visibility !== "public") {
          return json({ error: "Choose a valid YouTube visibility." }, 400, headers);
        }
        visibility = body.visibility;
        if (!event.youtube_broadcast_id) throw new Error("The YouTube broadcast has not been created yet.");
        const connection = await getConnection(service);
        const token = await getManagementToken(connection);
        const currentResponse = await youtubeRequest(
          token.token,
          `https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet%2Cstatus&id=${encodeURIComponent(event.youtube_broadcast_id)}`,
        );
        const currentData = await currentResponse.json();
        const current = currentData.items?.[0];
        if (!current) throw new Error("YouTube broadcast could not be verified.");
        const updateResponse = await youtubeRequest(
          token.token,
          "https://www.googleapis.com/youtube/v3/liveBroadcasts?part=snippet%2Cstatus",
          {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              id: event.youtube_broadcast_id,
              snippet: {
                title: current.snippet.title,
                description: current.snippet.description ?? "",
                scheduledStartTime: current.snippet.scheduledStartTime,
                ...(current.snippet.scheduledEndTime
                  ? { scheduledEndTime: current.snippet.scheduledEndTime } : {}),
              },
              status: { privacyStatus: visibility },
            }),
          },
        );
        if (!updateResponse.ok) throw new Error("YouTube rejected the livestream privacy update.");
      }
      const { error } = await service.from("livestream_events")
        .update({
          visibility,
          cms_status: action === "publish" ? "published"
            : action === "unpublish" || (action === "setVisibility" && visibility !== "public" && event.cms_status === "published")
              ? "draft" : event.cms_status,
          updated_by: userId,
        })
        .eq("id", eventId);
      if (error) throw new Error("Could not update livestream website visibility.");
      await writeActionLog(service, {
        actorId: userId,
        action: action === "publish" ? "livestream_published"
          : action === "unpublish" ? "livestream_unpublished" : "livestream_visibility_changed",
        targetType: "livestream", targetId: event.youtube_broadcast_id ?? eventId, outcome: "success",
      });
      return json({ saved: true }, 200, headers);
    }

    if (action === "publishReplay" || action === "unpublishReplay") {
      const eventId = body.eventId;
      if (typeof eventId !== "string" || !uuidPattern.test(eventId)) {
        return json({ error: "A valid livestream event is required." }, 400, headers);
      }
      const { data: event, error: eventError } = await service.from("livestream_events")
        .select("id,lifecycle_status,replay_video_item_id")
        .eq("id", eventId)
        .maybeSingle();
      if (eventError || !event || event.lifecycle_status !== "ended" || !event.replay_video_item_id) {
        return json({ error: "Only a confirmed archive for an ended livestream can be published." }, 409, headers);
      }
      const { data: replay, error: replayError } = await service.from("video_library_items")
        .select("id,youtube_video_id,thumbnail_source,thumbnail_media_id,cms_status,published_at,processing_status")
        .eq("id", event.replay_video_item_id)
        .maybeSingle();
      if (replayError || !replay?.youtube_video_id) throw new Error("The confirmed archive record could not be loaded.");

      if (action === "publishReplay") {
        const connection = await getConnection(service);
        const token = await getManagementToken(connection);
        const response = await youtubeRequest(
          token.token,
          `https://www.googleapis.com/youtube/v3/videos?part=id%2Csnippet%2Cstatus%2CprocessingDetails&id=${encodeURIComponent(replay.youtube_video_id)}`,
        );
        const result = await response.json();
        const item = result.items?.[0];
        if (!response.ok || !item || item.snippet?.channelId !== env("YOUTUBE_CHANNEL_ID")) {
          return json({ error: "The archive is not currently verifiable on the official EFCC channel." }, 409, headers);
        }
        const processing = item.processingDetails?.processingStatus;
        if (processing !== "succeeded" || item.status?.privacyStatus !== "public" || item.status?.embeddable === false) {
          return json({ error: "The archive must be processed, public, and embeddable before publication." }, 409, headers);
        }
        const thumbnail = [
          item.snippet.thumbnails?.maxres?.url,
          item.snippet.thumbnails?.standard?.url,
          item.snippet.thumbnails?.high?.url,
          item.snippet.thumbnails?.medium?.url,
          item.snippet.thumbnails?.default?.url,
        ].find((url: unknown): url is string => typeof url === "string" && url.startsWith("https://")) ?? null;
        const keepCustomThumbnail = !thumbnail
          && replay.thumbnail_source === "custom"
          && Boolean(replay.thumbnail_media_id);
        const timestamp = new Date().toISOString();
        const { error } = await service.from("video_library_items")
          .update({
            title: item.snippet.title,
            description: item.snippet.description ?? "",
            thumbnail_url: keepCustomThumbnail ? null : thumbnail,
            thumbnail_source: keepCustomThumbnail ? "custom" : thumbnail ? "youtube" : "none",
            thumbnail_media_id: keepCustomThumbnail ? replay.thumbnail_media_id : null,
            youtube_verified_at: timestamp,
            visibility: "public",
            processing_status: "succeeded",
            cms_status: "published",
            published_at: replay.cms_status === "published" ? replay.published_at ?? timestamp : timestamp,
            updated_by: userId,
          })
          .eq("id", replay.id);
        if (error) throw new Error("The replay is verified, but could not be published in the EFCC library.");
      } else {
        const { error } = await service.from("video_library_items")
          .update({ cms_status: "draft", published_at: null, updated_by: userId })
          .eq("id", replay.id);
        if (error) throw new Error("Could not unpublish the replay from the EFCC website.");
      }
      await writeActionLog(service, {
        actorId: userId,
        action: action === "publishReplay" ? "livestream_replay_published" : "livestream_replay_unpublished",
        targetType: "livestream",
        targetId: replay.youtube_video_id,
        outcome: "success",
      });
      return json({ saved: true }, 200, headers);
    }

    if (action === "transition") {
      const eventId = body.eventId;
      const transition = body.transition;
      if (typeof eventId !== "string" || !uuidPattern.test(eventId) ||
        !["testing", "live", "complete"].includes(String(transition))) {
        return json({ error: "Livestream transition is invalid." }, 400, headers);
      }
      const { data: event, error: readError } = await service.from("livestream_events")
        .select("id,youtube_broadcast_id,youtube_stream_id,lifecycle_status")
        .eq("id", eventId)
        .maybeSingle();
      if (readError || !event?.youtube_broadcast_id) throw new Error("Livestream event not found.");
      const connection = await getConnection(service);
      const token = await getManagementToken(connection);
      if (transition === "live" && event.lifecycle_status !== "testing") {
        return json({ error: "The broadcast must be in testing state before it can go live." }, 409, headers);
      }
      if (transition === "live") {
        if (!event.youtube_stream_id) {
          return json({ error: "The approved reusable YouTube stream is not bound to this broadcast." }, 409, headers);
        }
        const statusResponse = await youtubeRequest(
          token.token,
          `https://www.googleapis.com/youtube/v3/liveBroadcasts?part=status&id=${encodeURIComponent(event.youtube_broadcast_id)}`,
        );
        const statusResult = await statusResponse.json();
        const currentBroadcast = statusResult.items?.[0];
        if (!statusResponse.ok || currentBroadcast?.status?.lifeCycleStatus !== "testing") {
          return json({ error: "YouTube does not confirm that this broadcast is in testing state. Refresh status before going live." }, 409, headers);
        }
        const readiness = await getStreamReadiness(token.token, event.youtube_stream_id);
        if (!readiness.streamReady) {
          return json({
            error: `The OBS stream is not ready to go live (stream: ${readiness.streamStatus}; health: ${readiness.healthStatus}).`,
            streamReady: false,
          }, 409, headers);
        }
      }
      const response = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/liveBroadcasts/transition?part=id%2Cstatus&id=${encodeURIComponent(event.youtube_broadcast_id)}&broadcastStatus=${encodeURIComponent(String(transition))}`,
        { method: "POST" },
      );
      const result = await response.json();
      if (!response.ok) {
        console.error("YouTube livestream transition failed.", response.status, result.error?.errors?.[0]?.reason);
        throw new Error("YouTube rejected the livestream transition. Refresh its status before retrying.");
      }
      const nextStatus = transition === "complete" ? "ended" : transition;
      const { error } = await service.from("livestream_events")
        .update({
          lifecycle_status: nextStatus,
          actual_start_at: transition === "live" ? new Date().toISOString() : undefined,
          actual_end_at: transition === "complete" ? new Date().toISOString() : undefined,
          updated_by: userId,
        })
        .eq("id", eventId);
      if (error) throw new Error("YouTube transition succeeded but EFCC status could not be saved; refresh status.");
      await writeActionLog(service, {
        actorId: userId, action: `livestream_transition_${transition}`,
        targetType: "livestream", targetId: event.youtube_broadcast_id, outcome: "success",
      });
      return json({ lifecycleStatus: nextStatus }, 200, headers);
    }

    if (action === "sync") {
      const eventId = body.eventId;
      if (typeof eventId !== "string" || !uuidPattern.test(eventId)) {
        return json({ error: "A valid livestream event is required." }, 400, headers);
      }
      const { data: event, error: readError } = await service.from("livestream_events")
        .select("id,youtube_broadcast_id,youtube_stream_id,lifecycle_status,match_id,replay_video_item_id")
        .eq("id", eventId)
        .maybeSingle();
      if (readError || !event?.youtube_broadcast_id) throw new Error("Livestream event not found.");
      const connection = await getConnection(service);
      const token = await getManagementToken(connection);
      const response = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/liveBroadcasts?part=status%2Csnippet%2CcontentDetails&id=${encodeURIComponent(event.youtube_broadcast_id)}`,
      );
      const result = await response.json();
      const broadcast = result.items?.[0];
      if (!response.ok || !broadcast) throw new Error("YouTube livestream status could not be loaded.");
      const statusMap: Record<string, string> = {
        ready: "ready", testing: "testing", live: "live", complete: "ended",
        revoked: "failed", failed: "failed",
      };
      const mappedStatus = statusMap[broadcast.status?.lifeCycleStatus] ?? "scheduled";
      const now = new Date().toISOString();
      const { error } = await service.from("livestream_events")
        .update({
          lifecycle_status: mappedStatus,
          actual_start_at: broadcast.snippet?.actualStartTime ?? null,
          actual_end_at: broadcast.snippet?.actualEndTime ?? null,
          last_synced_at: now,
        })
        .eq("id", event.id);
      if (error) throw new Error("Could not update the EFCC livestream status.");
      await writeActionLog(service, {
        actorId: userId, action: "livestream_status_refreshed", targetType: "livestream",
        targetId: event.youtube_broadcast_id, outcome: "success",
      });

      let streamReady = false;
      if (["ready", "testing", "live"].includes(mappedStatus) && event.youtube_stream_id) {
        const readiness = await getStreamReadiness(token.token, event.youtube_stream_id);
        streamReady = readiness.streamReady;
      }
      let archiveStatus: string | null = null;
      let replayVideoId: string | null = null;
      if (mappedStatus === "ended") {
        const archive = await associateConfirmedReplay(service, userId, token.token, {
          id: event.id,
          youtube_broadcast_id: event.youtube_broadcast_id,
          match_id: event.match_id,
          replay_video_item_id: event.replay_video_item_id,
        });
        archiveStatus = archive.archiveStatus;
        replayVideoId = archive.videoItemId;
      }
      return json({ lifecycleStatus: mappedStatus, streamReady, archiveStatus, replayVideoId }, 200, headers);
    }

    if (action === "reconcileCreation") {
      const eventId = body.eventId;
      if (typeof eventId !== "string" || !uuidPattern.test(eventId)) {
        return json({ error: "A valid livestream event is required." }, 400, headers);
      }
      const { data: event, error: eventError } = await service.from("livestream_events")
        .select("id,youtube_broadcast_id,youtube_stream_id,title,scheduled_start_at,lifecycle_status,last_error_code")
        .eq("id", eventId)
        .maybeSingle();
      if (eventError || !event) throw new Error("Livestream event not found.");
      if (event.youtube_broadcast_id) {
        if (event.last_error_code !== "stream_bind_failed" || !event.youtube_stream_id) {
          return json({ reconciled: true }, 200, headers);
        }
        const connection = await getConnection(service);
        const token = await getManagementToken(connection);
        const bindResponse = await youtubeRequest(
          token.token,
          `https://www.googleapis.com/youtube/v3/liveBroadcasts/bind?part=id%2CcontentDetails&id=${encodeURIComponent(event.youtube_broadcast_id)}&streamId=${encodeURIComponent(event.youtube_stream_id)}`,
          { method: "POST" },
        );
        if (!bindResponse.ok) throw new Error("YouTube has not bound the reusable OBS stream; retry after checking readiness.");
        const { error } = await service.from("livestream_events")
          .update({ lifecycle_status: "scheduled", last_error_code: null })
          .eq("id", event.id);
        if (error) throw new Error("Stream binding succeeded but EFCC status could not be updated.");
        return json({ reconciled: true }, 200, headers);
      }
      if (!["creating", "failed"].includes(event.lifecycle_status)) {
        return json({ error: "This livestream is not awaiting creation reconciliation." }, 409, headers);
      }
      const connection = await getConnection(service);
      const token = await getManagementToken(connection);
      const response = await youtubeRequest(
        token.token,
        "https://www.googleapis.com/youtube/v3/liveBroadcasts?part=id%2Csnippet%2Cstatus&broadcastStatus=upcoming&mine=true&maxResults=50",
      );
      const result = await response.json();
      if (!response.ok) throw new Error("YouTube broadcasts could not be checked for an existing event.");
      const matches = (result.items ?? []).filter((broadcast: {
        snippet?: { title?: string; scheduledStartTime?: string };
      }) =>
        broadcast.snippet?.title === event.title &&
        Date.parse(broadcast.snippet?.scheduledStartTime ?? "") === Date.parse(event.scheduled_start_at)
      );
      if (matches.length !== 1) {
        return json({
          error: matches.length
            ? "Several matching YouTube broadcasts exist; ask a channel administrator to resolve the duplicate."
            : "No unique matching YouTube broadcast was found. Do not retry creation until the channel is reviewed.",
        }, 409, headers);
      }

      const broadcast = matches[0];
      const streamId = env("YOUTUBE_REUSABLE_STREAM_ID");
      const { error: saveError } = await service.from("livestream_events")
        .update({
          youtube_broadcast_id: broadcast.id,
          youtube_stream_id: streamId,
          last_error_code: null,
        })
        .eq("id", event.id);
      if (saveError) throw new Error("Could not save the reconciled YouTube broadcast.");
      const bindResponse = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/liveBroadcasts/bind?part=id%2CcontentDetails&id=${encodeURIComponent(broadcast.id)}&streamId=${encodeURIComponent(streamId)}`,
        { method: "POST" },
      );
      if (!bindResponse.ok) {
        await service.from("livestream_events")
          .update({ lifecycle_status: "failed", last_error_code: "stream_bind_failed" })
          .eq("id", event.id);
        throw new Error("Broadcast found but the reusable OBS stream could not be bound. Retry reconciliation.");
      }
      const { error: updateError } = await service.from("livestream_events")
        .update({ lifecycle_status: "scheduled" })
        .eq("id", event.id);
      if (updateError) throw new Error("Broadcast was bound but EFCC status could not be updated.");
      await writeActionLog(service, {
        actorId: userId, action: "livestream_creation_reconciled", targetType: "livestream",
        targetId: broadcast.id, outcome: "success",
      });
      return json({ reconciled: true }, 200, headers);
    }

    if (action === "linkReplay") {
      const eventId = body.eventId;
      if (typeof eventId !== "string" || !uuidPattern.test(eventId)) {
        return json({ error: "Choose a valid livestream event." }, 400, headers);
      }
      const { data: event, error: readError } = await service.from("livestream_events")
        .select("id,youtube_broadcast_id,lifecycle_status,match_id,replay_video_item_id")
        .eq("id", eventId)
        .maybeSingle();
      if (readError || !event?.youtube_broadcast_id || event.lifecycle_status !== "ended") {
        return json({ error: "Only a verified ended livestream can be linked as a replay." }, 409, headers);
      }
      const connection = await getConnection(service);
      const token = await getManagementToken(connection);
      const archive = await associateConfirmedReplay(service, userId, token.token, {
        id: event.id,
        youtube_broadcast_id: event.youtube_broadcast_id,
        match_id: event.match_id,
        replay_video_item_id: event.replay_video_item_id,
      });
      if (archive.archiveStatus === "unavailable") {
        return json({ error: "YouTube has not made the completed archive available yet." }, 409, headers);
      }
      await writeActionLog(service, {
        actorId: userId, action: "livestream_replay_linked", targetType: "livestream",
        targetId: event.youtube_broadcast_id, outcome: "success",
      });
      return json(archive, 200, headers);
    }

    return json({ error: "Unsupported livestream action." }, 400, headers);
  } catch (error) {
    if (auditService && auditUserId) {
      await writeActionLog(auditService, {
        actorId: auditUserId,
        action: `request_${auditAction}`.slice(0, 80),
        targetType: "livestream",
        outcome: "failure",
        errorCode: "operation_failed",
      });
    }
    return errorResponse(error, headers);
  }
});
