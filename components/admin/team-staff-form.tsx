"use client";

import Link from "next/link";
import { useActionState, useRef, useState, type FormEvent } from "react";
import {
  deleteTeamStaffAction,
  removeTeamStaffPhotoAction,
  publishTeamStaffAction,
  saveTeamStaffAction,
  saveTeamStaffDraftAction,
  type TeamStaffSaveState
} from "@/app/admin/(dashboard)/team/staff/actions";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { SharedMediaUpload } from "@/components/admin/shared-media-upload";
import { TeamPhotoPositionEditor } from "@/components/admin/team-photo-position-editor";
import { TeamStaffProfileView } from "@/components/team/player-components";
import type { PublicTeamStaffRecord, TeamStaffRecord } from "@/lib/team/queries";
import { getTeamPhotoPosition, type TeamPhotoPosition } from "@/lib/team/photo-position";

const initialState: TeamStaffSaveState = { status: "idle", message: "" };
const fieldClass = "mt-2 block w-full border border-neutral-300 bg-white px-4 py-3 text-sm font-normal focus:border-[#da291c] focus:outline-none";
const textAreaClass = `${fieldClass} resize-y leading-7`;

const noticeMessages: Record<string, { tone: "success" | "error"; message: string }> = {
  saved: { tone: "success", message: "Football staff profile changes saved." },
  published: { tone: "success", message: "Staff profile published successfully!" },
  "photo-removed": { tone: "success", message: "The portrait was removed from the profile. Its private media file was retained." },
  "photo-error": { tone: "error", message: "The portrait association could not be changed." }
};

export function TeamStaffForm({
  member,
  photoPreviewUrl,
  notice
}: {
  member: TeamStaffRecord | null;
  photoPreviewUrl?: string | null;
  notice?: string;
}) {
  const [saveState, saveFormAction, savePending] = useActionState(saveTeamStaffAction, initialState);
  const [draftState, draftFormAction, draftPending] = useActionState(saveTeamStaffDraftAction, initialState);
  const [publishState, publishFormAction, publishPending] = useActionState(publishTeamStaffAction, initialState);
  const pending = savePending || draftPending || publishPending;
  const [activeIntent, setActiveIntent] = useState<"save" | "draft" | "publish">("save");
  const [portraitUploading, setPortraitUploading] = useState(false);
  const [fullName, setFullName] = useState(member?.full_name ?? "");
  const [slug, setSlug] = useState(member?.slug ?? "");
  const [roleTitle, setRoleTitle] = useState(member?.role_title ?? "");
  const [biography, setBiography] = useState(member?.biography ?? "");
  const [displayOrder, setDisplayOrder] = useState(String(member?.display_order ?? 0));
  const [photoMediaId, setPhotoMediaId] = useState(member?.photo_media_id ?? "");
  const [savedPreviewUrl, setSavedPreviewUrl] = useState(photoPreviewUrl ?? null);
  const [photoPosition, setPhotoPosition] = useState<TeamPhotoPosition | null>(() =>
    member ? getTeamPhotoPosition(member) : null
  );
  const biographyRef = useRef<HTMLTextAreaElement>(null);
  const currentPhotoUrl = savedPreviewUrl ?? (photoMediaId ? `/api/team-media/${photoMediaId}` : member?.photo_url ?? null);
  const state = activeIntent === "publish" ? publishState : activeIntent === "draft" ? draftState : saveState;
  const noticeInfo = notice ? noticeMessages[notice] : undefined;
  const noticeMessage = notice === "saved" && member?.publication_status === "draft"
    ? "Draft saved successfully. It is not public until you publish it."
    : noticeInfo?.message;
  const preview: PublicTeamStaffRecord = {
    id: member?.id ?? "",
    full_name: fullName,
    slug,
    role_title: roleTitle,
    biography: biography || null,
    photo_url: photoMediaId ? `/api/team-media/${photoMediaId}` : member?.photo_url ?? null,
    photo_media_id: photoMediaId || null,
    photo_position_x: photoPosition?.x ?? null,
    photo_position_y: photoPosition?.y ?? null,
    photo_zoom: photoPosition?.zoom ?? null,
    display_order: Number(displayOrder) || 0,
    publication_status: member?.publication_status ?? "draft",
    published_at: member?.published_at ?? null
  };

  function trackSubmitIntent(event: FormEvent<HTMLFormElement>) {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const intent = submitter instanceof HTMLButtonElement ? submitter.dataset.intent : null;
    setActiveIntent(intent === "draft" || intent === "publish" ? intent : "save");
  }

  function applyFormatting(format: "bold" | "heading" | "italic") {
    const textarea = biographyRef.current;
    if (!textarea) return;

    const value = biography;
    const selectionStart = textarea.selectionStart;
    const selectionEnd = textarea.selectionEnd;
    let updated = value;
    let nextSelectionStart = selectionStart;
    let nextSelectionEnd = selectionEnd;

    if (format === "heading") {
      const lineStart = selectionStart === 0 ? 0 : value.lastIndexOf("\n", selectionStart - 1) + 1;
      const lineEnd = value.indexOf("\n", selectionEnd);
      const blockEnd = lineEnd === -1 ? value.length : lineEnd;
      const selectedLines = value.slice(lineStart, blockEnd);
      const formattedLines = selectedLines
        .split("\n")
        .map(line => line.startsWith("## ") ? line : `## ${line}`)
        .join("\n");
      updated = `${value.slice(0, lineStart)}${formattedLines}${value.slice(blockEnd)}`;
      nextSelectionStart = lineStart + 3;
      nextSelectionEnd = lineStart + formattedLines.length;
    } else {
      const marker = format === "bold" ? "**" : "*";
      const selectedText = value.slice(selectionStart, selectionEnd);
      const wrapped = selectedText
        ? `${marker}${selectedText}${marker}`
        : `${marker}${marker}`;
      updated = `${value.slice(0, selectionStart)}${wrapped}${value.slice(selectionEnd)}`;
      nextSelectionStart = selectionStart + marker.length;
      nextSelectionEnd = selectedText
        ? nextSelectionStart + selectedText.length
        : nextSelectionStart;
    }

    setBiography(updated);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextSelectionStart, nextSelectionEnd);
    });
  }

  return (
    <div>
      {noticeInfo && state.status !== "error" ? (
        <p
          className={`mb-6 border p-4 text-sm ${noticeInfo.tone === "success" ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800"}`}
          role={noticeInfo.tone === "success" ? "status" : "alert"}
        >
          {noticeMessage}
          {notice === "published" ? (
            <> <Link href="/team?section=staff" className="font-bold underline">View published staff profiles</Link></>
          ) : null}
        </p>
      ) : null}
      {state.status === "error" ? <p className="mb-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{state.message}</p> : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,.9fr)]">
        <div className="space-y-6">
          <form action={saveFormAction} onSubmit={trackSubmitIntent} onInvalidCapture={() => setActiveIntent("save")} className="space-y-5">
            {member ? <input type="hidden" name="id" value={member.id} /> : null}
            <section className="border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider">Staff information</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-bold sm:col-span-2">
                  Full name
                  <input name="full_name" required maxLength={200} value={fullName} onChange={event => setFullName(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Profile slug
                  <input name="slug" maxLength={160} value={slug} onChange={event => setSlug(event.currentTarget.value)} placeholder="Generated from the staff name if blank" disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Role or title
                  <input name="role_title" required maxLength={120} value={roleTitle} onChange={event => setRoleTitle(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Display order
                  <input name="display_order" type="number" min={0} max={10000} step={1} value={displayOrder} onChange={event => setDisplayOrder(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                  <span className="mt-1 block text-xs font-normal text-neutral-500">Lower numbers appear first.</span>
                </label>
              </div>
            </section>

            <section className="border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider">Biography</h2>
              <label className="mt-5 block text-sm font-bold">
                Profile information
                <span className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Profile text formatting">
                  <button type="button" onClick={() => applyFormatting("bold")} disabled={pending} className="border border-neutral-300 bg-white px-3 py-2 text-xs font-bold hover:border-[#da291c] disabled:opacity-50">
                    <strong>B</strong> Bold
                  </button>
                  <button type="button" onClick={() => applyFormatting("heading")} disabled={pending} className="border border-neutral-300 bg-white px-3 py-2 text-xs font-bold hover:border-[#da291c] disabled:opacity-50">
                    Heading
                  </button>
                  <button type="button" onClick={() => applyFormatting("italic")} disabled={pending} className="border border-neutral-300 bg-white px-3 py-2 text-xs font-bold hover:border-[#da291c] disabled:opacity-50">
                    <em>I</em> Italic
                  </button>
                </span>
                <textarea
                  ref={biographyRef}
                  name="biography"
                  rows={8}
                  maxLength={10000}
                  value={biography}
                  onChange={event => setBiography(event.currentTarget.value)}
                  disabled={pending}
                  className={textAreaClass}
                />
                <span className="mt-1 block text-xs font-normal text-neutral-500">
                  Select text and format it, or use Heading for a section title. Text is stored safely; HTML is not accepted.
                </span>
              </label>
            </section>

            <div className="flex flex-col gap-3 border-t border-neutral-200 pt-5 sm:flex-row sm:flex-wrap">
              <button type="submit" formAction={saveFormAction} data-intent="save" disabled={pending || portraitUploading} className="bg-[#111] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-neutral-700 disabled:opacity-50">
                {savePending ? "Saving..." : "Save changes"}
              </button>
              <button type="submit" formAction={draftFormAction} data-intent="draft" disabled={pending || portraitUploading} className="border border-neutral-300 bg-white px-5 py-3 text-xs font-bold uppercase tracking-[.12em] hover:border-[#da291c] disabled:opacity-50">
                {draftPending ? "Saving draft..." : "Save as draft"}
              </button>
              <button type="submit" formAction={publishFormAction} data-intent="publish" disabled={pending || portraitUploading} className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-[#b51f17] disabled:opacity-50">
                {publishPending ? "Publishing..." : portraitUploading ? "Uploading portrait..." : "Publish to public site"}
              </button>
              <Link href="/admin/team/staff" className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-neutral-600 hover:text-[#b51f17]">
                Back to staff
              </Link>
            </div>
            <p className="text-xs leading-5 text-neutral-500">
              Saving changes does not publish a draft. Choose “Publish to public site” when the profile is ready to appear on the First Team page.
            </p>
          </form>
          {member ? (
            <form action={deleteTeamStaffAction} className="sm:text-right">
              <input type="hidden" name="id" value={member.id} />
              <ConfirmDeleteButton
                label="Delete profile permanently"
                confirmation={`Permanently delete ${member.full_name}? The profile cannot be restored.`}
              />
            </form>
          ) : null}

          <section className="border border-neutral-200 bg-neutral-50 p-5" aria-labelledby="team-staff-photo-heading">
            <h2 id="team-staff-photo-heading" className="text-sm font-bold uppercase tracking-wider">Staff portrait</h2>
            <p className="mt-2 text-sm leading-6 text-neutral-600">
              Upload a portrait to use on the staff card and profile. Images remain private until the profile is published.
            </p>
            {member && currentPhotoUrl ? (
              <TeamPhotoPositionEditor
                recordType="staff"
                recordId={member.id}
                label={fullName || "Staff"}
                imageUrl={currentPhotoUrl}
                initialPosition={photoPosition}
                onSaved={setPhotoPosition}
              />
            ) : null}
            {member ? (
              <div className="mt-4">
                <SharedMediaUpload
                  moduleName="team"
                  teamStaffId={member.id}
                  disabled={pending}
                  onPendingChange={setPortraitUploading}
                  onUploaded={({ mediaId, previewUrl }) => {
                    setPhotoMediaId(mediaId);
                    setSavedPreviewUrl(previewUrl);
                    setPhotoPosition(null);
                  }}
                />
              </div>
            ) : (
              <p className="mt-3 text-sm leading-6 text-neutral-600">Save this staff profile as a draft first. The portrait uploader becomes available after a profile exists.</p>
            )}
            {member && (photoMediaId || member.photo_url) ? (
              <form action={removeTeamStaffPhotoAction} className="mt-4">
                <input type="hidden" name="id" value={member.id} />
                <button type="submit" className="border border-red-200 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-red-800 hover:bg-red-50">
                  Remove portrait
                </button>
                <p className="mt-2 text-xs leading-5 text-neutral-500">The private media asset is retained.</p>
              </form>
            ) : null}
          </section>
        </div>

        <aside className="self-start border border-neutral-200 bg-white p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Profile preview</p>
          <div className="mt-5">
            <TeamStaffProfileView staff={preview} imagePreviewUrl={savedPreviewUrl} />
          </div>
          <p className="mt-5 text-xs leading-5 text-neutral-500">This preview uses the same profile presentation as the public staff page.</p>
        </aside>
      </div>
    </div>
  );
}
