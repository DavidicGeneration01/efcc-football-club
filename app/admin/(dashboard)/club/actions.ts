"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { createClient } from "@/lib/supabase/server";
import {
  parseClubHonourInput,
  parseClubMilestoneInput,
  parseClubOfficialInput,
  parseClubProfileInput
} from "@/lib/club/validation";
import { isUuid } from "@/lib/news/validation";

export type ClubSaveState = {
  status: "idle" | "error";
  message: string;
};

function saveError(message: string): ClubSaveState {
  return { status: "error", message };
}

function revalidateClub(slug?: string) {
  revalidatePath("/club");
  revalidatePath("/club/leadership");
  revalidatePath("/honours");
  revalidatePath("/admin/club");
  revalidatePath("/admin/club/profile");
  revalidatePath("/admin/club/leadership");
  revalidatePath("/admin/club/history");
  revalidatePath("/admin/honours");
  if (slug) revalidatePath(`/club/leadership/${slug}`);
}

async function getActorId(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Your staff session could not be verified. Sign in again.");
  return data.user.id;
}

async function saveClubProfile(
  formData: FormData,
  intent: "save" | "draft" | "publish"
): Promise<ClubSaveState> {
  formData.set("intent", intent);
  await requireStaffRole(newsStaffRoles, "/admin");
  const parsed = parseClubProfileInput(formData);
  if (!parsed.success) return saveError(parsed.message);

  const supabase = await createClient();
  const actorId = await getActorId(supabase);
  const { data: existing, error: existingError } = await supabase
    .from("club_profile_content")
    .select("created_by,publication_status,published_at")
    .eq("id", "main")
    .maybeSingle();
  if (existingError) {
    console.error("Could not load the club profile before saving.", existingError);
    return saveError(`The club profile could not be loaded: ${existingError.message}`);
  }

  const now = new Date().toISOString();
  const publicationStatus = intent === "publish"
    ? "published"
    : intent === "draft"
      ? "draft"
      : existing?.publication_status ?? "draft";
  const { data: saved, error } = await supabase
    .from("club_profile_content")
    .upsert({
      id: "main",
      club_name: parsed.data.clubName,
      introduction: parsed.data.introduction,
      historical_background: parsed.data.historicalBackground,
      vision: parsed.data.vision,
      mission: parsed.data.mission,
      core_values: parsed.data.coreValues,
      philosophy: parsed.data.philosophy,
      publication_status: publicationStatus,
      published_at: publicationStatus === "published"
        ? intent === "publish" ? now : existing?.published_at ?? now
        : null,
      created_by: existing?.created_by ?? actorId,
      updated_by: actorId,
      updated_at: now
    }, { onConflict: "id" })
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Could not save the club profile.", error);
    return saveError(`The club profile could not be saved: ${error.message}`);
  }
  if (!saved) return saveError("The club profile was not saved. Check access and try again.");

  revalidateClub();
  redirect(`/admin/club/profile?notice=${intent === "publish" ? "published" : "saved"}`);
}

export async function saveClubProfileDraftAction(_state: ClubSaveState, formData: FormData) {
  return saveClubProfile(formData, "draft");
}

export async function saveClubProfileAction(_state: ClubSaveState, formData: FormData) {
  return saveClubProfile(formData, "save");
}

export async function publishClubProfileAction(_state: ClubSaveState, formData: FormData) {
  return saveClubProfile(formData, "publish");
}

async function saveClubOfficial(
  formData: FormData,
  intent: "save" | "draft" | "publish"
): Promise<ClubSaveState> {
  formData.set("intent", intent);
  await requireStaffRole(newsStaffRoles, "/admin");
  const parsed = parseClubOfficialInput(formData);
  if (!parsed.success) return saveError(parsed.message);
  const input = parsed.data;
  const supabase = await createClient();
  const actorId = await getActorId(supabase);
  let existing: {
    id: string;
    slug: string;
    publication_status: "draft" | "published" | "archived";
    published_at: string | null;
    archived_at: string | null;
    created_by: string | null;
  } | null = null;

  if (input.id) {
    const { data, error } = await supabase
      .from("club_officials")
      .select("id,slug,publication_status,published_at,archived_at,created_by")
      .eq("id", input.id)
      .maybeSingle();
    if (error) {
      console.error("Could not load a club official before saving.", error);
      return saveError(`The official could not be loaded: ${error.message}`);
    }
    if (!data) return saveError("The official was not found or you do not have permission to edit it.");
    existing = data;
  }

  if (input.portraitMediaId) {
    const { data: media, error } = await supabase
      .from("media_items")
      .select("id")
      .eq("id", input.portraitMediaId)
      .in("usage_scope", ["club_content", "club_official_photo"])
      .eq("media_type", "image")
      .maybeSingle();
    if (error) return saveError(`The portrait could not be verified: ${error.message}`);
    if (!media) return saveError("Choose a portrait uploaded through the Club media workflow.");
  }

  const publicationStatus = intent === "publish"
    ? "published"
    : intent === "draft"
      ? "draft"
      : existing?.publication_status ?? "draft";
  const now = new Date().toISOString();
  const publishedAt = publicationStatus === "published"
    ? intent === "publish" ? now : existing?.published_at ?? now
    : existing?.publication_status === "archived" && intent === "save"
      ? existing.published_at
      : null;
  const archivedAt = publicationStatus === "archived"
    ? existing?.archived_at ?? now
    : null;
  const values = {
    full_name: input.fullName,
    slug: input.slug,
    leadership_group: input.leadershipGroup,
    role_title: input.roleTitle,
    department: input.department,
    responsibilities: input.responsibilities,
    introduction: input.introduction,
    biography: input.biography,
    appointment_date: input.appointmentDate,
    tenure: input.tenure,
    public_email: input.publicEmail,
    public_phone: input.publicPhone,
    social_links: input.socialLinks,
    display_order: input.displayOrder,
    portrait_media_id: input.portraitMediaId,
    publication_status: publicationStatus,
    published_at: publishedAt,
    archived_at: archivedAt,
    updated_by: actorId,
    updated_at: now
  };

  const result = existing
    ? await supabase.from("club_officials").update(values).eq("id", existing.id).select("id,slug")
      .maybeSingle()
    : await supabase.from("club_officials").insert({
      ...values,
      created_by: actorId
    }).select("id,slug").maybeSingle();
  if (result.error) {
    console.error("Could not save the club official.", result.error);
    const message = result.error.code === "23505"
      ? "That profile slug is already in use."
      : `The official could not be saved: ${result.error.message}`;
    return saveError(message);
  }
  if (!result.data) return saveError("The official was not saved. Check access and try again.");

  revalidateClub(existing?.slug);
  revalidateClub(result.data.slug);
  redirect(`/admin/club/leadership/${result.data.id}/edit?notice=${intent === "publish" ? "published" : "saved"}`);
}

export async function saveClubOfficialAction(_state: ClubSaveState, formData: FormData) {
  return saveClubOfficial(formData, "save");
}

export async function saveClubOfficialDraftAction(_state: ClubSaveState, formData: FormData) {
  return saveClubOfficial(formData, "draft");
}

export async function publishClubOfficialAction(_state: ClubSaveState, formData: FormData) {
  return saveClubOfficial(formData, "publish");
}

async function officialId(formData: FormData) {
  const id = formData.get("id");
  if (typeof id !== "string" || !isUuid(id)) redirect("/admin/club/leadership?notice=invalid");
  return id;
}

export async function archiveClubOfficialAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await officialId(formData);
  const supabase = await createClient();
  const { data: member, error: readError } = await supabase
    .from("club_officials")
    .select("slug")
    .eq("id", id)
    .maybeSingle();
  if (readError) {
    console.error("Could not load the club official before archiving.", readError);
    redirect(`/admin/club/leadership/${id}/edit?notice=archive-error`);
  }
  if (!member) redirect("/admin/club/leadership?notice=not-found");

  const { data, error } = await supabase
    .from("club_officials")
    .update({
      publication_status: "archived",
      archived_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    console.error("Could not archive the club official.", error);
    redirect(`/admin/club/leadership/${id}/edit?notice=archive-error`);
  }
  revalidateClub(member.slug);
  redirect("/admin/club/leadership?notice=archived");
}

export async function removeClubOfficialPortraitAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await officialId(formData);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_officials")
    .update({ portrait_media_id: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("slug")
    .maybeSingle();
  if (error || !data) {
    console.error("Could not remove the club official portrait association.", error);
    redirect(`/admin/club/leadership/${id}/edit?notice=photo-error`);
  }
  revalidateClub(data.slug);
  redirect(`/admin/club/leadership/${id}/edit?notice=photo-removed`);
}

async function saveClubMilestone(
  formData: FormData,
  intent: "save" | "draft" | "publish"
): Promise<ClubSaveState> {
  formData.set("intent", intent);
  await requireStaffRole(newsStaffRoles, "/admin");
  const parsed = parseClubMilestoneInput(formData);
  if (!parsed.success) return saveError(parsed.message);
  const input = parsed.data;
  const supabase = await createClient();
  const actorId = await getActorId(supabase);
  const now = new Date().toISOString();
  let existing: {
    id: string;
    created_by: string | null;
    publication_status: "draft" | "published";
    published_at: string | null;
  } | null = null;

  if (input.id) {
    const { data, error } = await supabase
      .from("club_history_milestones")
      .select("id,created_by,publication_status,published_at")
      .eq("id", input.id)
      .maybeSingle();
    if (error) return saveError(`The milestone could not be loaded: ${error.message}`);
    if (!data) return saveError("The milestone was not found or you do not have permission to edit it.");
    existing = data;
  }

  const publicationStatus = intent === "publish"
    ? "published"
    : intent === "draft"
      ? "draft"
      : existing?.publication_status ?? "draft";
  const values = {
    title: input.title,
    date_label: input.dateLabel,
    description: input.description,
    display_order: input.displayOrder,
    publication_status: publicationStatus,
    published_at: publicationStatus === "published"
      ? intent === "publish" ? now : existing?.published_at ?? now
      : null,
    updated_by: actorId,
    updated_at: now
  };
  const result = existing
    ? await supabase.from("club_history_milestones").update(values).eq("id", existing.id).select("id")
      .maybeSingle()
    : await supabase.from("club_history_milestones").insert({
      ...values,
      created_by: actorId
    }).select("id").maybeSingle();
  if (result.error) {
    console.error("Could not save a club history milestone.", result.error);
    return saveError(`The milestone could not be saved: ${result.error.message}`);
  }
  if (!result.data) return saveError("The milestone was not saved. Check access and try again.");

  revalidateClub();
  redirect(`/admin/club/history/${result.data.id}/edit?notice=${intent === "publish" ? "published" : "saved"}`);
}

export async function saveClubMilestoneDraftAction(_state: ClubSaveState, formData: FormData) {
  return saveClubMilestone(formData, "draft");
}

export async function saveClubMilestoneAction(_state: ClubSaveState, formData: FormData) {
  return saveClubMilestone(formData, "save");
}

export async function publishClubMilestoneAction(_state: ClubSaveState, formData: FormData) {
  return saveClubMilestone(formData, "publish");
}

async function milestoneId(formData: FormData) {
  const id = formData.get("id");
  if (typeof id !== "string" || !isUuid(id)) redirect("/admin/club/history?notice=invalid");
  return id;
}

export async function deleteClubMilestoneAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await milestoneId(formData);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_history_milestones")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Could not delete the club history milestone.", error);
    redirect(`/admin/club/history/${id}/edit?notice=delete-error`);
  }
  if (!data) redirect("/admin/club/history?notice=not-found");
  revalidateClub();
  redirect("/admin/club/history?notice=deleted");
}

export async function updateClubHistoryMediaAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const mediaRowId = formData.get("media_row_id");
  const milestoneIdValue = formData.get("milestone_id");
  const caption = String(formData.get("caption") ?? "").trim();
  const altText = String(formData.get("alt_text") ?? "").trim();
  const orderValue = String(formData.get("display_order") ?? "").trim();
  const displayOrder = /^\d+$/.test(orderValue) ? Number(orderValue) : -1;
  if (typeof mediaRowId !== "string" || !isUuid(mediaRowId) ||
      typeof milestoneIdValue !== "string" || !isUuid(milestoneIdValue) ||
      caption.length > 500 || !altText || altText.length > 300 ||
      !Number.isSafeInteger(displayOrder) || displayOrder < 0 || displayOrder > 10000) {
    redirect("/admin/club/history?notice=photo-invalid");
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_history_media")
    .update({ caption, alt_text: altText, display_order: displayOrder })
    .eq("id", mediaRowId)
    .eq("milestone_id", milestoneIdValue)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Could not update a club history photograph.", error);
    redirect(`/admin/club/history/${milestoneIdValue}/edit?notice=photo-error`);
  }
  if (!data) redirect(`/admin/club/history/${milestoneIdValue}/edit?notice=photo-error`);
  revalidateClub();
  redirect(`/admin/club/history/${milestoneIdValue}/edit?notice=photo-saved`);
}

export async function removeClubHistoryMediaAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const mediaRowId = formData.get("media_row_id");
  const milestoneIdValue = formData.get("milestone_id");
  if (typeof mediaRowId !== "string" || !isUuid(mediaRowId) ||
      typeof milestoneIdValue !== "string" || !isUuid(milestoneIdValue)) {
    redirect("/admin/club/history?notice=photo-invalid");
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_history_media")
    .delete()
    .eq("id", mediaRowId)
    .eq("milestone_id", milestoneIdValue)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Could not remove a club history photograph association.", error);
    redirect(`/admin/club/history/${milestoneIdValue}/edit?notice=photo-error`);
  }
  if (!data) redirect(`/admin/club/history/${milestoneIdValue}/edit?notice=photo-error`);
  revalidateClub();
  redirect(`/admin/club/history/${milestoneIdValue}/edit?notice=photo-removed`);
}

async function saveClubHonour(
  formData: FormData,
  intent: "save" | "draft" | "publish"
): Promise<ClubSaveState> {
  formData.set("intent", intent);
  await requireStaffRole(newsStaffRoles, "/admin");
  const parsed = parseClubHonourInput(formData);
  if (!parsed.success) return saveError(parsed.message);
  const input = parsed.data;
  const supabase = await createClient();
  let existing: { id: string; image_url: string | null; published: boolean } | null = null;
  if (input.id) {
    const { data, error } = await supabase
      .from("trophies")
      .select("id,image_url,published")
      .eq("id", input.id)
      .maybeSingle();
    if (error) return saveError(`The achievement could not be loaded: ${error.message}`);
    if (!data) return saveError("The achievement was not found or you do not have permission to edit it.");
    existing = data;
  }

  if (input.photoMediaId) {
    const { data: media, error } = await supabase
      .from("media_items")
      .select("id")
      .eq("id", input.photoMediaId)
      .in("usage_scope", ["club_content", "honour_photo"])
      .eq("media_type", "image")
      .maybeSingle();
    if (error) return saveError(`The achievement image could not be verified: ${error.message}`);
    if (!media) return saveError("Choose an image uploaded through the Club media workflow.");
  }

  const published = intent === "publish" ? true : intent === "draft" ? false : existing?.published ?? false;
  const values = {
    name: input.name,
    competition: input.competition,
    achievement_year: input.achievementYear,
    description: input.description,
    image_url: existing?.image_url ?? null,
    photo_media_id: input.photoMediaId,
    published
  };
  const result = existing
    ? await supabase.from("trophies").update(values).eq("id", existing.id).select("id").maybeSingle()
    : await supabase.from("trophies").insert(values).select("id").maybeSingle();
  if (result.error) {
    console.error("Could not save the club achievement.", result.error);
    return saveError(`The achievement could not be saved: ${result.error.message}`);
  }
  if (!result.data) return saveError("The achievement was not saved. Check access and try again.");
  revalidateClub();
  redirect(`/admin/honours/${result.data.id}/edit?notice=${intent === "publish" ? "published" : "saved"}`);
}

export async function saveClubHonourAction(_state: ClubSaveState, formData: FormData) {
  return saveClubHonour(formData, "save");
}

export async function saveClubHonourDraftAction(_state: ClubSaveState, formData: FormData) {
  return saveClubHonour(formData, "draft");
}

export async function publishClubHonourAction(_state: ClubSaveState, formData: FormData) {
  return saveClubHonour(formData, "publish");
}

async function honourId(formData: FormData) {
  const id = formData.get("id");
  if (typeof id !== "string" || !isUuid(id)) redirect("/admin/honours?notice=invalid");
  return id;
}

export async function removeClubHonourPhotoAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await honourId(formData);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trophies")
    .update({ photo_media_id: null, image_url: null })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    console.error("Could not remove the achievement image association.", error);
    redirect(`/admin/honours/${id}/edit?notice=photo-error`);
  }
  revalidateClub();
  redirect(`/admin/honours/${id}/edit?notice=photo-removed`);
}

export async function deleteClubHonourAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const id = await honourId(formData);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trophies")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Could not delete the achievement.", error);
    redirect(`/admin/honours/${id}/edit?notice=delete-error`);
  }
  if (!data) redirect("/admin/honours?notice=not-found");
  revalidateClub();
  redirect("/admin/honours?notice=deleted");
}
