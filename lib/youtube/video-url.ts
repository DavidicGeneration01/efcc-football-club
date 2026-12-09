const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const acceptedHosts = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "www.youtu.be",
]);

export function parseYoutubeVideoUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }

  if (url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !acceptedHosts.has(url.hostname.toLowerCase())) return null;

  let videoId: string | null = null;
  if (url.hostname.toLowerCase().endsWith("youtu.be")) {
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length === 1) videoId = segments[0];
  } else if (url.pathname === "/watch") {
    videoId = url.searchParams.get("v");
  } else {
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length === 2 && ["embed", "shorts"].includes(segments[0] ?? "")) {
      videoId = segments[1] ?? null;
    }
  }

  return videoId && videoIdPattern.test(videoId) ? videoId : null;
}
