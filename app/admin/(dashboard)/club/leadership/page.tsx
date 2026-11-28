import Image from "next/image";
import Link from "next/link";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { getAdminClubOfficials, getAdminClubOfficialsWithPreviews, CLUB_ADMIN_PAGE_SIZE } from "@/lib/club/queries";
import type { ClubLeadershipGroup, ClubOfficialStatus } from "@/lib/club/types";

const groups: Array<{ value: "all" | ClubLeadershipGroup; label: string }> = [
  { value: "all", label: "All sections" },
  { value: "ownership", label: "Ownership" },
  { value: "board", label: "Board leadership" },
  { value: "executive", label: "Executive management" },
  { value: "administration", label: "Club administration" }
];

const statuses: Array<{ value: "all" | ClubOfficialStatus; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" }
];

const notices: Record<string, { tone: "success" | "error"; message: string }> = {
  archived: { tone: "success", message: "Official archived. The profile is no longer public." },
  invalid: { tone: "error", message: "The requested official action was invalid." },
  "not-found": { tone: "error", message: "The official could not be found or updated." },
  "delete-error": { tone: "error", message: "The official could not be removed." }
};

function safePage(value?: string) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 10000 ? parsed : 1;
}

export default async function ClubLeadershipAdminPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; status?: string; group?: string; page?: string; notice?: string }>;
}) {
  await requireStaffRole(newsStaffRoles, "/admin");
  const params = await searchParams;
  const status = statuses.some(item => item.value === params.status) ? params.status as "all" | ClubOfficialStatus : "all";
  const group = groups.some(item => item.value === params.group) ? params.group as "all" | ClubLeadershipGroup : "all";
  const search = (params.q ?? "").trim().slice(0, 100);
  const page = safePage(params.page);
  const result = await getAdminClubOfficials(search, status, group, page);
  const officials = await getAdminClubOfficialsWithPreviews(result.officials);
  const totalPages = Math.max(1, Math.ceil(result.total / CLUB_ADMIN_PAGE_SIZE));
  const notice = params.notice ? notices[params.notice] : undefined;

  const paginationQuery = (nextPage: number) => ({
    pathname: "/admin/club/leadership",
    query: {
      page: nextPage,
      ...(search ? { q: search } : {}),
      ...(status !== "all" ? { status } : {}),
      ...(group !== "all" ? { group } : {})
    }
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/admin/club" className="text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:underline">The Club</Link>
          <p className="mt-5 text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Non-coaching personnel</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Leadership &amp; administration</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">Manage club officials independently from Football Staff. Specific roles and titles are entered by administrators.</p>
        </div>
        <Link href="/admin/club/leadership/new" className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-[#b51f17]">
          Add official
        </Link>
      </div>

      {notice ? (
        <p className={`mt-6 border p-4 text-sm ${notice.tone === "success" ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800"}`} role={notice.tone === "success" ? "status" : "alert"}>
          {notice.message}
        </p>
      ) : null}

      <form method="get" className="mt-7 grid gap-3 border border-neutral-200 bg-white p-4 sm:grid-cols-[1.2fr_1fr_1fr_auto] sm:items-end">
        <label className="text-xs font-bold uppercase tracking-wider">
          Search name
          <input name="q" maxLength={100} defaultValue={search} className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal" />
        </label>
        <label className="text-xs font-bold uppercase tracking-wider">
          Status
          <select name="status" defaultValue={status} className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal">
            {statuses.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold uppercase tracking-wider">
          Section
          <select name="group" defaultValue={group} className="mt-2 block w-full border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal">
            {groups.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <button type="submit" className="bg-[#111] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-neutral-700">Filter</button>
      </form>

      <div className="mt-6 flex items-center justify-between border-b border-neutral-200 pb-3 text-sm text-neutral-500">
        <p>{result.total} {result.total === 1 ? "official" : "officials"}</p>
        <p>Sorted by display order</p>
      </div>

      {officials.length ? (
        <div className="mt-4 space-y-3">
          {officials.map(official => (
            <article key={official.id} className="flex flex-col gap-4 border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                <div className="relative size-16 shrink-0 overflow-hidden bg-neutral-100">
                  {official.portrait_preview_url ? (
                    <Image src={official.portrait_preview_url} alt={`${official.full_name} portrait`} fill unoptimized sizes="64px" className="object-contain" />
                  ) : <span className="flex h-full items-center justify-center px-1 text-center text-[9px] font-bold uppercase text-neutral-400">No photo</span>}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="break-words text-lg font-bold">{official.full_name}</h2>
                    <span className={`border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${official.publication_status === "published" ? "border-green-200 bg-green-50 text-green-800" : official.publication_status === "draft" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-neutral-200 bg-neutral-100 text-neutral-600"}`}>
                      {official.publication_status.replace("_", " ")}
                    </span>
                    <span className="border border-neutral-200 bg-neutral-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-600">Order {official.display_order}</span>
                  </div>
                  <p className="mt-1 text-sm text-neutral-500">{official.role_title}{official.department ? ` · ${official.department}` : ""}</p>
                  <p className="mt-1 text-xs uppercase tracking-wider text-neutral-400">{official.leadership_group.replace("_", " ")}</p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                <Link href={`/admin/club/leadership/${official.id}/edit`} className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#b51f17] hover:bg-red-50">Edit</Link>
                {official.publication_status === "published" ? (
                  <Link href={`/club/leadership/${official.slug}`} className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-neutral-600 hover:bg-neutral-100">View</Link>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-5 border border-dashed border-neutral-300 bg-white p-8 text-sm leading-6 text-neutral-600">
          No officials match these filters. Add a profile or adjust your search.
        </div>
      )}

      {totalPages > 1 ? (
        <nav aria-label="Leadership list pages" className="mt-6 flex items-center justify-between border-t border-neutral-200 pt-4 text-sm">
          {page > 1 ? <Link href={paginationQuery(page - 1)} className="font-bold text-[#b51f17]">← Previous</Link> : <span />}
          <span className="text-neutral-500">Page {page} of {totalPages}</span>
          {page < totalPages ? <Link href={paginationQuery(page + 1)} className="font-bold text-[#b51f17]">Next →</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
