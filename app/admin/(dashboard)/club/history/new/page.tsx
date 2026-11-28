import Link from "next/link";
import { ClubMilestoneForm } from "@/components/admin/club-milestone-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";

export default async function NewClubMilestonePage() {
  await requireStaffRole(newsStaffRoles, "/admin");
  return (
    <div>
      <Link href="/admin/club/history" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">Back to history</Link>
      <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club history</p>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Add milestone</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">Use only verified historical information. Save a draft first to add photographs.</p>
      <div className="mt-7 border border-neutral-200 bg-white p-5 sm:p-8">
        <ClubMilestoneForm milestone={null} />
      </div>
    </div>
  );
}
