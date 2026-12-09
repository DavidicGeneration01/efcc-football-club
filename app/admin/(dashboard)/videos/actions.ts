"use server";

import { randomUUID } from "node:crypto";
import { mediaStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { createClient } from "@/lib/supabase/server";

const imageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const maxImageBytes = 10 * 1024 * 1024;

function hasExpectedSignature(type: string, bytes: Uint8Array) {
  if (type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  if (type === "image/webp") {
    return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
      && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

export async function uploadVideoThumbnailAction(formData: FormData): Promise<
  { success: true; mediaId: string } | { success: false; message: string }
> {
  await requireStaffRole(mediaStaffRoles, "/admin");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size < 1 || file.size > maxImageBytes) {
    return { success: false, message: "Choose an image no larger than 10 MB." };
  }
  const extension = imageTypes.get(file.type);
  if (!extension) return { success: false, message: "Choose a JPEG, PNG, or WebP thumbnail." };
  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!hasExpectedSignature(file.type, signature)) {
    return { success: false, message: "The selected file does not match its image format." };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { success: false, message: "Your staff session could not be verified. Sign in again and retry." };
  }

  const mediaId = randomUUID();
  const storagePath = `matches/${authData.user.id}/${randomUUID()}.${extension}`;
  const { data: uploaded, error: uploadError } = await supabase.storage
    .from("efcc-media")
    .upload(storagePath, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
  if (uploadError) return { success: false, message: `Thumbnail upload failed: ${uploadError.message}` };

  const { error: insertError } = await supabase.from("media_items").insert({
    id: mediaId,
    title: file.name.slice(0, 160) || "Video thumbnail",
    media_type: "image",
    category: "Video Thumbnail",
    asset_url: `/api/video-thumbnails/${mediaId}`,
    storage_path: uploaded.path,
    uploaded_by: authData.user.id,
    published: false,
    usage_scope: "video_thumbnail",
  });
  if (insertError) {
    const { error: cleanupError } = await supabase.storage.from("efcc-media").remove([uploaded.path]);
    console.error("Could not save uploaded video thumbnail metadata.", insertError);
    return {
      success: false,
      message: `Thumbnail metadata could not be saved: ${insertError.message}${cleanupError ? ` Storage cleanup also failed: ${cleanupError.message}` : " The uploaded object was removed."}`,
    };
  }

  return { success: true, mediaId };
}
