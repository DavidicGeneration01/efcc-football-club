import { Play } from "lucide-react";

export type PublicVideoRecord = {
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
};

const categoryOrder: PublicVideoRecord["category"][] = ["training", "match_highlights"];
const categoryLabels: Record<PublicVideoRecord["category"], string> = {
  training: "Training Videos",
  match_highlights: "Previous Match Videos",
};

function VideoThumbnail({ video, priority }: { video: PublicVideoRecord; priority: boolean }) {
  const thumbnail = video.thumbnail_source === "custom" && video.thumbnail_media_id
    ? `/api/video-thumbnails/${video.thumbnail_media_id}`
    : video.thumbnail_source === "youtube" ? video.thumbnail_url : null;

  return (
    <span className="relative grid aspect-video place-items-center overflow-hidden bg-neutral-900">
      {thumbnail ? (
        // Thumbnail URLs are returned by YouTube after channel verification or served by the guarded media route.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnail}
          alt=""
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={priority ? "high" : "auto"}
          onError={event => { event.currentTarget.style.display = "none"; }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}
      <span className="pointer-events-none absolute inset-0 bg-black/10 transition group-hover:bg-black/35" aria-hidden="true" />
      <span className="grid size-14 place-items-center rounded-full bg-[#da291c] text-white shadow-xl transition group-hover:scale-110" aria-hidden="true">
        <Play size={22} fill="currentColor" />
      </span>
    </span>
  );
}

export function PublicYoutubeVideoGallery({
  videos,
  categories = categoryOrder,
}: {
  videos: PublicVideoRecord[];
  categories?: PublicVideoRecord["category"][];
}) {
  return (
    <div className="section-content space-y-14">
      {categoryOrder.filter(category => categories.includes(category)).map(category => {
        const categoryItems = videos.filter(video => video.category === category);
        return (
          <section key={category} aria-labelledby={`youtube-${category}`}>
            <h2 id={`youtube-${category}`} className="mb-5 text-2xl font-extrabold uppercase tracking-tight">
              {categoryLabels[category]}
            </h2>
            {categoryItems.length ? (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {categoryItems.map((video, index) => (
                  <article key={video.id} className="media-video-card overflow-hidden rounded-xl border border-neutral-200/80 bg-white shadow-[0_14px_38px_rgba(17,17,17,.10)]">
                    <a
                      href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.youtube_video_id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Watch ${video.title} on YouTube. Opens in a new tab or the YouTube app.`}
                      className="group block w-full text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#da291c]"
                    >
                      <VideoThumbnail video={video} priority={index === 0} />
                      <div className="p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-[.15em] text-[#b51f17]">
                            {categoryLabels[video.category]}
                          </span>
                          <time dateTime={video.published_at} className="text-xs text-neutral-500">
                            {new Date(video.published_at).toLocaleDateString("en-NG", { dateStyle: "medium" })}
                          </time>
                        </div>
                        <h3 className="mt-2 text-lg font-bold leading-snug">{video.title}</h3>
                        {video.description ? (
                          <p className="mt-2 line-clamp-3 text-sm leading-6 text-neutral-600">{video.description}</p>
                        ) : null}
                      </div>
                    </a>
                  </article>
                ))}
              </div>
            ) : (
              <p className="border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm text-neutral-600">
                No published {categoryLabels[category].toLowerCase()} are available.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
