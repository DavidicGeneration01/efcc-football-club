"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useState, type FormEvent } from "react";
import {
  archiveClubOfficialAction,
  publishClubOfficialAction,
  removeClubOfficialPortraitAction,
  saveClubOfficialAction,
  saveClubOfficialDraftAction,
  type ClubSaveState
} from "@/app/admin/(dashboard)/club/actions";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { SharedMediaUpload } from "@/components/admin/shared-media-upload";
import { ClubOfficialProfileView, leadershipGroupLabels } from "@/components/club/club-components";
import type { ClubOfficial, ClubSocialLink } from "@/lib/club/types";

const initialState: ClubSaveState = { status: "idle", message: "" };
const fieldClass = "mt-2 block w-full border border-neutral-300 bg-white px-4 py-3 text-sm font-normal focus:border-[#da291c] focus:outline-none";
const textAreaClass = `${fieldClass} resize-y leading-7`;

const notices: Record<string, { tone: "success" | "error"; message: string }> = {
  saved: { tone: "success", message: "Club official profile saved." },
  published: { tone: "success", message: "Club official profile published." },
  "photo-removed": { tone: "success", message: "Portrait removed from the profile. The private media file was retained." },
  "photo-error": { tone: "error", message: "The portrait association could not be changed." },
  "archive-error": { tone: "error", message: "The official could not be archived." }
};

function parseSocialLinksForPreview(value: string): ClubSocialLink[] {
  return value.split(/\r?\n/).map(line => {
    const separator = line.indexOf("|");
    if (separator <= 0) return null;
    return { label: line.slice(0, separator).trim(), url: line.slice(separator + 1).trim() };
  }).filter((link): link is ClubSocialLink => Boolean(link?.label && link.url));
}

export function ClubOfficialForm({
  member,
  photoPreviewUrl,
  notice
}: {
  member: ClubOfficial | null;
  photoPreviewUrl?: string | null;
  notice?: string;
}) {
  const [saveState, saveAction, savePending] = useActionState(saveClubOfficialAction, initialState);
  const [draftState, draftAction, draftPending] = useActionState(saveClubOfficialDraftAction, initialState);
  const [publishState, publishAction, publishPending] = useActionState(publishClubOfficialAction, initialState);
  const [activeIntent, setActiveIntent] = useState<"save" | "draft" | "publish">("save");
  const [portraitUploading, setPortraitUploading] = useState(false);
  const pending = savePending || draftPending || publishPending;
  const state = activeIntent === "publish" ? publishState : activeIntent === "draft" ? draftState : saveState;
  const noticeInfo = notice ? notices[notice] : undefined;
  const [fullName, setFullName] = useState(member?.full_name ?? "");
  const [slug, setSlug] = useState(member?.slug ?? "");
  const [leadershipGroup, setLeadershipGroup] = useState(member?.leadership_group ?? "administration");
  const [roleTitle, setRoleTitle] = useState(member?.role_title ?? "");
  const [department, setDepartment] = useState(member?.department ?? "");
  const [responsibilities, setResponsibilities] = useState(member?.responsibilities ?? "");
  const [introduction, setIntroduction] = useState(member?.introduction ?? "");
  const [biography, setBiography] = useState(member?.biography ?? "");
  const [appointmentDate, setAppointmentDate] = useState(member?.appointment_date ?? "");
  const [tenure, setTenure] = useState(member?.tenure ?? "");
  const [publicEmail, setPublicEmail] = useState(member?.public_email ?? "");
  const [publicPhone, setPublicPhone] = useState(member?.public_phone ?? "");
  const [socialLinks, setSocialLinks] = useState((member?.social_links ?? []).map(link => `${link.label} | ${link.url}`).join("\n"));
  const [displayOrder, setDisplayOrder] = useState(String(member?.display_order ?? 0));
  const [portraitMediaId, setPortraitMediaId] = useState(member?.portrait_media_id ?? "");
  const [savedPreviewUrl, setSavedPreviewUrl] = useState(photoPreviewUrl ?? null);
  const imageUrl = savedPreviewUrl ?? (portraitMediaId ? `/api/club-media/${portraitMediaId}` : null);
  const previewOfficial: Pick<
    ClubOfficial,
    "full_name" | "slug" | "leadership_group" | "role_title" | "department" | "responsibilities" |
    "introduction" | "biography" | "appointment_date" | "tenure" | "public_email" | "public_phone" |
    "social_links" | "portrait_media_id"
  > = {
    full_name: fullName || "Official name",
    slug,
    leadership_group: leadershipGroup,
    role_title: roleTitle || "Official role",
    department: department || null,
    responsibilities: responsibilities || null,
    introduction: introduction || null,
    biography: biography || null,
    appointment_date: appointmentDate || null,
    tenure: tenure || null,
    public_email: publicEmail || null,
    public_phone: publicPhone || null,
    social_links: parseSocialLinksForPreview(socialLinks),
    portrait_media_id: portraitMediaId || null
  };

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

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,.9fr)]">
        <div className="space-y-6">
          <form action={saveAction} onSubmit={trackIntent} onInvalidCapture={() => setActiveIntent("save")} className="space-y-5">
            {member ? <input type="hidden" name="id" value={member.id} /> : null}
            <input type="hidden" name="portrait_media_id" value={portraitMediaId} />

            <section className="border border-neutral-200 bg-white p-5 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider">Official profile</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-bold sm:col-span-2">
                  Full name
                  <input name="full_name" required maxLength={200} value={fullName} onChange={event => setFullName(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Profile slug
                  <input name="slug" maxLength={160} value={slug} onChange={event => setSlug(event.currentTarget.value)} placeholder="Generated from the name if blank" disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Leadership section
                  <select name="leadership_group" value={leadershipGroup} onChange={event => setLeadershipGroup(event.currentTarget.value as ClubOfficial["leadership_group"])} disabled={pending} className={fieldClass}>
                    {Object.entries(leadershipGroupLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="text-sm font-bold">
                  Official role or title
                  <input name="role_title" required maxLength={120} value={roleTitle} onChange={event => setRoleTitle(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                  <span className="mt-1 block text-xs font-normal text-neutral-500">Enter any approved title; role names are not fixed.</span>
                </label>
                <label className="text-sm font-bold">
                  Department or responsibility area
                  <input name="department" maxLength={120} value={department} onChange={event => setDepartment(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Display order
                  <input name="display_order" type="number" min={0} max={10000} step={1} required value={displayOrder} onChange={event => setDisplayOrder(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                  <span className="mt-1 block text-xs font-normal text-neutral-500">Lower numbers appear first within each section.</span>
                </label>
                <label className="text-sm font-bold">
                  Appointment date
                  <input name="appointment_date" type="date" value={appointmentDate} onChange={event => setAppointmentDate(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Tenure information
                  <input name="tenure" maxLength={160} value={tenure} onChange={event => setTenure(event.currentTarget.value)} disabled={pending} className={fieldClass} placeholder="Optional" />
                </label>
              </div>
            </section>

            <section className="border border-neutral-200 bg-white p-5 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider">Profile information</h2>
              <div className="mt-5 space-y-4">
                <label className="block text-sm font-bold">
                  Short introduction
                  <textarea name="introduction" rows={3} maxLength={1000} value={introduction} onChange={event => setIntroduction(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
                </label>
                <label className="block text-sm font-bold">
                  Responsibilities
                  <textarea name="responsibilities" rows={4} maxLength={5000} value={responsibilities} onChange={event => setResponsibilities(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
                </label>
                <label className="block text-sm font-bold">
                  Full biography
                  <textarea name="biography" rows={8} maxLength={20000} value={biography} onChange={event => setBiography(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
                  <span className="mt-1 block text-xs font-normal text-neutral-500">Safe text formatting: <code>## Heading</code>, <code>**bold**</code>, <code>*italic*</code>. HTML is not accepted.</span>
                </label>
              </div>
            </section>

            <section className="border border-neutral-200 bg-white p-5 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider">Public contact</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-bold">
                  Public email
                  <input name="public_email" type="email" maxLength={254} value={publicEmail} onChange={event => setPublicEmail(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Public phone
                  <input name="public_phone" type="tel" maxLength={40} value={publicPhone} onChange={event => setPublicPhone(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold sm:col-span-2">
                  Social links
                  <textarea name="social_links" rows={4} maxLength={5000} value={socialLinks} onChange={event => setSocialLinks(event.currentTarget.value)} disabled={pending} className={textAreaClass} placeholder={"Official website | https://example.com\nSocial profile | https://..."} />
                  <span className="mt-1 block text-xs font-normal text-neutral-500">One line per link: label | http(s) URL. These links are public.</span>
                </label>
              </div>
            </section>

            <div className="flex flex-col gap-3 border-t border-neutral-200 pt-5 sm:flex-row sm:flex-wrap">
              <button type="submit" formAction={saveAction} data-intent="save" disabled={pending || portraitUploading} className="bg-[#111] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-neutral-700 disabled:opacity-50">
                {savePending ? "Saving..." : "Save changes"}
              </button>
              <button type="submit" formAction={draftAction} data-intent="draft" disabled={pending || portraitUploading} className="border border-neutral-300 bg-white px-5 py-3 text-xs font-bold uppercase tracking-[.12em] hover:border-[#da291c] disabled:opacity-50">
                {draftPending ? "Saving draft..." : "Save as draft"}
              </button>
              <button type="submit" formAction={publishAction} data-intent="publish" disabled={pending || portraitUploading} className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-[#b51f17] disabled:opacity-50">
                {publishPending ? "Publishing..." : portraitUploading ? "Uploading portrait..." : "Publish profile"}
              </button>
              <Link href="/admin/club/leadership" className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-neutral-600 hover:text-[#b51f17]">Back to leadership</Link>
            </div>
            <p className="text-xs leading-5 text-neutral-500">Only published, approved profiles appear publicly. “Save changes” keeps the current publication state.</p>
          </form>

          {member ? (
            <section className="border border-neutral-200 bg-neutral-50 p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider">Portrait</h2>
              <p className="mt-2 text-sm leading-6 text-neutral-600">Portraits use the shared private media workflow and remain public only while the profile is published.</p>
              {imageUrl ? (
                <div className="mt-4 grid max-w-lg grid-cols-[128px_1fr] gap-4 sm:grid-cols-[160px_1fr]">
                  <div className="relative aspect-[4/5] overflow-hidden bg-neutral-200">
                    <Image src={imageUrl} alt={`${fullName || "Official"}, ${roleTitle || "club role"}`} fill sizes="160px" className="object-contain" />
                  </div>
                  <div className="flex flex-col items-start justify-center gap-3">
                    <form action={removeClubOfficialPortraitAction}>
                      <input type="hidden" name="id" value={member.id} />
                      <ConfirmDeleteButton label="Remove portrait" confirmation={`Remove the portrait from ${member.full_name}'s profile? The private media file will be retained.`} />
                    </form>
                  </div>
                </div>
              ) : null}
              <div className="mt-5">
                <SharedMediaUpload
                  moduleName="club"
                  clubOfficialId={member.id}
                  disabled={pending}
                  onPendingChange={setPortraitUploading}
                  onUploaded={media => {
                    setPortraitMediaId(media.mediaId);
                    setSavedPreviewUrl(media.previewUrl);
                  }}
                />
              </div>
            </section>
          ) : (
            <p className="border border-dashed border-neutral-300 bg-neutral-50 p-5 text-sm leading-6 text-neutral-600">
              Save this profile as a draft first to upload its portrait through the shared Media Library workflow.
            </p>
          )}

          {member ? (
            <form action={archiveClubOfficialAction} className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 pt-5">
              <input type="hidden" name="id" value={member.id} />
              <p className="text-sm text-neutral-600">Archive hides this profile from the public directory while retaining its record.</p>
              {member.publication_status === "archived" ? (
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">Already archived</span>
              ) : (
                <ConfirmDeleteButton label="Archive official" confirmation={`Archive ${member.full_name}? The profile will no longer appear publicly.`} />
              )}
            </form>
          ) : null}
        </div>

        <aside className="h-fit border border-neutral-200 bg-white p-5 sm:p-7">
          <p className="mb-5 text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Public profile preview</p>
          <ClubOfficialProfileView official={previewOfficial} imageUrl={imageUrl} />
        </aside>
      </div>
    </div>
  );
}
