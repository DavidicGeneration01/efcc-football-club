import type { MetadataRoute } from "next";
import { getPublicClubOfficials } from "@/lib/club/queries";
import { getPublishedPlayers, getPublishedTeamStaff } from "@/lib/team/queries";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

const publicPaths = [
  "/",
  "/club",
  "/club/profile",
  "/club/story",
  "/club/values",
  "/club/history",
  "/club/leadership",
  "/team",
  "/team/former",
  "/team?section=academy",
  "/team?section=u18",
  "/team?section=on_loan",
  "/team?section=staff",
  "/matches",
  "/blog",
  "/media",
  "/gallery",
  "/transfers",
  "/honours",
  "/shop",
  "/contact",
  "/privacy",
  "/terms"
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const entries: MetadataRoute.Sitemap = publicPaths.map(path => ({
    url: new URL(path, siteUrl).toString()
  }));

  if (!hasSupabaseEnv()) return entries;

  try {
    const supabase = await createClient();
    const now = new Date().toISOString();
    const pageSize = 500;
    let from = 0;
    let hasMore = true;

    while (hasMore) {
      const { data, error } = await supabase
        .from("news")
        .select("slug,updated_at")
        .eq("status", "published")
        .not("published_at", "is", null)
        .lte("published_at", now)
        .order("published_at", { ascending: false })
        .range(from, from + pageSize - 1);

      if (error) throw error;

      entries.push(...data.map(article => ({
        url: new URL(`/blog/${encodeURIComponent(article.slug)}`, siteUrl).toString(),
        lastModified: article.updated_at
      })));

      hasMore = data.length === pageSize;
      from += pageSize;
    }
  } catch (error) {
    console.error("Could not load published news for the sitemap.", error);
  }

  try {
    const [currentPlayers, formerPlayers, staff] = await Promise.all([
      getPublishedPlayers("current"),
      getPublishedPlayers("former"),
      getPublishedTeamStaff()
    ]);

    entries.push(
      ...[...currentPlayers, ...formerPlayers].map(player => ({
        url: new URL(`/team/${encodeURIComponent(player.slug)}`, siteUrl).toString()
      })),
      ...staff.map(member => ({
        url: new URL(`/team/staff/${encodeURIComponent(member.slug)}`, siteUrl).toString()
      }))
    );
  } catch (error) {
    console.error("Could not load published team profiles for the sitemap.", error);
  }

  try {
    const officials = await getPublicClubOfficials();
    entries.push(...officials.map(official => ({
      url: new URL(`/club/leadership/${encodeURIComponent(official.slug)}`, siteUrl).toString()
    })));
  } catch (error) {
    console.error("Could not load published club leadership for the sitemap.", error);
  }

  return entries;
}
