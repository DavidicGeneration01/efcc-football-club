"use client";

import Link from "next/link";
import { useActionState, useState, type FormEvent } from "react";
import {
  deletePlayerAction,
  removePlayerPhotoAction,
  publishPlayerAction,
  savePlayerAction,
  savePlayerDraftAction,
  type PlayerSaveState
} from "@/app/admin/(dashboard)/team/actions";
import { SharedMediaUpload } from "@/components/admin/shared-media-upload";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { TeamPhotoPositionEditor } from "@/components/admin/team-photo-position-editor";
import { PlayerProfileView } from "@/components/team/player-components";
import type { PlayerRecord, PublicPlayerRecord } from "@/lib/team/queries";
import { isRosterStatus, isSquadGroup, type RosterStatus, type SquadGroup } from "@/lib/team/validation";
import { getTeamPhotoPosition, type TeamPhotoPosition } from "@/lib/team/photo-position";

const initialState: PlayerSaveState = { status: "idle", message: "" };
const fieldClass = "mt-2 block w-full border border-neutral-300 bg-white px-4 py-3 text-sm font-normal focus:border-[#da291c] focus:outline-none";
const textAreaClass = `${fieldClass} resize-y leading-7`;
const positions = [
  "Goalkeeper",
  "Centre-back",
  "Right-back",
  "Left-back",
  "Wing-back",
  "Defensive midfielder",
  "Central midfielder",
  "Attacking midfielder",
  "Right winger",
  "Left winger",
  "Centre-forward",
  "Forward"
];

const noticeMessages: Record<string, { tone: "success" | "error"; message: string }> = {
  saved: { tone: "success", message: "Player profile changes saved." },
  published: { tone: "success", message: "Player profile published successfully!" },
  archived: { tone: "success", message: "Player archived. The record and photo have been retained." },
  restored: { tone: "success", message: "Player restored." },
  "photo-removed": { tone: "success", message: "The image was removed from the player. Its private media file was retained." },
  "photo-error": { tone: "error", message: "The player image association could not be changed." }
};

export function PlayerForm({
  player,
  photoPreviewUrl,
  notice
}: {
  player: PlayerRecord | null;
  photoPreviewUrl?: string | null;
  notice?: string;
}) {
  const [saveState, saveFormAction, savePending] = useActionState(savePlayerAction, initialState);
  const [draftState, draftFormAction, draftPending] = useActionState(savePlayerDraftAction, initialState);
  const [publishState, publishFormAction, publishPending] = useActionState(publishPlayerAction, initialState);
  const pending = savePending || draftPending || publishPending;
  const [activeIntent, setActiveIntent] = useState<"save" | "draft" | "publish">("save");
  const [photoUploading, setPhotoUploading] = useState(false);
  const [fullName, setFullName] = useState(player?.full_name ?? "");
  const [slug, setSlug] = useState(player?.slug ?? "");
  const [shirtNumber, setShirtNumber] = useState(player?.shirt_number?.toString() ?? "");
  const [position, setPosition] = useState(player?.position ?? "");
  const [nationality, setNationality] = useState(player?.nationality ?? "");
  const [biography, setBiography] = useState(player?.biography ?? "");
  const [rosterStatus, setRosterStatus] = useState<RosterStatus>(player?.roster_status ?? "current");
  const [squadGroup, setSquadGroup] = useState<SquadGroup | null>(player?.squad_group ?? null);
  const [photoMediaId, setPhotoMediaId] = useState(player?.photo_media_id ?? "");
  const [savedPreviewUrl, setSavedPreviewUrl] = useState(photoPreviewUrl ?? null);
  const [photoPosition, setPhotoPosition] = useState<TeamPhotoPosition | null>(() =>
    player ? getTeamPhotoPosition(player) : null
  );
  const previewPlayer: PublicPlayerRecord = {
    id: player?.id ?? "",
    full_name: fullName,
    slug,
    shirt_number: shirtNumber ? Number(shirtNumber) : null,
    position: position || null,
    nationality: nationality || null,
    biography: biography || null,
    photo_url: photoMediaId ? `/api/team-media/${photoMediaId}` : player?.photo_url ?? null,
    photo_media_id: photoMediaId || null,
    photo_position_x: photoPosition?.x ?? null,
    photo_position_y: photoPosition?.y ?? null,
    photo_zoom: photoPosition?.zoom ?? null,
    is_active: rosterStatus === "current",
    roster_status: rosterStatus,
    squad_group: squadGroup,
    publication_status: player?.publication_status ?? "draft",
    published_at: player?.published_at ?? null
  };
  const currentPhotoUrl = savedPreviewUrl
    ?? (photoMediaId ? `/api/team-media/${photoMediaId}` : player?.photo_url ?? null);
  const state = activeIntent === "publish" ? publishState : activeIntent === "draft" ? draftState : saveState;
  const noticeInfo = notice ? noticeMessages[notice] : undefined;
  const noticeMessage = notice === "saved" && player?.publication_status === "draft"
    ? "Draft saved successfully. Upload the photo, then publish the profile to make it public."
    : noticeInfo?.message;

  function trackSubmitIntent(event: FormEvent<HTMLFormElement>) {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const intent = submitter instanceof HTMLButtonElement ? submitter.dataset.intent : null;
    setActiveIntent(intent === "draft" || intent === "publish" ? intent : "save");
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
            <> <Link href="/team" className="font-bold underline">View published player profiles</Link></>
          ) : null}
        </p>
      ) : null}
      {state.status === "error" ? (
        <p className="mb-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{state.message}</p>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,.9fr)]">
        <div className="space-y-6">
          <form id="player-save-form" action={saveFormAction} onSubmit={trackSubmitIntent} onInvalidCapture={() => setActiveIntent("save")} className="space-y-5">
            {player ? <input type="hidden" name="id" value={player.id} /> : null}

            <section className="border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider">Player information</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-bold sm:col-span-2">
                  Full name
                  <input name="full_name" required maxLength={200} value={fullName} onChange={event => setFullName(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Profile slug
                  <input name="slug" maxLength={160} value={slug} onChange={event => setSlug(event.currentTarget.value)} placeholder="Generated from the player name if blank" disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Shirt number
                  <input name="shirt_number" type="number" min={0} max={99} step={1} value={shirtNumber} onChange={event => setShirtNumber(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Position
                  <select name="position" value={position} onChange={event => setPosition(event.currentTarget.value)} disabled={pending} className={fieldClass}>
                    <option value="">Select position</option>
                    {position && !positions.includes(position) ? <option value={position}>{position}</option> : null}
                    {positions.map(item => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className="text-sm font-bold">
                  Nationality
                  <input name="nationality" maxLength={80} value={nationality} onChange={event => setNationality(event.currentTarget.value)} disabled={pending} className={fieldClass} />
                </label>
                <label className="text-sm font-bold">
                  Squad section
                  <select name="squad_group" value={squadGroup ?? ""} required={!player} onChange={event => {
                    if (event.currentTarget.value === "") setSquadGroup(null);
                    else if (isSquadGroup(event.currentTarget.value)) setSquadGroup(event.currentTarget.value);
                  }} disabled={pending} className={fieldClass}>
                    <option value="">Unassigned{player ? "" : " - select a squad"}</option>
                    <option value="first_team">First Team</option>
                    <option value="academy">Academy</option>
                    <option value="u18">U18</option>
                    <option value="on_loan">On Loan</option>
                  </select>
                </label>
                <label className="text-sm font-bold">
                  Roster status
                  <select name="roster_status" value={rosterStatus} onChange={event => {
                    if (isRosterStatus(event.currentTarget.value)) setRosterStatus(event.currentTarget.value);
                  }} disabled={pending} className={fieldClass}>
                    <option value="current">Current First Team</option>
                    <option value="former">Former player</option>
                    <option value="needs_review">Needs review</option>
                  </select>
                </label>
              </div>
            </section>

            <section className="border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider">Biography</h2>
              <label className="mt-5 block text-sm font-bold">
                Biography
                <textarea name="biography" rows={8} maxLength={10000} value={biography} onChange={event => setBiography(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
                <span className="mt-1 block text-xs font-normal text-neutral-500">Plain text with paragraph breaks. HTML is not accepted.</span>
              </label>
            </section>

            <div className="flex flex-col gap-3 border-t border-neutral-200 pt-5 sm:flex-row sm:flex-wrap">
              <button type="submit" formAction={saveFormAction} data-intent="save" disabled={pending || photoUploading} className="bg-[#111] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-neutral-700 disabled:opacity-50">
                {savePending ? "Saving..." : "Save changes"}
              </button>
              <button type="submit" formAction={draftFormAction} data-intent="draft" disabled={pending || photoUploading} className="border border-neutral-300 bg-white px-5 py-3 text-xs font-bold uppercase tracking-[.12em] hover:border-[#da291c] disabled:opacity-50">
                {draftPending ? "Saving draft..." : "Save as draft"}
              </button>
              <button type="submit" formAction={publishFormAction} data-intent="publish" disabled={pending || photoUploading || rosterStatus === "needs_review" || !squadGroup} className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-[#b51f17] disabled:opacity-50">
                {publishPending ? "Publishing..." : photoUploading ? "Uploading photo..." : "Publish to public site"}
              </button>
              <Link href="/admin/team" className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-neutral-600 hover:text-[#b51f17]">
                Back to players
              </Link>
            </div>
            <p className="text-xs leading-5 text-neutral-500">
              Saving changes does not publish a draft. Choose “Publish to public site” when the profile is ready to appear on the First Team page.
            </p>
          </form>
          {player ? (
            <form action={deletePlayerAction} className="sm:text-right">
              <input type="hidden" name="id" value={player.id} />
              <ConfirmDeleteButton
                label="Delete player permanently"
                confirmation={`Permanently delete ${player.full_name}? The profile will be removed from EFCC's public site and cannot be restored.`}
              />
            </form>
          ) : null}

          <section className="border border-neutral-200 bg-neutral-50 p-5" aria-labelledby="player-photo-heading">
            <h2 id="player-photo-heading" className="text-sm font-bold uppercase tracking-wider">Player photograph</h2>
            <p className="mt-2 text-sm leading-6 text-neutral-600">
              Player photos use the existing private Media Library asset and relationship. The same image serves the squad card and player profile.
            </p>
            {player && currentPhotoUrl ? (
              <TeamPhotoPositionEditor
                recordType="player"
                recordId={player.id}
                label={fullName || "Player"}
                imageUrl={currentPhotoUrl}
                initialPosition={photoPosition}
                onSaved={setPhotoPosition}
              />
            ) : null}
            {player && !player.archived_at ? (
              <div className="mt-4">
                <SharedMediaUpload
                  moduleName="team"
                  playerId={player.id}
                  disabled={pending}
                  onPendingChange={setPhotoUploading}
                  onUploaded={({ mediaId, previewUrl }) => {
                    setPhotoMediaId(mediaId);
                    setSavedPreviewUrl(previewUrl);
                    setPhotoPosition(null);
                  }}
                />
              </div>
            ) : player?.archived_at ? (
              <p className="mt-4 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                This record is archived. Restore it before uploading a replacement photograph.
              </p>
            ) : (
              <p className="mt-3 text-sm leading-6 text-neutral-600">
                Save this player as a draft first. The photograph uploader becomes available after a player record exists.
              </p>
            )}
            {player && (photoMediaId || player.photo_url) ? (
              <form action={removePlayerPhotoAction} className="mt-4">
                <input type="hidden" name="id" value={player.id} />
                <button type="submit" className="border border-red-200 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-red-800 hover:bg-red-50">
                  Remove image from player
                </button>
                <p className="mt-2 text-xs leading-5 text-neutral-500">The media asset remains private and is not deleted.</p>
              </form>
            ) : null}
          </section>
        </div>

        <aside className="self-start border border-neutral-200 bg-white p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Profile preview</p>
          <div className="mt-5">
            <PlayerProfileView player={previewPlayer} imagePreviewUrl={savedPreviewUrl} />
          </div>
          <p className="mt-5 text-xs leading-5 text-neutral-500">
            This preview uses the same profile presentation as the public player page. It does not publish the record.
          </p>
        </aside>
      </div>
    </div>
  );
}
