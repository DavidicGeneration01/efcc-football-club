import Link from "next/link";
import { notFound } from "next/navigation";
import { ClubHistoryTimeline } from "@/components/club/club-components";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ProfileBiography } from "@/components/team/profile-biography";
import { getPublicClubHistory, getPublicClubProfile } from "@/lib/club/queries";

export const dynamic = "force-dynamic";

const clubTopics = {
  profile: {
    label: "ABOUT EFCC",
    title: "Club profile",
    description: "The official club profile and introduction."
  },
  story: {
    label: "OUR STORY",
    title: "Historical background",
    description: "The club's published historical background."
  },
  values: {
    label: "OUR PRINCIPLES",
    title: "Vision, mission & values",
    description: "The club's published vision, mission, core values and philosophy."
  },
  history: {
    label: "MILESTONES",
    title: "Club history",
    description: "Published milestones from the club's history."
  }
} as const;

function PublishedText({ text, emptyMessage }: { text?: string | null; emptyMessage: string }) {
  return text?.trim()
    ? <ProfileBiography biography={text} />
    : <p className="mt-4 text-sm leading-7 text-neutral-600">{emptyMessage}</p>;
}

export default async function ClubTopicPage({ params }: { params: Promise<{ topic: string }> }) {
  const { topic } = await params;
  if (!(topic in clubTopics)) notFound();
  const page = clubTopics[topic as keyof typeof clubTopics];

  let content;
  if (topic === "history") {
    const milestones = await getPublicClubHistory();
    content = <ClubHistoryTimeline milestones={milestones} />;
  } else {
    const profile = await getPublicClubProfile();
    if (topic === "profile") {
      content = (
        <article className="border border-neutral-200 border-l-4 border-l-[#da291c] bg-white p-6 sm:p-10">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Official profile</p>
          <h2 className="mt-3 text-2xl font-extrabold uppercase tracking-tight text-neutral-950 sm:text-3xl">
            {profile?.club_name || "EFCC Football Club"}
          </h2>
          <PublishedText text={profile?.introduction} emptyMessage="Approved club introduction has not yet been published." />
        </article>
      );
    } else if (topic === "story") {
      content = (
        <article className="border border-neutral-200 border-l-4 border-l-[#da291c] bg-white p-6 sm:p-10">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Historical background</p>
          <h2 className="mt-3 text-2xl font-extrabold uppercase tracking-tight text-neutral-950 sm:text-3xl">Our story</h2>
          <PublishedText text={profile?.historical_background} emptyMessage="Approved historical information has not yet been published." />
        </article>
      );
    } else {
      const valueSections = [
        { title: "Vision", text: profile?.vision },
        { title: "Mission", text: profile?.mission },
        { title: "Club philosophy", text: profile?.philosophy }
      ];
      content = (
        <div className="grid gap-5 md:grid-cols-2">
          {valueSections.map(section => (
            <article key={section.title} className="border border-neutral-200 bg-white p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">EFCC FOOTBALL CLUB</p>
              <h2 className="mt-2 text-xl font-extrabold uppercase tracking-tight text-neutral-950">{section.title}</h2>
              <PublishedText text={section.text} emptyMessage="Approved content has not yet been published." />
            </article>
          ))}
          <article className="border border-neutral-200 bg-white p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">EFCC FOOTBALL CLUB</p>
            <h2 className="mt-2 text-xl font-extrabold uppercase tracking-tight text-neutral-950">Core values</h2>
            {profile?.core_values?.length ? (
              <ul className="mt-4 space-y-3 text-sm leading-6 text-neutral-700">
                {profile.core_values.map((value, index) => (
                  <li key={`${value}-${index}`} className="border-t border-neutral-100 pt-3">{value}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm leading-7 text-neutral-600">Approved core values have not yet been published.</p>
            )}
          </article>
        </div>
      );
    }
  }

  return (
    <>
      <SiteHeader />
      <main>
        <section className="bg-[#111] px-6 py-14 text-white sm:py-20">
          <div className="mx-auto max-w-[1080px]">
            <Link href="/club" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-neutral-300 transition hover:text-white">
              <span aria-hidden="true">←</span> The Club
            </Link>
            <p className="mt-9 text-xs font-bold tracking-[.2em] text-[#ffaaa1]">{page.label}</p>
            <h1 className="mt-3 text-4xl font-extrabold uppercase leading-none tracking-[-.05em] sm:text-6xl">{page.title}</h1>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-neutral-300">{page.description}</p>
          </div>
        </section>
        <section className="section">
          <div className="mx-auto max-w-[920px]">{content}</div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
