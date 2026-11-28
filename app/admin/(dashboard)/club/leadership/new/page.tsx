import Link from "next/link";
import { ClubOfficialForm } from "@/components/admin/club-official-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";

export default async function NewClubOfficialPage() {
  await requireStaffRole(newsStaffRoles, "/admin");
  return (
    <div>
      <Link href="/admin/club/leadership" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">Back to leadership</Link>
      <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club leadership &amp; administration</p>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Add official</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">
        Enter an approved role title and profile details. Save a draft first to upload a portrait through the shared media workflow.
      </p>
      <div className="mt-7 border border-neutral-200 bg-white p-5 sm:p-8">
        <ClubOfficialForm member={null} />
      </div>
    </div>
  );
}
