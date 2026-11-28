"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { parsePlayerInput, type PlayerSaveIntent } from "@/lib/team/validation";
import { createClient } from "@/lib/supabase/server";

export type PlayerSaveState = {
  status: "idle" | "error";
  message: string;
};

function playerSaveError(intent: FormDataEntryValue | null, message: string): PlayerSaveState {
  return {
    status: "error",
    message: intent === "publish" ? `Player profile was not published. ${message}` : message
  };
}

function isPublishedRecord(record: { publication_status: string; published_at: string | null }) {
  if (record.publication_status !== "published" || !record.published_at) return false;
  return Date.parse(record.published_at) <= Date.now();
}

function refreshPlayerPaths(slug?: string) {
  revalidatePath("/admin/team");
  revalidatePath("/admin/team/new");
  revalidatePath("/team");
  revalidatePath("/team/former");
  revalidatePath("/first-team");
  if (slug) revalidatePath(`/team/${slug}`);
}

async function savePlayerProfile(
  formData: FormData,
  selectedIntent: PlayerSaveIntent
): Promise<PlayerSaveState> {
  formData.set("intent", selectedIntent);
  await requireStaffRole(newsStaffRoles, "/admin");

  const intent = formData.get("intent");
  if (process.env.NODE_ENV === "development") {
    console.info("[players] Server Action received intent:", intent);
  }
  const parsed = parsePlayerInput(formData);
  if (!parsed.success) return playerSaveError(intent, parsed.message);
  const input = parsed.data;
  if (input.intent === "publish" && input.rosterStatus === "needs_review") {
    return playerSaveError(intent, "Classify the player as current or former first.");
  }
  if (input.intent === "publish" && !input.squadGroup) {
    return playerSaveError(intent, "Assign the player to a squad section first.");
  }

  const supabase = await createClient();
  const now = new Date().toISOString();
  let playerId = input.id;
  let previousSlug: string | null = null;
  let publicationStatus: "draft" | "published" = input.intent === "publish" ? "published" : "draft";
  let publishedAt: string | null = publicationStatus === "published" ? now : null;

  if (input.id) {
    const { data: existing, error: existingError } = await supabase
      .from("players")
      .select("slug,publication_status,published_at")
      .eq("id", input.id)
      .maybeSingle();
    if (existingError) return playerSaveError(intent, `The player could not be loaded: ${existingError.message}`);
    if (!existing) return playerSaveError(intent, "The player was not found or you do not have permission to edit it.");

    previousSlug = existing.slug;
    publicationStatus = input.rosterStatus === "needs_review"
      ? "draft"
      : input.intent === "publish"
        ? "published"
        : input.intent === "draft"
          ? "draft"
          : existing.publication_status;
    publishedAt = publicationStatus === "published"
      ? input.intent === "publish" ? now : existing.published_at ?? now
      : null;

    const { data, error } = await supabase
      .from("players")
      .update({
        full_name: input.fullName,
        slug: input.slug,
        shirt_number: input.shirtNumber,
        position: input.position,
        nationality: input.nationality,
        biography: input.biography,
        roster_status: input.rosterStatus,
        squad_group: input.squadGroup,
        is_active: input.rosterStatus === "current",
        publication_status: publicationStatus,
        published_at: publishedAt,
        updated_at: now
      })
      .eq("id", input.id)
      .select("id,slug,publication_status,published_at")
      .maybeSingle();

    if (error) {
      if (error.code === "23505") return playerSaveError(intent, "That profile slug is already in use.");
      console.error("Could not save the player.", error);
      return playerSaveError(intent, `The player could not be saved: ${error.message}`);
    }
    if (!data) return playerSaveError(intent, "The player was not saved. Check access and try again.");
    if (input.intent === "publish" && !isPublishedRecord(data)) {
      return playerSaveError(intent, "The database did not confirm a published status and valid publication time.");
    }
    playerId = data.id;
  } else {
    const { data, error } = await supabase
      .from("players")
      .insert({
        full_name: input.fullName,
        slug: input.slug,
        shirt_number: input.shirtNumber,
        position: input.position,
        nationality: input.nationality,
        biography: input.biography,
        roster_status: input.rosterStatus,
        squad_group: input.squadGroup,
        is_active: input.rosterStatus === "current",
        publication_status: publicationStatus,
        published_at: publishedAt,
        updated_at: now
      })
      .select("id,slug,publication_status,published_at")
      .maybeSingle();

    if (error) {
      if (error.code === "23505") return playerSaveError(intent, "That profile slug is already in use.");
      console.error("Could not create the player.", error);
      return playerSaveError(intent, `The player could not be created: ${error.message}`);
    }
    if (!data) return playerSaveError(intent, "The player was not created. Check access and try again.");
    if (input.intent === "publish" && !isPublishedRecord(data)) {
      return playerSaveError(intent, "The database did not confirm a published status and valid publication time.");
    }
    playerId = data.id;
  }

  if (!playerId) return playerSaveError(intent, "The player record could not be identified after saving.");

  refreshPlayerPaths(previousSlug ?? undefined);
  refreshPlayerPaths(input.slug);

  if (input.intent === "publish") redirect("/admin/team/new?notice=published");
  redirect(`/admin/team/${playerId}/edit?notice=saved`);
}

export async function savePlayerAction(
  _previousState: PlayerSaveState,
  formData: FormData
): Promise<PlayerSaveState> {
  return savePlayerProfile(formData, "save");
}

export async function savePlayerDraftAction(
  _previousState: PlayerSaveState,
  formData: FormData
): Promise<PlayerSaveState> {
  return savePlayerProfile(formData, "draft");
}

export async function publishPlayerAction(
  _previousState: PlayerSaveState,
  formData: FormData
): Promise<PlayerSaveState> {
  return savePlayerProfile(formData, "publish");
}

async function readPlayerId(formData: FormData) {
  const id = formData.get("id");
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    redirect("/admin/team?notice=invalid");
  }
  return id;
}

export async function removePlayerPhotoAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await readPlayerId(formData);
  const supabase = await createClient();
  const { data: player, error: readError } = await supabase
    .from("players")
    .select("slug")
    .eq("id", id)
    .maybeSingle();
  if (readError) {
    console.error("Could not load the player before removing its photograph.", readError);
    redirect(`/admin/team/${id}/edit?notice=photo-error`);
  }
  if (!player) redirect("/admin/team?notice=not-found");

  const { data: updated, error: updateError } = await supabase
    .from("players")
    .update({
      photo_media_id: null,
      photo_url: null,
      photo_position_x: null,
      photo_position_y: null,
      photo_zoom: null,
      updated_at: new Date().toISOString()
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    console.error("Could not remove the player photograph association.", updateError);
    redirect(`/admin/team/${id}/edit?notice=photo-error`);
  }

  refreshPlayerPaths(player.slug);
  redirect(`/admin/team/${id}/edit?notice=photo-removed`);
}

export async function archivePlayerAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await readPlayerId(formData);
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    if (authError) console.error("Could not verify the staff member archiving the player.", authError);
    redirect("/admin/team?notice=archive-error");
  }
  const timestamp = new Date().toISOString();
  const { data: player, error: readError } = await supabase
    .from("players")
    .select("slug")
    .eq("id", id)
    .is("archived_at", null)
    .maybeSingle();

  if (readError) {
    console.error("Could not load the player before archiving.", readError);
    redirect("/admin/team?notice=archive-error");
  }
  if (!player) redirect("/admin/team?notice=not-found");

  const { data, error } = await supabase
    .from("players")
    .update({
      archived_at: timestamp,
      archived_by: authData.user.id,
      updated_at: timestamp
    })
    .eq("id", id)
    .is("archived_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Could not archive the player.", error);
    redirect("/admin/team?notice=archive-error");
  }
  if (!data) redirect("/admin/team?notice=not-found");

  refreshPlayerPaths(player.slug);
  redirect("/admin/team?notice=archived");
}

export async function restorePlayerAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await readPlayerId(formData);
  const supabase = await createClient();
  const { data: player, error: readError } = await supabase
    .from("players")
    .select("slug")
    .eq("id", id)
    .not("archived_at", "is", null)
    .maybeSingle();

  if (readError) {
    console.error("Could not load the player before restoring.", readError);
    redirect("/admin/team?notice=restore-error");
  }
  if (!player) redirect("/admin/team?notice=not-found");

  const { data, error } = await supabase
    .from("players")
    .update({ archived_at: null, archived_by: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .not("archived_at", "is", null)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Could not restore the player.", error);
    redirect("/admin/team?notice=restore-error");
  }
  if (!data) redirect("/admin/team?notice=not-found");

  refreshPlayerPaths(player.slug);
  redirect("/admin/team?notice=restored");
}

export async function deletePlayerAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await readPlayerId(formData);
  const supabase = await createClient();
  const { data: player, error: readError } = await supabase
    .from("players")
    .select("slug")
    .eq("id", id)
    .maybeSingle();

  if (readError) {
    console.error("Could not load the player before deleting the profile.", readError);
    redirect("/admin/team?notice=delete-error");
  }
  if (!player) redirect("/admin/team?notice=not-found");

  const { data: deleted, error } = await supabase
    .from("players")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Could not permanently delete the player profile.", error);
    redirect("/admin/team?notice=delete-error");
  }
  if (!deleted) redirect("/admin/team?notice=not-found");

  refreshPlayerPaths(player.slug);
  redirect("/admin/team?notice=deleted");
}
