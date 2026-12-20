"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { YoutubeVideoLinkForm, type ManagedVideo, type MatchChoice } from "@/components/admin/youtube-video-link-form";
import { createClient } from "@/lib/supabase/client";
import { getFunctionErrorMessage } from "@/lib/youtube/function-error";

type VideoItem = ManagedVideo;

type FunctionResult = Record<string, unknown> & { error?: string };
const categoryLabels = {
  training: "Training Videos",
  match_highlights: "Previous Match Videos",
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
  initialMatches,
  notice,
}: {
  initialVideos: VideoItem[];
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
    ? "Google connection completed. The official YouTube channel is ready for video verification."
    : notice === "error" ? "Google connection failed. Review server logs, then retry." : "");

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

  return (
    <div className="space-y-12">
      <header>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">YouTube media</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">YouTube Videos and Live</h1>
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
          The connection verifies official-channel ownership and reads YouTube video metadata.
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

    </div>
  );
}
