"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  deleteClubMilestoneAction,
  publishClubMilestoneAction,
  removeClubHistoryMediaAction,
  saveClubMilestoneAction,
  saveClubMilestoneDraftAction,
  updateClubHistoryMediaAction,
  type ClubSaveState
} from "@/app/admin/(dashboard)/club/actions";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { SharedMediaUpload } from "@/components/admin/shared-media-upload";
import { ProfileBiography } from "@/components/team/profile-biography";
import type { ClubHistoryMedia, ClubHistoryMilestone } from "@/lib/club/types";

const initialState: ClubSaveState = { status: "idle", message: "" };
const fieldClass = "mt-2 block w-full border border-neutral-300 bg-white px-4 py-3 text-sm font-normal focus:border-[#da291c] focus:outline-none";
const textAreaClass = `${fieldClass} resize-y leading-7`;

const notices: Record<string, { tone: "success" | "error"; message: string }> = {
  saved: { tone: "success", message: "Club milestone changes saved." },
  published: { tone: "success", message: "Club milestone published." },
  "photo-saved": { tone: "success", message: "Historical photograph details saved." },
  "photo-removed": { tone: "success", message: "Photograph removed from the milestone. Its private media file was retained." },
  "photo-error": { tone: "error", message: "The historical photograph could not be updated." },
  "delete-error": { tone: "error", message: "The milestone could not be deleted." }
};

export function ClubMilestoneForm({
  milestone,
  notice
}: {
  milestone: ClubHistoryMilestone | null;
  notice?: string;
}) {
  const router = useRouter();
  const [saveState, saveAction, savePending] = useActionState(saveClubMilestoneAction, initialState);
  const [draftState, draftAction, draftPending] = useActionState(saveClubMilestoneDraftAction, initialState);
  const [publishState, publishAction, publishPending] = useActionState(publishClubMilestoneAction, initialState);
  const [activeIntent, setActiveIntent] = useState<"save" | "draft" | "publish">("save");
  const [uploading, setUploading] = useState(false);
  const pending = savePending || draftPending || publishPending;
  const state = activeIntent === "publish" ? publishState : activeIntent === "draft" ? draftState : saveState;
  const noticeInfo = notice ? notices[notice] : undefined;
  const [title, setTitle] = useState(milestone?.title ?? "");
  const [dateLabel, setDateLabel] = useState(milestone?.date_label ?? "");
  const [description, setDescription] = useState(milestone?.description ?? "");
  const [displayOrder, setDisplayOrder] = useState(String(milestone?.display_order ?? 0));
  const [images, setImages] = useState<ClubHistoryMedia[]>(milestone?.images ?? []);

  useEffect(() => {
    setImages(milestone?.images ?? []);
  }, [milestone?.images]);

  function trackIntent(event: FormEvent<HTMLFormElement>) {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const intent = submitter instanceof HTMLButtonElement ? submitter.dataset.intent : null;
    setActiveIntent(intent === "draft" || intent === "publish" ? intent : "save");
  }

  return (
    <div>
      {noticeInfo && state.status !== "error" ? (
        <p className={`mb-6 border p-4 text-sm ${noticeInfo.tone === "success" ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800"}`} role={noticeInfo.tone === "success" ? "status" : "alert"}>
          {noticeInfo.message}
        </p>
      ) : null}
      {state.status === "error" ? <p className="mb-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{state.message}</p> : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,.8fr)]">
        <div className="space-y-6">
          <form action={saveAction} onSubmit={trackIntent} onInvalidCapture={() => setActiveIntent("save")} className="space-y-5">
            {milestone ? <input type="hidden" name="id" value={milestone.id} /> : null}
            <section className="border border-neutral-200 bg-white p-5 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider">Milestone information</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-bold sm:col-span-2">
                  Milestone title
                  <input name="title" required maxLength={200} value={title} onChange={event => setTitle(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Year or date
                  <input name="date_label" maxLength={80} value={dateLabel} onChange={event => setDateLabel(event.currentTarget.value)} disabled={pending} className={fieldClass} placeholder="Optional" />
                </label>
                <label className="text-sm font-bold">
                  Display order
                  <input name="display_order" type="number" min={0} max={10000} step={1} required value={displayOrder} onChange={event => setDisplayOrder(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                  <span className="mt-1 block text-xs font-normal text-neutral-500">Lower numbers appear first.</span>
                </label>
                <label className="text-sm font-bold sm:col-span-2">
                  Description
                  <textarea name="description" rows={8} maxLength={10000} value={description} onChange={event => setDescription(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
                  <span className="mt-1 block text-xs font-normal text-neutral-500">Text is safely rendered; use <code>## Heading</code>, <code>**bold**</code>, or <code>*italic*</code> for formatting.</span>
                </label>
              </div>
            </section>
            <div className="flex flex-col gap-3 border-t border-neutral-200 pt-5 sm:flex-row sm:flex-wrap">
              <button type="submit" formAction={saveAction} data-intent="save" disabled={pending || uploading} className="bg-[#111] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-neutral-700 disabled:opacity-50">
                {savePending ? "Saving..." : "Save changes"}
              </button>
              <button type="submit" formAction={draftAction} data-intent="draft" disabled={pending || uploading} className="border border-neutral-300 bg-white px-5 py-3 text-xs font-bold uppercase tracking-[.12em] hover:border-[#da291c] disabled:opacity-50">
                {draftPending ? "Saving draft..." : "Save as draft"}
              </button>
              <button type="submit" formAction={publishAction} data-intent="publish" disabled={pending || uploading} className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-[#b51f17] disabled:opacity-50">
                {publishPending ? "Publishing..." : uploading ? "Uploading photograph..." : "Publish milestone"}
              </button>
              <Link href="/admin/club/history" className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-neutral-600 hover:text-[#b51f17]">Back to history</Link>
            </div>
            <p className="text-xs leading-5 text-neutral-500">“Save changes” keeps the current publication state. Only published milestones appear publicly.</p>
          </form>

          {milestone ? (
            <section className="border border-neutral-200 bg-neutral-50 p-5 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider">Historical photographs</h2>
              <p className="mt-2 text-sm leading-6 text-neutral-600">Upload images through the shared private media workflow. Add accurate captions and alternative text to each photograph.</p>
              <div className="mt-5">
                <SharedMediaUpload
                  moduleName="club"
                  clubMilestoneId={milestone.id}
                  disabled={pending}
                  onPendingChange={setUploading}
                  onUploaded={() => router.refresh()}
                />
              </div>
              {images.length ? (
                <div className="mt-7 space-y-5">
                  {images.map(image => (
                    <article key={image.id} className="grid gap-4 border border-neutral-200 bg-white p-4 md:grid-cols-[160px_1fr]">
                      <div className="relative aspect-[4/3] overflow-hidden bg-neutral-100">
                        <Image
                          src={image.preview_url ?? `/api/club-media/${image.media_id}`}
                          alt={image.alt_text}
                          fill
                          sizes="160px"
                          className="object-contain"
                        />
                      </div>
                      <div className="space-y-4">
                        <form action={updateClubHistoryMediaAction} className="grid gap-3 sm:grid-cols-2">
                          <input type="hidden" name="media_row_id" value={image.id} />
                          <input type="hidden" name="milestone_id" value={milestone.id} />
                          <label className="text-xs font-bold sm:col-span-2">
                            Alternative text
                            <input name="alt_text" required maxLength={300} defaultValue={image.alt_text} className={fieldClass} />
                          </label>
                          <label className="text-xs font-bold sm:col-span-2">
                            Caption
                            <input name="caption" maxLength={500} defaultValue={image.caption} className={fieldClass} />
                          </label>
                          <label className="text-xs font-bold">
                            Display order
                            <input name="display_order" type="number" min={0} max={10000} step={1} required defaultValue={image.display_order} className={fieldClass} />
                          </label>
                          <button type="submit" className="self-end bg-[#111] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-neutral-700">Save photo details</button>
                        </form>
                        <form action={removeClubHistoryMediaAction}>
                          <input type="hidden" name="media_row_id" value={image.id} />
                          <input type="hidden" name="milestone_id" value={milestone.id} />
                          <ConfirmDeleteButton label="Remove from milestone" confirmation="Remove this photograph from the milestone? The private media file will be retained." />
                        </form>
                      </div>
                    </article>
                  ))}
                </div>
              ) : <p className="mt-6 border border-dashed border-neutral-300 bg-white p-5 text-sm text-neutral-600">No historical photographs have been added to this milestone.</p>}
            </section>
          ) : (
            <p className="border border-dashed border-neutral-300 bg-neutral-50 p-5 text-sm leading-6 text-neutral-600">
              Save this milestone as a draft first to add historical photographs.
            </p>
          )}

          {milestone ? (
            <form action={deleteClubMilestoneAction} className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 pt-5">
              <input type="hidden" name="id" value={milestone.id} />
              <p className="text-sm text-neutral-600">Deleting a milestone removes its photo associations but retains private media files.</p>
              <ConfirmDeleteButton label="Delete milestone" confirmation={`Permanently delete "${milestone.title}"? This cannot be undone.`} />
            </form>
          ) : null}
        </div>

        <aside className="h-fit border border-neutral-200 bg-white p-5 sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Public timeline preview</p>
          {dateLabel ? <p className="mt-4 text-xs font-bold uppercase tracking-wider text-[#b51f17]">{dateLabel}</p> : null}
          <h2 className="mt-2 text-xl font-bold uppercase text-neutral-950">{title || "Milestone title"}</h2>
          {description ? <ProfileBiography biography={description} /> : <p className="mt-4 text-sm text-neutral-500">Milestone description preview appears here.</p>}
        </aside>
      </div>
    </div>
  );
}
