"use client";

import Link from "next/link";
import { useActionState, useState, type FormEvent } from "react";
import {
  publishClubProfileAction,
  saveClubProfileAction,
  saveClubProfileDraftAction,
  type ClubSaveState
} from "@/app/admin/(dashboard)/club/actions";
import type { ClubProfile } from "@/lib/club/types";
import { ProfileBiography } from "@/components/team/profile-biography";

const initialState: ClubSaveState = { status: "idle", message: "" };
const fieldClass = "mt-2 block w-full border border-neutral-300 bg-white px-4 py-3 text-sm font-normal focus:border-[#da291c] focus:outline-none";
const textAreaClass = `${fieldClass} resize-y leading-7`;

const notices: Record<string, { tone: "success" | "error"; message: string }> = {
  saved: { tone: "success", message: "Club profile changes saved." },
  published: { tone: "success", message: "Club profile published." }
};

export function ClubProfileForm({ profile, notice }: { profile: ClubProfile | null; notice?: string }) {
  const [saveState, saveAction, savePending] = useActionState(saveClubProfileAction, initialState);
  const [draftState, draftAction, draftPending] = useActionState(saveClubProfileDraftAction, initialState);
  const [publishState, publishAction, publishPending] = useActionState(publishClubProfileAction, initialState);
  const [activeIntent, setActiveIntent] = useState<"save" | "draft" | "publish">("save");
  const pending = savePending || draftPending || publishPending;
  const state = activeIntent === "publish" ? publishState : activeIntent === "draft" ? draftState : saveState;
  const noticeInfo = notice ? notices[notice] : undefined;
  const [clubName, setClubName] = useState(profile?.club_name ?? "");
  const [introduction, setIntroduction] = useState(profile?.introduction ?? "");
  const [history, setHistory] = useState(profile?.historical_background ?? "");
  const [vision, setVision] = useState(profile?.vision ?? "");
  const [mission, setMission] = useState(profile?.mission ?? "");
  const [coreValues, setCoreValues] = useState(profile?.core_values?.join("\n") ?? "");
  const [philosophy, setPhilosophy] = useState(profile?.philosophy ?? "");

  function trackIntent(event: FormEvent<HTMLFormElement>) {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const intent = submitter instanceof HTMLButtonElement ? submitter.dataset.intent : null;
    setActiveIntent(intent === "draft" || intent === "publish" ? intent : "save");
  }

  return (
    <div>
      {noticeInfo && state.status !== "error" ? (
        <p className="mb-6 border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">{noticeInfo.message}</p>
      ) : null}
      {state.status === "error" ? (
        <p className="mb-6 border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{state.message}</p>
      ) : null}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,.8fr)]">
        <form action={saveAction} onSubmit={trackIntent} onInvalidCapture={() => setActiveIntent("save")} className="space-y-5">
          <section className="border border-neutral-200 bg-white p-5 sm:p-7">
            <h2 className="text-sm font-bold uppercase tracking-wider">Club profile</h2>
            <div className="mt-5 space-y-5">
              <label className="block text-sm font-bold">
                Club name
                <input name="club_name" required maxLength={160} value={clubName} onChange={event => setClubName(event.currentTarget.value)} disabled={pending} className={fieldClass} />
              </label>
              <label className="block text-sm font-bold">
                Official introduction
                <textarea name="introduction" rows={4} maxLength={3000} value={introduction} onChange={event => setIntroduction(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
              </label>
              <label className="block text-sm font-bold">
                Historical background
                <textarea name="historical_background" rows={8} maxLength={20000} value={history} onChange={event => setHistory(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
              </label>
            </div>
          </section>

          <section className="border border-neutral-200 bg-white p-5 sm:p-7">
            <h2 className="text-sm font-bold uppercase tracking-wider">Vision, mission & philosophy</h2>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <label className="block text-sm font-bold">
                Vision
                <textarea name="vision" rows={5} maxLength={5000} value={vision} onChange={event => setVision(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
              </label>
              <label className="block text-sm font-bold">
                Mission
                <textarea name="mission" rows={5} maxLength={5000} value={mission} onChange={event => setMission(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
              </label>
              <label className="block text-sm font-bold md:col-span-2">
                Core values
                <textarea name="core_values" rows={5} maxLength={4000} value={coreValues} onChange={event => setCoreValues(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
                <span className="mt-1 block text-xs font-normal text-neutral-500">Enter one approved value per line.</span>
              </label>
              <label className="block text-sm font-bold md:col-span-2">
                Club philosophy
                <textarea name="philosophy" rows={6} maxLength={10000} value={philosophy} onChange={event => setPhilosophy(event.currentTarget.value)} disabled={pending} className={textAreaClass} />
              </label>
            </div>
            <p className="mt-4 text-xs leading-5 text-neutral-500">
              Text is rendered as safe paragraphs. You may use <code>## Heading</code>, <code>**bold**</code>, and <code>*italic*</code>; HTML is not accepted.
            </p>
          </section>

          <div className="flex flex-col gap-3 border-t border-neutral-200 pt-5 sm:flex-row sm:flex-wrap">
            <button type="submit" formAction={saveAction} data-intent="save" disabled={pending} className="bg-[#111] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-neutral-700 disabled:opacity-50">
              {savePending ? "Saving..." : "Save changes"}
            </button>
            <button type="submit" formAction={draftAction} data-intent="draft" disabled={pending} className="border border-neutral-300 bg-white px-5 py-3 text-xs font-bold uppercase tracking-[.12em] hover:border-[#da291c] disabled:opacity-50">
              {draftPending ? "Saving draft..." : "Save as draft"}
            </button>
            <button type="submit" formAction={publishAction} data-intent="publish" disabled={pending} className="bg-[#da291c] px-5 py-3 text-xs font-bold uppercase tracking-[.12em] text-white hover:bg-[#b51f17] disabled:opacity-50">
              {publishPending ? "Publishing..." : "Publish profile"}
            </button>
            <Link href="/admin/club" className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-neutral-600 hover:text-[#b51f17]">Back to The Club</Link>
          </div>
          <p className="text-xs leading-5 text-neutral-500">Only published, approved content appears on the public website. Saving changes to an already published profile keeps it published.</p>
        </form>

        <aside className="h-fit border border-neutral-200 bg-neutral-50 p-5 sm:p-7" aria-labelledby="club-profile-preview">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Preview</p>
          <h2 id="club-profile-preview" className="mt-3 text-xl font-bold uppercase text-neutral-950">{clubName || "Club name"}</h2>
          {introduction ? <ProfileBiography biography={introduction} /> : <p className="mt-4 text-sm text-neutral-500">Your introduction preview will appear here.</p>}
          {vision ? (
            <div className="mt-6 border-t border-neutral-200 pt-5">
              <h3 className="text-xs font-bold uppercase tracking-wider">Vision</h3>
              <ProfileBiography biography={vision} />
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
