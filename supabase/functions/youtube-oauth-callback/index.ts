import {
  corsHeaders,
  createServiceClient,
  encryptSecret,
  env,
  handleOptions,
  mediaRoles,
  sha256,
  youtubeScopes,
  writeActionLog,
} from "../_shared/youtube.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type OAuthState = {
  user_id: string;
  purpose: "upload" | "management";
  expires_at: string;
};

function redirectToAdmin(result: "connected" | "error"): Response {
  const siteUrl = env("EFCC_SITE_URL").replace(/\/$/, "");
  return new Response(null, {
    status: 303,
    headers: { location: `${siteUrl}/admin/videos?youtube=${result}`, "cache-control": "no-store" },
  });
}

Deno.serve(async request => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "GET") return new Response("Method not allowed.", { status: 405 });
  let service: SupabaseClient | null = null;
  let actorId: string | null = null;
  let purpose: "upload" | "management" | null = null;
  try {
    const headers = corsHeaders(request);
    const url = new URL(request.url);
    const state = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    if (url.searchParams.has("error") || !state || !code) return redirectToAdmin("error");

    service = createServiceClient();
    const stateHash = await sha256(state);
    const { data: stateRecord, error: stateError } = await service
      .from("youtube_oauth_states")
      .delete()
      .eq("state_hash", stateHash)
      .select("user_id,purpose,expires_at")
      .maybeSingle();
    if (stateError || !stateRecord) return redirectToAdmin("error");
    const oauthState = stateRecord as OAuthState;
    actorId = oauthState.user_id;
    purpose = oauthState.purpose;
    if (Date.parse(oauthState.expires_at) <= Date.now()) return redirectToAdmin("error");
    const { data: roleRecord, error: roleError } = await service.from("user_roles")
      .select("role")
      .eq("user_id", actorId)
      .maybeSingle();
    if (roleError || !roleRecord || !mediaRoles.includes(roleRecord.role)) {
      return redirectToAdmin("error");
    }

    const redirectUri = `${env("SUPABASE_URL").replace(/\/$/, "")}/functions/v1/youtube-oauth-callback`;
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env("GOOGLE_CLIENT_ID"),
        client_secret: env("GOOGLE_CLIENT_SECRET"),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || typeof tokenData.access_token !== "string") {
      throw new Error("Google authorization code exchange failed.");
    }

    const scopeList = typeof tokenData.scope === "string" ? tokenData.scope.split(" ") : [];
    if (!youtubeScopes[purpose].every(scope => scopeList.includes(scope))) {
      throw new Error("Google did not grant all permissions required for this connection.");
    }
    if (purpose === "upload" && scopeList.some(scope =>
      scope === "https://www.googleapis.com/auth/youtube.force-ssl" ||
      scope === "https://www.googleapis.com/auth/youtube"
    )) {
      throw new Error("Google returned a broader token than the upload-only browser grant permits.");
    }

    const identityResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${tokenData.access_token}` },
    });
    const identity = await identityResponse.json();
    if (!identityResponse.ok || typeof identity.sub !== "string") {
      throw new Error("Could not verify the authorized Google account.");
    }

    const channelId = env("YOUTUBE_CHANNEL_ID");
    let channelTitle: string | null = null;
    if (purpose === "management") {
      const channelResponse = await fetch(
        "https://www.googleapis.com/youtube/v3/channels?part=id%2Csnippet&mine=true&maxResults=50",
        { headers: { authorization: `Bearer ${tokenData.access_token}` } },
      );
      const channelResult = await channelResponse.json();
      const channel = (channelResult.items ?? []).find((item: { id?: string }) => item.id === channelId);
      if (!channelResponse.ok || !channel) {
        throw new Error("The authorized Google account does not control the configured EFCC YouTube channel.");
      }
      channelTitle = typeof channel.snippet?.title === "string" ? channel.snippet.title : null;
    }

    const { data: existing, error: existingError } = await service
      .from("youtube_channel_connections")
      .select("*")
      .eq("youtube_channel_id", channelId)
      .maybeSingle();
    if (existingError) throw new Error("Could not verify the existing YouTube connection.");

    if (purpose === "upload") {
      if (!existing?.management_refresh_token_ciphertext || existing.google_account_sub !== identity.sub) {
        throw new Error("Connect and verify the channel-management account before enabling uploads.");
      }
    } else if (existing?.google_account_sub && existing.google_account_sub !== identity.sub) {
      throw new Error("The Google account differs from the previously verified channel owner.");
    }

    const currentRefreshToken = tokenData.refresh_token as string | undefined;
    const oldToken = purpose === "upload"
      ? existing?.upload_refresh_token_ciphertext
      : existing?.management_refresh_token_ciphertext;
    const encryptedRefreshToken = currentRefreshToken
      ? await encryptSecret(currentRefreshToken)
      : oldToken;
    if (!encryptedRefreshToken) throw new Error("Google did not return a refresh token; revoke the prior app grant and reconnect.");

    const now = new Date().toISOString();
    const connection = {
      youtube_channel_id: channelId,
      google_account_sub: identity.sub,
      channel_title: channelTitle ?? existing?.channel_title ?? null,
      connected_by: actorId,
      updated_at: now,
      ...(purpose === "upload"
        ? {
            upload_refresh_token_ciphertext: encryptedRefreshToken,
            upload_granted_scopes: scopeList,
            upload_connected_at: now,
          }
        : {
            management_refresh_token_ciphertext: encryptedRefreshToken,
            management_granted_scopes: scopeList,
            management_connected_at: now,
          }),
    };
    const { error: saveError } = await service
      .from("youtube_channel_connections")
      .upsert(connection, { onConflict: "youtube_channel_id" });
    if (saveError) throw new Error("Could not save the protected YouTube connection.");

    await writeActionLog(service, {
      actorId,
      action: `oauth_${purpose}_connected`,
      targetType: "connection",
      targetId: channelId,
      outcome: "success",
    });
    return new Response(null, {
      status: 303,
      headers: {
        ...headers,
        location: `${env("EFCC_SITE_URL").replace(/\/$/, "")}/admin/videos?youtube=connected`,
      },
    });
  } catch (error) {
    console.error("YouTube OAuth callback failed.", error instanceof Error ? error.message : "unknown");
    if (service && actorId && purpose) {
      await writeActionLog(service, {
        actorId,
        action: `oauth_${purpose}_connected`,
        targetType: "connection",
        outcome: "failure",
        errorCode: "oauth_callback_failed",
      });
    }
    return redirectToAdmin("error");
  }
});
