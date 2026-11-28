import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!uuidPattern.test(id)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: player, error: playerError } = await supabase
    .from("players")
    .select("id,is_active,roster_status,squad_group")
    .eq("photo_media_id", id)
    .eq("publication_status", "published")
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .in("roster_status", ["current", "former"])
    .in("squad_group", ["first_team", "academy", "u18", "on_loan"])
    .is("archived_at", null)
    .maybeSingle();

  let allowedScopes = ["player_photo"];
  if (playerError) {
    console.error("Could not verify the published team photograph.", playerError);
    return new Response("Team photograph is temporarily unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (player && (player.roster_status === "current") !== player.is_active) {
    return new Response("Not found", { status: 404 });
  }
  if (!player) {
    const { data: member, error: staffError } = await supabase
      .from("team_staff")
      .select("id")
      .eq("photo_media_id", id)
      .eq("publication_status", "published")
      .not("published_at", "is", null)
      .lte("published_at", new Date().toISOString())
      .maybeSingle();
    if (staffError) {
      console.error("Could not verify the published football staff portrait.", staffError);
      return new Response("Team photograph is temporarily unavailable", {
        status: 503,
        headers: { "Cache-Control": "no-store" }
      });
    }
    if (!member) return new Response("Not found", { status: 404 });
    allowedScopes = ["player_photo", "team_staff_photo"];
  }

  const { data: media, error: mediaError } = await supabase
    .from("media_items")
    .select("storage_path")
    .eq("id", id)
    .in("usage_scope", allowedScopes)
    .eq("media_type", "image")
    .maybeSingle();

  if (mediaError) {
    console.error("Could not load the published team photograph.", mediaError);
    return new Response("Team photograph is temporarily unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (!media?.storage_path) return new Response("Not found", { status: 404 });

  const { data: signed, error: signedError } = await supabase.storage
    .from("efcc-media")
    .createSignedUrl(media.storage_path, 120);

  if (signedError) {
    console.error("Could not create a public team photograph URL.", signedError);
    return new Response("Team photograph is temporarily unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }

  return NextResponse.redirect(signed.signedUrl, {
    status: 307,
    headers: { "Cache-Control": "no-store" }
  });
}
