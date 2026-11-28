import Link from "next/link";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { CLUB_ADMIN_PAGE_SIZE, getAdminClubHistory } from "@/lib/club/queries";

const notices: Record<string, { tone: "success" | "error"; message: string }> = {
  saved: { tone: "success", message: "Club milestone saved." },
  published: { tone: "success", message: "Club milestone published." },
  deleted: { tone: "success", message: "Club milestone deleted. Associated private media files were retained." },
  invalid: { tone: "error", message: "The requested milestone action was invalid." },
  "not-found": { tone: "error", message: "The milestone could not be found or updated." },
  "delete-error": { tone: "error", message: "The milestone could not be deleted." }
};

function safePage(value?: string) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 10000 ? parsed : 1;
}

export default async function ClubHistoryAdminPage({
  searchParams
}: {
  searchParams: Promise<{ status?: string; page?: string; notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const params = await searchParams;
  const status = params.status === "draft" || params.status === "published" ? params.status : "all";
  const page = safePage(params.page);
  const result = await getAdminClubHistory(status, page);
  const totalPages = Math.max(1, Math.ceil(result.total / CLUB_ADMIN_PAGE_SIZE));
  const notice = params.notice ? notices[params.notice] : undefined;
  const paginationQuery = (nextPage: number) => ({
    pathname: "/admin/club/history",
    query: { page: nextPage, ...(status !== "all" ? { status } : {}) }
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/admin/club" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">The Club</Link>
          <p className="mt-5 text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Club history</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">History &amp; milestones</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">Manage approved historical milestones and their optional photographs.</p>
        </div>
        <Link href="/admin/club/history/new" className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-[#b51f17]">Add milestone</Link>
      </div>

      {notice ? <p className={`mt-6 border p-4 text-sm ${notice.tone === "success" ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800"}`} role={notice.tone === "success" ? "status" : "alert"}>{notice.message}</p> : null}

      <form method="get" className="mt-7 flex flex-wrap items-end gap-3 border border-neutral-200 bg-white p-4">
        <label className="min-w-[220px] flex-1 text-xs font-bold uppercase tracking-wider">
          Status
          <select name="status" defaultValue={status} className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal">
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </select>
        </label>
        <button type="submit" className="bg-[#111] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-neutral-700">Filter</button>
      </form>

      <div className="mt-6 flex items-center justify-between border-b border-neutral-200 pb-3 text-sm text-neutral-500">
        <p>{result.total} {result.total === 1 ? "milestone" : "milestones"}</p>
        <p>Sorted by display order</p>
      </div>

      {result.milestones.length ? (
        <div className="mt-4 space-y-3">
          {result.milestones.map(milestone => (
            <article key={milestone.id} className="flex flex-col gap-4 border border-neutral-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="break-words text-lg font-bold">{milestone.title}</h2>
                  <span className={`border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${milestone.publication_status === "published" ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{milestone.publication_status}</span>
                  <span className="border border-neutral-200 bg-neutral-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-600">Order {milestone.display_order}</span>
                </div>
                <p className="mt-1 text-sm text-neutral-500">{milestone.date_label || "Date not supplied"}</p>
              </div>
              <Link href={`/admin/club/history/${milestone.id}/edit`} className="shrink-0 px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:bg-red-50">Edit milestone</Link>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-5 border border-dashed border-neutral-300 bg-white p-8 text-sm leading-6 text-neutral-600">
          No milestones match this filter. Add an approved milestone or adjust the status.
        </div>
      )}

      {totalPages > 1 ? (
        <nav aria-label="History list pages" className="mt-6 flex items-center justify-between border-t border-neutral-200 pt-4 text-sm">
          {page > 1 ? <Link href={paginationQuery(page - 1)} className="font-bold text-[#b51f17]">← Previous</Link> : <span />}
          <span className="text-neutral-500">Page {page} of {totalPages}</span>
          {page < totalPages ? <Link href={paginationQuery(page + 1)} className="font-bold text-[#b51f17]">Next →</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
