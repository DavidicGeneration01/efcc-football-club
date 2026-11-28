import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClubOfficialProfileView } from "@/components/club/club-components";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getPublicClubOfficialBySlug } from "@/lib/club/queries";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const official = await getPublicClubOfficialBySlug(slug);
  return {
    title: official ? `${official.full_name} | EFCC Football Club` : "Club leadership | EFCC Football Club",
    description: official?.introduction ?? undefined
  };
}

export default async function ClubOfficialPage({ params }: Props) {
  const { slug } = await params;
  const official = await getPublicClubOfficialBySlug(slug);
  if (!official) notFound();

  return (
    <>
      <SiteHeader />
      <main>
        <section className="bg-[#151515] px-6 py-12 text-white sm:py-16">
          <div className="mx-auto max-w-[1384px]">
            <Link href="/club/leadership" className="text-xs font-bold uppercase tracking-[.16em] text-neutral-300 hover:text-white">
              ← Club leadership
            </Link>
          </div>
        </section>
        <section className="section">
          <div className="section-content">
            <ClubOfficialProfileView official={official} />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
