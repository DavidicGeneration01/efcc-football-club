"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useState, type FormEvent } from "react";
import {
  deleteClubHonourAction,
  publishClubHonourAction,
  removeClubHonourPhotoAction,
  saveClubHonourAction,
  saveClubHonourDraftAction,
  type ClubSaveState
} from "@/app/admin/(dashboard)/club/actions";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { SharedMediaUpload } from "@/components/admin/shared-media-upload";
import type { ClubHonour } from "@/lib/club/types";

const initialState: ClubSaveState = { status: "idle", message: "" };
const fieldClass = "mt-2 block w-full border border-neutral-300 bg-white px-4 py-3 text-sm font-normal focus:border-[#da291c] focus:outline-none";
const textAreaClass = `${fieldClass} resize-y leading-7`;

const notices: Record<string, { tone: "success" | "error"; message: string }> = {
  saved: { tone: "success", message: "Achievement changes saved." },
  published: { tone: "success", message: "Achievement published." },
  "photo-removed": { tone: "success", message: "Image removed from the achievement. The private media file was retained." },
  "photo-error": { tone: "error", message: "The achievement image could not be changed." },
  "delete-error": { tone: "error", message: "The achievement could not be deleted." }
};

function safeExistingImage(value: string | null | undefined) {
  return value && value.startsWith("/api/media/") && !value.startsWith("//") ? value : null;
}

export function ClubHonourForm({ honour, photoPreviewUrl, notice }: {
  honour: ClubHonour | null;
  photoPreviewUrl?: string | null;
  notice?: string;
}) {
  const [saveState, saveAction, savePending] = useActionState(saveClubHonourAction, initialState);
  const [draftState, draftAction, draftPending] = useActionState(saveClubHonourDraftAction, initialState);
  const [publishState, publishAction, publishPending] = useActionState(publishClubHonourAction, initialState);
  const [activeIntent, setActiveIntent] = useState<"save" | "draft" | "publish">("save");
  const [uploading, setUploading] = useState(false);
  const pending = savePending || draftPending || publishPending;
  const state = activeIntent === "publish" ? publishState : activeIntent === "draft" ? draftState : saveState;
  const noticeInfo = notice ? notices[notice] : undefined;
  const [name, setName] = useState(honour?.name ?? "");
  const [competition, setCompetition] = useState(honour?.competition ?? "");
  const [year, setYear] = useState(honour?.achievement_year ? String(honour.achievement_year) : "");
  const [description, setDescription] = useState(honour?.description ?? "");
  const [photoMediaId, setPhotoMediaId] = useState(honour?.photo_media_id ?? "");
  const [savedPreviewUrl, setSavedPreviewUrl] = useState(photoPreviewUrl ?? null);
  const imageUrl = savedPreviewUrl ?? (photoMediaId ? `/api/club-media/${photoMediaId}` : safeExistingImage(honour?.image_url));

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
            {honour ? <input type="hidden" name="id" value={honour.id} /> : null}
            <input type="hidden" name="photo_media_id" value={photoMediaId} />
            <section className="border border-neutral-200 bg-white p-5 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider">Achievement details</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-bold sm:col-span-2">
                  Achievement name
                  <input name="name" required maxLength={200} value={name} onChange={event => setName(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Competition
                  <input name="competition" maxLength={200} value={competition} onChange={event => setCompetition(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Achievement year
                  <input name="achievement_year" type="number" min={1} max={9999} step={1} value={year} onChange={event => setYear(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold sm:col-span-2">
                  Description
                  <textarea name="description" rows={6} maxLength={10000} value={description} onChange={event => setDescription(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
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
                {publishPending ? "Publishing..." : uploading ? "Uploading image..." : "Publish achievement"}
              </button>
              <Link href="/admin/honours" className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-neutral-600 hover:text-[#b51f17]">Back to honours</Link>
            </div>
            <p className="text-xs leading-5 text-neutral-500">Honours are stored in the existing trophies table. “Save changes” keeps the current publication state.</p>
          </form>

          {honour ? (
            <section className="border border-neutral-200 bg-neutral-50 p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider">Achievement image</h2>
              <p className="mt-2 text-sm leading-6 text-neutral-600">Upload through the shared Club media workflow. The image is delivered publicly only while this achievement is published.</p>
              {imageUrl ? (
                <div className="mt-4 grid max-w-lg grid-cols-[128px_1fr] gap-4 sm:grid-cols-[160px_1fr]">
                  <div className="relative aspect-[4/3] overflow-hidden bg-neutral-200">
                    <Image src={imageUrl} alt={name || "Achievement"} fill sizes="160px" className="object-contain" />
                  </div>
                  <div className="flex items-center">
                    <form action={removeClubHonourPhotoAction}>
                      <input type="hidden" name="id" value={honour.id} />
                      <ConfirmDeleteButton label="Remove image" confirmation={`Remove the image from "${honour.name}"? The private media file will be retained.`} />
                    </form>
                  </div>
                </div>
              ) : null}
              <div className="mt-5">
                <SharedMediaUpload
                  moduleName="honours"
                  trophyId={honour.id}
                  disabled={pending}
                  onPendingChange={setUploading}
                  onUploaded={media => {
                    setPhotoMediaId(media.mediaId);
                    setSavedPreviewUrl(media.previewUrl);
                  }}
                />
              </div>
            </section>
          ) : (
            <p className="border border-dashed border-neutral-300 bg-neutral-50 p-5 text-sm leading-6 text-neutral-600">
              Save this achievement as a draft first to upload its image.
            </p>
          )}

          {honour ? (
            <form action={deleteClubHonourAction} className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 pt-5">
              <input type="hidden" name="id" value={honour.id} />
              <p className="text-sm text-neutral-600">Deleting an achievement does not delete its private media file.</p>
              <ConfirmDeleteButton label="Delete achievement" confirmation={`Permanently delete "${honour.name}"? This cannot be undone.`} />
            </form>
          ) : null}
        </div>

        <aside className="h-fit border border-neutral-200 bg-white p-5 sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Public achievement preview</p>
          {imageUrl ? (
            <div className="relative mt-5 aspect-[4/3] bg-neutral-100">
              <Image src={imageUrl} alt={name || "Achievement"} fill sizes="500px" className="object-contain" />
            </div>
          ) : null}
          {year ? <p className="mt-5 text-xs font-bold uppercase tracking-wider text-[#b51f17]">{year}</p> : null}
          <h2 className="mt-2 text-xl font-bold uppercase text-neutral-950">{name || "Achievement name"}</h2>
          {competition ? <p className="mt-2 text-sm font-semibold text-neutral-600">{competition}</p> : null}
          {description ? <p className="mt-4 whitespace-pre-line text-sm leading-7 text-neutral-600">{description}</p> : null}
        </aside>
      </div>
    </div>
  );
}
