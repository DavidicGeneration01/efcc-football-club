import {
  corsHeaders,
  env,
  errorResponse,
  handleOptions,
  json,
  readJson,
  requireStaff,
  sha256,
  youtubeScopes,
} from "../_shared/youtube.ts";

Deno.serve(async request => {
  const options = handleOptions(request);
  if (options) return options;
  let headers: HeadersInit = {};
  try {
    headers = corsHeaders(request);
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, headers);
    const { userId, service } = await requireStaff(request);
    const body = await readJson(request);
    const purpose = body.purpose;
    if (purpose !== "upload" && purpose !== "management") {
      return json({ error: "Choose an upload or management connection." }, 400, headers);
    }

    const state = crypto.randomUUID() + crypto.randomUUID();
    const { error: stateError } = await service.from("youtube_oauth_states").insert({
      state_hash: await sha256(state),
      user_id: userId,
      purpose,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    if (stateError) throw new Error("Could not start the secure Google connection.");

    const redirectUri = `${env("SUPABASE_URL").replace(/\/$/, "")}/functions/v1/youtube-oauth-callback`;
    const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorizationUrl.search = new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      redirect_uri: redirectUri,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "false",
      scope: [...youtubeScopes[purpose]].join(" "),
      state,
    }).toString();

    return json({ authorizationUrl: authorizationUrl.toString() }, 200, headers);
  } catch (error) {
    return errorResponse(error, headers);
  }
});
