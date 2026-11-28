"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { createClient } from "@/lib/supabase/server";
import { parseTeamStaffInput, type TeamStaffSaveIntent } from "@/lib/team/staff-validation";
import { isUuid } from "@/lib/news/validation";

export type TeamStaffSaveState = {
  status: "idle" | "error";
  message: string;
};

function staffSaveError(intent: FormDataEntryValue | null, message: string): TeamStaffSaveState {
  return {
    status: "error",
    message: intent === "publish" ? `Staff profile was not published. ${message}` : message
  };
}

function isPublishedRecord(record: { publication_status: string; published_at: string | null }) {
  if (record.publication_status !== "published" || !record.published_at) return false;
  return Date.parse(record.published_at) <= Date.now();
}

function refreshTeamStaffPaths(slug?: string) {
  revalidatePath("/admin/team");
  revalidatePath("/admin/team/staff");
  revalidatePath("/admin/team/staff/new");
  revalidatePath("/team");
  if (slug) revalidatePath(`/team/staff/${slug}`);
}

async function saveTeamStaffProfile(
  formData: FormData,
  selectedIntent: TeamStaffSaveIntent
): Promise<TeamStaffSaveState> {
  formData.set("intent", selectedIntent);
  await requireStaffRole(newsStaffRoles, "/admin");

  const intent = formData.get("intent");
  if (process.env.NODE_ENV === "development") {
    console.info("[team-staff] Server Action received intent:", intent);
  }
  const parsed = parseTeamStaffInput(formData);
  if (!parsed.success) return staffSaveError(intent, parsed.message);
  const input = parsed.data;
  const supabase = await createClient();
  const now = new Date().toISOString();
  let publicationStatus: "draft" | "published" = input.intent === "publish" ? "published" : "draft";
  let publishedAt: string | null = publicationStatus === "published" ? now : null;
  let previousSlug: string | null = null;
  let profileId: string | null = input.id;

  if (input.id) {
    const { data: existing, error: existingError } = await supabase
      .from("team_staff")
      .select("slug,publication_status,published_at")
      .eq("id", input.id)
      .maybeSingle();
    if (existingError) return staffSaveError(intent, `The profile could not be loaded: ${existingError.message}`);
    if (!existing) return staffSaveError(intent, "The profile was not found or you do not have permission to edit it.");

    previousSlug = existing.slug;
    publicationStatus = input.intent === "publish"
      ? "published"
      : input.intent === "draft"
        ? "draft"
        : existing.publication_status;
    publishedAt = publicationStatus === "published"
      ? input.intent === "publish" ? now : existing.published_at ?? now
      : null;

    const { data, error } = await supabase
      .from("team_staff")
      .update({
        full_name: input.fullName,
        slug: input.slug,
        role_title: input.roleTitle,
        biography: input.biography,
        display_order: input.displayOrder,
        publication_status: publicationStatus,
        published_at: publishedAt,
        updated_at: now
      })
      .eq("id", input.id)
      .select("id,publication_status,published_at")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") return staffSaveError(intent, "That profile slug is already in use.");
      console.error("Could not save the team staff profile.", error);
      return staffSaveError(intent, `The profile could not be saved: ${error.message}`);
    }
    if (!data) return staffSaveError(intent, "The profile was not saved. Check access and try again.");
    if (input.intent === "publish" && !isPublishedRecord(data)) {
      return staffSaveError(intent, "The database did not confirm a published status and valid publication time.");
    }
    profileId = data.id;
  } else {
    const { data, error } = await supabase
      .from("team_staff")
      .insert({
        full_name: input.fullName,
        slug: input.slug,
        role_title: input.roleTitle,
        biography: input.biography,
        display_order: input.displayOrder,
        publication_status: publicationStatus,
        published_at: publishedAt,
        updated_at: now
      })
      .select("id,publication_status,published_at")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") return staffSaveError(intent, "That profile slug is already in use.");
      console.error("Could not create the team staff profile.", error);
      return staffSaveError(intent, `The profile could not be created: ${error.message}`);
    }
    if (!data) return staffSaveError(intent, "The profile was not created. Check access and try again.");
    if (input.intent === "publish" && !isPublishedRecord(data)) {
      return staffSaveError(intent, "The database did not confirm a published status and valid publication time.");
    }
    profileId = data.id;
  }

  if (!profileId) return staffSaveError(intent, "The profile could not be identified after saving.");
  refreshTeamStaffPaths(previousSlug ?? undefined);
  refreshTeamStaffPaths(input.slug);
  if (input.intent === "publish") redirect("/admin/team/staff/new?notice=published");
  redirect(`/admin/team/staff/${profileId}/edit?notice=saved`);
}

export async function saveTeamStaffAction(
  _previousState: TeamStaffSaveState,
  formData: FormData
): Promise<TeamStaffSaveState> {
  return saveTeamStaffProfile(formData, "save");
}

export async function saveTeamStaffDraftAction(
  _previousState: TeamStaffSaveState,
  formData: FormData
): Promise<TeamStaffSaveState> {
  return saveTeamStaffProfile(formData, "draft");
}

export async function publishTeamStaffAction(
  _previousState: TeamStaffSaveState,
  formData: FormData
): Promise<TeamStaffSaveState> {
  return saveTeamStaffProfile(formData, "publish");
}

async function readTeamStaffId(formData: FormData) {
  const id = formData.get("id");
  if (typeof id !== "string" || !isUuid(id)) redirect("/admin/team/staff?notice=invalid");
  return id;
}

export async function removeTeamStaffPhotoAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await readTeamStaffId(formData);
  const supabase = await createClient();
  const { data: member, error: readError } = await supabase
    .from("team_staff")
    .select("slug")
    .eq("id", id)
    .maybeSingle();
  if (readError) {
    console.error("Could not load the staff profile before removing its photograph.", readError);
    redirect(`/admin/team/staff/${id}/edit?notice=photo-error`);
  }
  if (!member) redirect("/admin/team/staff?notice=not-found");

  const { data: updated, error } = await supabase
    .from("team_staff")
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
  if (error || !updated) {
    console.error("Could not remove the team staff photograph association.", error);
    redirect(`/admin/team/staff/${id}/edit?notice=photo-error`);
  }

  refreshTeamStaffPaths(member.slug);
  redirect(`/admin/team/staff/${id}/edit?notice=photo-removed`);
}

export async function deleteTeamStaffAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await readTeamStaffId(formData);
  const supabase = await createClient();
  const { data: member, error: readError } = await supabase
    .from("team_staff")
    .select("slug")
    .eq("id", id)
    .maybeSingle();
  if (readError) {
    console.error("Could not load the team staff profile before deletion.", readError);
    redirect("/admin/team/staff?notice=delete-error");
  }
  if (!member) redirect("/admin/team/staff?notice=not-found");

  const { data: deleted, error } = await supabase
    .from("team_staff")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Could not permanently delete the team staff profile.", error);
    redirect("/admin/team/staff?notice=delete-error");
  }
  if (!deleted) redirect("/admin/team/staff?notice=not-found");

  refreshTeamStaffPaths(member.slug);
  redirect("/admin/team/staff?notice=deleted");
}
