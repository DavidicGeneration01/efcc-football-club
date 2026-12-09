"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { uploadVideoThumbnailAction } from "@/app/admin/(dashboard)/videos/actions";
import { createClient } from "@/lib/supabase/client";
import { parseYoutubeVideoUrl } from "@/lib/youtube/video-url";
import { getFunctionErrorMessage } from "@/lib/youtube/function-error";

type VideoCategory = "training" | "match_highlights";
type MatchVideoType = "highlights" | "full_match" | "other";
export type MatchChoice = { id: string; opponent: string; kickoff_at: string | null };
export type ManagedVideo = {
  id: string;
  youtube_video_id: string | null;
  category: VideoCategory;
  match_video_type: MatchVideoType | null;
  title: string;
  description: string;
  thumbnail_url: string | null;
  thumbnail_source: "youtube" | "custom" | "none";
  thumbnail_media_id: string | null;
  match_id: string | null;
  display_order: number;
  visibility: "private" | "unlisted" | "public";
  cms_status: "draft" | "published" | "archived";
  processing_status: "pending" | "processing" | "succeeded" | "failed" | "deleted";
  youtube_verified_at: string | null;
  created_at: string;
  published_at: string | null;
};

type VerifyResponse = {
  videoId: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  thumbnailAvailable: boolean;
  visibility: string;
  processingStatus: string;
};
type FunctionResult = Record<string, unknown> & { error?: string };

async function invoke<T extends FunctionResult>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await createClient().functions.invoke<T>("youtube-media", { body });
  if (error) {
    throw new Error(await getFunctionErrorMessage(error));
  }
  if (!data) throw new Error("The YouTube service returned an empty response.");
  if (data.error) throw new Error(data.error);
  return data;
}

export function YoutubeVideoLinkForm({
  initialVideo,
  matches,
  initialCategory = "training",
}: {
  initialVideo?: ManagedVideo;
  matches: MatchChoice[];
  initialCategory?: VideoCategory;
}) {
  const router = useRouter();
  const initialVideoId = initialVideo?.youtube_video_id ?? "";
  const [url, setUrl] = useState(initialVideoId ? `https://youtu.be/${initialVideoId}` : "");
  const [category, setCategory] = useState<VideoCategory>(initialVideo?.category ?? initialCategory);
  const [matchVideoType, setMatchVideoType] = useState<MatchVideoType>(initialVideo?.match_video_type ?? "highlights");
  const [title, setTitle] = useState(initialVideo?.title ?? "");
  const [description, setDescription] = useState(initialVideo?.description ?? "");
  const [matchId, setMatchId] = useState(initialVideo?.match_id ?? "");
  const [displayOrder, setDisplayOrder] = useState(initialVideo?.display_order ?? 0);
  const [publicationStatus, setPublicationStatus] = useState(initialVideo?.cms_status ?? "draft");
  const [verification, setVerification] = useState<VerifyResponse | null>(null);
  const [verifiedVideoId, setVerifiedVideoId] = useState("");
  const [customMediaId, setCustomMediaId] = useState(
    initialVideo?.thumbnail_source === "custom" ? initialVideo.thumbnail_media_id : null,
  );
  const [file, setFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const currentVideoId = parseYoutubeVideoUrl(url);
  const linkChanged = Boolean(initialVideoId && currentVideoId !== initialVideoId);

  async function verify() {
    setError("");
    setNotice("");
    setVerification(null);
    setVerifiedVideoId("");
    if (!currentVideoId) {
      setError("Enter a supported HTTPS YouTube video URL.");
      return;
    }
    setBusy(true);
    try {
      const result = await invoke<FunctionResult & VerifyResponse>({
        action: "verifyLink",
        videoId: currentVideoId,
      });
      setVerification(result);
      setVerifiedVideoId(currentVideoId);
      if (!title.trim()) setTitle(result.title.slice(0, 100));
      if (!description.trim()) setDescription(result.description.slice(0, 5000));
      if (result.thumbnailAvailable) {
        setCustomMediaId(null);
        setFile(null);
        setLocalPreview("");
      }
      setNotice(result.thumbnailAvailable
        ? "Video verified on the official EFCC channel. YouTube supplied a thumbnail."
        : "Video verified on the official EFCC channel, but YouTube supplied no usable thumbnail. Upload a custom thumbnail if available.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "YouTube could not verify this video. Retry verification.");
    } finally {
      setBusy(false);
    }
  }

  function changeUrl(value: string) {
    setUrl(value);
    setVerification(null);
    setVerifiedVideoId("");
    setFile(null);
    setLocalPreview("");
    if (parseYoutubeVideoUrl(value) !== initialVideoId) setCustomMediaId(null);
    setError("");
    setNotice("");
  }

  function selectThumbnail(selected: File | null) {
    setFile(selected);
    setCustomMediaId(null);
    setLocalPreview(selected ? URL.createObjectURL(selected) : "");
  }

  async function updateYoutubeMetadata() {
    if (!initialVideo || !verifiedVideoId || verifiedVideoId !== initialVideoId || !title.trim()) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await invoke<FunctionResult>({
        action: "saveVideo",
        videoItemId: initialVideo.id,
        title: title.trim(),
        description: description.trim(),
      });
      setNotice("Title and description updated on the official YouTube video and EFCC record.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update YouTube metadata.");
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!currentVideoId || verifiedVideoId !== currentVideoId || !verification) {
      setError("Verify the current YouTube URL before saving.");
      return;
    }
    if (!title.trim() || title.trim().length > 100 || description.length > 5000) {
      setError("Enter a title of 1–100 characters and a description up to 5,000 characters.");
      return;
    }

    setBusy(true);
    let savedMediaId = customMediaId;
    try {
      if (file) {
        const data = new FormData();
        data.set("file", file);
        const uploaded = await uploadVideoThumbnailAction(data);
        if (!uploaded.success) throw new Error(uploaded.message);
        savedMediaId = uploaded.mediaId;
        setCustomMediaId(uploaded.mediaId);
        setFile(null);
        setLocalPreview(`/api/admin/video-thumbnails/${uploaded.mediaId}`);
      }

      await invoke<FunctionResult>({
        action: "saveLink",
        videoItemId: initialVideo?.id ?? null,
        videoId: currentVideoId,
        category,
        matchVideoType: category === "match_highlights" ? matchVideoType : null,
        title: title.trim(),
        description: description.trim(),
        matchId: category === "match_highlights" ? matchId || null : null,
        displayOrder,
        publicationStatus,
        thumbnailMediaId: verification.thumbnailAvailable ? null : savedMediaId,
      });
      setNotice("Verified video saved to the EFCC library.");
      setFile(null);
      setLocalPreview("");
      router.refresh();
    } catch (cause) {
      const orphanNote = file && savedMediaId
        ? " The uploaded thumbnail remains private and unattached; retry saving to associate it."
        : "";
      setError(`${cause instanceof Error ? cause.message : "Could not save this video."}${orphanNote}`);
    } finally {
      setBusy(false);
    }
  }

  async function deleteVideo() {
    if (!initialVideo || !window.confirm(`Delete the EFCC management record for “${initialVideo.title}”? This will not delete the video or thumbnail from YouTube/Storage.`)) return;
    setError("");
    setBusy(true);
    try {
      await invoke<FunctionResult>({ action: "deleteVideo", videoItemId: initialVideo.id });
      setNotice("Video management record deleted. The YouTube video and any stored thumbnail were retained.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the video record.");
    } finally {
      setBusy(false);
    }
  }

  const displayedThumbnail = verification?.thumbnailAvailable
    ? verification.thumbnailUrl
    : localPreview || (customMediaId ? `/api/admin/video-thumbnails/${customMediaId}` : null);

  useEffect(() => {
    if (!localPreview.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(localPreview);
  }, [localPreview]);

  return (
    <form onSubmit={save} className="grid gap-4 border-t border-neutral-100 pt-4">
      {error ? <p className="border border-red-200 bg-red-50 p-3 text-sm text-red-800 sm:col-span-2" role="alert">{error}</p> : null}
      {notice ? <p className="border border-green-200 bg-green-50 p-3 text-sm text-green-900 sm:col-span-2" role="status">{notice}</p> : null}

      <label className="grid gap-1 text-xs font-bold">
        Video category
        <select value={category} onChange={event => setCategory(event.target.value as VideoCategory)} className="border border-neutral-300 px-3 py-2 text-sm font-normal">
          <option value="training">Training Video</option>
          <option value="match_highlights">Match Video</option>
        </select>
      </label>
      <label className="grid gap-1 text-xs font-bold">
        YouTube video URL
        <input
          type="url"
          value={url}
          onChange={event => changeUrl(event.target.value)}
          required
          placeholder="https://youtube.com/watch?v=..."
          className="border border-neutral-300 px-3 py-2 text-sm font-normal"
        />
      </label>
      <button type="button" disabled={busy || !currentVideoId} onClick={() => void verify()} className="w-fit border border-neutral-300 px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">
        {busy ? "Verifying…" : "Verify YouTube link"}
      </button>

      {verification && verifiedVideoId === currentVideoId ? (
        <div className="grid gap-4 rounded border border-neutral-200 bg-neutral-50 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(180px,.8fr)] sm:items-center sm:col-span-2">
          <div>
            <p className="text-sm font-bold text-neutral-900">Official channel verified</p>
            <p className="mt-1 text-xs font-semibold text-neutral-700">YouTube title: {verification.title || "No title returned"}</p>
            <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs leading-5 text-neutral-600">
              YouTube description: {verification.description || "No description returned"}
            </p>
            <p className="mt-1 text-xs leading-5 text-neutral-600">
              YouTube visibility: {verification.visibility}; processing: {verification.processingStatus}.
            </p>
            <p className="mt-1 text-xs text-neutral-600">
              {verification.thumbnailAvailable
                ? "YouTube thumbnail found. Custom upload is disabled."
                : "No usable YouTube thumbnail was returned by the API. A custom thumbnail is optional."}
            </p>
          </div>
          {displayedThumbnail ? (
            // YouTube thumbnails and temporary local previews are external/blob sources.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={displayedThumbnail} alt="Video thumbnail preview" className="aspect-video w-full bg-neutral-200 object-cover" />
          ) : (
            <div className="grid aspect-video place-items-center bg-neutral-200 text-xs font-semibold text-neutral-600">No thumbnail available</div>
          )}
          {!verification.thumbnailAvailable ? (
            <label className="grid gap-1 text-xs font-bold sm:col-span-2">
              Optional custom thumbnail (JPEG, PNG or WebP; up to 10 MB)
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => selectThumbnail(event.target.files?.[0] ?? null)} className="border border-neutral-300 bg-white px-3 py-2 text-sm font-normal" />
            </label>
          ) : null}
        </div>
      ) : linkChanged && initialVideo?.thumbnail_source === "custom" ? (
        <p className="border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">
          The video URL changed. Its previous custom thumbnail will not be reused.
        </p>
      ) : null}

      <label className="grid gap-1 text-xs font-bold">
        Video title
        <input value={title} onChange={event => setTitle(event.target.value)} required maxLength={100} className="border border-neutral-300 px-3 py-2 text-sm font-normal" />
      </label>
      <label className="grid gap-1 text-xs font-bold">
        Publication status
        <select value={publicationStatus} onChange={event => setPublicationStatus(event.target.value as typeof publicationStatus)} className="border border-neutral-300 px-3 py-2 text-sm font-normal">
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
      </label>
      <label className="grid gap-1 text-xs font-bold sm:col-span-2">
        Description
        <textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={5000} rows={3} className="border border-neutral-300 px-3 py-2 text-sm font-normal" />
      </label>
      {category === "match_highlights" ? (
        <>
          <label className="grid gap-1 text-xs font-bold">
            Match video type
            <select value={matchVideoType} onChange={event => setMatchVideoType(event.target.value as MatchVideoType)} className="border border-neutral-300 px-3 py-2 text-sm font-normal">
              <option value="highlights">Highlights</option>
              <option value="full_match">Full match</option>
              <option value="other">Other match video</option>
            </select>
          </label>
          {matches.length ? (
            <label className="grid gap-1 text-xs font-bold">
              Match association (optional)
              <select value={matchId} onChange={event => setMatchId(event.target.value)} className="border border-neutral-300 px-3 py-2 text-sm font-normal">
                <option value="">No match selected</option>
                {matches.map(match => (
                  <option key={match.id} value={match.id}>
                    {match.opponent}{match.kickoff_at ? ` · ${new Date(match.kickoff_at).toLocaleDateString()}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : initialVideo?.match_id ? (
            <div className="text-xs text-neutral-600">
              Match association is retained. Your current role cannot browse Match Centre records.
              <input type="hidden" name="matchId" value={initialVideo.match_id} />
            </div>
          ) : null}
        </>
      ) : null}
      <label className="grid max-w-48 gap-1 text-xs font-bold">
        Display order
        <input type="number" min={0} max={100000} value={displayOrder} onChange={event => setDisplayOrder(Number(event.target.value))} className="border border-neutral-300 px-3 py-2 text-sm font-normal" />
      </label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button type="submit" disabled={busy || !verification || verifiedVideoId !== currentVideoId} className="bg-[#da291c] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50">
          {busy ? "Saving…" : initialVideo ? "Save video changes" : "Add verified video"}
        </button>
        {initialVideo ? (
          <>
            <button type="button" disabled={busy || !verification || verifiedVideoId !== initialVideoId || currentVideoId !== initialVideoId} onClick={() => void updateYoutubeMetadata()} className="border border-neutral-300 px-4 py-3 text-xs font-bold uppercase tracking-wider disabled:opacity-50">
              Update YouTube title & description
            </button>
            <button type="button" disabled={busy} onClick={() => void deleteVideo()} className="border border-red-300 px-4 py-3 text-xs font-bold uppercase tracking-wider text-red-800 disabled:opacity-50">
              Delete management record
            </button>
          </>
        ) : null}
      </div>
    </form>
  );
}
