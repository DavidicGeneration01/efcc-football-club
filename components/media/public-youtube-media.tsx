import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

type VideoRecord = {
  id: string;
  youtube_video_id: string;
  category: "training" | "match_highlights";
  title: string;
  description: string;
  thumbnail_url: string | null;
  published_at: string;
  duration_seconds: number | null;
};

type LiveRecord = {
  id: string;
  youtube_broadcast_id: string;
  title: string;
  description: string;
  scheduled_start_at: string;
  lifecycle_status: string;
  actual_start_at: string | null;
  actual_end_at: string | null;
  replay_video_id: string | null;
};

export async function PublicYoutubeMedia() {
  if (!hasSupabaseEnv()) return null;
  const supabase = await createClient();
  const [{ data: videos, error: videosError }, { data: events, error: eventsError }] = await Promise.all([
    supabase.from("public_video_library")
      .select("id,youtube_video_id,category,title,description,thumbnail_url,published_at,duration_seconds")
      .order("published_at", { ascending: false })
      .limit(100),
    supabase.from("public_livestream_events")
      .select("id,youtube_broadcast_id,title,description,scheduled_start_at,lifecycle_status,actual_start_at,actual_end_at,replay_video_id")
      .order("scheduled_start_at", { ascending: false })
      .limit(100),
  ]);
  if (videosError) {
    console.error("Could not load published YouTube videos.", videosError);
    return <p className="section-content text-sm text-red-800" role="alert">Published videos could not be loaded.</p>;
  }
  if (eventsError) {
    console.error("Could not load published livestream events.", eventsError);
    return <p className="section-content text-sm text-red-800" role="alert">Livestream listings could not be loaded.</p>;
  }

  const items = (videos ?? []) as VideoRecord[];
  const liveEvents = (events ?? []) as LiveRecord[];
  const categoryOrder: Array<VideoRecord["category"]> = ["training", "match_highlights"];
  const labels = { training: "Training Videos", match_highlights: "Match Highlights" };

  return (
    <div className="section-content space-y-14">
      {categoryOrder.map(category => {
        const categoryItems = items.filter(item => item.category === category);
        return (
          <section key={category} aria-labelledby={`youtube-${category}`}>
            <h2 id={`youtube-${category}`} className="mb-5 text-2xl font-extrabold uppercase tracking-tight">{labels[category]}</h2>
            {categoryItems.length ? (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {categoryItems.map(item => (
                  <article key={item.id} className="overflow-hidden border border-neutral-200 bg-white">
                    <div className="aspect-video bg-neutral-100">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.youtube_video_id)}`}
                        title={item.title}
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                        className="h-full w-full"
                      />
                    </div>
                    <div className="p-4">
                      <h3 className="text-lg font-bold">{item.title}</h3>
                      {item.description ? <p className="mt-2 whitespace-pre-line text-sm leading-6 text-neutral-600">{item.description}</p> : null}
                    </div>
                  </article>
                ))}
              </div>
            ) : <p className="border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm text-neutral-600">No published {labels[category].toLowerCase()} are available.</p>}
          </section>
        );
      })}

      <section aria-labelledby="public-efcc-live">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">EFCC Live</p>
        <h2 id="public-efcc-live" className="mt-2 text-2xl font-extrabold uppercase">Livestreams</h2>
        {liveEvents.length ? (
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {liveEvents.map(event => (
              <article key={event.id} className="border border-neutral-200 bg-white p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#b51f17]">{event.lifecycle_status}</p>
                <h3 className="mt-2 text-lg font-bold">{event.title}</h3>
                <p className="mt-2 text-sm text-neutral-600">{event.description}</p>
                <p className="mt-3 text-xs text-neutral-500">
                  {event.lifecycle_status === "live" ? "Live now" : new Date(event.scheduled_start_at).toLocaleString()}
                </p>
                {event.lifecycle_status === "live" ? (
                  <div className="mt-4 aspect-video bg-neutral-100">
                    <iframe
                      src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(event.youtube_broadcast_id)}`}
                      title={`${event.title} live stream`}
                      loading="lazy"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                      className="h-full w-full"
                    />
                  </div>
                ) : event.replay_video_id ? (
                  <a className="mt-4 inline-block text-xs font-bold uppercase text-[#b51f17] underline" href={`https://www.youtube.com/watch?v=${encodeURIComponent(event.replay_video_id)}`}>
                    Watch replay on YouTube
                  </a>
                ) : null}
              </article>
            ))}
          </div>
        ) : <p className="mt-4 border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm text-neutral-600">No published livestreams are scheduled.</p>}
      </section>
    </div>
  );
}
