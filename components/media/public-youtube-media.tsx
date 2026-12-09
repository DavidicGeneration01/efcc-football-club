import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { PublicYoutubeVideoGallery } from "@/components/media/public-youtube-video-gallery";
import { LiveMatchRefresh } from "@/components/matches/live-match-refresh";
import { KickoffCountdown } from "@/components/matches/kickoff-countdown";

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
  match_id: string | null;
  match_video_type: "highlights" | "full_match" | "other" | null;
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
  match_id: string | null;
  replay_video_id: string | null;
  replay_title: string | null;
  replay_thumbnail_url: string | null;
  replay_thumbnail_source: "youtube" | "custom" | "none" | null;
  replay_thumbnail_media_id: string | null;
  replay_processing_status: string | null;
  match_opponent: string | null;
  match_kickoff_at: string | null;
  match_home_away: "home" | "away" | null;
  match_status: string | null;
  match_efcc_score: number | null;
  match_opponent_score: number | null;
  match_competition_name: string | null;
  competition_season: string | null;
};

export async function PublicYoutubeMedia() {
  if (!hasSupabaseEnv()) return null;
  const supabase = await createClient();
  const [{ data: videos, error: videosError }, { data: events, error: eventsError }] = await Promise.all([
    supabase.from("public_video_library")
      .select("id,youtube_video_id,category,title,description,thumbnail_url,thumbnail_source,thumbnail_media_id,display_order,published_at,duration_seconds,match_id,match_video_type")
      .in("category", ["training", "match_highlights"])
      .order("display_order", { ascending: true })
      .order("published_at", { ascending: false })
      .limit(100),
    supabase.from("public_livestream_events")
      .select("id,youtube_broadcast_id,title,description,scheduled_start_at,lifecycle_status,actual_start_at,actual_end_at,match_id,replay_video_id,replay_title,replay_thumbnail_url,replay_thumbnail_source,replay_thumbnail_media_id,replay_processing_status,match_opponent,match_kickoff_at,match_home_away,match_status,match_efcc_score,match_opponent_score,match_competition_name,competition_season")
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

  return (
    <div className="section-content space-y-14">
      <PublicYoutubeVideoGallery videos={items} />

      <section aria-labelledby="public-efcc-live">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">EFCC Live</p>
        <h2 id="public-efcc-live" className="mt-2 text-2xl font-extrabold uppercase">EFCC Live</h2>
        <LiveMatchRefresh active={liveEvents.some(event => event.lifecycle_status === "live")} message="Live availability is checked every 30 seconds." />
        {liveEvents.length ? (
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {liveEvents.map(event => (
              <article key={event.id} className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#242424] via-[#111] to-[#5a100b] p-5 text-white shadow-[0_22px_50px_rgba(17,17,17,.24)]">
                <p className="inline-flex rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[.16em] text-[#ffb5ad]">
                  {event.lifecycle_status === "live" ? "Live now" : event.lifecycle_status === "testing" ? "Starting" : event.lifecycle_status}
                </p>
                <h3 className="mt-3 text-lg font-bold">{event.title}</h3>
                <p className="mt-2 text-sm text-neutral-300">{event.description}</p>
                <p className="mt-3 text-xs text-neutral-300">
                  {event.lifecycle_status === "live" ? "Broadcast active" : new Date(event.scheduled_start_at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" })}
                </p>
                  {event.match_kickoff_at && event.match_status === "upcoming" ? <KickoffCountdown kickoffAt={event.match_kickoff_at} /> : null}
                {event.match_id ? (
                  <div className="mt-3 text-xs text-neutral-300">
                    {event.match_competition_name ? <p>{event.match_competition_name}{event.competition_season ? ` · ${event.competition_season}` : ""}</p> : null}
                    <a href={`/matches/${event.match_id}`} className="mt-1 inline-block font-bold uppercase tracking-wider text-[#ffb5ad] underline">
                      EFCC FC vs {event.match_opponent} · {event.match_status?.replace("_", " ")} · View match centre
                    </a>
                    {event.match_efcc_score !== null && event.match_opponent_score !== null ? (
                      <p className="mt-1 font-bold tabular-nums text-white">Score: {event.match_efcc_score}–{event.match_opponent_score}</p>
                    ) : null}
                  </div>
                ) : null}
                {event.lifecycle_status === "live" ? (
                  <div className="mt-4 aspect-video overflow-hidden rounded-xl border border-white/15 bg-black">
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
                  <div className="mt-4">
                    {event.replay_thumbnail_media_id ? (
                      // The delivery endpoint only serves a thumbnail for a published, verified video.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/video-thumbnails/${event.replay_thumbnail_media_id}`} alt="" loading="lazy" className="mb-3 aspect-video w-full rounded-xl object-cover" />
                    ) : event.replay_thumbnail_url ? (
                      // URL is taken from YouTube metadata after channel verification.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={event.replay_thumbnail_url} alt="" loading="lazy" className="mb-3 aspect-video w-full rounded-xl object-cover" />
                    ) : null}
                    <p className="mb-2 text-sm font-bold">{event.replay_title ?? "Livestream replay"}</p>
                    <div className="aspect-video overflow-hidden rounded-xl border border-white/15 bg-black">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(event.replay_video_id)}`}
                        title={`${event.title} replay`}
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                        className="h-full w-full"
                      />
                    </div>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : <p className="mt-4 border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm text-neutral-600">No published livestreams are scheduled.</p>}
      </section>
    </div>
  );
}
