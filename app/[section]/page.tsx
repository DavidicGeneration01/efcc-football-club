import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { PublicGallery } from "@/components/gallery/public-gallery";
import { PublicYoutubeMedia } from "@/components/media/public-youtube-media";
import Link from "next/link";
import { ClubHistoryTimeline, ClubHonourCard, ClubOfficialCard } from "@/components/club/club-components";
import { ProfileBiography } from "@/components/team/profile-biography";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  getPublicClubHistory,
  getPublicClubHonours,
  getPublicClubOfficials,
  getPublicClubProfile
} from "@/lib/club/queries";

export const dynamic = "force-dynamic";

const pages: Record<string, { title: string; intro: string; label: string }> = {
  club: { title: "The club", intro: "The official website of EFCC Football Club, Garki Area 3, Abuja, Nigeria.", label: "ABOUT EFCC" },
  matches: { title: "Match centre", intro: "Fixtures, results, match reports and updates from the team.", label: "FOLLOW THE ACTION" },
  transfers: { title: "Transfers", intro: "Confirmed player arrivals, departures and club announcements.", label: "SQUAD UPDATES" },
  media: { title: "Media centre", intro: "Videos, interviews, match highlights and live coverage.", label: "WATCH & EXPLORE" },
  gallery: { title: "Photo gallery", intro: "Moments from matches, training, tournaments and club events.", label: "THROUGH THE LENS" },
  honours: { title: "Honours", intro: "Celebrating the trophies, tournaments and achievements in our history.", label: "OUR HISTORY" },
  shop: { title: "Official store", intro: "Discover official EFCC Football Club jerseys and merchandise.", label: "WEAR THE COLOURS" },
  contact: { title: "Contact EFCC", intro: "Find the verified public contact information currently available for the club.", label: "CONTACT THE CLUB" }
};

async function ClubAboutContent() {
  const [profile, officials, milestones] = await Promise.all([
    getPublicClubProfile(),
    getPublicClubOfficials(),
    getPublicClubHistory()
  ]);
  const groupOrder = ["ownership", "board", "executive", "administration"];
  const previewOfficials = [...officials]
    .sort((a, b) => groupOrder.indexOf(a.leadership_group) - groupOrder.indexOf(b.leadership_group))
    .slice(0, 4);

  return (
    <div className="section-content space-y-16">
      <section className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
        <article className="border border-neutral-200 bg-white p-7 sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club profile</p>
          <h2 className="mt-3 text-2xl font-bold uppercase text-neutral-950 sm:text-3xl">
            {profile?.club_name || "Official club profile"}
          </h2>
          {profile?.introduction ? (
            <ProfileBiography biography={profile.introduction} />
          ) : (
            <p className="mt-4 text-sm leading-7 text-neutral-600">Approved club introduction has not yet been published.</p>
          )}
        </article>
        <article className="border border-neutral-200 bg-neutral-50 p-7 sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Historical background</p>
          {profile?.historical_background ? (
            <ProfileBiography biography={profile.historical_background} />
          ) : (
            <p className="mt-4 text-sm leading-7 text-neutral-600">Approved historical information has not yet been published.</p>
          )}
        </article>
      </section>

      <section className="grid gap-5 md:grid-cols-2">
        {[
          ["Vision", profile?.vision],
          ["Mission", profile?.mission],
          ["Core values", profile?.core_values?.join("\n")],
          ["Club philosophy", profile?.philosophy]
        ].map(([title, content]) => (
          <article key={title} className="border border-neutral-200 bg-white p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">The club</p>
            <h2 className="mt-2 text-xl font-bold uppercase text-neutral-950">{title}</h2>
            {content ? (
              title === "Core values" && profile?.core_values?.length ? (
                <ul className="mt-4 space-y-2 text-sm leading-6 text-neutral-700">
                  {profile.core_values.map((value, index) => <li key={`${value}-${index}`} className="border-t border-neutral-100 pt-2">{value}</li>)}
                </ul>
              ) : <ProfileBiography biography={content} />
            ) : (
              <p className="mt-4 text-sm leading-7 text-neutral-600">Approved content has not yet been published.</p>
            )}
          </article>
        ))}
      </section>

      <section aria-labelledby="club-history-heading">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Our story</p>
            <h2 id="club-history-heading" className="mt-2 text-2xl font-bold uppercase text-neutral-950 sm:text-3xl">Club history</h2>
          </div>
        </div>
        <ClubHistoryTimeline milestones={milestones} />
      </section>

      <section aria-labelledby="club-leadership-preview">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Leadership and administration</p>
            <h2 id="club-leadership-preview" className="mt-2 text-2xl font-bold uppercase text-neutral-950 sm:text-3xl">The people behind the club</h2>
          </div>
          <Link href="/club/leadership" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">
            View leadership directory
          </Link>
        </div>
        {previewOfficials.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {previewOfficials.map(official => <ClubOfficialCard key={official.id} official={official} />)}
          </div>
        ) : (
          <p className="border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm leading-6 text-neutral-600">No approved leadership profiles have been published.</p>
        )}
      </section>
    </div>
  );
}

async function PublicHonoursContent() {
  const honours = await getPublicClubHonours();
  return honours.length ? (
    <div className="section-content grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {honours.map(honour => <ClubHonourCard key={honour.id} honour={honour} />)}
    </div>
  ) : (
    <div className="section-content border border-dashed border-neutral-300 bg-neutral-50 p-8 md:p-14">
      <p className="text-xs font-bold tracking-[.18em] text-[#da291c]">CLUB ACHIEVEMENTS</p>
      <h2 className="mt-4 text-2xl font-bold uppercase text-neutral-950">Honours</h2>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-neutral-600">No approved honours or achievements have been published.</p>
    </div>
  );
}

function ContactContent() {
  const contactDetails: Array<{ label: string; value: string; href?: string }> = [];

  return (
    <div className="section-content grid gap-5 md:grid-cols-2">
      <article className="border border-neutral-200 bg-white p-7 sm:p-9">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Official contact</p>
        <h2 className="mt-3 uppercase">Contact details</h2>
        {contactDetails.length ? (
          <ul className="mt-6 space-y-4">
            {contactDetails.map(detail => (
              <li key={detail.label} className="border-t border-neutral-200 pt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">{detail.label}</p>
                {detail.href ? (
                  <a className="mt-2 inline-block text-sm font-semibold text-[#b51f17] hover:underline" href={detail.href}>
                    {detail.value}
                  </a>
                ) : (
                  <p className="mt-2 text-sm leading-6 text-neutral-800">{detail.value}</p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm leading-7 text-neutral-600">
            No public email address or telephone number has been supplied for publication. Verified contact channels can be added here when approved.
          </p>
        )}
      </article>
      <article className="border border-neutral-200 bg-neutral-50 p-7 sm:p-9">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Location reference</p>
        <h2 className="mt-3 uppercase">Garki Area 3, Abuja</h2>
        <p className="mt-4 text-sm leading-7 text-neutral-600">
          The website identifies EFCC Football Club with Garki Area 3, Abuja, Nigeria. A street or postal address is not currently available here.
        </p>
      </article>
    </div>
  );
}

function StoreContent() {
  return (
    <div className="section-content max-w-4xl rounded-sm border border-neutral-200 bg-white p-7 shadow-[0_12px_32px_rgba(17,17,17,.07)] sm:p-10">
      <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Official EFCC merchandise</p>
      <h2 className="mt-3 uppercase">The store is being prepared</h2>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-neutral-600">
        The product catalogue and secure checkout are not available yet. No purchases or payments can currently be made through this website.
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link href="/account/sign-up" className="primary-button">Create customer account</Link>
        <Link href="/account/login" className="inline-flex items-center border border-neutral-300 px-5 py-3 text-xs font-bold uppercase tracking-wider hover:bg-neutral-50">Sign in</Link>
      </div>
    </div>
  );
}

export function generateStaticParams() {
  return Object.keys(pages).map(section => ({ section }));
}

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const page = pages[section];
  if (!page) notFound();
  if (section === "shop") {
    if (!hasSupabaseEnv()) redirect("/account/login?next=%2Fshop&error=configuration");
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) redirect("/account/login?next=%2Fshop");
  }

  return <>
    <SiteHeader />
    <main>
      <section className="section-hero bg-[#151515] px-6 py-28 text-white md:py-36">
        <div className="mx-auto max-w-[1384px]">
          <p className="text-xs font-bold tracking-[.2em] text-[#ffaaa1]">{page.label}</p>
          <h1 className="mt-5 uppercase leading-none">{page.title}</h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-neutral-300">{page.intro}</p>
        </div>
      </section>
      <section className="section">
        {section === "club" ? (
          <ClubAboutContent />
        ) : section === "honours" ? (
          <PublicHonoursContent />
        ) : section === "contact" ? (
          <ContactContent />
        ) : section === "shop" ? (
          <StoreContent />
        ) : section === "gallery" ? (
          <Suspense fallback={<p className="section-content text-sm text-neutral-600" role="status">Loading the EFCC photo gallery...</p>}>
            <PublicGallery />
          </Suspense>
        ) : section === "media" ? (
          <div className="space-y-16">
            <nav aria-label="Media centre categories" className="section-content flex flex-wrap gap-2">
              {[
                ["Training Photos", "#gallery-training"],
                ["Match Day Photos", "#gallery-matchday"],
                ["Training Videos", "#youtube-training"],
                ["Match Videos", "#youtube-match_highlights"],
                ["EFCC Live", "#public-efcc-live"],
              ].map(([label, href]) => (
                <a key={href} href={href} className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-neutral-700 transition hover:border-[#da291c] hover:bg-[#da291c] hover:text-white">
                  {label}
                </a>
              ))}
            </nav>
            <Suspense fallback={<p className="section-content text-sm text-neutral-600" role="status">Loading EFCC photography...</p>}>
              <PublicGallery />
            </Suspense>
            <Suspense fallback={<p className="section-content text-sm text-neutral-600" role="status">Loading YouTube videos and livestreams...</p>}>
              <PublicYoutubeMedia />
            </Suspense>
          </div>
        ) : (
          <div className="section-content border border-dashed border-neutral-300 bg-neutral-50 p-8 md:p-14">
            <p className="text-xs font-bold tracking-[.18em] text-[#da291c]">CONTENT MODULE READY FOR INTEGRATION</p>
            <h2 className="mt-4 uppercase">EFCC {page.title}</h2>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-neutral-600">This page structure is in place. The next development phase connects this section to Supabase so authorized club staff can manage its content through the administration dashboard.</p>
          </div>
        )}
      </section>
    </main>
    <SiteFooter />
  </>;
}
