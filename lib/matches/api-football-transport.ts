export type ApiFootballTransportResult =
  | { status: "ok"; payload: unknown }
  | { status: "rate-limited" | "unavailable" };

export async function requestApiFootballLineups(
  fixtureId: number,
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<ApiFootballTransportResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const endpoint = new URL("https://v3.football.api-sports.io/fixtures/lineups");
  endpoint.searchParams.set("fixture", String(fixtureId));

  try {
    const response = await fetcher(endpoint, {
      headers: { "x-apisports-key": apiKey },
      signal: controller.signal,
    });
    if (response.status === 429) return { status: "rate-limited" };
    if (!response.ok) return { status: "unavailable" };
    return { status: "ok", payload: await response.json() as unknown };
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timeout);
  }
}
