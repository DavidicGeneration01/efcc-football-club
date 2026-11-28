import Link from "next/link";
import { TeamStaffForm } from "@/components/admin/team-staff-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";

export default async function NewTeamStaffPage({
  searchParams
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const { notice } = await searchParams;

  return (
    <div>
      <Link href="/admin/team/staff" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">
        Back to football staff
      </Link>
      <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">First Team</p>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Add football staff profile</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">
        Save the profile as a draft before uploading a portrait. Publishing makes it visible on the public staff section.
      </p>
      <div className="mt-7 border border-neutral-200 bg-white p-5 sm:p-8">
        <TeamStaffForm member={null} notice={notice} />
      </div>
    </div>
  );
}
