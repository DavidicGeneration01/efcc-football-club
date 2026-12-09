import "server-only";

import { unstable_cache } from "next/cache";
import type { MatchStatus } from "@/lib/matches/types";
import { mapApiFootballLineups } from "@/lib/matches/api-football-lineups";
import { requestApiFootballLineups } from "@/lib/matches/api-football-transport";

export type FixtureLineupsResult = {
  status: "ready" | "not-linked" | "unconfigured" | "not-published" | "unmatched" | "rate-limited" | "unavailable";
  home: ReturnType<typeof mapApiFootballLineups>["home"];
  away: ReturnType<typeof mapApiFootballLineups>["away"];
};

function hasProviderErrors(payload: unknown) {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return false;
  const errors = (payload as Record<string, unknown>).errors;
  if (errors === null || errors === undefined) return false;
  if (typeof errors === "object" && errors !== null) return Object.keys(errors).length > 0;
  return Boolean(errors);
}

class ApiFootballRequestError extends Error {
  constructor(readonly status: "rate-limited" | "unavailable") {
    super(status);
  }
}

export async function getApiFootballLineups({
  fixtureId,
  homeTeamId,
  awayTeamId,
  matchStatus,
}: {
  fixtureId: number | null;
  homeTeamId: number | null;
  awayTeamId: number | null;
  matchStatus: MatchStatus;
}): Promise<FixtureLineupsResult> {
  const empty = { home: null, away: null };
  if (!fixtureId || !homeTeamId || !awayTeamId || homeTeamId === awayTeamId) {
    return { status: "not-linked", ...empty };
  }

  const apiKey = process.env.API_FOOTBALL_API_KEY;
  if (!apiKey) return { status: "unconfigured", ...empty };

  const revalidateSeconds = matchStatus === "live" || matchStatus === "half_time" ? 900 : 86400;
  const loadCached = unstable_cache(
    async () => {
      const result = await requestApiFootballLineups(fixtureId, apiKey);
      if (result.status !== "ok") throw new ApiFootballRequestError(result.status);
      return result.payload;
    },
    [
      "api-football-fixture-lineups",
      String(fixtureId),
      String(homeTeamId),
      String(awayTeamId),
      String(revalidateSeconds),
    ],
    { revalidate: revalidateSeconds, tags: [`api-football-lineups-${fixtureId}`] },
  );
  let payload: unknown;
  try {
    payload = await loadCached();
  } catch (error) {
    if (error instanceof ApiFootballRequestError && error.status === "rate-limited") {
      console.error("API-Football lineup request was rate limited.", { fixtureId });
      return { status: "rate-limited", ...empty };
    }
    console.error("API-Football lineup request failed.", { fixtureId });
    return { status: "unavailable", ...empty };
  }
  if (hasProviderErrors(payload)) {
    console.error("API-Football returned an error for fixture lineups.", { fixtureId });
    return { status: "unavailable", ...empty };
  }
  if (typeof payload !== "object" || payload === null
    || !Array.isArray((payload as Record<string, unknown>).response)) {
    console.error("API-Football returned an invalid lineup response.", { fixtureId });
    return { status: "unavailable", ...empty };
  }

  const lineups = mapApiFootballLineups(payload, {
    home: homeTeamId,
    away: awayTeamId,
  });
  if (!lineups.home && !lineups.away) {
    const response = (payload as { response: unknown[] }).response;
    return {
      status: response.length ? "unmatched" : "not-published",
      ...empty,
    };
  }
  return { status: "ready", ...lineups };
}
