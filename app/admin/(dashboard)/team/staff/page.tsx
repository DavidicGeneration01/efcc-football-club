import Image from "next/image";
import Link from "next/link";
import { deleteTeamStaffAction } from "@/app/admin/(dashboard)/team/staff/actions";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { getAdminTeamStaff, getAdminTeamStaffPhotoUrls } from "@/lib/team/queries";
import { getTeamPhotoPosition, getTeamPhotoStyle } from "@/lib/team/photo-position";

const notices: Record<string, { tone: "success" | "error"; message: string }> = {
  published: { tone: "success", message: "Staff profile published successfully. It is now available on the public team page." },
  deleted: { tone: "success", message: "Staff profile permanently deleted. Its private media asset was retained." },
  invalid: { tone: "error", message: "The staff profile action was invalid." },
  "delete-error": { tone: "error", message: "The staff profile could not be deleted. Check access and try again." },
  "not-found": { tone: "error", message: "The staff profile was not found or could not be updated." }
};

export default async function TeamStaffAdminPage({
  searchParams
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const [{ notice: noticeKey }, staff] = await Promise.all([searchParams, getAdminTeamStaff()]);
  const photoUrls = await getAdminTeamStaffPhotoUrls(staff);
  const notice = noticeKey ? notices[noticeKey] : undefined;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">First Team</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Football staff</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">
            Manage the football staff profiles shown on the public team page. Only published profiles are public.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/team" className="border border-neutral-300 bg-white px-5 py-3 text-xs font-bold uppercase tracking-[.12em] hover:border-[#da291c]">
            Manage players
          </Link>
          <Link href="/admin/team/staff/new" className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-[#b51f17]">
            Add staff profile
          </Link>
        </div>
      </div>

      {notice ? (
        <p
          className={`mt-6 border p-4 text-sm ${notice.tone === "success" ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800"}`}
          role={notice.tone === "success" ? "status" : "alert"}
        >
          {notice.message}
          {noticeKey === "published" ? (
            <> <Link href="/team?section=staff" className="font-bold underline">View public staff profiles</Link></>
          ) : null}
        </p>
      ) : null}

      <div className="mt-6 flex items-center justify-between border-b border-neutral-200 pb-3 text-sm text-neutral-500">
        <p>{staff.length} {staff.length === 1 ? "profile" : "profiles"}</p>
        <p>Sorted by display order</p>
      </div>

      {staff.length ? (
        <div className="mt-4 space-y-3">
          {staff.map(member => (
            <article key={member.id} className="flex flex-col gap-4 border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                <div className="relative size-16 shrink-0 overflow-hidden bg-neutral-100">
                  {member.photo_media_id && photoUrls.has(member.photo_media_id) ? (
                    <Image
                      src={photoUrls.get(member.photo_media_id)!}
                      alt={`${member.full_name} portrait`}
                      fill
                      unoptimized
                      sizes="64px"
                      className="object-contain"
                      style={getTeamPhotoStyle(getTeamPhotoPosition(member))}
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center px-1 text-center text-[9px] font-bold uppercase text-neutral-400">No photo</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="break-words text-lg font-bold">{member.full_name}</h2>
                    <span className="border border-neutral-200 bg-neutral-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                      {member.publication_status}
                    </span>
                    <span className="border border-neutral-200 bg-neutral-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                      Order {member.display_order}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-neutral-500">{member.role_title}</p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                <Link href={`/admin/team/staff/${member.id}/edit`} className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:bg-red-50">
                  Edit
                </Link>
                {member.publication_status === "published" ? (
                  <Link href={`/team/staff/${member.slug}`} className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-neutral-600 hover:bg-neutral-100">
                    View profile
                  </Link>
                ) : null}
                <form action={deleteTeamStaffAction}>
                  <input type="hidden" name="id" value={member.id} />
                  <ConfirmDeleteButton
                    label="Delete"
                    confirmation={`Permanently delete ${member.full_name}? The profile cannot be restored.`}
                  />
                </form>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-5 border border-dashed border-neutral-300 bg-white p-8 text-sm leading-6 text-neutral-600">
          No football staff profiles yet. Add a profile to publish it on the public team page.
        </div>
      )}
    </div>
  );
}
