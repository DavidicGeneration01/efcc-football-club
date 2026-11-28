import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamStaffForm } from "@/components/admin/team-staff-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { getAdminTeamStaffMember, getAdminTeamStaffPhotoUrls } from "@/lib/team/queries";
import { isUuid } from "@/lib/news/validation";

export default async function EditTeamStaffPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();

  const member = await getAdminTeamStaffMember(id);
  if (!member) notFound();
  const photoUrls = await getAdminTeamStaffPhotoUrls([member]);
  const photoPreviewUrl = member.photo_media_id ? photoUrls.get(member.photo_media_id) ?? null : null;

  return (
    <div>
      <Link href="/admin/team/staff" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">
        Back to football staff
      </Link>
      <div className="mt-6">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">First Team</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Edit {member.full_name}</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">
          {member.publication_status === "published" ? "This profile is published." : "This profile is a draft and is not public."}
        </p>
      </div>
      <div className="mt-7 border border-neutral-200 bg-white p-5 sm:p-8">
        <TeamStaffForm member={member} photoPreviewUrl={photoPreviewUrl} notice={notice} />
      </div>
    </div>
  );
}
