import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  accessToken,
  corsHeaders,
  decryptSecret,
  encryptSecret,
  env,
  errorResponse,
  getConnection,
  handleOptions,
  json,
  managementScope,
  readJson,
  requireStaff,
  uploadScope,
  writeActionLog,
  youtubeRequest,
} from "../_shared/youtube.ts";

const categories = new Set(["training", "match_highlights"]);
const fingerprintPattern = /^[a-f0-9]{64}$/i;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxUploadBytes = 256_000_000_000;
const responseHeaders = { "cache-control": "no-store" };

type YoutubeVideoResource = {
  id: string;
  snippet?: {
    channelId?: string;
    title?: string;
    description?: string;
    thumbnails?: Record<string, { url?: string }>;
  };
  status?: { privacyStatus?: string; embeddable?: boolean };
  processingDetails?: { processingStatus?: string };
  contentDetails?: { duration?: string };
};

function validVideoMime(value: unknown): value is string {
  return typeof value === "string" &&
    (value === "application/octet-stream" || /^video\/[a-z0-9.+-]+$/i.test(value));
}

async function loadJob(service: SupabaseClient, jobId: string, userId: string) {
  const { data, error } = await service
    .from("youtube_upload_jobs")
    .select("*,video_library_items(*)")
    .eq("id", jobId)
    .eq("uploader_id", userId)
    .maybeSingle();
  if (error) throw new Error("Could not load the upload job.");
  if (!data) throw new Error("The upload job was not found or does not belong to this account.");
  return data;
}

async function logFailure(
  service: SupabaseClient,
  userId: string,
  action: string,
  jobId?: string,
  errorCode = "operation_failed",
) {
  await writeActionLog(service, {
    actorId: userId,
    action,
    targetType: jobId ? "upload" : "video",
    targetId: jobId,
    outcome: "failure",
    errorCode,
  });
}

function durationSeconds(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

function mutableVideoStatus(status: Record<string, unknown> | null | undefined, privacyStatus?: string) {
  const result: Record<string, unknown> = {};
  for (const key of [
    "embeddable",
    "license",
    "publicStatsViewable",
    "publishAt",
    "selfDeclaredMadeForKids",
    "containsSyntheticMedia",
  ]) {
    if (status?.[key] !== undefined) result[key] = status[key];
  }
  if (privacyStatus) result.privacyStatus = privacyStatus;
  else if (typeof status?.privacyStatus === "string") result.privacyStatus = status.privacyStatus;
  return result;
}

async function verifyOnOfficialChannel(service: SupabaseClient, videoId: string): Promise<YoutubeVideoResource> {
  const connection = await getConnection(service);
  if (!connection.management_refresh_token_ciphertext) {
    throw new Error("The verified channel-management connection is unavailable.");
  }
  const token = await accessToken(connection.management_refresh_token_ciphertext, [managementScope]);
  const response = await youtubeRequest(
    token.token,
    `https://www.googleapis.com/youtube/v3/videos?part=id%2Csnippet%2Cstatus%2CprocessingDetails%2CcontentDetails&id=${encodeURIComponent(videoId)}`,
  );
  if (!response.ok) {
    throw new Error(`YouTube metadata verification failed (HTTP ${response.status}). Check the channel connection and retry.`);
  }
  const data: { items?: YoutubeVideoResource[] } = await response.json();
  const item = data.items?.[0];
  if (!item) throw new Error("YouTube did not find an accessible video with this ID.");
  if (item.id !== videoId || !item.snippet) {
    throw new Error("YouTube returned incomplete metadata for this video. Retry verification.");
  }
  if (item.snippet?.channelId !== env("YOUTUBE_CHANNEL_ID")) {
    throw new Error("This video does not belong to the configured official EFCC YouTube channel.");
  }
  return item;
}

function youtubeThumbnail(item: YoutubeVideoResource): string | null {
  const thumbnails = item.snippet?.thumbnails;
  for (const key of ["maxres", "standard", "high", "medium", "default"]) {
    const url = thumbnails?.[key]?.url;
    if (typeof url === "string" && url.startsWith("https://")) return url;
  }
  return null;
}

function processingStatus(item: YoutubeVideoResource): "succeeded" | "failed" | "processing" {
  const status = item.processingDetails?.processingStatus;
  return status === "succeeded" ? "succeeded"
    : status === "failed" || status === "terminated" ? "failed"
    : "processing";
}

Deno.serve(async request => {
  const options = handleOptions(request);
  if (options) return options;
  let headers: HeadersInit = responseHeaders;
  let auditService: SupabaseClient | null = null;
  let auditUserId: string | null = null;
  let auditAction = "unknown";
  try {
    headers = { ...corsHeaders(request), ...responseHeaders };
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, headers);
    const { userId, role, service } = await requireStaff(request);
    auditService = service;
    auditUserId = userId;
    const body = await readJson(request);
    const action = body.action;
    auditAction = typeof action === "string" ? action : "unknown";

    if (["createUpload", "resumeUpload", "recordProgress", "completeUpload"].includes(String(action))) {
      return json({ error: "Video-file uploads are disabled. Add an existing verified YouTube video link instead." }, 410, headers);
    }

    if (action === "connectionStatus") {
      const { data, error } = await service
        .from("youtube_channel_connections")
        .select("youtube_channel_id,channel_title,upload_connected_at,management_connected_at")
        .eq("youtube_channel_id", env("YOUTUBE_CHANNEL_ID"))
        .maybeSingle();
      if (error) throw new Error("Could not check the channel connection.");
      return json({
        connected: Boolean(data?.management_connected_at),
        uploadReady: Boolean(data?.upload_connected_at),
        channelTitle: data?.channel_title ?? null,
      }, 200, headers);
    }

    if (action === "verifyLink") {
      const videoId = body.videoId;
      if (typeof videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        return json({ error: "Enter a valid YouTube video URL." }, 400, headers);
      }
      const item = await verifyOnOfficialChannel(service, videoId);
      const thumbnailUrl = youtubeThumbnail(item);
      return json({
        videoId: item.id,
        title: typeof item.snippet?.title === "string" ? item.snippet.title : "",
        description: typeof item.snippet?.description === "string" ? item.snippet.description : "",
        thumbnailUrl,
        thumbnailAvailable: Boolean(thumbnailUrl),
        visibility: item.status?.privacyStatus ?? "private",
        processingStatus: processingStatus(item),
      }, 200, headers);
    }

    if (action === "saveLink") {
      const videoId = body.videoId;
      const videoItemId = body.videoItemId;
      const category = body.category;
      const matchVideoType = body.matchVideoType;
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const matchId = body.matchId === undefined || body.matchId === "" || body.matchId === null ? null : body.matchId;
      const displayOrder = body.displayOrder;
      const publicationStatus = body.publicationStatus;
      const thumbnailMediaId = body.thumbnailMediaId === undefined || body.thumbnailMediaId === "" || body.thumbnailMediaId === null
        ? null
        : body.thumbnailMediaId;

      if (typeof videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(videoId) ||
        (videoItemId !== undefined && videoItemId !== null &&
          (typeof videoItemId !== "string" || !uuidPattern.test(videoItemId))) ||
        !categories.has(String(category)) ||
        title.length < 1 || title.length > 100 || description.length > 5000 ||
        (category === "training" && matchVideoType !== null) ||
        (category === "match_highlights" && !["highlights", "full_match", "other"].includes(String(matchVideoType))) ||
        (matchId !== null && (typeof matchId !== "string" || !uuidPattern.test(matchId))) ||
        typeof displayOrder !== "number" || !Number.isSafeInteger(displayOrder) ||
        displayOrder < 0 || displayOrder > 100000 ||
        !["draft", "published", "archived"].includes(String(publicationStatus)) ||
        (thumbnailMediaId !== null &&
          (typeof thumbnailMediaId !== "string" || !uuidPattern.test(thumbnailMediaId)))) {
        return json({ error: "Video details are invalid. Review the fields and try again." }, 400, headers);
      }

      const existingResult = typeof videoItemId === "string"
        ? await service.from("video_library_items")
          .select("id,youtube_video_id,thumbnail_media_id,match_id,cms_status,published_at,processing_status")
          .eq("id", videoItemId)
          .maybeSingle()
        : { data: null, error: null };
      if (existingResult.error) throw new Error("Could not load the video record before saving.");
      if (typeof videoItemId === "string" && !existingResult.data) {
        return json({ error: "The video record no longer exists. Refresh and retry." }, 404, headers);
      }
      const existing = existingResult.data;
      if (role === "media_manager" && matchId !== (existing?.match_id ?? null)) {
        return json({ error: "Your staff role cannot change Match Centre associations." }, 403, headers);
      }
      const item = await verifyOnOfficialChannel(service, videoId);
      const verifiedThumbnailUrl = youtubeThumbnail(item);
      let effectiveThumbnailMediaId: string | null = null;
      let thumbnailSource: "youtube" | "custom" | "none" = verifiedThumbnailUrl ? "youtube" : "none";

      if (thumbnailMediaId !== null) {
        if (verifiedThumbnailUrl) {
          return json({ error: "YouTube provides a usable thumbnail; a custom thumbnail cannot replace it." }, 400, headers);
        }
        const { data: media, error: mediaError } = await service.from("media_items")
          .select("id,uploaded_by,usage_scope,media_type,published")
          .eq("id", thumbnailMediaId)
          .maybeSingle();
        if (mediaError || !media ||
          media.usage_scope !== "video_thumbnail" ||
          media.media_type !== "image" ||
          media.published !== false ||
          (media.uploaded_by !== userId &&
            !(existing?.youtube_video_id === videoId && existing.thumbnail_media_id === thumbnailMediaId))) {
          return json({ error: "The custom thumbnail is invalid or is not available to this video." }, 400, headers);
        }
        effectiveThumbnailMediaId = thumbnailMediaId;
        thumbnailSource = "custom";
      } else if (!verifiedThumbnailUrl && existing?.youtube_video_id === videoId && existing.thumbnail_media_id) {
        effectiveThumbnailMediaId = existing.thumbnail_media_id;
        thumbnailSource = "custom";
      }

      if (matchId) {
        const { data: match, error: matchError } = await service.from("matches")
          .select("id")
          .eq("id", matchId)
          .maybeSingle();
        if (matchError) throw new Error("Could not verify the selected match.");
        if (!match) return json({ error: "The selected match no longer exists." }, 400, headers);
      }

      const visibility = ["private", "unlisted", "public"].includes(String(item.status?.privacyStatus))
        ? item.status?.privacyStatus ?? "private"
        : "private";
      const processing = item.processingDetails?.processingStatus
        ? processingStatus(item)
        : existing?.youtube_video_id === videoId && existing.processing_status === "succeeded"
          ? existing.processing_status
          : "processing";
      if (publicationStatus === "published" &&
        (visibility !== "public" || processing !== "succeeded" || item.status?.embeddable === false)) {
        return json({ error: "Only a processed, public, embeddable video on the official channel can be published on the EFCC website." }, 409, headers);
      }

      const timestamp = new Date().toISOString();
      const savedStatus = publicationStatus as "draft" | "published" | "archived";
      const record = {
        youtube_video_id: item.id,
        youtube_channel_id: item.snippet?.channelId ?? env("YOUTUBE_CHANNEL_ID"),
        category,
        match_video_type: category === "match_highlights" ? matchVideoType : null,
        title,
        description,
        thumbnail_url: thumbnailSource === "youtube" ? verifiedThumbnailUrl : null,
        thumbnail_source: thumbnailSource,
        thumbnail_media_id: effectiveThumbnailMediaId,
        match_id: matchId,
        display_order: displayOrder,
        youtube_verified_at: timestamp,
        visibility,
        processing_status: processing,
        cms_status: savedStatus,
        published_at: savedStatus === "published"
          ? existing?.cms_status === "published" && existing.youtube_video_id === videoId
            ? existing.published_at ?? timestamp
            : timestamp
          : null,
        updated_by: userId,
        updated_at: timestamp,
      };
      const savedResult = typeof videoItemId === "string"
        ? await service.from("video_library_items").update(record).eq("id", videoItemId).select("id").maybeSingle()
        : await service.from("video_library_items").insert({ ...record, uploaded_by: userId }).select("id").maybeSingle();
      if (savedResult.error || !savedResult.data) {
        if (savedResult.error?.code === "23505") {
          return json({ error: "This YouTube video is already in the EFCC video library." }, 409, headers);
        }
        throw new Error("Could not save the verified video to the EFCC library.");
      }
      await writeActionLog(service, {
        actorId: userId,
        action: typeof videoItemId === "string" ? "video_link_updated" : "video_link_added",
        targetType: "video",
        targetId: videoId,
        outcome: "success",
      });
      return json({
        saved: true,
        videoItemId: savedResult.data.id,
        thumbnailSource,
        thumbnailUrl: record.thumbnail_url,
        thumbnailMediaId: effectiveThumbnailMediaId,
        processingStatus: processing,
      }, 200, headers);
    }

    if (action === "deleteVideo") {
      const videoItemId = body.videoItemId;
      if (typeof videoItemId !== "string" || !uuidPattern.test(videoItemId)) {
        return json({ error: "A valid video record is required." }, 400, headers);
      }
      const { data: deleted, error: deleteError } = await service.from("video_library_items")
        .delete()
        .eq("id", videoItemId)
        .select("id,youtube_video_id")
        .maybeSingle();
      if (deleteError) throw new Error("Could not delete the video management record.");
      if (!deleted) return json({ error: "The video record was not found." }, 404, headers);
      await writeActionLog(service, {
        actorId: userId,
        action: "video_record_deleted",
        targetType: "video",
        targetId: deleted.youtube_video_id ?? deleted.id,
        outcome: "success",
      });
      return json({ deleted: true }, 200, headers);
    }

    if (action === "createUpload") {
      const category = body.category;
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
      const size = body.fileSize;
      const mimeType = body.mimeType;
      const fingerprint = body.fingerprint;
      if (!categories.has(String(category)) ||
        title.length < 1 || title.length > 100 ||
        description.length > 5000 ||
        fileName.length < 1 || fileName.length > 255 ||
        typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 || size > maxUploadBytes ||
        !validVideoMime(mimeType) ||
        typeof fingerprint !== "string" || !fingerprintPattern.test(fingerprint)) {
        return json({ error: "Upload metadata or file details are invalid." }, 400, headers);
      }

      const connection = await getConnection(service);
      if (!connection.upload_refresh_token_ciphertext || !connection.management_refresh_token_ciphertext) {
        return json({ error: "Connect both the channel-management and upload permissions first." }, 409, headers);
      }
      if (!connection.upload_granted_scopes?.includes(uploadScope) ||
        connection.upload_granted_scopes.some((scope: string) =>
          scope === managementScope || scope === "https://www.googleapis.com/auth/youtube"
        )) {
        return json({ error: "The channel has no verified upload-only authorization. Reconnect upload permissions." }, 409, headers);
      }

      const { data: existingJob, error: existingError } = await service
        .from("youtube_upload_jobs")
        .select("id,video_item_id,session_uri_ciphertext,status,bytes_uploaded,file_size_bytes,category,file_name,mime_type")
        .eq("uploader_id", userId)
        .eq("client_fingerprint", fingerprint)
        .in("status", ["initiating", "uploading"])
        .maybeSingle();
      if (existingError) throw new Error("Could not check for a duplicate upload.");
      if (existingJob) {
        if (existingJob.category !== category || existingJob.file_name !== fileName ||
          existingJob.mime_type !== mimeType || Number(existingJob.file_size_bytes) !== size) {
          return json({ error: "This file identity is already active with different upload details." }, 409, headers);
        }
        if (!existingJob.session_uri_ciphertext) {
          const { data: currentJob, error: currentJobError } = await service
            .from("youtube_upload_jobs")
            .select("id,status,created_at")
            .eq("id", existingJob.id)
            .maybeSingle();
          if (currentJobError) throw new Error("Could not reconcile the upload initialization.");
          if (currentJob?.status === "initiating" &&
            Date.now() - Date.parse(currentJob.created_at) < 2 * 60 * 1000) {
            return json({ error: "A matching upload is still initializing; retry shortly." }, 409, headers);
          }
          const { error: staleJobError } = await service.from("youtube_upload_jobs")
            .update({ status: "failed" })
            .eq("id", existingJob.id);
          if (staleJobError) throw new Error("Could not release a stale upload initialization.");
        } else {
          const [sessionUri, token] = await Promise.all([
            decryptSecret(existingJob.session_uri_ciphertext),
            accessToken(connection.upload_refresh_token_ciphertext, [uploadScope]),
          ]);
          await writeActionLog(service, {
            actorId: userId, action: "upload_resumed", targetType: "upload",
            targetId: existingJob.id, outcome: "success",
          });
          return json({
            jobId: existingJob.id,
            sessionUri,
            accessToken: token.token,
            expiresAt: token.expiresAt,
            uploadedBytes: Number(existingJob.bytes_uploaded),
            fileSize: Number(existingJob.file_size_bytes),
            duplicate: true,
          }, 200, headers);
        }
      }
      const { data: completedJob, error: completedError } = await service
        .from("youtube_upload_jobs")
        .select("id,video_item_id")
        .eq("uploader_id", userId)
        .eq("category", category)
        .eq("client_fingerprint", fingerprint)
        .eq("status", "completed")
        .maybeSingle();
      if (completedError) throw new Error("Could not check for an existing completed upload.");
      if (completedJob) {
        return json({
          error: "This video has already been uploaded in this category. Manage its existing YouTube record instead.",
          videoItemId: completedJob.video_item_id,
        }, 409, headers);
      }

      const { data: video, error: videoError } = await service
        .from("video_library_items")
        .insert({
          category,
          title,
          description,
          visibility: "private",
          cms_status: "draft",
          processing_status: "pending",
          uploaded_by: userId,
          updated_by: userId,
        })
        .select("id")
        .single();
      if (videoError || !video) throw new Error("Could not create the video record.");

      const { data: job, error: jobError } = await service
        .from("youtube_upload_jobs")
        .insert({
          video_item_id: video.id,
          uploader_id: userId,
          category,
          file_name: fileName,
          file_size_bytes: size,
          mime_type: mimeType,
          client_fingerprint: fingerprint,
          status: "initiating",
        })
        .select("id")
        .single();
      if (jobError || !job) {
        await service.from("video_library_items").delete().eq("id", video.id);
        if (jobError?.code === "23505") {
          return json({ error: "A matching upload is already in progress. Resume it from Uploads." }, 409, headers);
        }
        throw new Error("Could not create the upload recovery record.");
      }

      try {
        const token = await accessToken(connection.upload_refresh_token_ciphertext, [uploadScope]);
        const sessionResponse = await youtubeRequest(
          token.token,
          "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet%2Cstatus",
          {
            method: "POST",
            headers: {
              "content-type": "application/json; charset=UTF-8",
              "x-upload-content-length": String(size),
              "x-upload-content-type": mimeType,
            },
            body: JSON.stringify({
              snippet: { title, description, categoryId: "17" },
              status: { privacyStatus: "private", embeddable: true },
            }),
          },
        );
        const sessionUri = sessionResponse.headers.get("location");
        if (!sessionResponse.ok || !sessionUri ||
          !sessionUri.startsWith("https://www.googleapis.com/upload/youtube/v3/videos")) {
          const errorBody = await sessionResponse.text();
          console.error("YouTube resumable-session initiation failed.", sessionResponse.status, errorBody.slice(0, 500));
          throw new Error("YouTube could not start the resumable upload.");
        }

        const { error: saveError } = await service
          .from("youtube_upload_jobs")
          .update({
            session_uri_ciphertext: await encryptSecret(sessionUri),
            status: "uploading",
            session_expires_at: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
          })
          .eq("id", job.id);
        if (saveError) throw new Error("Could not persist secure upload recovery state.");

        await writeActionLog(service, {
          actorId: userId, action: "upload_started", targetType: "upload",
          targetId: job.id, outcome: "success",
        });
        return json({
          jobId: job.id,
          sessionUri,
          accessToken: token.token,
          expiresAt: token.expiresAt,
          uploadedBytes: 0,
          fileSize: size,
          duplicate: false,
        }, 200, headers);
      } catch (error) {
        await service.from("youtube_upload_jobs").update({ status: "failed" }).eq("id", job.id);
        await logFailure(service, userId, "upload_started", job.id, "session_init_failed");
        throw error;
      }
    }

    if (action === "resumeUpload" || action === "recordProgress" || action === "completeUpload") {
      const jobId = body.jobId;
      if (typeof jobId !== "string" || !uuidPattern.test(jobId)) {
        return json({ error: "A valid upload job is required." }, 400, headers);
      }
      const job = await loadJob(service, jobId, userId);
      if (job.status === "completed") {
        return json({ completed: true, videoId: job.video_library_items.youtube_video_id }, 200, headers);
      }
      if (job.status !== "uploading" || !job.session_uri_ciphertext) {
        return json({ error: "This upload is not resumable." }, 409, headers);
      }

      if (action === "recordProgress") {
        const bytes = body.bytesUploaded;
        if (typeof bytes !== "number" || !Number.isSafeInteger(bytes) ||
          bytes < 0 || bytes > job.file_size_bytes) {
          return json({ error: "Upload progress is invalid." }, 400, headers);
        }
        const { error } = await service.from("youtube_upload_jobs")
          .update({ bytes_uploaded: bytes })
          .eq("id", job.id)
          .eq("uploader_id", userId)
          .eq("status", "uploading");
        if (error) throw new Error("Could not save upload progress.");
        return json({ saved: true }, 200, headers);
      }

      const connection = await getConnection(service);
      if (action === "resumeUpload" && !connection.upload_refresh_token_ciphertext) {
        throw new Error("Upload permission is not connected.");
      }
      if (action === "resumeUpload" &&
        (!connection.upload_granted_scopes?.includes(uploadScope) ||
          connection.upload_granted_scopes.some((scope: string) =>
            scope === managementScope || scope === "https://www.googleapis.com/auth/youtube"
          ))) {
        throw new Error("The stored browser upload grant is not limited to the approved upload scope.");
      }
      const sessionUri = await decryptSecret(job.session_uri_ciphertext);

      if (action === "resumeUpload") {
        const token = await accessToken(connection.upload_refresh_token_ciphertext, [uploadScope]);
        const statusResponse = await youtubeRequest(token.token, sessionUri, {
          method: "PUT",
          headers: { "content-range": `bytes */${job.file_size_bytes}` },
          body: "",
        });
        if (statusResponse.status === 404) {
          await service.from("youtube_upload_jobs").update({ status: "expired" }).eq("id", job.id);
          return json({ error: "The YouTube upload session expired; start a new upload." }, 410, headers);
        }
        if (statusResponse.status === 308) {
          const range = statusResponse.headers.get("range");
          const match = range?.match(/^bytes=0-(\d+)$/);
          const uploadedBytes = match ? Number(match[1]) + 1 : 0;
          await service.from("youtube_upload_jobs").update({ bytes_uploaded: uploadedBytes }).eq("id", job.id);
          return json({
            completed: false,
            jobId: job.id,
            sessionUri,
            accessToken: token.token,
            expiresAt: token.expiresAt,
            uploadedBytes,
            fileSize: Number(job.file_size_bytes),
          }, 200, headers);
        }
        if (statusResponse.status === 201) {
          const uploadResponse = await statusResponse.json();
          const uploadedVideo = await verifyOnOfficialChannel(service, uploadResponse.id);
          const { error: videoError } = await service.from("video_library_items")
            .update({
              youtube_video_id: uploadedVideo.id,
              youtube_channel_id: uploadedVideo.snippet.channelId,
              title: uploadedVideo.snippet?.title ?? "",
              description: uploadedVideo.snippet?.description ?? "",
              thumbnail_url: youtubeThumbnail(uploadedVideo),
              thumbnail_source: youtubeThumbnail(uploadedVideo) ? "youtube" : "none",
              youtube_verified_at: new Date().toISOString(),
              visibility: uploadedVideo.status?.privacyStatus ?? "private",
              processing_status: processingStatus(uploadedVideo),
              duration_seconds: durationSeconds(uploadedVideo.contentDetails?.duration),
              updated_by: userId,
            })
            .eq("id", job.video_item_id);
          if (videoError) throw new Error("Could not save the verified YouTube video.");
          const { error: jobError } = await service.from("youtube_upload_jobs")
            .update({ status: "completed", bytes_uploaded: job.file_size_bytes, completed_at: new Date().toISOString() })
            .eq("id", job.id);
          if (jobError) throw new Error("Could not mark the upload as completed.");
          await writeActionLog(service, {
            actorId: userId, action: "upload_completed", targetType: "video",
            targetId: uploadedVideo.id, outcome: "success",
          });
          return json({ completed: true, videoId: uploadedVideo.id }, 200, headers);
        }
        const detail = await statusResponse.text();
        console.error("Could not probe the YouTube upload session.", statusResponse.status, detail.slice(0, 500));
        throw new Error("YouTube upload recovery check failed.");
      }

      const suppliedVideoId = body.videoId;
      if (action === "completeUpload") {
        if (typeof suppliedVideoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(suppliedVideoId)) {
          return json({ error: "The YouTube video ID is invalid." }, 400, headers);
        }
        let uploadedVideo;
        try {
          uploadedVideo = await verifyOnOfficialChannel(service, suppliedVideoId);
        } catch {
          await logFailure(service, userId, "upload_completion_verified", job.id, "channel_verification_failed");
          return json({ error: "YouTube could not verify this video on the official EFCC channel." }, 422, headers);
        }
        const { error: videoError } = await service.from("video_library_items")
          .update({
            youtube_video_id: uploadedVideo.id,
            youtube_channel_id: uploadedVideo.snippet.channelId,
            title: uploadedVideo.snippet?.title ?? "",
            description: uploadedVideo.snippet?.description ?? "",
            thumbnail_url: youtubeThumbnail(uploadedVideo),
            thumbnail_source: youtubeThumbnail(uploadedVideo) ? "youtube" : "none",
            youtube_verified_at: new Date().toISOString(),
            visibility: uploadedVideo.status?.privacyStatus ?? "private",
            processing_status: processingStatus(uploadedVideo),
            duration_seconds: durationSeconds(uploadedVideo.contentDetails?.duration),
            updated_by: userId,
          })
          .eq("id", job.video_item_id);
        if (videoError) throw new Error("Could not save the verified YouTube video.");
        const { error: jobError } = await service.from("youtube_upload_jobs")
          .update({ status: "completed", bytes_uploaded: job.file_size_bytes, completed_at: new Date().toISOString() })
          .eq("id", job.id);
        if (jobError) throw new Error("Could not mark the upload as completed.");
        await writeActionLog(service, {
          actorId: userId, action: "upload_completed", targetType: "video",
          targetId: uploadedVideo.id, outcome: "success",
        });
        return json({ completed: true, videoId: uploadedVideo.id }, 200, headers);
      }
    }

    if (action === "saveVideo") {
      const videoId = body.videoItemId;
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const description = typeof body.description === "string" ? body.description.trim() : "";
      if (typeof videoId !== "string" || !uuidPattern.test(videoId) ||
        title.length < 1 || title.length > 100 || description.length > 5000) {
        return json({ error: "Video metadata is invalid." }, 400, headers);
      }
      const { data: video, error: readError } = await service.from("video_library_items")
        .select("id,youtube_video_id,visibility,processing_status")
        .eq("id", videoId)
        .maybeSingle();
      if (readError || !video?.youtube_video_id) throw new Error("Uploaded video record not found.");
      const connection = await getConnection(service);
      if (!connection.management_refresh_token_ciphertext) throw new Error("The verified channel-management connection is unavailable.");
      const token = await accessToken(connection.management_refresh_token_ciphertext, [managementScope]);
      const currentResponse = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/videos?part=snippet%2Cstatus&id=${encodeURIComponent(video.youtube_video_id)}`,
      );
      const currentData = await currentResponse.json();
      const current = currentData.items?.[0];
      if (!current || current.snippet?.channelId !== env("YOUTUBE_CHANNEL_ID")) {
        throw new Error("The video does not belong to the official EFCC channel.");
      }
      const updateResponse = await youtubeRequest(
        token.token,
        "https://www.googleapis.com/youtube/v3/videos?part=snippet%2Cstatus",
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            id: video.youtube_video_id,
            snippet: {
              title,
              description,
              categoryId: current.snippet.categoryId ?? "17",
              ...(Array.isArray(current.snippet.tags) ? { tags: current.snippet.tags } : {}),
              ...(typeof current.snippet.defaultLanguage === "string"
                ? { defaultLanguage: current.snippet.defaultLanguage } : {}),
              ...(typeof current.snippet.defaultAudioLanguage === "string"
                ? { defaultAudioLanguage: current.snippet.defaultAudioLanguage } : {}),
            },
            status: mutableVideoStatus(current.status),
          }),
        },
      );
      if (!updateResponse.ok) throw new Error("YouTube rejected the metadata update.");
      const { error } = await service.from("video_library_items")
        .update({ title, description, updated_by: userId })
        .eq("id", videoId);
      if (error) throw new Error("Could not save video metadata.");
      await writeActionLog(service, {
        actorId: userId, action: "video_metadata_updated", targetType: "video",
        targetId: video.youtube_video_id, outcome: "success",
      });
      return json({ saved: true }, 200, headers);
    }

    if (action === "setVisibility" || action === "publish" || action === "unpublish") {
      const videoItemId = body.videoItemId;
      if (typeof videoItemId !== "string" || !uuidPattern.test(videoItemId)) {
        return json({ error: "A valid video record is required." }, 400, headers);
      }
      const { data: video, error: readError } = await service.from("video_library_items")
        .select("id,youtube_video_id,visibility,processing_status,cms_status,youtube_verified_at")
        .eq("id", videoItemId)
        .maybeSingle();
      if (readError || !video?.youtube_video_id) throw new Error("Uploaded video record not found.");
      const connection = await getConnection(service);
      if (!connection.management_refresh_token_ciphertext) throw new Error("The verified channel-management connection is unavailable.");
      const token = await accessToken(connection.management_refresh_token_ciphertext, [managementScope]);

      let visibility = video.visibility;
      if (action === "setVisibility") {
        if (!["private", "unlisted", "public"].includes(String(body.visibility))) {
          return json({ error: "Choose a valid YouTube visibility." }, 400, headers);
        }
        visibility = body.visibility === "private" || body.visibility === "unlisted" || body.visibility === "public"
          ? body.visibility
          : video.visibility;
      }
      const youtubeResponse = await youtubeRequest(
        token.token,
        `https://www.googleapis.com/youtube/v3/videos?part=snippet%2Cstatus%2CprocessingDetails&id=${encodeURIComponent(video.youtube_video_id)}`,
      );
      const youtubeData = await youtubeResponse.json();
      const current = youtubeData.items?.[0];
      if (!current || current.snippet?.channelId !== env("YOUTUBE_CHANNEL_ID")) {
        throw new Error("The video does not belong to the official EFCC channel.");
      }
      if (action === "publish" &&
        (!video.youtube_verified_at || visibility !== "public" || video.processing_status !== "succeeded" ||
          current.processingDetails?.processingStatus !== "succeeded" || current.status?.embeddable === false)) {
        return json({ error: "Only verified, processed, embeddable public YouTube videos can be published on the EFCC website. Verify the link or refresh processing status first." }, 409, headers);
      }
      if (action === "setVisibility" || action === "publish") {
        const updateResponse = await youtubeRequest(
          token.token,
          "https://www.googleapis.com/youtube/v3/videos?part=snippet%2Cstatus",
          {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              id: video.youtube_video_id,
              snippet: {
                title: current.snippet.title,
                description: current.snippet.description ?? "",
                categoryId: current.snippet.categoryId ?? "17",
                ...(Array.isArray(current.snippet.tags) ? { tags: current.snippet.tags } : {}),
                ...(typeof current.snippet.defaultLanguage === "string"
                  ? { defaultLanguage: current.snippet.defaultLanguage } : {}),
              },
              status: mutableVideoStatus(current.status, visibility),
            }),
          },
        );
        if (!updateResponse.ok) throw new Error("YouTube rejected the privacy update.");
      }

      const publishing = action === "publish";
      const visibilityUnpublishes = action === "setVisibility" && visibility !== "public" && video.cms_status === "published";
      const { error } = await service.from("video_library_items")
        .update({
          visibility,
          cms_status: publishing ? "published" : action === "unpublish" || visibilityUnpublishes ? "draft" : video.cms_status,
          published_at: publishing ? new Date().toISOString() : action === "unpublish" || visibilityUnpublishes ? null : undefined,
          updated_by: userId,
        })
        .eq("id", videoItemId);
      if (error) throw new Error("Could not save video publishing status.");
      await writeActionLog(service, {
        actorId: userId, action: publishing ? "video_published" : action === "unpublish" ? "video_unpublished" : "video_visibility_changed",
        targetType: "video", targetId: video.youtube_video_id, outcome: "success",
      });
      return json({ saved: true, visibility, cmsStatus: publishing ? "published" : action === "unpublish" ? "draft" : video.cms_status }, 200, headers);
    }

    if (action === "syncStatus") {
      const videoItemId = body.videoItemId;
      if (typeof videoItemId !== "string" || !uuidPattern.test(videoItemId)) {
        return json({ error: "A valid video record is required." }, 400, headers);
      }
      const { data: video, error } = await service.from("video_library_items")
        .select("id,youtube_video_id,thumbnail_source,thumbnail_media_id,processing_status")
        .eq("id", videoItemId)
        .maybeSingle();
      if (error || !video?.youtube_video_id) throw new Error("Uploaded video record not found.");
      const item = await verifyOnOfficialChannel(service, video.youtube_video_id);
      const mappedStatus = item.processingDetails?.processingStatus
        ? processingStatus(item)
        : video.processing_status;
      const detectedThumbnail = youtubeThumbnail(item);
      const keepCustomThumbnail = !detectedThumbnail
        && video.thumbnail_source === "custom"
        && Boolean(video.thumbnail_media_id);
      const { error: updateError } = await service.from("video_library_items")
        .update({
          processing_status: mappedStatus,
          thumbnail_url: keepCustomThumbnail ? null : detectedThumbnail,
          thumbnail_source: keepCustomThumbnail ? "custom" : detectedThumbnail ? "youtube" : "none",
          thumbnail_media_id: keepCustomThumbnail ? video.thumbnail_media_id : null,
          youtube_verified_at: new Date().toISOString(),
          visibility: item.status?.privacyStatus ?? "private",
          duration_seconds: durationSeconds(item.contentDetails?.duration),
          cms_status: mappedStatus === "succeeded" && (item.status?.privacyStatus ?? "private") === "public"
            ? undefined
            : "draft",
          published_at: mappedStatus === "succeeded" && (item.status?.privacyStatus ?? "private") === "public"
            ? undefined
            : null,
        })
        .eq("id", video.id);
      if (updateError) throw new Error("Could not save YouTube processing status.");
      return json({ processingStatus: mappedStatus, visibility: item.status?.privacyStatus ?? "private" }, 200, headers);
    }

    return json({ error: "Unsupported YouTube media action." }, 400, headers);
  } catch (error) {
    if (auditService && auditUserId) {
      const targetType = auditAction.includes("Upload") || auditAction === "recordProgress" || auditAction === "completeUpload"
        ? "upload"
        : auditAction.includes("Visibility") || auditAction.includes("publish") ||
          ["saveVideo", "saveLink", "verifyLink", "deleteVideo", "syncStatus"].includes(auditAction)
          ? "video" : "connection";
      await writeActionLog(auditService, {
        actorId: auditUserId,
        action: `request_${auditAction}`.slice(0, 80),
        targetType,
        outcome: "failure",
        errorCode: "operation_failed",
      });
    }
    return errorResponse(error, headers);
  }
});
