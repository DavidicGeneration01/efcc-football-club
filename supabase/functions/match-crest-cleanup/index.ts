import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const bucket = "efcc-temporary-match-media";
const staffRoles = ["super_admin", "admin", "editor"];
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function env(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required function setting: ${name}`);
  return value;
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function serviceClient() {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function authorize(request: Request, service: SupabaseClient) {
  const authorization = request.headers.get("authorization") ?? "";
  const scheduledSecret = Deno.env.get("MATCH_CREST_CLEANUP_SECRET");
  if (scheduledSecret && constantTimeEqual(authorization, `Bearer ${scheduledSecret}`)) return true;

  const tokenMatch = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!tokenMatch) return false;
  const userClient = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(tokenMatch[1]);
  if (authError || !authData.user) return false;
  const { data: role, error: roleError } = await service.from("user_roles")
    .select("role")
    .eq("user_id", authData.user.id)
    .maybeSingle();
  return !roleError && Boolean(role && staffRoles.includes(role.role));
}

function errorCode(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return "cleanup_failed";
  return typeof error.code === "string" && /^[A-Z0-9]{5}$/.test(error.code)
    ? error.code
    : "cleanup_failed";
}

async function finishJob(service: SupabaseClient, id: string) {
  const { error } = await service.from("match_crest_cleanup_jobs")
    .update({
      status: "completed",
      last_error_code: null,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

async function queueRetry(service: SupabaseClient, job: { id: string; attempts: number }, error: unknown) {
  const delaySeconds = Math.min(3600, 30 * (2 ** Math.min(job.attempts, 7)));
  const { error: updateError } = await service.from("match_crest_cleanup_jobs")
    .update({
      status: "pending",
      next_attempt_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
      last_error_code: errorCode(error),
      updated_at: new Date().toISOString(),
    })
    .eq("id", job.id);
  if (updateError) console.error("Could not reschedule temporary crest cleanup.", errorCode(updateError));
  console.error("Temporary crest cleanup will retry.", errorCode(error));
}

async function processJob(
  service: SupabaseClient,
  job: { id: string; match_id: string; media_id: string; storage_path: string; attempts: number },
) {
  const { data: media, error: mediaError } = await service.from("media_items")
    .select("storage_path,usage_scope,media_type")
    .eq("id", job.media_id)
    .maybeSingle();
  if (mediaError) throw mediaError;
  if (media && (
    media.usage_scope !== "opponent_match_crest"
    || media.media_type !== "image"
    || media.storage_path !== job.storage_path
  )) {
    throw new Error("Temporary crest metadata no longer matches the queued object.");
  }

  const { data: match, error: matchError } = await service.from("matches")
    .select("opponent_crest_media_id,status,publication_status")
    .eq("id", job.match_id)
    .maybeSingle();
  if (matchError) throw matchError;
  if (match?.opponent_crest_media_id === job.media_id
    && !["full_time", "cancelled"].includes(match.status)
    && match.publication_status !== "archived") {
    const { error: removeJobError } = await service.from("match_crest_cleanup_jobs")
      .delete()
      .eq("id", job.id);
    if (removeJobError) throw removeJobError;
    return "retained";
  }

  if (match?.opponent_crest_media_id === job.media_id) {
    const { error: clearError } = await service.from("matches")
      .update({ opponent_crest_media_id: null, updated_at: new Date().toISOString() })
      .eq("id", job.match_id)
      .eq("opponent_crest_media_id", job.media_id);
    if (clearError) throw clearError;
  }

  const { data: references, error: referenceError } = await service.from("matches")
    .select("id")
    .eq("opponent_crest_media_id", job.media_id)
    .limit(1);
  if (referenceError) throw referenceError;
  if (references?.length) {
    await finishJob(service, job.id);
    return "shared";
  }

  if (media) {
    const { data: sharedMedia, error: sharedMediaError } = await service.from("media_items")
      .select("id")
      .eq("storage_path", job.storage_path)
      .neq("id", job.media_id)
      .limit(1);
    if (sharedMediaError) throw sharedMediaError;
    if (sharedMedia?.length) {
      const { error: deleteMediaError } = await service.from("media_items")
        .delete()
        .eq("id", job.media_id)
        .eq("usage_scope", "opponent_match_crest")
        .eq("storage_path", job.storage_path);
      if (deleteMediaError) throw deleteMediaError;
      await finishJob(service, job.id);
      return "shared";
    }

    const { error: storageError } = await service.storage.from(bucket).remove([job.storage_path]);
    if (storageError) throw storageError;
    const { error: deleteMediaError } = await service.from("media_items")
      .delete()
      .eq("id", job.media_id)
      .eq("usage_scope", "opponent_match_crest")
      .eq("storage_path", job.storage_path);
    if (deleteMediaError) throw deleteMediaError;
  }
  await finishJob(service, job.id);
  return "deleted";
}

Deno.serve(async request => {
  if (request.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405 });
  const service = serviceClient();
  if (!await authorize(request, service)) {
    return Response.json({ error: "Not authorized." }, { status: 401 });
  }

  let matchId: string | null = null;
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && "matchId" in body) {
      const requestedId = body.matchId;
      if (typeof requestedId !== "string" || !uuidPattern.test(requestedId)) {
        return Response.json({ error: "Match identifier is invalid." }, { status: 400 });
      }
      matchId = requestedId;
    }
  } catch {
    return Response.json({ error: "A JSON request body is required." }, { status: 400 });
  }

  const staleProcessingBefore = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { error: recoveryError } = await service.from("match_crest_cleanup_jobs")
    .update({
      status: "pending",
      next_attempt_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("status", "processing")
    .lt("updated_at", staleProcessingBefore);
  if (recoveryError) {
    console.error("Could not recover stale temporary crest cleanup jobs.", errorCode(recoveryError));
    return Response.json({ error: "Cleanup queue is temporarily unavailable." }, { status: 503 });
  }

  let query = service.from("match_crest_cleanup_jobs")
    .select("id,match_id,media_id,storage_path,attempts")
    .eq("status", "pending")
    .lte("next_attempt_at", new Date().toISOString())
    .order("created_at", { ascending: true })
    .limit(50);
  if (matchId) query = query.eq("match_id", matchId);
  const { data: jobs, error: jobsError } = await query;
  if (jobsError) {
    console.error("Could not load temporary crest cleanup jobs.", errorCode(jobsError));
    return Response.json({ error: "Cleanup queue is temporarily unavailable." }, { status: 503 });
  }

  const result = { processed: 0, deleted: 0, sharedRetained: 0, retryQueued: 0 };
  for (const candidate of jobs ?? []) {
    const { data: job, error: claimError } = await service.from("match_crest_cleanup_jobs")
      .update({
        status: "processing",
        attempts: candidate.attempts + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", candidate.id)
      .eq("status", "pending")
      .select("id,match_id,media_id,storage_path,attempts")
      .maybeSingle();
    if (claimError) {
      await queueRetry(service, candidate, claimError);
      result.retryQueued += 1;
      continue;
    }
    if (!job) continue;

    result.processed += 1;
    try {
      const outcome = await processJob(service, job);
      if (outcome === "deleted") result.deleted += 1;
      if (outcome === "shared") result.sharedRetained += 1;
    } catch (error) {
      await queueRetry(service, job, error);
      result.retryQueued += 1;
    }
  }
  return Response.json(result, { headers: { "cache-control": "no-store" } });
});
