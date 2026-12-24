import Image from "next/image";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { PlayerCard, TeamStaffCard } from "@/components/team/player-components";
import { getPublishedPlayers, getPublishedTeamStaff } from "@/lib/team/queries";
import type { SquadGroup } from "@/lib/team/validation";

export const dynamic = "force-dynamic";

const squadSections = [
  { value: "first_team", label: "First Team" },
  { value: "academy", label: "Academy" },
  { value: "u18", label: "U18" },
  { value: "on_loan", label: "On Loan" },
  { value: "staff", label: "Staff" }
] as const;

type TeamSection = SquadGroup | "staff";

function isTeamSection(value: string | undefined): value is TeamSection {
  return squadSections.some(section => section.value === value);
}

export default async function TeamPage({
  searchParams
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const params = await searchParams;
  const section: TeamSection = isTeamSection(params.section) ? params.section : "first_team";
  const players = section === "staff" ? [] : await getPublishedPlayers("current", section);
  const staff = section === "staff" ? await getPublishedTeamStaff() : [];
  const activeSection = squadSections.find(item => item.value === section)!;
  const isStaffSection = section === "staff";
  const hasProfiles = isStaffSection ? staff.length > 0 : players.length > 0;

  return (
    <>
      <SiteHeader />
      <main>
        <section className="section-hero relative isolate overflow-hidden bg-[#151515] px-6 py-24 text-white md:py-32">
          <Image src="/image/club/first-team.jpeg" alt="" fill sizes="100vw" className="object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/55 to-black/20" aria-hidden="true" />
          <div className="relative mx-auto max-w-[1384px]">
            <p className="text-xs font-bold tracking-[.2em] text-[#ffaaa1]">THE SQUAD</p>
            <h1 className="mt-5 uppercase leading-none">First team</h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-neutral-300">
              Explore published EFCC player and football staff profiles.
            </p>
          </div>
        </section>
        <section className="section">
          <div className="section-content">
            <nav aria-label="Team sections" className="mb-9 flex flex-wrap border-b border-neutral-300">
              {squadSections.map(item => (
                <Link
                  key={item.value}
                  href={item.value === "first_team" ? "/team" : `/team?section=${item.value}`}
                  aria-current={item.value === section ? "page" : undefined}
                  className={`border-b-4 px-4 py-4 text-xs font-bold uppercase tracking-[.12em] sm:px-6 ${
                    item.value === section
                      ? "border-[#da291c] text-[#b51f17]"
                      : "border-transparent text-neutral-500 hover:text-neutral-950"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">EFCC Football Club</p>
                <h2 className="mt-2 text-3xl font-extrabold uppercase tracking-tight">{activeSection.label}</h2>
              </div>
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                {isStaffSection ? `${staff.length} profiles` : `${players.length} profiles`}
              </p>
            </div>

            {hasProfiles ? (
              isStaffSection ? (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {staff.map((member, index) => <TeamStaffCard key={member.id} staff={member} priority={index === 0} />)}
                </div>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {players.map((player, index) => <PlayerCard key={player.id} player={player} priority={index === 0} />)}
                </div>
              )
            ) : (
              <div className="border border-dashed border-neutral-300 bg-neutral-50 p-8 md:p-14">
                <p className="text-xs font-bold tracking-[.18em] text-[#da291c]">{activeSection.label.toUpperCase()}</p>
                <h2 className="mt-4 uppercase">Profiles coming soon</h2>
                <p className="mt-3 max-w-2xl text-sm leading-7 text-neutral-600">
                  Profiles will appear here after EFCC staff add and publish them.
                </p>
              </div>
            )}

            {!isStaffSection ? (
              <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 pt-7">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club history</p>
                  <h2 className="mt-2 text-2xl font-extrabold uppercase tracking-tight">Former players</h2>
                </div>
                <Link href="/team/former" className="bg-[#111] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-neutral-700">
                  Explore former players
                </Link>
              </div>
            ) : null}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
