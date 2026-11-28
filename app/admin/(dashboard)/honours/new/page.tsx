import Link from "next/link";
import { ClubHonourForm } from "@/components/admin/club-honour-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";

export default async function NewHonourPage() {
  await requireStaffRole(newsStaffRoles, "/admin");
  return (
    <div>
      <Link href="/admin/honours" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">Back to honours</Link>
      <p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club achievements</p>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Add achievement</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">Use verified honours information only. Save a draft first to upload an image.</p>
      <div className="mt-7 border border-neutral-200 bg-white p-5 sm:p-8">
        <ClubHonourForm honour={null} />
      </div>
    </div>
  );
}
