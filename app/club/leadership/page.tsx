import Image from "next/image";
import Link from "next/link";
import { ClubLeadershipGroups } from "@/components/club/club-components";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getPublicClubOfficials } from "@/lib/club/queries";

export const dynamic = "force-dynamic";

export default async function ClubLeadershipPage() {
  const officials = await getPublicClubOfficials();
  return (
    <>
      <SiteHeader />
      <main>
        <section className="relative isolate overflow-hidden bg-[#151515] px-6 py-24 text-white md:min-h-[380px] md:py-32">
          <Image
            src="/image/club/club-leadership-heroimage.jpeg"
            alt=""
            fill
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/65 to-black/20" aria-hidden="true" />
          <div className="relative mx-auto max-w-[1384px]">
            <Link href="/club" className="text-xs font-bold uppercase tracking-[.16em] text-neutral-300 hover:text-white">
              ← The Club
            </Link>
            <p className="mt-8 text-xs font-bold tracking-[.2em] text-[#ffaaa1]">LEADERSHIP & ADMINISTRATION</p>
            <h1 className="mt-4 text-4xl font-bold uppercase leading-none sm:text-6xl">Club leadership</h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-neutral-300">
              Approved profiles for the people responsible for the club’s ownership, board, executive management and administration.
            </p>
          </div>
        </section>
        <section className="section">
          <div className="section-content">
            {officials.length ? (
              <ClubLeadershipGroups officials={officials} />
            ) : (
              <div className="border border-dashed border-neutral-300 bg-neutral-50 p-8 md:p-14">
                <p className="text-xs font-bold tracking-[.18em] text-[#da291c]">LEADERSHIP DIRECTORY</p>
                <h2 className="mt-4 text-2xl font-bold uppercase text-neutral-950">Profiles coming when approved</h2>
                <p className="mt-3 max-w-2xl text-sm leading-7 text-neutral-600">
                  No club leadership profiles have been approved for publication.
                </p>
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
