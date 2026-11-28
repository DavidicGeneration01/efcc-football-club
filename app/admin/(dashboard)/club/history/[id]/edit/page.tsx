import Link from "next/link";
import { notFound } from "next/navigation";
import { ClubMilestoneForm } from "@/components/admin/club-milestone-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { getAdminClubMilestone } from "@/lib/club/queries";
import { isUuid } from "@/lib/news/validation";

export default async function EditClubMilestonePage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const milestone = await getAdminClubMilestone(id);
  if (!milestone) notFound();
  return (
    <div>
      <Link href="/admin/club/history" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">Back to history</Link>
      <div className="mt-6">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club history</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Edit {milestone.title}</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">{milestone.publication_status === "published" ? "This milestone is published." : "This milestone is a draft and is not public."}</p>
      </div>
      <div className="mt-7 border border-neutral-200 bg-white p-5 sm:p-8">
        <ClubMilestoneForm milestone={milestone} notice={notice} />
      </div>
    </div>
  );
}
