"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireStaffRole } from "@/lib/auth/require-staff-role";
import { requireStoreRole } from "@/lib/auth/require-store-role";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/news/validation";
import { optimizeTeamPhoto } from "@/lib/media/team-photo-optimization";
import {
  canCleanupOwnedDraftMedia,
  getImageExtension,
  getModuleMediaScope,
  hasExpectedImageSignature,
  isUploadModule,
  MAX_IMAGE_UPLOAD_BYTES,
  uploadModuleRoles,
  type ModuleMediaScope
} from "@/lib/media/upload-validation";

export type SharedMediaUploadState = {
  status: "idle" | "success" | "error";
  message: string;
  mediaId?: string;
  assetUrl?: string;
  previewUrl?: string;
};

function refreshPlayerPhotoPaths(playerId: string, slug: string) {
  revalidatePath("/admin/team");
  revalidatePath(`/admin/team/${playerId}/edit`);
  revalidatePath("/team");
  revalidatePath("/team/former");
  revalidatePath("/first-team");
  revalidatePath(`/team/${slug}`);
}

function refreshStaffPhotoPaths(memberId: string, slug: string) {
  revalidatePath("/admin/team/staff");
  revalidatePath(`/admin/team/staff/${memberId}/edit`);
  revalidatePath("/team");
  revalidatePath(`/team/staff/${slug}`);
}

function refreshClubMediaPaths(officialSlug?: string) {
  revalidatePath("/club");
  revalidatePath("/club/leadership");
  revalidatePath("/honours");
  revalidatePath("/admin/club");
  revalidatePath("/admin/club/leadership");
  revalidatePath("/admin/club/history");
  revalidatePath("/admin/honours");
  if (officialSlug) revalidatePath(`/club/leadership/${officialSlug}`);
}

async function cleanupModuleUpload({
  supabase,
  mediaId,
  storagePath,
  userId,
  scope
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  mediaId: string;
  storagePath: string;
  userId: string;
  scope: ModuleMediaScope;
}) {
  try {
    const { data: media, error: lookupError } = await supabase
      .from("media_items")
      .select("id,storage_path,uploaded_by,published,usage_scope")
      .eq("id", mediaId)
      .maybeSingle();

    if (lookupError) {
      console.error("Could not verify uploaded media before cleanup.", lookupError);
      return { success: false, message: `Media cleanup could not be verified: ${lookupError.message}` };
    }

    if (media) {
      if (!canCleanupOwnedDraftMedia(media, { storagePath, userId, scope })) {
        return { success: false, message: "The upload is no longer an owned, unpublished module asset; it was retained." };
      }

      const { data: deletedMedia, error: deleteError } = await supabase
        .from("media_items")
        .delete()
        .eq("id", mediaId)
        .eq("storage_path", storagePath)
        .eq("uploaded_by", userId)
        .eq("usage_scope", scope)
        .eq("published", false)
        .select("id")
        .maybeSingle();

      if (deleteError) {
        console.error("Could not delete the unassociated module media record.", deleteError);
        return { success: false, message: `The media record could not be removed: ${deleteError.message}` };
      }
      if (!deletedMedia) {
        return { success: false, message: "The media record is still associated with content and was retained." };
      }
    }

    const { error: storageError } = await supabase.storage.from("efcc-media").remove([storagePath]);
    if (storageError) {
      console.error("Could not remove an unregistered module upload.", { storagePath, storageError });
      return { success: false, message: `The Storage object could not be removed: ${storageError.message}` };
    }

    return { success: true, message: "" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown cleanup error.";
    console.error("Module media cleanup did not complete.", { mediaId, storagePath, error });
    return { success: false, message };
  }
}

export async function uploadModuleMediaAction(
  _previousState: SharedMediaUploadState,
  formData: FormData
): Promise<SharedMediaUploadState> {
  const moduleName = formData.get("module");
  if (!isUploadModule(moduleName)) {
    return { status: "error", message: "This upload module is not supported." };
  }
  const articleIdValue = formData.get("articleId");
  const articleId = typeof articleIdValue === "string" && articleIdValue ? articleIdValue : null;
  if (articleId && !isUuid(articleId)) {
    return { status: "error", message: "The article identifier is invalid." };
  }
  const playerIdValue = formData.get("playerId");
  const playerId = typeof playerIdValue === "string" && playerIdValue ? playerIdValue : null;
  const teamStaffIdValue = formData.get("teamStaffId");
  const teamStaffId = typeof teamStaffIdValue === "string" && teamStaffIdValue ? teamStaffIdValue : null;
  const clubOfficialIdValue = formData.get("clubOfficialId");
  const clubOfficialId = typeof clubOfficialIdValue === "string" && clubOfficialIdValue ? clubOfficialIdValue : null;
  const clubMilestoneIdValue = formData.get("clubMilestoneId");
  const clubMilestoneId = typeof clubMilestoneIdValue === "string" && clubMilestoneIdValue ? clubMilestoneIdValue : null;
  const trophyIdValue = formData.get("trophyId");
  const trophyId = typeof trophyIdValue === "string" && trophyIdValue ? trophyIdValue : null;
  if (
    (moduleName === "team" && (
      Number(Boolean(playerId)) + Number(Boolean(teamStaffId)) !== 1
      || (playerId !== null && !isUuid(playerId))
      || (teamStaffId !== null && !isUuid(teamStaffId))
    ))
    || (moduleName !== "team" && (playerId || teamStaffId))
    || (moduleName === "club" && (
      Number(Boolean(clubOfficialId)) + Number(Boolean(clubMilestoneId)) !== 1
      || (clubOfficialId !== null && !isUuid(clubOfficialId))
      || (clubMilestoneId !== null && !isUuid(clubMilestoneId))
      || Boolean(trophyId)
    ))
    || (moduleName === "honours" && (
      !trophyId || !isUuid(trophyId) || Boolean(clubOfficialId) || Boolean(clubMilestoneId)
    ))
    || (!["club", "honours"].includes(moduleName) && (clubOfficialId || clubMilestoneId || trophyId))
  ) {
    return { status: "error", message: "Select one valid content profile for this photograph." };
  }

  if (moduleName === "store") {
    await requireStoreRole("/admin");
  } else {
    await requireStaffRole(uploadModuleRoles[moduleName], "/admin");
  }
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Choose an image before uploading." };
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return { status: "error", message: "The image must be 10 MB or smaller." };
  }

  const extension = getImageExtension(file.type);
  if (!extension) return { status: "error", message: "Choose a JPEG, PNG, or WebP image." };
  const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!hasExpectedImageSignature(file.type, signature)) {
    return { status: "error", message: "The selected file does not match its image format." };
  }

  const supabase = await createClient();
  const mediaScope = getModuleMediaScope(moduleName, {
    teamStaff: Boolean(teamStaffId),
    clubOfficial: Boolean(clubOfficialId)
  });
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { status: "error", message: "Your staff session could not be verified. Sign in again and retry." };
  }

  let previousPlayerPhotoId: string | null = null;
  let playerSlug: string | null = null;
  let previousTeamStaffPhotoId: string | null = null;
  let teamStaffSlug: string | null = null;
  if (moduleName === "team" && playerId) {
    const { data: player, error: playerError } = await supabase
      .from("players")
      .select("id,photo_media_id,slug")
      .eq("id", playerId)
      .is("archived_at", null)
      .maybeSingle();
    if (playerError) {
      console.error("Could not verify the player before uploading a photograph.", playerError);
      return { status: "error", message: `The player could not be verified: ${playerError.message}` };
    }
    if (!player) return { status: "error", message: "The player was not found or is archived." };
    previousPlayerPhotoId = player.photo_media_id;
    playerSlug = player.slug;
  }
  if (moduleName === "team" && teamStaffId) {
    const { data: member, error: memberError } = await supabase
      .from("team_staff")
      .select("id,photo_media_id,slug")
      .eq("id", teamStaffId)
      .maybeSingle();
    if (memberError) {
      console.error("Could not verify the staff profile before uploading a portrait.", memberError);
      return { status: "error", message: `The staff profile could not be verified: ${memberError.message}` };
    }
    if (!member) return { status: "error", message: "The staff profile was not found." };
    previousTeamStaffPhotoId = member.photo_media_id;
    teamStaffSlug = member.slug;
  }
  if (moduleName === "club" && clubOfficialId) {
    const { data, error } = await supabase
      .from("club_officials")
      .select("id")
      .eq("id", clubOfficialId)
      .maybeSingle();
    if (error) return { status: "error", message: `The club official could not be verified: ${error.message}` };
    if (!data) return { status: "error", message: "The club official was not found." };
  }
  if (moduleName === "club" && clubMilestoneId) {
    const { data, error } = await supabase
      .from("club_history_milestones")
      .select("id")
      .eq("id", clubMilestoneId)
      .maybeSingle();
    if (error) return { status: "error", message: `The club milestone could not be verified: ${error.message}` };
    if (!data) return { status: "error", message: "The club milestone was not found." };
  }
  if (moduleName === "honours" && trophyId) {
    const { data, error } = await supabase
      .from("trophies")
      .select("id")
      .eq("id", trophyId)
      .maybeSingle();
    if (error) return { status: "error", message: `The achievement could not be verified: ${error.message}` };
    if (!data) return { status: "error", message: "The achievement was not found." };
  }

  const mediaId = randomUUID();
  let uploadBody: File | Buffer = file;
  let uploadContentType = file.type;
  let uploadExtension = extension;

  if (moduleName === "team") {
    try {
      uploadBody = await optimizeTeamPhoto(Buffer.from(await file.arrayBuffer()));
    } catch (error) {
      console.error("Could not optimize a team profile photo.", error);
      return { status: "error", message: "The team photo could not be optimized. Try another JPEG, PNG, or WebP image." };
    }
    uploadContentType = "image/webp";
    uploadExtension = "webp";
  }

  const storagePath = `${moduleName}/${authData.user.id}/${randomUUID()}.${uploadExtension}`;
  const { data: uploaded, error: uploadError } = await supabase.storage
    .from("efcc-media")
    .upload(storagePath, uploadBody, {
      cacheControl: moduleName === "team" ? "31536000" : "3600",
      contentType: uploadContentType,
      upsert: false
    });
  if (uploadError) return { status: "error", message: `Image upload failed: ${uploadError.message}` };

  const { error: insertError } = await supabase
    .from("media_items")
    .insert({
      id: mediaId,
      title: file.name,
      media_type: "image",
      category: moduleName === "news" ? "General Club Photography" : moduleName === "team" ? "First Team" : null,
      asset_url: mediaScope === "news_content"
        ? `/api/news-media/${mediaId}`
        : ["player_photo", "team_staff_photo"].includes(mediaScope)
          ? `/api/team-media/${mediaId}`
          : ["club_content", "club_official_photo", "club_history_photo", "honour_photo"].includes(mediaScope)
            ? `/api/club-media/${mediaId}`
            : `/api/media/${mediaId}`,
      storage_path: uploaded.path,
      uploaded_by: authData.user.id,
      published: false,
      usage_scope: mediaScope
    });

  if (insertError) {
    console.error("Could not save module media metadata.", insertError);
    const cleanup = await cleanupModuleUpload({
      supabase,
      mediaId,
      storagePath: uploaded.path,
      userId: authData.user.id,
      scope: mediaScope
    });
    return {
      status: "error",
      message: `Image metadata could not be saved: ${insertError.message}${cleanup.success ? "" : ` Cleanup also failed: ${cleanup.message}`}`
    };
  }

  const { data: signed, error: signedError } = await supabase.storage
    .from("efcc-media")
    .createSignedUrl(uploaded.path, 300);
  if (signedError || !signed?.signedUrl) {
    const cleanup = await cleanupModuleUpload({
      supabase,
      mediaId,
      storagePath: uploaded.path,
      userId: authData.user.id,
      scope: mediaScope
    });
    console.error("Could not create an admin preview for uploaded media.", signedError);
    return {
      status: "error",
      message: `${signedError ? `The image uploaded but its preview could not be created: ${signedError.message}` : "The image uploaded but its preview could not be created."}${cleanup.success ? "" : ` Cleanup also failed: ${cleanup.message}`}`
    };
  }

  if (moduleName === "team" && playerId) {
    const playerPhotoUrl = `/api/team-media/${mediaId}`;
    const { data: associatedPlayer, error: associationError } = await supabase
      .from("players")
      .update({
        photo_media_id: mediaId,
        photo_url: playerPhotoUrl,
        photo_position_x: null,
        photo_position_y: null,
        photo_zoom: null,
        updated_at: new Date().toISOString()
      })
      .eq("id", playerId)
      .is("archived_at", null)
      .select("id")
      .maybeSingle();

    if (associationError || !associatedPlayer) {
      const { data: verifiedPlayer, error: verifyError } = await supabase
        .from("players")
        .select("photo_media_id")
        .eq("id", playerId)
        .maybeSingle();
      if (!verifyError && verifiedPlayer?.photo_media_id === mediaId) {
        if (playerSlug) refreshPlayerPhotoPaths(playerId, playerSlug);
        return {
          status: "success",
          message: `Player photograph uploaded successfully and associated with the profile. If it is a draft, publish the profile to make it public.${previousPlayerPhotoId ? " The previous private photo was retained." : ""}`,
          mediaId,
          assetUrl: playerPhotoUrl,
          previewUrl: signed.signedUrl
        };
      }
      const cleanup = await cleanupModuleUpload({
        supabase,
        mediaId,
        storagePath: uploaded.path,
        userId: authData.user.id,
        scope: "player_photo"
      });
      if (verifyError) {
        console.error("Could not verify the player photograph association.", verifyError);
        return {
          status: "error",
          message: `The photograph association could not be verified. The uploaded media was retained.${cleanup.success ? "" : ` Cleanup: ${cleanup.message}`}`
        };
      }
      console.error("Could not associate the uploaded photograph with its player.", associationError);
      return {
        status: "error",
        message: `The photograph could not be associated with the player.${cleanup.success ? "" : ` Cleanup also failed: ${cleanup.message}`}`
      };
    }

    if (playerSlug) refreshPlayerPhotoPaths(playerId, playerSlug);
    return {
      status: "success",
      message: `Player photograph uploaded successfully and associated with the profile. If it is a draft, publish the profile to make it public.${previousPlayerPhotoId ? " The previous private photo was retained." : ""}`,
      mediaId,
      assetUrl: playerPhotoUrl,
      previewUrl: signed.signedUrl
    };
  }

  if (moduleName === "team" && teamStaffId) {
    const staffPhotoUrl = `/api/team-media/${mediaId}`;
    const { data: associatedMember, error: associationError } = await supabase
      .from("team_staff")
      .update({
        photo_media_id: mediaId,
        photo_url: staffPhotoUrl,
        photo_position_x: null,
        photo_position_y: null,
        photo_zoom: null,
        updated_at: new Date().toISOString()
      })
      .eq("id", teamStaffId)
      .select("id")
      .maybeSingle();

    if (associationError || !associatedMember) {
      const { data: verifiedMember, error: verifyError } = await supabase
        .from("team_staff")
        .select("photo_media_id")
        .eq("id", teamStaffId)
        .maybeSingle();
      if (!verifyError && verifiedMember?.photo_media_id === mediaId) {
        if (teamStaffSlug) refreshStaffPhotoPaths(teamStaffId, teamStaffSlug);
        return {
          status: "success",
          message: `Staff portrait uploaded successfully and associated with the profile. If it is a draft, publish the profile to make it public.${previousTeamStaffPhotoId ? " The previous private portrait was retained." : ""}`,
          mediaId,
          assetUrl: staffPhotoUrl,
          previewUrl: signed.signedUrl
        };
      }

      const cleanup = await cleanupModuleUpload({
        supabase,
        mediaId,
        storagePath: uploaded.path,
        userId: authData.user.id,
        scope: "team_staff_photo"
      });
      if (verifyError) {
        console.error("Could not verify the staff portrait association.", verifyError);
        return {
          status: "error",
          message: `The portrait association could not be verified. The uploaded media was retained.${cleanup.success ? "" : ` Cleanup: ${cleanup.message}`}`
        };
      }
      console.error("Could not associate the uploaded portrait with its staff profile.", associationError);
      return {
        status: "error",
        message: `The portrait could not be associated with the staff profile.${cleanup.success ? "" : ` Cleanup also failed: ${cleanup.message}`}`
      };
    }

    if (teamStaffSlug) refreshStaffPhotoPaths(teamStaffId, teamStaffSlug);
    return {
      status: "success",
      message: `Staff portrait uploaded successfully and associated with the profile. If it is a draft, publish the profile to make it public.${previousTeamStaffPhotoId ? " The previous private portrait was retained." : ""}`,
      mediaId,
      assetUrl: staffPhotoUrl,
      previewUrl: signed.signedUrl
    };
  }

  if (
    (moduleName === "club" && (clubOfficialId || clubMilestoneId))
    || (moduleName === "honours" && trophyId)
  ) {
    const assetUrl = `/api/club-media/${mediaId}`;
    let associationError: { message: string } | null = null;
    let officialSlug: string | null = null;

    if (clubOfficialId) {
      const { data: official, error } = await supabase
        .from("club_officials")
        .update({ portrait_media_id: mediaId, updated_at: new Date().toISOString() })
        .eq("id", clubOfficialId)
        .select("id,slug")
        .maybeSingle();
      if (error || !official) {
        const { data: verified, error: verifyError } = await supabase
          .from("club_officials")
          .select("portrait_media_id,slug")
          .eq("id", clubOfficialId)
          .maybeSingle();
        if (!verifyError && verified?.portrait_media_id === mediaId) {
          officialSlug = verified.slug;
        } else {
          associationError = error ?? new Error("The portrait was not associated with the official.");
          if (verifyError) associationError = verifyError;
        }
      } else {
        officialSlug = official.slug;
      }
    } else if (clubMilestoneId) {
      const { data: latestPhoto, error: orderError } = await supabase
        .from("club_history_media")
        .select("display_order")
        .eq("milestone_id", clubMilestoneId)
        .order("display_order", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (orderError) {
        associationError = orderError;
      } else {
        const { data: photo, error } = await supabase
          .from("club_history_media")
          .insert({
            milestone_id: clubMilestoneId,
            media_id: mediaId,
            caption: "",
            alt_text: (file.name || "Club historical photograph").slice(0, 300),
            display_order: (latestPhoto?.display_order ?? -1) + 1
          })
          .select("id")
          .maybeSingle();
        if (error || !photo) {
          const { data: verified, error: verifyError } = await supabase
            .from("club_history_media")
            .select("id")
            .eq("milestone_id", clubMilestoneId)
            .eq("media_id", mediaId)
            .maybeSingle();
          if (!verifyError && verified) {
            associationError = null;
          } else {
            associationError = error ?? verifyError ?? new Error("The photograph was not associated with the milestone.");
          }
        }
      }
    } else if (trophyId) {
      const { data: trophy, error } = await supabase
        .from("trophies")
        .update({ photo_media_id: mediaId })
        .eq("id", trophyId)
        .select("id")
        .maybeSingle();
      if (error || !trophy) {
        const { data: verified, error: verifyError } = await supabase
          .from("trophies")
          .select("photo_media_id")
          .eq("id", trophyId)
          .maybeSingle();
        if (verifyError || verified?.photo_media_id !== mediaId) {
          associationError = error ?? verifyError ?? new Error("The image was not associated with the achievement.");
        }
      }
    }

    if (associationError) {
      console.error("Could not associate uploaded club content media.", associationError);
      const cleanup = await cleanupModuleUpload({
        supabase,
        mediaId,
        storagePath: uploaded.path,
        userId: authData.user.id,
        scope: mediaScope
      });
      return {
        status: "error",
        message: `The image could not be associated with the club content: ${associationError.message}${cleanup.success ? "" : ` Cleanup also failed: ${cleanup.message}`}`
      };
    }

    refreshClubMediaPaths(officialSlug ?? undefined);
    return {
      status: "success",
      message: "Club image uploaded and associated with the selected profile.",
      mediaId,
      assetUrl,
      previewUrl: signed.signedUrl
    };
  }

  if (moduleName === "news" && articleId) {
    const { data: article, error: articleError } = await supabase
      .from("news")
      .select("id")
      .eq("id", articleId)
      .maybeSingle();
    if (articleError || !article) {
      const cleanup = await cleanupModuleUpload({
        supabase,
        mediaId,
        storagePath: uploaded.path,
        userId: authData.user.id,
        scope: "news_content"
      });
      return {
        status: "error",
        message: articleError
          ? `The image uploaded but the article could not be verified: ${articleError.message}${cleanup.success ? "" : ` Cleanup also failed: ${cleanup.message}`}`
          : `The image uploaded but the article could not be found.${cleanup.success ? "" : ` Cleanup also failed: ${cleanup.message}`}`
      };
    }

    const { error: attachmentError } = await supabase
      .from("news_media_attachments")
      .upsert(
        { news_id: articleId, media_id: mediaId },
        { onConflict: "news_id,media_id", ignoreDuplicates: true }
      );
    if (attachmentError) {
      console.error("Could not authorize the uploaded News image.", attachmentError);
      const cleanup = await cleanupModuleUpload({
        supabase,
        mediaId,
        storagePath: uploaded.path,
        userId: authData.user.id,
        scope: "news_content"
      });
      return {
        status: "error",
        message: `The image could not be authorized for News: ${attachmentError.message}${cleanup.success ? "" : ` Cleanup also failed: ${cleanup.message}`}`
      };
    }

    return {
      status: "success",
      message: "Image uploaded and authorized for this article. Save the article to keep its placement in the content.",
      mediaId,
      assetUrl: `/api/news-media/${mediaId}`,
      previewUrl: signed.signedUrl
    };
  }

  const assetUrl = moduleName === "news"
    ? `/api/news-media/${mediaId}`
    : `/api/admin/news-media/${mediaId}`;

  return {
    status: "success",
    message: moduleName === "news"
      ? "Image uploaded. Save the article to attach it to News content."
      : "Image uploaded. It was not added to the public Media Library.",
    mediaId,
    assetUrl,
    previewUrl: signed.signedUrl
  };
}
