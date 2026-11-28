import Link from "next/link";
import { ClubProfileForm } from "@/components/admin/club-profile-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { getAdminClubProfile } from "@/lib/club/queries";

export default async function AdminClubProfilePage({
  searchParams
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const [{ notice }, profile] = await Promise.all([searchParams, getAdminClubProfile()]);

  return (
    <div>
      <Link href="/admin/club" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">Back to The Club</Link>
      <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Institutional content</p>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Club overview &amp; profile</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">
        Enter only club information approved for publication. Draft content remains private.
      </p>
      <div className="mt-7">
        <ClubProfileForm profile={profile} notice={notice} />
      </div>
    </div>
  );
}
