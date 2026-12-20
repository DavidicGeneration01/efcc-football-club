"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import type { MatchCreateActionState } from "@/lib/matches/create-action-state";
import type { LineupSaveActionState } from "@/lib/matches/lineup-action-state";
import { parseLineupPayload } from "@/lib/matches/lineup-validation";
import {
  getSafeMatchLogCode,
  matchErrorUrl,
  matchValidationErrorCode,
} from "@/lib/matches/action-errors";
import {
  hasValidOpponentCrestSignature,
  opponentCrestExtension,
  TEMPORARY_MATCH_MEDIA_BUCKET,
  validateOpponentCrestFile,
} from "@/lib/matches/opponent-crest";
import { createClient } from "@/lib/supabase/server";
import {
  mapEfccOpponentScoresToHomeAway,
  parseCompetitionInput,
  parseMatchInput,
} from "@/lib/matches/validation";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function refreshMatchPages(id?: string) {
  revalidatePath("/admin/matches");
  revalidatePath("/matches");
  revalidatePath("/");
  if (id) {
    revalidatePath(`/admin/matches/${id}`);
    revalidatePath(`/matches/${id}`);
  }
}

function validId(value: FormDataEntryValue | null): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function logMatchFailure(context: string, error: unknown) {
  console.error(context, { code: getSafeMatchLogCode(error) });
}

type UploadedOpponentCrest = { id: string; storagePath: string };

async function uploadOpponentCrest(
  supabase: Awaited<ReturnType<typeof createClient>>,
  file: File,
  userId: string,
): Promise<UploadedOpponentCrest | null> {
  const extension = opponentCrestExtension(file);
  if (!extension) return null;
  const storagePath = `matches/${userId}/${randomUUID()}.${extension}`;
  const { data: uploaded, error: uploadError } = await supabase.storage
    .from(TEMPORARY_MATCH_MEDIA_BUCKET)
    .upload(storagePath, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
  if (uploadError || !uploaded) {
    logMatchFailure("Could not upload the temporary opponent crest.", uploadError);
    return null;
  }

  const mediaId = randomUUID();
  const { error: mediaError } = await supabase.from("media_items").insert({
    id: mediaId,
    title: file.name.slice(0, 160) || "Temporary opponent crest",
    media_type: "image",
    category: "Temporary opponent crest",
    asset_url: `/api/media/${mediaId}`,
    storage_path: uploaded.path,
    uploaded_by: userId,
    published: false,
    usage_scope: "opponent_match_crest",
  });
  if (mediaError) {
    logMatchFailure("Could not save temporary opponent crest metadata.", mediaError);
    const { error: cleanupError } = await supabase.storage
      .from(TEMPORARY_MATCH_MEDIA_BUCKET)
      .remove([uploaded.path]);
    if (cleanupError) logMatchFailure("Could not remove an unregistered opponent crest upload.", cleanupError);
    return null;
  }

  return { id: mediaId, storagePath: uploaded.path };
}

async function cleanupUnattachedOpponentCrest(
  supabase: Awaited<ReturnType<typeof createClient>>,
  uploaded: UploadedOpponentCrest,
  userId: string,
) {
  const { data: deletedMedia, error: mediaError } = await supabase
    .from("media_items")
    .delete()
    .eq("id", uploaded.id)
    .eq("storage_path", uploaded.storagePath)
    .eq("uploaded_by", userId)
    .eq("usage_scope", "opponent_match_crest")
    .eq("published", false)
    .select("id")
    .maybeSingle();
  if (mediaError) {
    logMatchFailure("Could not remove unattached opponent crest metadata.", mediaError);
    return false;
  }
  if (!deletedMedia) return true;

  const { error: storageError } = await supabase.storage
    .from(TEMPORARY_MATCH_MEDIA_BUCKET)
    .remove([uploaded.storagePath]);
  if (storageError) {
    logMatchFailure("Could not remove an unattached opponent crest object.", storageError);
    return false;
  }
  return true;
}

async function processMatchCrestCleanup(
  supabase: Awaited<ReturnType<typeof createClient>>,
  matchId: string,
) {
  try {
    const { data, error } = await supabase.functions.invoke("match-crest-cleanup", {
      body: { matchId },
    });
    if (error) {
      logMatchFailure("Temporary opponent crest cleanup remains queued.", error);
      return false;
    }
    if (
      !data
      || typeof data !== "object"
      || !("retryQueued" in data)
      || typeof data.retryQueued !== "number"
      || data.retryQueued > 0
    ) {
      logMatchFailure("Temporary opponent crest cleanup remains queued.", { code: "unexpected_response" });
      return false;
    }
    return true;
  } catch (error) {
    logMatchFailure("Temporary opponent crest cleanup remains queued.", error);
    return false;
  }
}

function optionalInteger(value: FormDataEntryValue | null, max: number) {
  if (value === null || value === "") return { valid: true, value: null as number | null };
  if (typeof value !== "string" || !/^\d{1,4}$/.test(value)) return { valid: false, value: null };
  const parsed = Number(value);
  return { valid: Number.isSafeInteger(parsed) && parsed <= max, value: parsed };
}

export async function createMatchAction(
  _previousState: MatchCreateActionState,
  formData: FormData,
): Promise<MatchCreateActionState> {
  await requireStaffRole(newsStaffRoles, "/admin");
  const requestId = formData.get("create_request_id");
  if (!validId(requestId)) {
    return { status: "error", message: "Refresh the page and try creating the fixture again." };
  }

  const parsed = parseMatchInput(formData);
  if (!parsed.success) return { status: "error", message: parsed.message };

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    logMatchFailure("Could not verify staff member while creating a match.", userError);
    return {
      status: "error",
      message: "Your staff session could not be verified. Sign in again and retry.",
    };
  }

  const { data: existing, error: existingError } = await supabase
    .from("matches")
    .select("id")
    .eq("create_request_id", requestId)
    .maybeSingle();
  if (existingError) {
    logMatchFailure("Could not check the match creation request.", existingError);
    return { status: "error", message: "Unable to create match. Please try again." };
  }
  if (existing) {
    return {
      status: "success",
      message: "Match fixture successfully created!",
      matchId: existing.id,
    };
  }

  const crestEntry = formData.get("opponent_crest_file");
  const crestFile = crestEntry instanceof File && crestEntry.size > 0 ? crestEntry : null;
  if (crestEntry !== null && typeof crestEntry !== "string" && crestEntry.size > 0) {
    const fileError = validateOpponentCrestFile(crestEntry);
    if (fileError) return { status: "error", message: fileError };
    const signature = new Uint8Array(await crestEntry.slice(0, 12).arrayBuffer());
    if (!hasValidOpponentCrestSignature(crestEntry.type, signature)) {
      return { status: "error", message: "The selected file does not match its image format." };
    }
  } else if (crestEntry !== null && typeof crestEntry !== "string" && crestEntry.size === 0) {
    return { status: "error", message: "Choose a valid opponent logo or leave the upload empty." };
  }
  if (crestFile && parsed.data.opponentCrestMediaId) {
    return { status: "error", message: "Choose either an existing crest or a temporary upload, not both." };
  }

  let uploadedCrest: UploadedOpponentCrest | null = null;
  if (crestFile) {
    uploadedCrest = await uploadOpponentCrest(supabase, crestFile, userData.user.id);
    if (!uploadedCrest) {
      return { status: "error", message: "The opponent logo could not be uploaded. Please try again." };
    }
  }

  const timestamp = new Date().toISOString();
  const { data, error } = await supabase
    .from("matches")
    .insert({
      opponent: parsed.data.opponent,
      api_football_fixture_id: parsed.data.apiFootballFixtureId,
      api_football_home_team_id: parsed.data.apiFootballHomeTeamId,
      api_football_away_team_id: parsed.data.apiFootballAwayTeamId,
      competition: parsed.data.competition,
      competition_id: parsed.data.competitionId,
      venue: parsed.data.venue,
      kickoff_at: parsed.data.kickoffAt,
      home_away: parsed.data.homeAway,
      efcc_score: null,
      opponent_score: null,
      status: "upcoming",
      match_summary: parsed.data.matchSummary,
      match_report: parsed.data.matchReport || null,
      opponent_crest_media_id: uploadedCrest?.id ?? parsed.data.opponentCrestMediaId,
      highlight_video_item_id: parsed.data.highlightVideoItemId,
      efcc_formation: parsed.data.efccFormation,
      opponent_formation: parsed.data.opponentFormation,
      publication_status: parsed.data.publicationStatus,
      scheduled_publish_at: parsed.data.scheduledPublishAt,
      published: parsed.data.publicationStatus === "published",
      published_at: parsed.data.publicationStatus === "published" ? timestamp : null,
      created_by: userData.user.id,
      updated_by: userData.user.id,
      create_request_id: requestId,
    })
    .select("id")
    .maybeSingle();

  if (error || !data) {
    if (error?.code === "23505") {
      const { data: repeatedRequest, error: requestError } = await supabase
        .from("matches")
        .select("id")
        .eq("create_request_id", requestId)
        .maybeSingle();
      if (requestError) logMatchFailure("Could not resolve a repeated match creation request.", requestError);
      if (repeatedRequest) {
        if (uploadedCrest) {
          await cleanupUnattachedOpponentCrest(supabase, uploadedCrest, userData.user.id);
        }
        return {
          status: "success",
          message: "Match fixture successfully created!",
          matchId: repeatedRequest.id,
        };
      }
    }
    if (uploadedCrest) {
      await cleanupUnattachedOpponentCrest(supabase, uploadedCrest, userData.user.id);
    }
    logMatchFailure("Could not create match.", error);
    return { status: "error", message: "Unable to create match. Please try again." };
  }

  refreshMatchPages(data.id);
  return {
    status: "success",
    message: "Match fixture successfully created!",
    matchId: data.id,
  };
}

export async function saveMatchAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const idValue = formData.get("id");
  const parsed = parseMatchInput(formData);
  const returnPath = validId(idValue) ? `/admin/matches/${idValue}` : "/admin/matches";
  if (!parsed.success) {
    redirect(matchErrorUrl(returnPath, matchValidationErrorCode(parsed.message)));
  }
  if (!validId(idValue)) {
    redirect(matchErrorUrl("/admin/matches", "invalid-match"));
  }

  const input = parsed.data;
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    logMatchFailure("Could not verify staff member while saving a match.", userError);
    redirect(matchErrorUrl(returnPath, "save-match"));
  }
  const timestamp = new Date().toISOString();
  let publishedAt: string | null = input.publicationStatus === "published" ? timestamp : null;
  let matchStatus: string = "upcoming";
  let efccScore: number | null = null;
  let opponentScore: number | null = null;
  let teamLinkedScoreFields: ReturnType<typeof mapEfccOpponentScoresToHomeAway> | undefined;

  const { data: existing, error: existingError } = await supabase
    .from("matches")
    .select("published_at,status,efcc_score,opponent_score,home_team_id,away_team_id,efcc_formation,opponent_formation")
    .eq("id", idValue)
    .maybeSingle();
  if (existingError || !existing) {
    logMatchFailure("Could not load match before saving changes.", existingError);
    redirect(matchErrorUrl(`/admin/matches/${idValue}`, "save-match"));
  }
  if (input.status !== existing.status) {
    redirect(`/admin/matches/${idValue}?error=status`);
  }
  matchStatus = existing.status;
  efccScore = existing.efcc_score;
  opponentScore = existing.opponent_score;
  if (existing.home_team_id !== null && existing.away_team_id !== null) {
    teamLinkedScoreFields = mapEfccOpponentScoresToHomeAway(
      efccScore,
      opponentScore,
      input.homeAway,
    );
  }
  if (input.publicationStatus === "published") publishedAt = existing.published_at ?? timestamp;

  const record = {
    opponent: input.opponent,
    api_football_fixture_id: input.apiFootballFixtureId,
    api_football_home_team_id: input.apiFootballHomeTeamId,
    api_football_away_team_id: input.apiFootballAwayTeamId,
    competition: input.competition,
    competition_id: input.competitionId,
    venue: input.venue,
    kickoff_at: input.kickoffAt,
    home_away: input.homeAway,
    efcc_score: efccScore,
    opponent_score: opponentScore,
    ...teamLinkedScoreFields,
    status: matchStatus,
    match_summary: input.matchSummary,
    match_report: input.matchReport || null,
    opponent_crest_media_id: input.opponentCrestMediaId,
    highlight_video_item_id: input.highlightVideoItemId,
    efcc_formation: formData.has("efcc_formation") ? input.efccFormation : existing.efcc_formation,
    opponent_formation: formData.has("opponent_formation") ? input.opponentFormation : existing.opponent_formation,
    publication_status: input.publicationStatus,
    scheduled_publish_at: input.scheduledPublishAt,
    published: input.publicationStatus === "published",
    published_at: publishedAt,
    updated_by: userData.user.id,
    updated_at: timestamp,
  };

  const { data, error } = await supabase
    .from("matches")
    .update(record)
    .eq("id", idValue)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    logMatchFailure("Could not save match changes.", error);
    redirect(matchErrorUrl(`/admin/matches/${idValue}`, "save-match"));
  }
  refreshMatchPages(idValue);
  redirect(`/admin/matches/${idValue}?notice=saved`);
}

export async function saveCompetitionAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const parsed = parseCompetitionInput(formData);
  if (!parsed.success) redirect("/admin/matches?error=invalid-competition");
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    logMatchFailure("Could not verify staff member while saving a competition.", userError);
    redirect("/admin/matches?error=save-competition");
  }
  let publishedAt: string | null = null;
  if (parsed.data.id) {
    const { data: existing, error: existingError } = await supabase
      .from("competitions")
      .select("publication_status,published_at")
      .eq("id", parsed.data.id)
      .maybeSingle();
    if (existingError || !existing) {
      logMatchFailure("Could not load competition before saving changes.", existingError);
      redirect("/admin/matches?error=save-competition");
    }
    publishedAt = existing.published_at;
    if (existing.publication_status !== "published"
      && parsed.data.publicationStatus === "published") {
      publishedAt = new Date().toISOString();
    }
  } else if (parsed.data.publicationStatus === "published") {
    publishedAt = new Date().toISOString();
  }
  const record = {
    name: parsed.data.name,
    slug: parsed.data.slug,
    season: parsed.data.season,
    competition_type: parsed.data.type,
    standings_mode: parsed.data.standingsMode,
    publication_status: parsed.data.publicationStatus,
    published_at: publishedAt,
    updated_by: userData.user.id,
    updated_at: new Date().toISOString(),
  };

  const result = parsed.data.id
    ? await supabase.from("competitions").update(record).eq("id", parsed.data.id).select("id").maybeSingle()
    : await supabase.from("competitions").insert({ ...record, created_by: userData.user.id }).select("id").maybeSingle();
  if (result.error || !result.data) {
    logMatchFailure("Could not save competition.", result.error);
    redirect("/admin/matches?error=save-competition");
  }
  refreshMatchPages();
  redirect("/admin/matches?notice=competition-saved");
}

export async function changeMatchStatusAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const status = formData.get("status");
  if (!validId(matchId) || typeof status !== "string") redirect("/admin/matches?error=invalid-match");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_match_status", {
    p_match_id: matchId,
    p_status: status,
  });
  if (error) {
    logMatchFailure("Could not change match status.", error);
    redirect(matchErrorUrl(`/admin/matches/${matchId}`, "status"));
  }
  refreshMatchPages(matchId);
  const cleanupComplete = status === "full_time" || status === "cancelled"
    ? await processMatchCrestCleanup(supabase, matchId)
    : true;
  redirect(`/admin/matches/${matchId}?notice=${cleanupComplete ? "status" : "status-cleanup-pending"}`);
}

export async function archiveMatchAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  if (!validId(matchId)) redirect("/admin/matches?error=invalid-match");

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    logMatchFailure("Could not verify staff member while archiving a match.", userError);
    redirect(matchErrorUrl("/admin/matches", "save-match"));
  }

  const { data, error } = await supabase
    .from("matches")
    .update({
      publication_status: "archived",
      published: false,
      published_at: null,
      scheduled_publish_at: null,
      featured_fixture: false,
      featured_result: false,
      updated_by: userData.user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", matchId)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    logMatchFailure("Could not archive match.", error);
    redirect(matchErrorUrl("/admin/matches", "save-match"));
  }

  refreshMatchPages(matchId);
  const cleanupComplete = await processMatchCrestCleanup(supabase, matchId);
  redirect(`/admin/matches?notice=${cleanupComplete ? "archived" : "archived-cleanup-pending"}`);
}

export async function restoreMatchAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  if (!validId(matchId)) redirect("/admin/matches?error=invalid-match");

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    logMatchFailure("Could not verify staff member while restoring a match.", userError);
    redirect(matchErrorUrl("/admin/matches", "save-match"));
  }
  const { data: existing, error: existingError } = await supabase
    .from("matches")
    .select("status")
    .eq("id", matchId)
    .eq("publication_status", "archived")
    .maybeSingle();
  if (existingError || !existing) {
    logMatchFailure("Could not load archived match before restoration.", existingError);
    redirect(matchErrorUrl("/admin/matches", "save-match"));
  }
  const { error } = await supabase
    .from("matches")
    .update({
      status: existing.status === "cancelled" ? "upcoming" : existing.status,
      publication_status: "draft",
      published: false,
      published_at: null,
      scheduled_publish_at: null,
      updated_by: userData.user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", matchId)
    .eq("publication_status", "archived");
  if (error) {
    logMatchFailure("Could not restore archived match.", error);
    redirect(matchErrorUrl("/admin/matches", "save-match"));
  }
  refreshMatchPages(matchId);
  redirect("/admin/matches?notice=restored");
}

export async function setMatchScoreAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const efccScore = optionalInteger(formData.get("efcc_score"), 99);
  const opponentScore = optionalInteger(formData.get("opponent_score"), 99);
  const note = formData.get("note");
  const idempotencyKey = formData.get("idempotency_key");
  if (!validId(matchId) || !efccScore.valid || !opponentScore.valid
    || efccScore.value === null || opponentScore.value === null
    || typeof note !== "string" || note.trim().length < 1 || note.trim().length > 500
    || !validId(idempotencyKey)) {
    redirect("/admin/matches?error=invalid-score");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_match_score", {
    p_match_id: matchId,
    p_efcc_score: efccScore.value,
    p_opponent_score: opponentScore.value,
    p_note: note.trim(),
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    logMatchFailure("Could not update match score.", error);
    redirect(matchErrorUrl(`/admin/matches/${matchId}`, "score"));
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=score`);
}

export async function recordMatchSubstitutionAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const teamSide = formData.get("team_side");
  const outgoingPlayerId = formData.get("outgoing_player_id");
  const incomingPlayerId = formData.get("incoming_player_id");
  const minute = optionalInteger(formData.get("minute"), 150);
  const addedMinute = optionalInteger(formData.get("added_minute"), 30);
  const reason = formData.get("reason");
  const idempotencyKey = formData.get("idempotency_key");
  if (!validId(matchId)
    || (teamSide !== "efcc" && teamSide !== "opponent")
    || !validId(outgoingPlayerId)
    || !validId(incomingPlayerId)
    || !minute.valid
    || !addedMinute.valid
    || typeof reason !== "string"
    || reason.length > 1000
    || !validId(idempotencyKey)) {
    redirect(matchErrorUrl("/admin/matches", "invalid-event"));
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_match_substitution", {
    p_match_id: matchId,
    p_team_side: teamSide,
    p_outgoing_player_id: outgoingPlayerId,
    p_incoming_player_id: incomingPlayerId,
    p_minute: minute.value,
    p_added_minute: addedMinute.value,
    p_reason: reason.trim(),
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    logMatchFailure("Could not record match substitution.", error);
    redirect(matchErrorUrl(`/admin/matches/${matchId}`, "event"));
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=substitution`);
}

export async function recordTacticalChangeAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const teamSide = formData.get("team_side");
  const eventType = formData.get("event_type");
  const minute = optionalInteger(formData.get("minute"), 150);
  const previousState = formData.get("previous_state");
  const newState = formData.get("new_state");
  const note = formData.get("note");
  const idempotencyKey = formData.get("idempotency_key");
  let previous: unknown = null;
  let next: unknown = null;
  try {
    previous = typeof previousState === "string" && previousState ? JSON.parse(previousState) : null;
    next = typeof newState === "string" && newState ? JSON.parse(newState) : null;
  } catch {
    redirect(matchErrorUrl("/admin/matches", "invalid-event"));
  }
  if (!validId(matchId)
    || (teamSide !== "efcc" && teamSide !== "opponent")
    || !["formation_change","position_change","coach_change"].includes(String(eventType))
    || !minute.valid
    || typeof note !== "string"
    || note.length > 1000
    || !validId(idempotencyKey)) {
    redirect(matchErrorUrl("/admin/matches", "invalid-event"));
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_tactical_change", {
    p_match_id: matchId,
    p_team_side: teamSide,
    p_event_type: eventType,
    p_minute: minute.value,
    p_previous_state: previous,
    p_new_state: next,
    p_note: note.trim(),
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    logMatchFailure("Could not record tactical change.", error);
    redirect(matchErrorUrl(`/admin/matches/${matchId}`, "event"));
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=tactical-change`);
}

export async function addMatchEventAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const eventType = formData.get("event_type");
  const teamSide = formData.get("team_side");
  const playerId = formData.get("player_id");
  const relatedPlayerId = formData.get("related_player_id");
  const playerName = formData.get("player_name");
  const relatedPlayerName = formData.get("related_player_name");
  const note = formData.get("note");
  const idempotencyKey = formData.get("idempotency_key");
  const minute = optionalInteger(formData.get("minute"), 150);
  const addedMinute = optionalInteger(formData.get("added_minute"), 30);
  if (!validId(matchId) || !["goal", "yellow_card", "red_card", "substitution"].includes(String(eventType))
    || !["efcc", "opponent"].includes(String(teamSide))
    || (playerId !== null && playerId !== "" && !validId(playerId))
    || (teamSide === "opponent" && playerId !== null && playerId !== "")
    || (relatedPlayerId !== null && relatedPlayerId !== "" && !validId(relatedPlayerId))
    || (teamSide === "opponent" && relatedPlayerId !== null && relatedPlayerId !== "")
    || typeof playerName !== "string" || playerName.length > 160
    || typeof relatedPlayerName !== "string" || relatedPlayerName.length > 160
    || typeof note !== "string" || note.length > 1000
    || !minute.valid || !addedMinute.valid || !validId(idempotencyKey)) {
    redirect("/admin/matches?error=invalid-event");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_match_event", {
    p_match_id: matchId,
    p_event_type: eventType,
    p_team_side: teamSide,
    p_minute: minute.value,
    p_added_minute: addedMinute.value,
    p_player_id: playerId || null,
    p_player_name: playerName.trim() || null,
    p_related_player_id: relatedPlayerId || null,
    p_related_player_name: relatedPlayerName.trim() || null,
    p_note: note.trim(),
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    logMatchFailure("Could not record match event.", error);
    redirect(`/admin/matches/${matchId}?error=event`);
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=event`);
}

export async function addMatchLineupPlayerAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user || !userData.user.id) {
    logMatchFailure("Could not verify authenticated staff member while adding a match lineup player.", userError);
    redirect("/admin/login?error=role-check");
  }
  const userId = userData.user.id;
  const matchId = formData.get("match_id");
  const playerId = formData.get("player_id");
  const playerName = formData.get("player_name");
  const side = formData.get("team_side");
  const shirt = optionalInteger(formData.get("shirt_number"), 999);
  const order = optionalInteger(formData.get("display_order"), 100);
  const position = formData.get("position");
  if (!validId(matchId) || (side !== "efcc" && side !== "opponent")
    || (playerId !== null && playerId !== "" && !validId(playerId))
    || (side === "opponent" && playerId !== null && playerId !== "")
    || typeof playerName !== "string" || playerName.length > 160
    || (!playerId && !playerName.trim())
    || !shirt.valid || !order.valid || typeof position !== "string" || position.length > 40) {
    redirect("/admin/matches?error=invalid-lineup");
  }
  const { error } = await supabase.from("match_lineups").insert({
    match_id: matchId,
    team_side: side,
    player_id: playerId || null,
    player_name: playerId ? null : playerName.trim(),
    shirt_number: shirt.value,
    position: position.trim() || null,
    is_starter: formData.get("is_starter") === "on",
    is_captain: formData.get("is_captain") === "on",
    display_order: order.value ?? 0,
    created_by: userId,
  });
  if (error) {
    logMatchFailure("Could not add match lineup player.", error);
    redirect(`/admin/matches/${matchId}?error=lineup`);
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=lineup`);
}

export async function removeMatchLineupPlayerAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const lineupId = formData.get("lineup_id");
  if (!validId(matchId) || !validId(lineupId)) redirect("/admin/matches?error=invalid-lineup");
  const supabase = await createClient();
  const { error, count } = await supabase.from("match_lineups").delete({ count: "exact" })
    .eq("id", lineupId).eq("match_id", matchId);
  if (error || !count) {
    logMatchFailure("Could not remove match lineup player.", error);
    redirect(`/admin/matches/${matchId}?error=lineup`);
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=lineup`);
}

export async function saveMatchLineupsAction(
  _previousState: LineupSaveActionState,
  formData: FormData,
): Promise<LineupSaveActionState> {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const opponentName = formData.get("opponent_name");
  const efccCoach = formData.get("efcc_coach");
  const opponentCoach = formData.get("opponent_coach");
  const efccFormation = formData.get("efcc_formation");
  const opponentFormation = formData.get("opponent_formation");
  const lineupsJson = formData.get("lineups");
  const lineupType = formData.get("lineup_type");
  if (!validId(matchId)
    || typeof opponentName !== "string"
    || opponentName.trim().length < 1
    || opponentName.length > 160
    || typeof efccCoach !== "string"
    || efccCoach.length > 160
    || typeof opponentCoach !== "string"
    || opponentCoach.length > 160
    || typeof efccFormation !== "string"
    || typeof opponentFormation !== "string"
    || typeof lineupsJson !== "string") {
    return { status: "error", message: "Review the lineup fields and try again." };
  }
  if (lineupType !== "possible" && lineupType !== "confirmed" && lineupType !== "current") {
    return { status: "error", message: "Choose a valid lineup type." };
  }

  let lineupsValue: unknown;
  try {
    lineupsValue = JSON.parse(lineupsJson);
  } catch {
    return { status: "error", message: "Lineup data is invalid." };
  }

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    logMatchFailure("Could not verify staff member while saving match lineups.", userError);
    return { status: "error", message: "Your staff session could not be verified." };
  }
  const { data: existingMatch, error: matchError } = await supabase
    .from("matches")
    .select("opponent_crest_media_id")
    .eq("id", matchId)
    .maybeSingle();
  if (matchError || !existingMatch) {
    logMatchFailure("Could not load match before saving lineups.", matchError);
    return { status: "error", message: "Unable to save the lineup. Please try again." };
  }
  const { data: players, error: playersError } = await supabase
    .from("players")
    .select("id")
    .eq("publication_status", "published")
    .is("archived_at", null);
  if (playersError) {
    logMatchFailure("Could not load EFCC players before saving lineups.", playersError);
    return { status: "error", message: "Unable to validate EFCC players. Please try again." };
  }
  const parsed = parseLineupPayload(
    lineupsValue,
    new Set((players ?? []).map(player => player.id)),
    { efcc: efccFormation, opponent: opponentFormation },
  );
  if (!parsed.success) return { status: "error", message: parsed.message };

  const crestEntry = formData.get("opponent_crest_file");
  const removeCrest = formData.get("remove_opponent_crest") === "true";
  const crestFile = crestEntry instanceof File && crestEntry.size > 0 ? crestEntry : null;
  if (removeCrest && crestFile) {
    return { status: "error", message: "Choose either a replacement crest or removal, not both." };
  }
  if (crestFile) {
    const fileError = validateOpponentCrestFile(crestFile);
    if (fileError) return { status: "error", message: fileError };
    const signature = new Uint8Array(await crestFile.slice(0, 12).arrayBuffer());
    if (!hasValidOpponentCrestSignature(crestFile.type, signature)) {
      return { status: "error", message: "The selected file does not match its image format." };
    }
  }

  let uploadedCrest: UploadedOpponentCrest | null = null;
  if (crestFile) {
    uploadedCrest = await uploadOpponentCrest(supabase, crestFile, userData.user.id);
    if (!uploadedCrest) {
      return { status: "error", message: "The opponent crest could not be uploaded. Please try again." };
    }
  }
  const crestMediaId = removeCrest
    ? null
    : uploadedCrest?.id ?? existingMatch.opponent_crest_media_id;

  const { error: matchDetailsError } = await supabase
    .from("matches")
    .update({
      opponent: opponentName.trim(),
      opponent_crest_media_id: crestMediaId,
      efcc_formation: efccFormation.trim(),
      opponent_formation: opponentFormation.trim(),
      efcc_coach_name: efccCoach.trim() || null,
      opponent_coach_name: opponentCoach.trim() || null,
      updated_by: userData.user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", matchId);
  if (matchDetailsError) {
    if (uploadedCrest) await cleanupUnattachedOpponentCrest(supabase, uploadedCrest, userData.user.id);
    logMatchFailure("Could not update match lineup details.", matchDetailsError);
    return { status: "error", message: "Unable to save the lineup. Please try again." };
  }

  const efccRows = parsed.data.filter(row => row.team_side === "efcc");
  const opponentRows = parsed.data.filter(row => row.team_side === "opponent");
  const efccPayload = efccRows.map(row => ({
    player_id: row.player_id,
    player_name: row.player_name,
    shirt_number: row.shirt_number,
    position: row.position,
    pitch_x: row.pitch_x,
    pitch_y: row.pitch_y,
    grid_position: row.grid_position,
    is_starter: row.is_starter,
    is_captain: row.is_captain,
    is_on_pitch: row.is_starter,
    active_status: row.is_starter ? "on_pitch" : "bench",
    display_order: row.display_order,
  }));
  const opponentPayload = opponentRows.map(row => ({
    player_id: row.player_id,
    player_name: row.player_name,
    shirt_number: row.shirt_number,
    position: row.position,
    pitch_x: row.pitch_x,
    pitch_y: row.pitch_y,
    grid_position: row.grid_position,
    is_starter: row.is_starter,
    is_captain: row.is_captain,
    is_on_pitch: row.is_starter,
    active_status: row.is_starter ? "on_pitch" : "bench",
    display_order: row.display_order,
  }));
  const { error: efccError } = await supabase.rpc("save_match_lineup", {
    p_match_id: matchId,
    p_team_side: "efcc",
    p_lineup_type: lineupType,
    p_formation: efccFormation.trim(),
    p_coach_name: efccCoach.trim() || null,
    p_players: efccPayload,
  });
  if (efccError) {
    if (uploadedCrest) await cleanupUnattachedOpponentCrest(supabase, uploadedCrest, userData.user.id);
    logMatchFailure("Could not save EFCC match lineup.", efccError);
    return { status: "error", message: "Unable to save the lineup. Please try again." };
  }
  const { error: opponentError } = await supabase.rpc("save_match_lineup", {
    p_match_id: matchId,
    p_team_side: "opponent",
    p_lineup_type: lineupType,
    p_formation: opponentFormation.trim(),
    p_coach_name: opponentCoach.trim() || null,
    p_players: opponentPayload,
  });
  if (opponentError) {
    if (uploadedCrest) {
      await cleanupUnattachedOpponentCrest(supabase, uploadedCrest, userData.user.id);
    }
    logMatchFailure("Could not save opponent match lineup.", opponentError);
    return { status: "error", message: "Unable to save the lineup. Please try again." };
  }

  if ((uploadedCrest || removeCrest)
    && existingMatch.opponent_crest_media_id
    && existingMatch.opponent_crest_media_id !== crestMediaId) {
    const { data: oldMedia, error: oldMediaError } = await supabase
      .from("media_items")
      .select("id,storage_path,uploaded_by,usage_scope")
      .eq("id", existingMatch.opponent_crest_media_id)
      .maybeSingle();
    if (oldMediaError) {
      logMatchFailure("Could not load the old opponent crest for cleanup.", oldMediaError);
    } else if (oldMedia?.usage_scope === "opponent_match_crest"
      && oldMedia.storage_path
      && oldMedia.uploaded_by) {
      await cleanupUnattachedOpponentCrest(supabase, {
        id: oldMedia.id,
        storagePath: oldMedia.storage_path,
      }, oldMedia.uploaded_by);
    }
  }

  refreshMatchPages(matchId);
  return { status: "success", message: "Match lineup saved." };
}

export async function confirmPossibleLineupAction(
  _previousState: LineupSaveActionState,
  formData: FormData,
): Promise<LineupSaveActionState> {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  if (!validId(matchId)) {
    return { status: "error", message: "The match is invalid." };
  }
  const supabase = await createClient();
  const efccResult = await supabase.rpc("confirm_possible_lineup", {
    p_match_id: matchId,
    p_team_side: "efcc",
  });
  if (efccResult.error) {
    logMatchFailure("Could not confirm EFCC Possible XI.", efccResult.error);
    return { status: "error", message: "EFCC Possible XI could not be confirmed. Verify exactly 11 starters." };
  }
  const opponentResult = await supabase.rpc("confirm_possible_lineup", {
    p_match_id: matchId,
    p_team_side: "opponent",
  });
  if (opponentResult.error) {
    logMatchFailure("Could not confirm opponent Possible XI.", opponentResult.error);
    return { status: "error", message: "Opponent Possible XI could not be confirmed. Verify exactly 11 starters." };
  }
  refreshMatchPages(matchId);
  return { status: "success", message: "Possible XI copied to Confirmed XI for both teams." };
}

export async function saveMatchStatisticsAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user || !userData.user.id) {
    logMatchFailure("Could not verify authenticated staff member while saving match statistics.", userError);
    redirect("/admin/login?error=role-check");
  }
  const userId = userData.user.id;
  const matchId = formData.get("match_id");
  const side = formData.get("team_side");
  if (!validId(matchId) || (side !== "efcc" && side !== "opponent")) {
    redirect("/admin/matches?error=invalid-statistics");
  }
  const fields = ["shots", "shots_on_target", "corners", "fouls", "offsides", "yellow_cards", "red_cards"] as const;
  const values: Record<string, number | null> = {};
  for (const field of fields) {
    const value = optionalInteger(formData.get(field), 1000);
    if (!value.valid) redirect(`/admin/matches/${matchId}?error=statistics`);
    values[field] = value.value;
  }
  const possessionRaw = formData.get("possession_percent");
  let possession: number | null = null;
  if (possessionRaw !== null && possessionRaw !== "") {
    if (typeof possessionRaw !== "string" || !/^\d{1,3}(\.\d{1,2})?$/.test(possessionRaw)) {
      redirect(`/admin/matches/${matchId}?error=statistics`);
    }
    possession = Number(possessionRaw);
    if (!Number.isFinite(possession) || possession < 0 || possession > 100) {
      redirect(`/admin/matches/${matchId}?error=statistics`);
    }
  }
  if (values.shots !== null && values.shots_on_target !== null && values.shots_on_target > values.shots) {
    redirect(`/admin/matches/${matchId}?error=statistics`);
  }

  const { error } = await supabase.from("match_statistics").upsert({
    match_id: matchId,
    team_side: side,
    ...values,
    possession_percent: possession,
    updated_by: userId,
  }, { onConflict: "match_id,team_side" });
  if (error) {
    logMatchFailure("Could not save match statistics.", error);
    redirect(matchErrorUrl(`/admin/matches/${matchId}`, "statistics"));
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=statistics`);
}

export async function savePlayerMatchStatisticsAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user || !userData.user.id) {
    logMatchFailure("Could not verify authenticated staff member while saving player match statistics.", userError);
    redirect("/admin/login?error=role-check");
  }
  const userId = userData.user.id;
  const matchId = formData.get("match_id");
  const playerId = formData.get("player_id");
  if (!validId(matchId) || !validId(playerId)) redirect("/admin/matches?error=invalid-player-statistics");
  const fields = ["minutes_played", "goals", "assists", "shots", "passes", "tackles"] as const;
  const limits = { minutes_played: 150, goals: 99, assists: 99, shots: 1000, passes: 10000, tackles: 1000 };
  const values: Record<string, number | null> = {};
  for (const field of fields) {
    const value = optionalInteger(formData.get(field), limits[field]);
    if (!value.valid) redirect(`/admin/matches/${matchId}?error=player-statistics`);
    values[field] = value.value;
  }
  const ratingRaw = formData.get("rating");
  let rating: number | null = null;
  if (ratingRaw !== null && ratingRaw !== "") {
    if (typeof ratingRaw !== "string" || !/^\d{1,2}(\.\d)?$/.test(ratingRaw)) {
      redirect(`/admin/matches/${matchId}?error=player-statistics`);
    }
    rating = Number(ratingRaw);
    if (rating < 0 || rating > 10) redirect(`/admin/matches/${matchId}?error=player-statistics`);
  }
  const { error } = await supabase.from("match_player_statistics").upsert({
    match_id: matchId,
    player_id: playerId,
    ...values,
    minutes_played: values.minutes_played ?? null,
    goals: values.goals ?? 0,
    assists: values.assists ?? 0,
    rating,
    updated_by: userId,
  }, { onConflict: "match_id,player_id" });
  if (error) {
    logMatchFailure("Could not save player match statistics.", error);
    redirect(matchErrorUrl(`/admin/matches/${matchId}`, "player-statistics"));
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=player-statistics`);
}

export async function addMatchPhotoAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user || !userData.user.id) {
    logMatchFailure("Could not verify authenticated staff member while adding a match photo.", userError);
    redirect("/admin/login?error=role-check");
  }
  const userId = userData.user.id;
  const matchId = formData.get("match_id");
  const mediaId = formData.get("media_id");
  const caption = formData.get("caption");
  const altText = formData.get("alt_text");
  if (!validId(matchId) || !validId(mediaId)
    || typeof caption !== "string" || caption.length > 500
    || typeof altText !== "string" || altText.trim().length < 1 || altText.length > 300) {
    redirect("/admin/matches?error=invalid-photo");
  }
  const { error } = await supabase.from("match_media").insert({
    match_id: matchId,
    media_id: mediaId,
    caption: caption.trim(),
    alt_text: altText.trim(),
    created_by: userId,
  });
  if (error) {
    logMatchFailure("Could not associate match photo.", error);
    redirect(`/admin/matches/${matchId}?error=photo`);
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=photo`);
}

export async function removeMatchPhotoAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const photoId = formData.get("photo_id");
  if (!validId(matchId) || !validId(photoId)) redirect("/admin/matches?error=invalid-photo");
  const supabase = await createClient();
  const { error, count } = await supabase.from("match_media").delete({ count: "exact" })
    .eq("id", photoId).eq("match_id", matchId);
  if (error || !count) {
    logMatchFailure("Could not remove match photo association.", error);
    redirect(`/admin/matches/${matchId}?error=photo`);
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=photo-removed`);
}

export async function saveCompetitionStandingAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user || !userData.user.id) {
    logMatchFailure("Could not verify authenticated staff member while saving competition standings.", userError);
    redirect("/admin/login?error=role-check");
  }
  const userId = userData.user.id;
  const competitionId = formData.get("competition_id");
  const crestMediaId = formData.get("crest_media_id");
  const standingId = formData.get("standing_id");
  const teamName = formData.get("team_name");
  if (!validId(competitionId) || (crestMediaId && !validId(crestMediaId))
    || (standingId !== null && !validId(standingId))
    || typeof teamName !== "string" || teamName.trim().length < 1 || teamName.trim().length > 160) {
    redirect("/admin/matches?error=invalid-standing");
  }
  const fields = ["position", "played", "won", "drawn", "lost", "goals_for", "goals_against", "points"] as const;
  const values: Record<string, number> = {};
  for (const field of fields) {
    const value = optionalInteger(formData.get(field), 1000);
    if (!value.valid || value.value === null) redirect("/admin/matches?error=invalid-standing");
    values[field] = value.value;
  }
  if (values.position < 1 || values.played !== values.won + values.drawn + values.lost) {
    redirect("/admin/matches?error=invalid-standing");
  }
  const { data: competition, error: competitionError } = await supabase
    .from("competitions").select("standings_mode").eq("id", competitionId).maybeSingle();
  if (competitionError || !competition || competition.standings_mode !== "manual") {
    logMatchFailure("Manual standings are unavailable for this competition.", competitionError);
    redirect("/admin/matches?error=standing-mode");
  }
  const row = {
    competition_id: competitionId,
    team_name: teamName.trim(),
    crest_media_id: crestMediaId || null,
    ...values,
    calculation_method: "manual",
    updated_by: userId,
  };
  const result = standingId
    ? await supabase.from("competition_standings").update(row).eq("id", standingId).eq("competition_id", competitionId).select("id").maybeSingle()
    : await supabase.from("competition_standings").upsert(row, { onConflict: "competition_id,team_name" }).select("id").maybeSingle();
  const error = result.error;
  if (error || !result.data) {
    logMatchFailure("Could not save competition standings.", error);
    redirect("/admin/matches?error=save-standing");
  }
  refreshMatchPages();
  redirect("/admin/matches?notice=standing-saved");
}

export async function removeCompetitionStandingAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const competitionId = formData.get("competition_id");
  const standingId = formData.get("standing_id");
  if (!validId(competitionId) || !validId(standingId)) redirect("/admin/matches?error=invalid-standing");
  const supabase = await createClient();
  const { error, count } = await supabase.from("competition_standings").delete({ count: "exact" })
    .eq("id", standingId).eq("competition_id", competitionId);
  if (error || !count) {
    logMatchFailure("Could not remove competition standing.", error);
    redirect("/admin/matches?error=save-standing");
  }
  refreshMatchPages();
  redirect(`/admin/matches?competition=${competitionId}&notice=standing-removed`);
}

export async function featureMatchAction(formData: FormData) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const matchId = formData.get("match_id");
  const kind = formData.get("kind");
  if (!validId(matchId) || (kind !== "fixture" && kind !== "result")) {
    redirect("/admin/matches?error=invalid-feature");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_featured_match", {
    p_match_id: matchId,
    p_kind: kind,
  });
  if (error) {
    logMatchFailure("Could not feature match.", error);
    redirect(`/admin/matches/${matchId}?error=feature`);
  }
  refreshMatchPages(matchId);
  redirect(`/admin/matches/${matchId}?notice=featured`);
}
