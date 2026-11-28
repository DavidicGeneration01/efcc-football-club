import Link from "next/link";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import {
  getAdminClubHistory,
  getAdminClubHonours,
  getAdminClubOfficials,
  getAdminClubProfile
} from "@/lib/club/queries";

const cardClass = "group border border-neutral-200 bg-white p-6 transition-colors hover:border-[#da291c] sm:p-8";

export default async function AdminClubPage() {
  await requireStaffRole(newsStaffRoles, "/admin");
  const [profile, officials, publishedOfficials, history, publishedMilestones, honours, publishedHonours] = await Promise.all([
    getAdminClubProfile(),
    getAdminClubOfficials("", "all", "all", 1),
    getAdminClubOfficials("", "published", "all", 1),
    getAdminClubHistory("all", 1),
    getAdminClubHistory("published", 1),
    getAdminClubHonours("all", 1),
    getAdminClubHonours("published", 1)
  ]);

  const sections = [
    {
      href: "/admin/club/profile",
      eyebrow: "Institutional content",
      title: "Club overview & profile",
      description: "Manage the official introduction, historical background, vision, mission, core values and philosophy.",
      status: profile?.publication_status === "published" ? "Published" : profile ? "Draft" : "Not started"
    },
    {
      href: "/admin/club/leadership",
      eyebrow: "Non-coaching personnel",
      title: "Leadership & administration",
      description: "Manage owners, board members, executives and other club administrators using configurable titles.",
      status: `${publishedOfficials.total} published · ${officials.total} total`
    },
    {
      href: "/admin/club/history",
      eyebrow: "Club history",
      title: "History & milestones",
      description: "Create approved milestones with optional historical photographs, captions and alternative text.",
      status: `${publishedMilestones.total} published · ${history.total} total`
    },
    {
      href: "/admin/honours",
      eyebrow: "Existing trophies records",
      title: "Honours",
      description: "Manage trophies and achievements using the existing honours data table.",
      status: `${publishedHonours.total} published · ${honours.total} total`
    }
  ];

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club administration</p>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">The Club</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">
        Manage the club’s institutional profile, non-coaching leadership, approved history and honours. Football Staff remains in the First Team module.
      </p>

      <div className="mt-7 grid gap-4 md:grid-cols-2">
        {sections.map(section => (
          <Link key={section.href} href={section.href} className={cardClass}>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#b51f17]">{section.eyebrow}</p>
            <h2 className="mt-3 text-xl font-bold uppercase text-neutral-950 group-hover:text-[#b51f17]">{section.title}</h2>
            <p className="mt-3 text-sm leading-6 text-neutral-600">{section.description}</p>
            <p className="mt-5 border-t border-neutral-200 pt-4 text-xs font-semibold text-neutral-500">{section.status}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
