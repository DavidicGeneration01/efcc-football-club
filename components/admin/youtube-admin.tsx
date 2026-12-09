"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { YoutubeVideoLinkForm, type ManagedVideo, type MatchChoice } from "@/components/admin/youtube-video-link-form";
import { createClient } from "@/lib/supabase/client";
import { getFunctionErrorMessage } from "@/lib/youtube/function-error";

type VideoItem = ManagedVideo;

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
  match_id: string | null;
  replay_video_item_id: string | null;
  replay: {
    id: string;
    youtube_video_id: string;
    title: string;
    description: string;
    thumbnail_url: string | null;
    thumbnail_source: "youtube" | "custom" | "none";
    thumbnail_media_id: string | null;
    processing_status: string;
    cms_status: string;
    visibility: string;
  } | null;
};

type FunctionResult = Record<string, unknown> & { error?: string };
const categoryLabels = {
  training: "Training Videos",
  match_highlights: "Match Videos",
} as const;

async function invoke<T extends FunctionResult>(functionName: string, body: Record<string, unknown>): Promise<T> {
  const supabase = createClient();
  const { data, error } = await supabase.functions.invoke<T>(functionName, { body });
  if (error) {
    throw new Error(await getFunctionErrorMessage(error));
  }
  if (!data) throw new Error("The YouTube service returned an empty response.");
  if (data.error) throw new Error(data.error);
  return data;
}

export function YoutubeAdmin({
  initialVideos,
  initialEvents,
  initialMatches,
  notice,
}: {
  initialVideos: VideoItem[];
  initialEvents: LiveEvent[];
  initialMatches: MatchChoice[];
  notice?: string;
}) {
  const router = useRouter();
  const [category, setCategory] = useState<"training" | "match_highlights">("training");
  const [query, setQuery] = useState("");
  const [connectionStatus, setConnectionStatus] = useState<"checking" | "connected" | "disconnected" | "unavailable">("checking");
  const [channelTitle, setChannelTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(notice === "connected"
    ? "Google connection completed. Confirm that both scopes show as connected below."
    : notice === "error" ? "Google connection failed. Review server logs, then retry." : "");
  const [liveTitle, setLiveTitle] = useState("");
  const [liveDescription, setLiveDescription] = useState("");
  const [liveStartAt, setLiveStartAt] = useState("");
  const [liveMatchId, setLiveMatchId] = useState("");
  const [liveVisibility, setLiveVisibilityChoice] = useState<"private" | "unlisted" | "public">("private");
  const [streamReadiness, setStreamReadiness] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void invoke<FunctionResult>("youtube-media", { action: "connectionStatus" })
      .then(result => {
        setConnectionStatus(result.connected === true ? "connected" : "disconnected");
        setChannelTitle(typeof result.channelTitle === "string" ? result.channelTitle : null);
      })
      .catch(cause => {
        setConnectionStatus("unavailable");
        setError(cause instanceof Error ? cause.message : "Could not check the channel connection.");
      });
  }, []);

  const visibleVideos = useMemo(() => initialVideos.filter(video =>
    video.category === category &&
    `${video.title} ${video.description}`.toLowerCase().includes(query.toLowerCase())
  ), [initialVideos, category, query]);

  async function connect() {
    setError("");
    setBusy(true);
    try {
      const result = await invoke<FunctionResult>("youtube-oauth", { purpose: "management" });
      if (typeof result.authorizationUrl !== "string") throw new Error("Google did not return an authorization URL.");
      window.location.assign(result.authorizationUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start Google authorization.");
      setBusy(false);
    }
  }

  async function videoAction(video: VideoItem, action: "syncStatus" | "unpublish" | "setVisibility", visibility?: string) {
    setError("");
    setBusy(true);
    try {
      await invoke<FunctionResult>("youtube-media", {
        action,
        videoItemId: video.id,
        ...(action === "setVisibility" ? { visibility } : {}),
      });
      setMessage(action === "unpublish"
        ? "Video removed from the EFCC website. YouTube visibility was not changed."
        : action === "syncStatus" ? "YouTube ownership and processing status refreshed."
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
        matchId: liveMatchId || null,
        visibility: liveVisibility,
      });
      sessionStorage.removeItem("efcc-youtube-live-creation-key");
      setLiveTitle("");
      setLiveDescription("");
      setLiveStartAt("");
      setLiveMatchId("");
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
      const result = await invoke<FunctionResult>("youtube-live", body);
      if (action === "sync") {
        const ready = result.streamReady === true;
        setStreamReadiness(current => ({ ...current, [event.id]: ready }));
        const archive = result.archiveStatus;
        setMessage(archive === "linked"
          ? "Livestream refreshed. YouTube’s archive was found and saved as an unpublished replay for review."
          : archive === "processing"
            ? "Livestream ended. YouTube has created the archive, but processing is still underway."
            : archive === "unavailable"
              ? "Livestream ended. YouTube has not made an archive available yet; refresh again later."
              : ready
                ? "YouTube reports the reusable stream is active and healthy."
                : "Livestream status refreshed. The OBS stream is not yet confirmed active and healthy.");
      } else {
        setMessage("Livestream action completed.");
      }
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
        matchId: formData.get("matchId") || null,
      });
      setMessage("Livestream title and description updated.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update livestream details.");
    } finally {
      setBusy(false);
    }
  }

  async function replayAction(event: LiveEvent, action: "publishReplay" | "unpublishReplay") {
    setError("");
    setBusy(true);
    try {
      await invoke<FunctionResult>("youtube-live", { action, eventId: event.id });
      setMessage(action === "publishReplay"
        ? "Verified replay published on the EFCC website."
        : "Replay unpublished from the EFCC website; the YouTube recording was not changed.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the replay.");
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
          Add videos already published on the verified EFCC YouTube channel. Video files are not uploaded here; Supabase stores management details and approved thumbnail references only.
        </p>
      </header>

      {error ? <p className="border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{error}</p> : null}
      {message ? <p className="border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">{message}</p> : null}

      <section className="border border-neutral-200 bg-white p-5 sm:p-7" aria-labelledby="youtube-connection-heading">
        <h2 id="youtube-connection-heading" className="text-xl font-extrabold">Channel connection</h2>
        <p className="mt-2 text-sm text-neutral-600">
          {channelTitle ? `Connected channel: ${channelTitle}. ` : ""}
          The management connection verifies official-channel ownership and reads YouTube metadata. No stream key is shown or sent to the browser.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <span className={`border px-3 py-2 text-xs font-bold ${connectionStatus === "connected" ? "border-green-200 bg-green-50 text-green-800" : connectionStatus === "unavailable" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
            Management: {connectionStatus === "checking" ? "Checking…" : connectionStatus === "connected" ? "Connected" : connectionStatus === "disconnected" ? "Not connected" : "Status unavailable"}
          </span>
          <button type="button" disabled={busy} onClick={() => void connect()} className="bg-[#111] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50">
            Connect / verify channel management
          </button>
        </div>
      </section>

      <section aria-labelledby="youtube-link-heading" className="border border-neutral-200 bg-white p-5 sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Official EFCC YouTube channel</p>
        <h2 id="youtube-link-heading" className="mt-2 text-2xl font-extrabold">Add a YouTube video link</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-600">
          Verify the URL and thumbnail with YouTube before saving. Only videos confirmed on the configured EFCC channel can be managed or published.
        </p>
        <div className="mt-5 max-w-3xl">
          <YoutubeVideoLinkForm matches={initialMatches} initialCategory={category} />
        </div>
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
                {video.thumbnail_media_id || video.thumbnail_url ? (
                  // YouTube thumbnail URL is external and can change independently of the record.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={video.thumbnail_media_id ? `/api/admin/video-thumbnails/${video.thumbnail_media_id}` : video.thumbnail_url ?? ""} alt="" className="mb-4 aspect-video w-full bg-neutral-100 object-cover" />
                ) : <div className="mb-4 aspect-video bg-neutral-100" />}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-bold">{video.title}</h3>
                  <span className="border border-neutral-200 px-2 py-1 text-[10px] font-bold uppercase">
                    {video.cms_status} · {video.processing_status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-neutral-500">YouTube privacy: {video.visibility} · thumbnail: {video.thumbnail_source}</p>
                {video.youtube_verified_at ? (
                  <p className="mt-1 text-xs text-emerald-700">Official EFCC channel verified</p>
                ) : (
                  <p className="mt-1 text-xs font-semibold text-amber-800" role="status">
                    Verification required. This video stays hidden publicly until YouTube confirms the official channel.
                  </p>
                )}
                {video.match_id ? (
                  <p className="mt-1 text-xs text-neutral-500">
                    Match: {initialMatches.find(match => match.id === video.match_id)?.opponent ?? "Associated match"}
                  </p>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-100 pt-4">
                  <label className="sr-only" htmlFor={`visibility-${video.id}`}>YouTube privacy for {video.title}</label>
                  <select id={`visibility-${video.id}`} defaultValue={video.visibility} disabled={busy || !video.youtube_video_id} onChange={event => void videoAction(video, "setVisibility", event.target.value)} className="border border-neutral-300 px-2 py-2 text-xs disabled:bg-neutral-100">
                    <option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option>
                  </select>
                  <button type="button" disabled={busy || !video.youtube_video_id} onClick={() => void videoAction(video, "syncStatus")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">
                    {video.youtube_verified_at ? "Verify / refresh status" : "Verify official channel"}
                  </button>
                  {video.cms_status === "published" ? (
                    <button type="button" disabled={busy} onClick={() => void videoAction(video, "unpublish")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Unpublish from site</button>
                  ) : null}
                  {video.youtube_video_id ? <a href={`https://www.youtube.com/watch?v=${video.youtube_video_id}`} target="_blank" rel="noreferrer" className="px-3 py-2 text-xs font-bold uppercase text-[#b51f17] underline">Open YouTube</a> : null}
                </div>
                <details className="mt-4 border-t border-neutral-100 pt-3">
                  <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-[#b51f17]">Edit details or replace YouTube link</summary>
                  <YoutubeVideoLinkForm initialVideo={video} matches={initialMatches} />
                </details>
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
          <label className="grid gap-2 text-sm font-semibold">Associate with a match (optional)
            <select value={liveMatchId} onChange={event => setLiveMatchId(event.target.value)} className="border border-neutral-300 px-3 py-3">
              <option value="">No match selected</option>
              {initialMatches.map(match => <option key={match.id} value={match.id}>{match.opponent}{match.kickoff_at ? ` · ${new Date(match.kickoff_at).toLocaleDateString()}` : ""}</option>)}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Description<textarea value={liveDescription} onChange={event => setLiveDescription(event.target.value)} maxLength={5000} rows={3} className="border border-neutral-300 px-3 py-3" /></label>
          <label className="grid gap-2 text-sm font-semibold">YouTube privacy<select value={liveVisibility} onChange={event => setLiveVisibilityChoice(event.target.value as typeof liveVisibility)} className="border border-neutral-300 px-3 py-3"><option value="private">Private</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select></label>
          <div className="flex items-end"><button type="submit" disabled={busy || connectionStatus !== "connected"} className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50">Create scheduled event</button></div>
        </form>
        {initialEvents.length ? (
          <div className="grid gap-4">
            {initialEvents.map(event => (
              <article key={event.id} className="border border-neutral-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold">{event.title}</h3>
                    <p className="mt-1 text-sm text-neutral-600">{new Date(event.scheduled_start_at).toLocaleString()}</p>
                    {event.match_id ? (
                      <p className="mt-1 text-xs text-neutral-500">
                        Match: {initialMatches.find(match => match.id === event.match_id)?.opponent ?? "Associated match"}
                      </p>
                    ) : null}
                  </div>
                  <span className="border border-neutral-200 px-2 py-1 text-xs font-bold uppercase">{event.lifecycle_status} · {event.cms_status}</span>
                </div>
                <form className="mt-4 grid gap-3 border-t border-neutral-100 pt-4" onSubmit={submitEvent => {
                  submitEvent.preventDefault();
                  void updateLive(event.id, submitEvent.currentTarget);
                }}>
                  <label className="grid gap-1 text-xs font-bold">Title<input name="title" defaultValue={event.title} maxLength={100} required disabled={event.lifecycle_status === "live" || event.lifecycle_status === "ended"} className="border border-neutral-300 px-3 py-2 text-sm font-normal disabled:bg-neutral-100" /></label>
                  <label className="grid gap-1 text-xs font-bold">Description<textarea name="description" defaultValue={event.description} maxLength={5000} rows={2} disabled={event.lifecycle_status === "live" || event.lifecycle_status === "ended"} className="border border-neutral-300 px-3 py-2 text-sm font-normal disabled:bg-neutral-100" /></label>
                  {initialMatches.length ? (
                    <label className="grid gap-1 text-xs font-bold">Associated match
                      <select name="matchId" defaultValue={event.match_id ?? ""} disabled={event.lifecycle_status === "live" || event.lifecycle_status === "ended"} className="border border-neutral-300 px-3 py-2 text-sm font-normal disabled:bg-neutral-100">
                        <option value="">No match selected</option>
                        {initialMatches.map(match => <option key={match.id} value={match.id}>{match.opponent}{match.kickoff_at ? ` · ${new Date(match.kickoff_at).toLocaleDateString()}` : ""}</option>)}
                      </select>
                    </label>
                  ) : event.match_id ? (
                    <>
                      <p className="text-xs text-neutral-600">Match association is retained; this role cannot browse Match Centre records.</p>
                      <input type="hidden" name="matchId" value={event.match_id} />
                    </>
                  ) : null}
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
                  {event.lifecycle_status === "testing" ? (
                    <button type="button" disabled={busy || streamReadiness[event.id] !== true} onClick={() => void liveAction(event, "transition", "live")} className="bg-[#da291c] px-3 py-2 text-xs font-bold uppercase text-white disabled:opacity-50">
                      {streamReadiness[event.id] === true ? "Go live" : "Check stream before going live"}
                    </button>
                  ) : null}
                  {event.lifecycle_status === "live" ? <button type="button" disabled={busy} onClick={() => void liveAction(event, "transition", "complete")} className="border border-neutral-300 px-3 py-2 text-xs font-bold uppercase">End broadcast</button> : null}
                  {event.lifecycle_status === "ended" && !event.replay ? (
                    <p className="w-full text-sm text-neutral-600">Archive not confirmed yet. Refresh status again after YouTube has processed the recording.</p>
                  ) : null}
                  {event.replay ? (
                    <div className="w-full border border-neutral-200 bg-neutral-50 p-3 text-sm">
                      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(180px,.6fr)] sm:items-start">
                        <div>
                          <p className="font-bold">Replay: {event.replay.title}</p>
                          <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs text-neutral-600">{event.replay.description}</p>
                          <p className="mt-1 text-xs text-neutral-500">YouTube ID: {event.replay.youtube_video_id}</p>
                        </div>
                        {event.replay.thumbnail_media_id || event.replay.thumbnail_url ? (
                          // Staff-only thumbnail preview route for custom media.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={event.replay.thumbnail_media_id
                              ? `/api/admin/video-thumbnails/${event.replay.thumbnail_media_id}`
                              : event.replay.thumbnail_url ?? ""}
                            alt=""
                            className="aspect-video w-full rounded-lg object-cover"
                          />
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-neutral-600">YouTube processing: {event.replay.processing_status} · Website: {event.replay.cms_status}</p>
                      {event.replay.cms_status === "published" ? (
                        <button type="button" disabled={busy} onClick={() => void replayAction(event, "unpublishReplay")} className="mt-3 border border-neutral-300 px-3 py-2 text-xs font-bold uppercase">Unpublish replay</button>
                      ) : (
                        <button type="button" disabled={busy || event.replay.processing_status !== "succeeded" || event.replay.visibility !== "public"} onClick={() => void replayAction(event, "publishReplay")} className="mt-3 border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">Review & publish replay</button>
                      )}
                    </div>
                  ) : null}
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
