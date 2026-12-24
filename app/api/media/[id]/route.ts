import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isLibraryMediaScope } from "@/lib/media/delivery";

const bucket = "efcc-media";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!uuidPattern.test(id)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: media, error: mediaError } = await supabase
    .from("media_items")
    .select("storage_path,usage_scope")
    .eq("id", id)
    .eq("media_type", "image")
    .eq("usage_scope", "library")
    .maybeSingle();

  if (mediaError) {
    console.error("Could not verify published media for delivery.", mediaError);
    return new Response("Media is temporarily unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }
  let storagePath = media?.storage_path ?? null;
  let storageBucket = bucket;
  if (isLibraryMediaScope(media?.usage_scope)) {
    const { data: canRead, error: guardError } = await supabase
      .rpc("can_read_store_media", { p_media_id: id });
    if (guardError) {
      console.error("Could not verify media delivery access.", guardError);
      return new Response("Media is temporarily unavailable", {
        status: 503,
        headers: { "Cache-Control": "no-store" }
      });
    }
    if (!canRead) return new Response("Not found", { status: 404 });
  }
  if (!storagePath) {
    const { data: temporaryCrest, error: crestError } = await supabase
      .from("media_items")
      .select("storage_path")
      .eq("id", id)
      .eq("media_type", "image")
      .eq("usage_scope", "opponent_match_crest")
      .maybeSingle();
    if (crestError) {
      console.error("Could not verify an active temporary match crest.", crestError);
      return new Response("Media is temporarily unavailable", {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    }
    storagePath = temporaryCrest?.storage_path ?? null;
    storageBucket = "efcc-temporary-match-media";
  }
  if (!storagePath) return new Response("Not found", { status: 404 });

  const { data: signedUrl, error: storageError } = await supabase.storage
    .from(storageBucket)
    .createSignedUrl(decodeURIComponent(storagePath), 120);

  if (storageError) {
    console.error("Could not create a published media delivery URL.", storageError);
    return new Response("Media is temporarily unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }

  return NextResponse.redirect(signedUrl.signedUrl, {
    status: 307,
    headers: { "Cache-Control": "no-store" }
  });
}
