"use client";

import { useCallback, useEffect, useState } from "react";
import { Play, X } from "lucide-react";

type VideoRecord = {
  id: string;
  youtube_video_id: string;
  category: "training" | "match_highlights";
  title: string;
  description: string;
  thumbnail_url: string | null;
  thumbnail_source: "youtube" | "custom" | "none";
  thumbnail_media_id: string | null;
  display_order: number;
  published_at: string;
  match_video_type: "highlights" | "full_match" | "other" | null;
};

type YoutubePlayer = { destroy: () => void };
type YoutubeIframeApi = {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      host: string;
      playerVars: { autoplay: number; rel: number };
      events: { onError: () => void; onReady: () => void };
    },
  ) => YoutubePlayer;
};

declare global {
  interface Window {
    YT?: YoutubeIframeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const categoryOrder: Array<VideoRecord["category"]> = ["training", "match_highlights"];
const labels = { training: "Training Videos", match_highlights: "Match Videos" };
const matchVideoTypeLabels = {
  highlights: "Highlights",
  full_match: "Full match",
  other: "Match video",
} as const;

function YoutubePlayerFrame({
  video,
  onUnavailable,
}: {
  video: VideoRecord;
  onUnavailable: () => void;
}) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let player: YoutubePlayer | null = null;
    const previousCallback = window.onYouTubeIframeAPIReady;
    let apiCallback: (() => void) | null = null;
    const container = document.getElementById("efcc-youtube-player");

    function initialize() {
      if (!active || !container || !window.YT?.Player || player) return;
      player = new window.YT.Player(container, {
        videoId: video.youtube_video_id,
        host: "https://www.youtube-nocookie.com",
        playerVars: { autoplay: 1, rel: 0 },
        events: {
          onError: onUnavailable,
          onReady: () => setLoading(false),
        },
      });
    }

    if (window.YT?.Player) {
      initialize();
    } else {
      apiCallback = () => {
        previousCallback?.();
        initialize();
      };
      window.onYouTubeIframeAPIReady = apiCallback;
      const existingScript = document.querySelector<HTMLScriptElement>("script[data-efcc-youtube-api]");
      if (!existingScript) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        script.dataset.efccYoutubeApi = "true";
        script.onerror = onUnavailable;
        document.head.append(script);
      }
    }

    return () => {
      active = false;
      player?.destroy();
      if (apiCallback && window.onYouTubeIframeAPIReady === apiCallback) {
        window.onYouTubeIframeAPIReady = previousCallback;
      }
    };
  }, [onUnavailable, video.youtube_video_id]);

  return (
    <div className="relative h-full w-full">
      <div id="efcc-youtube-player" className="h-full w-full" />
      {loading ? (
        <p className="pointer-events-none absolute inset-0 grid place-items-center bg-neutral-950 text-sm font-semibold text-neutral-200" role="status">
          Loading YouTube player…
        </p>
      ) : null}
    </div>
  );
}

export function PublicYoutubeVideoGallery({
  videos,
  categories = categoryOrder,
}: {
  videos: VideoRecord[];
  categories?: VideoRecord["category"][];
}) {
  const [selected, setSelected] = useState<VideoRecord | null>(null);
  const [playerUnavailable, setPlayerUnavailable] = useState(false);
  const [playerKey, setPlayerKey] = useState(0);

  useEffect(() => {
    if (!selected) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSelected(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  function play(video: VideoRecord) {
    setPlayerUnavailable(false);
    setPlayerKey(key => key + 1);
    setSelected(video);
  }

  const markPlayerUnavailable = useCallback(() => {
    setPlayerUnavailable(true);
  }, []);

  return (
    <>
      {categoryOrder.filter(category => categories.includes(category)).map(category => {
        const categoryItems = videos
          .filter(item => item.category === category)
          .sort((a, b) => a.display_order - b.display_order
            || Date.parse(b.published_at) - Date.parse(a.published_at));
        return (
          <section key={category} aria-labelledby={`youtube-${category}`}>
            <h2 id={`youtube-${category}`} className="mb-5 text-2xl font-extrabold uppercase tracking-tight">{labels[category]}</h2>
            {categoryItems.length ? (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {categoryItems.map(item => (
                  <article key={item.id} className="media-video-card overflow-hidden rounded-xl border border-neutral-200/80 bg-white shadow-[0_14px_38px_rgba(17,17,17,.10)]">
                    <button type="button" onClick={() => play(item)} className="group relative block aspect-video w-full bg-neutral-900 text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#da291c]" aria-label={`Play ${item.title}`}>
                      {item.thumbnail_source === "custom" && item.thumbnail_media_id ? (
                        // This endpoint returns only a thumbnail linked to a published, verified video.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/video-thumbnails/${item.thumbnail_media_id}`} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = "none"; }} className="h-full w-full object-cover" />
                      ) : item.thumbnail_source === "youtube" && item.thumbnail_url ? (
                        // URL is sourced from the YouTube Data API after channel verification.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.thumbnail_url} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = "none"; }} className="h-full w-full object-cover" />
                      ) : (
                        <span className="grid h-full place-items-center bg-gradient-to-br from-neutral-800 to-[#50110d] text-sm font-bold uppercase tracking-wider text-white">EFCC Video</span>
                      )}
                      <span className="absolute inset-0 grid place-items-center bg-black/10 transition group-hover:bg-black/35">
                        <span className="grid size-14 place-items-center rounded-full bg-[#da291c] text-white shadow-xl transition group-hover:scale-110" aria-hidden="true">
                          <Play size={22} fill="currentColor" />
                        </span>
                      </span>
                    </button>
                    <div className="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-[.15em] text-[#b51f17]">{labels[item.category]}</span>
                        <time dateTime={item.published_at} className="text-xs text-neutral-500">
                          {new Date(item.published_at).toLocaleDateString()}
                        </time>
                      </div>
                      {item.category === "match_highlights" && item.match_video_type ? (
                        <span className="mt-2 inline-flex rounded-full border border-[#da291c]/20 bg-[#da291c]/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#b51f17]">
                          {matchVideoTypeLabels[item.match_video_type]}
                        </span>
                      ) : null}
                      <h3 className="mt-2 text-lg font-bold leading-snug">{item.title}</h3>
                      {item.description ? <p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600">{item.description}</p> : null}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm text-neutral-600">
                No published {labels[category].toLowerCase()} are available.
              </p>
            )}
          </section>
        );
      })}

      {selected ? (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-black/85 p-4" onMouseDown={event => {
          if (event.target === event.currentTarget) setSelected(null);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="video-player-title" className="w-full max-w-5xl overflow-hidden bg-[#111] text-white shadow-2xl">
            <header className="flex items-start justify-between gap-4 p-4 sm:p-5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#ffaaa1]">{labels[selected.category]}</p>
                <h2 id="video-player-title" className="mt-1 text-lg font-bold sm:text-xl">{selected.title}</h2>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close video player" className="grid size-10 shrink-0 place-items-center border border-white/30 hover:bg-white/10">
                <X size={20} />
              </button>
            </header>
            <div className="aspect-video bg-black">
              {playerUnavailable ? (
                <div className="grid h-full place-items-center p-8 text-center">
                  <div>
                    <p className="font-bold">The video player could not be loaded.</p>
                    <p className="mt-2 text-sm text-neutral-300">The video may be unavailable or embedding may be restricted.</p>
                    <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(selected.youtube_video_id)}`} target="_blank" rel="noreferrer" className="mt-4 inline-flex bg-[#da291c] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white">
                      Try on YouTube
                    </a>
                  </div>
                </div>
              ) : (
                <YoutubePlayerFrame
                  key={`${selected.id}-${playerKey}`}
                  video={selected}
                  onUnavailable={markPlayerUnavailable}
                />
              )}
            </div>
            {selected.description ? <p className="max-h-32 overflow-y-auto whitespace-pre-line p-4 text-sm leading-6 text-neutral-300">{selected.description}</p> : null}
            <p className="px-4 pb-4 text-xs text-neutral-400">
              If playback is blocked or the video has been removed, use the YouTube option in the player.
            </p>
          </section>
        </div>
      ) : null}
    </>
  );
}
