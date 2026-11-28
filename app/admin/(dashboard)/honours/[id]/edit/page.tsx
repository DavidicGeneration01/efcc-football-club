import Link from "next/link";
import { notFound } from "next/navigation";
import { ClubHonourForm } from "@/components/admin/club-honour-form";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { getAdminClubHonourWithPreview } from "@/lib/club/queries";
import { isUuid } from "@/lib/news/validation";

export default async function EditHonourPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const [{ id }, { notice }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const honour = await getAdminClubHonourWithPreview(id);
  if (!honour) notFound();
  return (
    <div>
      <Link href="/admin/honours" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">Back to honours</Link>
      <div className="mt-6">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club achievements</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Edit {honour.name}</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600">{honour.published ? "This achievement is published." : "This achievement is a draft and is not public."}</p>
      </div>
      <div className="mt-7 border border-neutral-200 bg-white p-5 sm:p-8">
        <ClubHonourForm honour={honour} photoPreviewUrl={honour.photo_preview_url} notice={notice} />
      </div>
    </div>
  );
}
