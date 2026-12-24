import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import Image from "next/image";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { PublicGallery } from "@/components/gallery/public-gallery";
import { PublicYoutubeMedia } from "@/components/media/public-youtube-media";
import Link from "next/link";
import { ClubHonourCard } from "@/components/club/club-components";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  getPublicClubHonours,
  getPublicClubProfile
} from "@/lib/club/queries";

export const dynamic = "force-dynamic";

const pages: Record<string, { title: string; intro: string; label: string }> = {
  club: { title: "The club", intro: "The official website of EFCC Football Club, Garki Area 3, Abuja, Nigeria.", label: "ABOUT EFCC" },
  matches: { title: "Match centre", intro: "Fixtures, results, match reports and updates from the team.", label: "FOLLOW THE ACTION" },
  transfers: { title: "Transfers", intro: "Confirmed player arrivals, departures and club announcements.", label: "SQUAD UPDATES" },
  media: { title: "Videos", intro: "Training videos and videos from previous matches published by EFCC Football Club.", label: "RESOURCES" },
  gallery: { title: "Photo gallery", intro: "Moments from matches, training, tournaments and club events.", label: "THROUGH THE LENS" },
  honours: { title: "Honours", intro: "Celebrating the trophies, tournaments and achievements in our history.", label: "OUR HISTORY" },
  shop: { title: "Official store", intro: "Discover official EFCC Football Club jerseys and merchandise.", label: "WEAR THE COLOURS" },
  contact: { title: "Contact EFCC", intro: "Find the verified public contact information currently available for the club.", label: "CONTACT THE CLUB" }
};

const sectionHeroImages: Record<string, string> = {
  matches: "/image/club/match-center.jpeg",
  transfers: "/image/club/transfer.jpeg",
  media: "/image/club/video.jpeg",
  gallery: "/image/club/gallery.jpeg",
  honours: "/image/club/honours.jpeg",
  shop: "/image/club/official-store.jpeg"
};

async function ClubAboutContent() {
  const profile = await getPublicClubProfile();
  const excerpt = (text: string | null | undefined, fallback: string) => {
    if (!text?.trim()) return fallback;
    const plainText = text.replace(/^#{1,6}\s*/gm, "").replace(/\*/g, "").replace(/\s+/g, " ").trim();
    return plainText.length > 145 ? `${plainText.slice(0, 142).trimEnd()}...` : plainText;
  };
  const cards = [
    {
      label: "ABOUT EFCC",
      title: "Club profile",
      description: excerpt(profile?.introduction, "The approved club introduction will appear here when published."),
      href: "/club/profile",
      image: "/image/club/Club-Profile.jpeg",
      position: "center 43%"
    },
    {
      label: "OUR STORY",
      title: "Historical background",
      description: excerpt(profile?.historical_background, "Read the club's published historical background."),
      href: "/club/story",
      image: "/image/club/Historical-Background.jpeg",
      position: "center 65%"
    },
    {
      label: "OUR PRINCIPLES",
      title: "Vision, mission & values",
      description: excerpt(profile?.mission, "Explore the club's published vision, mission, values and philosophy."),
      href: "/club/values",
      image: "/image/club/Vision-Future.jpeg",
      position: "center 78%"
    },
    {
      label: "MILESTONES",
      title: "Club history",
      description: "Explore approved milestones and stories from the club's history.",
      href: "/club/history",
      image: "/image/club/Club-History.jpeg",
      position: "center 55%"
    },
    {
      label: "LEADERSHIP",
      title: "Club leadership",
      description: "Meet the people represented in the club's published leadership directory.",
      href: "/club/leadership",
      image: "/image/club/Club-Leadership.jpeg",
      position: "center 35%"
    }
  ];

  return (
    <div className="section-content">
      <div className="mb-8 max-w-2xl">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Discover EFCC</p>
        <h2 className="mt-2 text-2xl font-extrabold uppercase tracking-tight text-neutral-950 sm:text-3xl">Inside the club</h2>
        <p className="mt-3 text-sm leading-7 text-neutral-600">Choose a story to explore the club&apos;s published profile, principles, history and leadership.</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(card => (
          <Link
            key={card.href}
            href={card.href}
            className="group block overflow-hidden border border-neutral-200 bg-white transition duration-300 hover:-translate-y-1 hover:border-neutral-300 hover:shadow-[0_18px_40px_rgba(17,17,17,.12)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#da291c]"
          >
            <article>
              <div className="relative aspect-[16/9] overflow-hidden bg-[#151515]">
                <Image
                  src={card.image}
                  alt=""
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                  style={{ objectPosition: card.position }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/10" aria-hidden="true" />
                <span className="absolute bottom-5 left-5 text-[10px] font-bold uppercase tracking-[.18em] text-white">{card.label}</span>
              </div>
              <div className="border-t-2 border-[#da291c] p-5 sm:p-6">
                <h3 className="text-lg font-extrabold uppercase tracking-tight text-neutral-950 sm:text-xl">{card.title}</h3>
                <p className="mt-3 min-h-12 text-sm leading-6 text-neutral-600">{card.description}</p>
                <span className="mt-5 inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.12em] text-[#b51f17]">
                  Discover more <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">→</span>
                </span>
              </div>
            </article>
          </Link>
        ))}
      </div>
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
      <section className={`relative isolate overflow-hidden px-6 text-white ${section === "club" ? "min-h-[320px] bg-[#090b12] py-20 md:min-h-[380px] md:py-24" : "section-hero bg-[#151515] py-28 md:py-36"}`}>
        {section === "club" ? (
          <>
            <Image
              src="/image/club/the-club-heroimage.jpeg"
              alt=""
              fill
              sizes="100vw"
              className="object-cover opacity-35"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/35" aria-hidden="true" />
          </>
        ) : sectionHeroImages[section] ? (
          <>
            <Image
              src={sectionHeroImages[section]}
              alt=""
              fill
              sizes="100vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/55 to-black/20" aria-hidden="true" />
          </>
        ) : null}
        <div className="relative mx-auto max-w-[1384px]">
          <p className="text-xs font-bold tracking-[.2em] text-[#ffaaa1]">{page.label}</p>
          <h1 className={`mt-5 uppercase ${section === "club" ? "max-w-4xl text-4xl font-extrabold leading-[.95] tracking-[-.05em] sm:text-6xl md:text-7xl" : "leading-none"}`}>
            {section === "club" ? "The club" : page.title}
          </h1>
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
          <div className="space-y-10">
            <nav aria-label="Video categories" className="section-content flex flex-wrap gap-2">
              {[
                ["Training Videos", "#youtube-training"],
                ["Previous Match Videos", "#youtube-match_highlights"],
              ].map(([label, href]) => (
                <a key={href} href={href} className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-neutral-700 transition hover:border-[#da291c] hover:bg-[#da291c] hover:text-white">
                  {label}
                </a>
              ))}
            </nav>
            <p className="section-content text-sm text-neutral-600">
              Video links open on YouTube. On mobile, your device may open the YouTube app if installed; otherwise, the video opens in your browser.
            </p>
            <Suspense fallback={<p className="section-content text-sm text-neutral-600" role="status">Loading YouTube videos...</p>}>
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
