import Link from "next/link";
import { notFound } from "next/navigation";
import { ClubOfficialForm } from "@/components/admin/club-official-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { getAdminClubOfficialWithPreview } from "@/lib/club/queries";
import { isUuid } from "@/lib/news/validation";

export default async function EditClubOfficialPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();

  const member = await getAdminClubOfficialWithPreview(id);
  if (!member) notFound();
  return (
    <div>
      <Link href="/admin/club/leadership" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">Back to leadership</Link>
      <div className="mt-6">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club leadership &amp; administration</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Edit {member.full_name}</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">
          {member.publication_status === "published"
            ? "This official profile is published."
            : member.publication_status === "archived"
              ? "This profile is archived and hidden from public pages."
              : "This profile is a draft and is not public."}
        </p>
      </div>
      <div className="mt-7 border border-neutral-200 bg-white p-5 sm:p-8">
        <ClubOfficialForm member={member} photoPreviewUrl={member.portrait_preview_url} notice={notice} />
      </div>
    </div>
  );
}
