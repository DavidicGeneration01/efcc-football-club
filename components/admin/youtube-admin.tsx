"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  makeUploadFingerprint,
  uploadFileDirectlyToYoutube,
  type YoutubeUploadSession,
} from "@/lib/youtube/upload";
import { createClient } from "@/lib/supabase/client";

type VideoItem = {
  id: string;
  youtube_video_id: string | null;
  category: "training" | "match_highlights";
  title: string;
  description: string;
  thumbnail_url: string | null;
  visibility: "private" | "unlisted" | "public";
  cms_status: "draft" | "published" | "archived";
  processing_status: "pending" | "processing" | "succeeded" | "failed" | "deleted";
  uploaded_by: string;
  created_at: string;
  published_at: string | null;
};

type LiveEvent = {
  id: string;
  youtube_broadcast_id: string | null;
  title: string;
  description: string;
  scheduled_start_at: string;
  scheduled_end_at: string | null;
  visibility: "private" | "unlisted" | "public";
  cms_status: "draft" | "published" | "archived";
  lifecycle_status: "creating" | "scheduled" | "ready" | "testing" | "live" | "ended" | "failed" | "cancelled";
  replay_video_item_id: string | null;
};

type FunctionResult = Record<string, unknown> & { error?: string };
const maxVideoBytes = 256_000_000_000;
const categoryLabels = {
  training: "Training Videos",
  match_highlights: "Match Highlights",
} as const;

async function invoke<T extends FunctionResult>(functionName: string, body: Record<string, unknown>): Promise<T> {
  const supabase = createClient();
  const { data, error } = await supabase.functions.invoke<T>(functionName, { body });
  if (error) {
    let message = error.message;
    try {
      const context = error.context;
      if (context instanceof Response) {
        const detail: unknown = await context.clone().json();
        if (detail && typeof detail === "object" && "error" in detail && typeof detail.error === "string") {
          message = detail.error;
        }
      }
    } catch {
      // The SDK may not include a JSON error body.
    }
    throw new Error(message || "The YouTube request failed.");
  }
  if (!data) throw new Error("The YouTube service returned an empty response.");
  if (data.error) throw new Error(data.error);
  return data;
}

export function YoutubeAdmin({
  initialVideos,
  initialEvents,
  notice,
}: {
  initialVideos: VideoItem[];
  initialEvents: LiveEvent[];
  notice?: string;
}) {
  const router = useRouter();
  const [category, setCategory] = useState<"training" | "match_highlights">("training");
  const [query, setQuery] = useState("");
  const [connected, setConnected] = useState(false);
  const [uploadReady, setUploadReady] = useState(false);
  const [channelTitle, setChannelTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(notice === "connected"
    ? "Google connection completed. Confirm that both scopes show as connected below."
    : notice === "error" ? "Google connection failed. Review server logs, then retry." : "");
  const [progress, setProgress] = useState(0);
  const [liveTitle, setLiveTitle] = useState("");
  const [liveDescription, setLiveDescription] = useState("");
  const [liveStartAt, setLiveStartAt] = useState("");
  const [liveVisibility, setLiveVisibilityChoice] = useState<"private" | "unlisted" | "public">("private");

  useEffect(() => {
    void invoke<FunctionResult>("youtube-media", { action: "connectionStatus" })
      .then(result => {
        setConnected(result.connected === true);
        setUploadReady(result.uploadReady === true);
        setChannelTitle(typeof result.channelTitle === "string" ? result.channelTitle : null);
      })
      .catch(cause => setError(cause instanceof Error ? cause.message : "Could not check the channel connection."));
  }, []);

  const visibleVideos = useMemo(() => initialVideos.filter(video =>
    video.category === category &&
    `${video.title} ${video.description}`.toLowerCase().includes(query.toLowerCase())
  ), [initialVideos, category, query]);

  async function connect(purpose: "upload" | "management") {
    setError("");
    setBusy(true);
    try {
      const result = await invoke<FunctionResult>("youtube-oauth", { purpose });
      if (typeof result.authorizationUrl !== "string") throw new Error("Google did not return an authorization URL.");
      window.location.assign(result.authorizationUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start Google authorization.");
      setBusy(false);
    }
  }

  async function upload(file: File, form: HTMLFormElement) {
    setError("");
    setMessage("");
    setProgress(0);
    setBusy(true);
    try {
      if (file.size < 1 || file.size > maxVideoBytes) {
        throw new Error("Choose a video file within YouTube's 256 GB maximum.");
      }
      if (file.type && !file.type.startsWith("video/")) {
        throw new Error("Choose a video file. The selected file type is not a video.");
      }
      setMessage("Checking file content for safe duplicate protection…");
      const formData = new FormData(form);
      const title = String(formData.get("title") ?? "").trim();
      const description = String(formData.get("description") ?? "").trim();
      if (!title || title.length > 100 || description.length > 5000) {
        throw new Error("Enter a title of 1–100 characters and a description up to 5,000 characters.");
      }
      const fingerprint = await makeUploadFingerprint(file);
      const initial = await invoke<FunctionResult & YoutubeUploadSession>("youtube-media", {
        action: "createUpload",
        category,
        title,
        description,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || "application/octet-stream",
        fingerprint,
      });
      if (initial.fileSize !== file.size) throw new Error("The selected file does not match the saved upload.");
      let session: YoutubeUploadSession = {
        jobId: initial.jobId,
        sessionUri: initial.sessionUri,
        accessToken: initial.accessToken,
        expiresAt: initial.expiresAt,
        uploadedBytes: initial.uploadedBytes,
        fileSize: initial.fileSize,
      };
      if (!session.jobId || !session.sessionUri || !session.accessToken) {
        throw new Error("YouTube did not return a valid resumable upload session.");
      }

      const recover = async () => {
        const result = await invoke<FunctionResult & Partial<YoutubeUploadSession>>("youtube-media", {
          action: "resumeUpload",
          jobId: session.jobId,
        });
        if (result.completed === true && typeof result.videoId === "string") {
          return { session, completedVideoId: result.videoId };
        }
        if (!result.sessionUri || !result.accessToken || typeof result.uploadedBytes !== "number") {
          throw new Error("YouTube could not restore the resumable session.");
        }
        session = {
          jobId: result.jobId ?? session.jobId,
          sessionUri: result.sessionUri,
          accessToken: result.accessToken,
          expiresAt: result.expiresAt ?? Date.now() + 60_000,
          uploadedBytes: result.uploadedBytes,
          fileSize: result.fileSize ?? file.size,
        };
        setProgress(Math.round((session.uploadedBytes / file.size) * 100));
        return { session };
      };

      const videoId = await uploadFileDirectlyToYoutube({
        file,
        session,
        recover,
        saveProgress: async bytesUploaded => {
          await invoke<FunctionResult>("youtube-media", {
            action: "recordProgress",
            jobId: session.jobId,
            bytesUploaded,
          });
        },
        onProgress: bytesUploaded => setProgress(Math.round((bytesUploaded / file.size) * 100)),
      });
      await invoke<FunctionResult>("youtube-media", {
        action: "completeUpload",
        jobId: session.jobId,
        videoId,
      });
      setMessage("Video uploaded privately to the EFCC YouTube channel. YouTube processing may take some time.");
      form.reset();
      router.refresh();
    } catch (cause) {
      setMessage("");
      setError(cause instanceof Error ? cause.message : "The direct YouTube upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function updateVideo(videoItemId: string, form: HTMLFormElement) {
    const formData = new FormData(form);
    setError("");
    setBusy(true);
    try {
      await invoke<FunctionResult>("youtube-media", {
        action: "saveVideo",
        videoItemId,
        title: formData.get("title"),
        description: formData.get("description"),
      });
      setMessage("YouTube video details updated.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update video details.");
    } finally {
      setBusy(false);
    }
  }

  async function videoAction(video: VideoItem, action: "syncStatus" | "publish" | "unpublish" | "setVisibility", visibility?: string) {
    setError("");
    setBusy(true);
    try {
      await invoke<FunctionResult>("youtube-media", {
        action,
        videoItemId: video.id,
        ...(action === "setVisibility" ? { visibility } : {}),
      });
      setMessage(action === "publish" ? "Video published on the EFCC website."
        : action === "unpublish" ? "Video removed from the EFCC website. YouTube visibility was not changed."
        : action === "syncStatus" ? "YouTube processing status refreshed."
        : "YouTube privacy setting updated.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the video.");
    } finally {
      setBusy(false);
    }
  }

  async function createLive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const existingKey = sessionStorage.getItem("efcc-youtube-live-creation-key");
      const creationKey = existingKey ?? crypto.randomUUID();
      sessionStorage.setItem("efcc-youtube-live-creation-key", creationKey);
      await invoke<FunctionResult & { event?: LiveEvent }>("youtube-live", {
        action: "create",
        creationKey,
        title: liveTitle,
        description: liveDescription,
        scheduledStartAt: new Date(liveStartAt).toISOString(),
        visibility: liveVisibility,
      });
      sessionStorage.removeItem("efcc-youtube-live-creation-key");
      setLiveTitle("");
      setLiveDescription("");
      setLiveStartAt("");
      setMessage("Livestream scheduled and bound to the approved reusable OBS stream.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not schedule livestream.");
    } finally {
      setBusy(false);
    }
  }

  async function liveAction(event: LiveEvent, action: string, transition?: string) {
    setError("");
    setBusy(true);
    try {
      const body: Record<string, unknown> = { action, eventId: event.id };
      if (transition) body.transition = transition;
      await invoke<FunctionResult>("youtube-live", body);
      setMessage(action === "sync" ? "Livestream status refreshed." : "Livestream action completed.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Livestream operation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function updateLiveVisibility(event: LiveEvent, visibility: string) {
    setError("");
    setBusy(true);
    try {
      await invoke<FunctionResult>("youtube-live", { action: "setVisibility", eventId: event.id, visibility });
      setMessage("YouTube livestream privacy updated.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update livestream privacy.");
    } finally {
      setBusy(false);
    }
  }

  async function updateLive(eventId: string, form: HTMLFormElement) {
    const formData = new FormData(form);
    setError("");
    setBusy(true);
    try {
      await invoke<FunctionResult>("youtube-live", {
        action: "update",
        eventId,
        title: formData.get("title"),
        description: formData.get("description"),
      });
      setMessage("Livestream title and description updated.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update livestream details.");
    } finally {
      setBusy(false);
    }
  }

  async function linkReplay(event: LiveEvent) {
    const categoryChoice = window.prompt("Classify this replay: enter training or match_highlights.");
    if (categoryChoice !== "training" && categoryChoice !== "match_highlights") return;
    setError("");
    setBusy(true);
    try {
      await invoke<FunctionResult>("youtube-live", { action: "linkReplay", eventId: event.id, category: categoryChoice });
      setMessage("Completed replay linked. It remains unpublished until staff approve it.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not link the replay.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-12">
      <header>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">YouTube media</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">EFCC Video & Live</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-neutral-600">
          YouTube hosts every video and livestream. Video bytes upload directly from this browser to YouTube; Supabase stores only management records.
        </p>
      </header>

      {error ? <p className="border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{error}</p> : null}
      {message ? <p className="border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">{message}</p> : null}

      <section className="border border-neutral-200 bg-white p-5 sm:p-7" aria-labelledby="youtube-connection-heading">
        <h2 id="youtube-connection-heading" className="text-xl font-extrabold">Channel connection</h2>
        <p className="mt-2 text-sm text-neutral-600">
          {channelTitle ? `Connected channel: ${channelTitle}. ` : ""}
          Management and direct-upload permissions are authorized separately. No stream key is shown or sent to the browser.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <span className={`border px-3 py-2 text-xs font-bold ${connected ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
            Management: {connected ? "Connected" : "Not connected"}
          </span>
          <span className={`border px-3 py-2 text-xs font-bold ${uploadReady ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
            Upload: {uploadReady ? "Connected" : "Not connected"}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={() => void connect("management")} className="bg-[#111] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50">
            Connect / verify channel management
          </button>
          <button type="button" disabled={busy || !connected} onClick={() => void connect("upload")} className="bg-[#da291c] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50">
            Connect upload-only permission
          </button>
        </div>
      </section>

      <section aria-labelledby="youtube-upload-heading" className="border border-neutral-200 bg-white p-5 sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Direct browser upload</p>
        <h2 id="youtube-upload-heading" className="mt-2 text-2xl font-extrabold">Upload to YouTube</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-600">
          Select the same file to resume after interruption. The upload session and short-lived upload-only token exist in browser memory while uploading.
        </p>
        <form
          className="mt-5 grid gap-4"
          onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const file = (form.elements.namedItem("videoFile") as HTMLInputElement).files?.[0];
            if (!file) {
              setError("Choose a video file.");
              return;
            }
            void upload(file, form);
          }}
        >
          <label className="grid gap-2 text-sm font-semibold">
            Category
            <select value={category} onChange={event => setCategory(event.target.value as typeof category)} className="border border-neutral-300 px-3 py-3">
              <option value="training">Training Videos</option>
              <option value="match_highlights">Match Highlights</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-semibold">
            Video title
            <input name="title" required maxLength={100} className="border border-neutral-300 px-3 py-3" />
          </label>
          <label className="grid gap-2 text-sm font-semibold">
            Description
            <textarea name="description" rows={4} maxLength={5000} className="border border-neutral-300 px-3 py-3" />
          </label>
          <label className="grid gap-2 text-sm font-semibold">
            Video file (YouTube limit: 256 GB)
            <input name="videoFile" type="file" accept="video/*" required className="border border-neutral-300 px-3 py-3" />
          </label>
          <button type="submit" disabled={busy || !uploadReady} className="w-fit bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50">
            {busy ? "Uploading / processing..." : "Upload privately to YouTube"}
          </button>
        </form>
        {busy && progress > 0 ? (
          <div className="mt-5" aria-live="polite">
            <div className="mb-2 flex justify-between text-xs font-bold"><span>Direct YouTube transfer</span><span>{progress}%</span></div>
            <progress className="h-2 w-full accent-[#da291c]" max={100} value={progress}>{progress}%</progress>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="video-library-heading">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Independent video categories</p>
            <h2 id="video-library-heading" className="mt-2 text-2xl font-extrabold">Video library</h2>
          </div>
          <label className="grid gap-1 text-xs font-bold">
            Search videos
            <input value={query} onChange={event => setQuery(event.target.value)} className="border border-neutral-300 bg-white px-3 py-2 text-sm font-normal" />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {(Object.keys(categoryLabels) as Array<keyof typeof categoryLabels>).map(key => (
            <button key={key} type="button" onClick={() => setCategory(key)} aria-pressed={category === key} className={`border px-4 py-2 text-xs font-bold uppercase ${category === key ? "border-[#da291c] bg-[#da291c] text-white" : "border-neutral-300 bg-white text-neutral-700"}`}>
              {categoryLabels[key]}
            </button>
          ))}
        </div>
        {visibleVideos.length ? (
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            {visibleVideos.map(video => (
              <article key={video.id} className="border border-neutral-200 bg-white p-4 sm:p-5">
                {video.thumbnail_url ? (
                  // YouTube thumbnail URL is external and can change independently of the record.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={video.thumbnail_url} alt="" className="mb-4 aspect-video w-full bg-neutral-100 object-cover" />
                ) : <div className="mb-4 aspect-video bg-neutral-100" />}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-bold">{video.title}</h3>
                  <span className="border border-neutral-200 px-2 py-1 text-[10px] font-bold uppercase">
                    {video.cms_status} · {video.processing_status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-neutral-500">YouTube privacy: {video.visibility}</p>
                <form className="mt-4 grid gap-3" onSubmit={event => {
                  event.preventDefault();
                  void updateVideo(video.id, event.currentTarget);
                }}>
                  <label className="grid gap-1 text-xs font-bold">Title<input name="title" defaultValue={video.title} maxLength={100} required className="border border-neutral-300 px-3 py-2 text-sm font-normal" /></label>
                  <label className="grid gap-1 text-xs font-bold">Description<textarea name="description" defaultValue={video.description} maxLength={5000} rows={3} className="border border-neutral-300 px-3 py-2 text-sm font-normal" /></label>
                  <button disabled={busy || !video.youtube_video_id} className="w-fit border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Save YouTube details</button>
                </form>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-100 pt-4">
                  <label className="sr-only" htmlFor={`visibility-${video.id}`}>YouTube privacy for {video.title}</label>
                  <select id={`visibility-${video.id}`} defaultValue={video.visibility} disabled={busy || !video.youtube_video_id} onChange={event => void videoAction(video, "setVisibility", event.target.value)} className="border border-neutral-300 px-2 py-2 text-xs disabled:bg-neutral-100">
                    <option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option>
                  </select>
                  <button type="button" disabled={busy || !video.youtube_video_id} onClick={() => void videoAction(video, "syncStatus")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Refresh processing</button>
                  {video.cms_status === "published" ? (
                    <button type="button" disabled={busy} onClick={() => void videoAction(video, "unpublish")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Unpublish from site</button>
                  ) : (
                    <button type="button" disabled={busy || video.processing_status !== "succeeded" || video.visibility !== "public"} onClick={() => void videoAction(video, "publish")} className="bg-[#da291c] px-3 py-2 text-xs font-bold uppercase text-white disabled:opacity-50">Publish on site</button>
                  )}
                  {video.youtube_video_id ? <a href={`https://www.youtube.com/watch?v=${video.youtube_video_id}`} target="_blank" rel="noreferrer" className="px-3 py-2 text-xs font-bold uppercase text-[#b51f17] underline">Open YouTube</a> : null}
                </div>
              </article>
            ))}
          </div>
        ) : <p className="mt-5 border border-dashed border-neutral-300 bg-white p-6 text-sm text-neutral-600">No matching {categoryLabels[category].toLowerCase()} are available.</p>}
      </section>

      <section aria-labelledby="live-heading" className="space-y-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">EFCC Live</p>
          <h2 id="live-heading" className="mt-2 text-2xl font-extrabold">Schedule a livestream</h2>
          <p className="mt-2 text-sm text-neutral-600">OBS uses the reusable stream already configured outside this CMS. The stream key is never displayed here.</p>
        </div>
        <form onSubmit={event => void createLive(event)} className="grid gap-4 border border-neutral-200 bg-white p-5 sm:grid-cols-2 sm:p-7">
          <label className="grid gap-2 text-sm font-semibold">Broadcast title<input value={liveTitle} onChange={event => setLiveTitle(event.target.value)} required maxLength={100} className="border border-neutral-300 px-3 py-3" /></label>
          <label className="grid gap-2 text-sm font-semibold">Scheduled start<input type="datetime-local" value={liveStartAt} onChange={event => setLiveStartAt(event.target.value)} required className="border border-neutral-300 px-3 py-3" /></label>
          <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Description<textarea value={liveDescription} onChange={event => setLiveDescription(event.target.value)} maxLength={5000} rows={3} className="border border-neutral-300 px-3 py-3" /></label>
          <label className="grid gap-2 text-sm font-semibold">YouTube privacy<select value={liveVisibility} onChange={event => setLiveVisibilityChoice(event.target.value as typeof liveVisibility)} className="border border-neutral-300 px-3 py-3"><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select></label>
          <div className="flex items-end"><button type="submit" disabled={busy || !connected} className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50">Create scheduled event</button></div>
        </form>
        {initialEvents.length ? (
          <div className="grid gap-4">
            {initialEvents.map(event => (
              <article key={event.id} className="border border-neutral-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="text-lg font-bold">{event.title}</h3><p className="mt-1 text-sm text-neutral-600">{new Date(event.scheduled_start_at).toLocaleString()}</p></div>
                  <span className="border border-neutral-200 px-2 py-1 text-xs font-bold uppercase">{event.lifecycle_status} · {event.cms_status}</span>
                </div>
                <form className="mt-4 grid gap-3 border-t border-neutral-100 pt-4" onSubmit={submitEvent => {
                  submitEvent.preventDefault();
                  void updateLive(event.id, submitEvent.currentTarget);
                }}>
                  <label className="grid gap-1 text-xs font-bold">Title<input name="title" defaultValue={event.title} maxLength={100} required disabled={event.lifecycle_status === "live" || event.lifecycle_status === "ended"} className="border border-neutral-300 px-3 py-2 text-sm font-normal disabled:bg-neutral-100" /></label>
                  <label className="grid gap-1 text-xs font-bold">Description<textarea name="description" defaultValue={event.description} maxLength={5000} rows={2} disabled={event.lifecycle_status === "live" || event.lifecycle_status === "ended"} className="border border-neutral-300 px-3 py-2 text-sm font-normal disabled:bg-neutral-100" /></label>
                  <button type="submit" disabled={busy || event.lifecycle_status === "live" || event.lifecycle_status === "ended" || !event.youtube_broadcast_id} className="w-fit border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Save live details</button>
                </form>
                <div className="mt-4 flex flex-wrap gap-2">
                  {(event.lifecycle_status === "creating" || event.lifecycle_status === "failed") && (
                    <button type="button" disabled={busy} onClick={() => void liveAction(event, "reconcileCreation")} className="border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Reconcile YouTube event</button>
                  )}
                  <label className="sr-only" htmlFor={`live-visibility-${event.id}`}>YouTube privacy for {event.title}</label>
                  <select id={`live-visibility-${event.id}`} defaultValue={event.visibility} disabled={busy || !event.youtube_broadcast_id} onChange={change => void updateLiveVisibility(event, change.target.value)} className="border border-neutral-300 px-2 py-2 text-xs disabled:bg-neutral-100">
                    <option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option>
                  </select>
                  <button type="button" disabled={busy || !event.youtube_broadcast_id} onClick={() => void liveAction(event, "sync")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Refresh status</button>
                  {event.lifecycle_status === "ready" ? <button type="button" disabled={busy} onClick={() => void liveAction(event, "transition", "testing")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase">Start test</button> : null}
                  {event.lifecycle_status === "testing" ? <button type="button" disabled={busy} onClick={() => void liveAction(event, "transition", "live")} className="bg-[#da291c] px-3 py-2 text-xs font-bold uppercase text-white">Go live</button> : null}
                  {event.lifecycle_status === "live" ? <button type="button" disabled={busy} onClick={() => void liveAction(event, "transition", "complete")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase">End broadcast</button> : null}
                  {event.lifecycle_status === "ended" && !event.replay_video_item_id ? <button type="button" disabled={busy} onClick={() => void linkReplay(event)} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase">Link completed replay</button> : null}
                  {event.cms_status === "published" ? <button type="button" disabled={busy} onClick={() => void liveAction(event, "unpublish")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase">Unpublish from site</button> : <button type="button" disabled={busy || event.visibility !== "public"} onClick={() => void liveAction(event, "publish")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Publish on site</button>}
                </div>
              </article>
            ))}
          </div>
        ) : <p className="border border-dashed border-neutral-300 bg-white p-6 text-sm text-neutral-600">No livestream events are scheduled.</p>}
      </section>
    </div>
  );
}
