import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { TeamStaffProfileView } from "@/components/team/player-components";
import { getPublishedTeamStaffBySlug } from "@/lib/team/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const staff = await getPublishedTeamStaffBySlug(slug);
  if (!staff) return { title: "Football staff profile not found" };

  const title = `${staff.full_name} | EFCC Football Staff`;
  const description = staff.biography || `Official EFCC Football Club profile for ${staff.full_name}, ${staff.role_title}.`;
  const image = staff.photo_media_id ? `/api/team-media/${staff.photo_media_id}` : undefined;

  return {
    title,
    description,
    alternates: { canonical: `/team/staff/${staff.slug}` },
    openGraph: {
      title,
      description,
      type: "profile",
      url: `/team/staff/${staff.slug}`,
      ...(image ? { images: [{ url: image, alt: `${staff.full_name} portrait` }] } : {})
    }
  };
}

export default async function TeamStaffProfilePage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const staff = await getPublishedTeamStaffBySlug(slug);
  if (!staff) notFound();

  return (
    <>
      <SiteHeader />
      <main>
        <section className="section-hero bg-[#151515] px-6 py-16 text-white md:py-20">
          <div className="mx-auto max-w-[1384px]">
            <Link href="/team?section=staff" className="text-xs font-bold uppercase tracking-[.18em] text-[#ffaaa1] hover:underline">
              ← Football staff
            </Link>
            <div className="mt-8">
              <TeamStaffProfileView staff={staff} />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
