"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createMatchAction } from "@/app/admin/(dashboard)/matches/actions";
import { initialMatchCreateActionState } from "@/lib/matches/create-action-state";

const requestStorageKey = "efcc-match-create-request";
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function MatchCreateForm({
  initialRequestId,
  children,
}: {
  initialRequestId: string;
  children: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(createMatchAction, initialMatchCreateActionState);
  const [requestId, setRequestId] = useState(initialRequestId);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  useEffect(() => {
    const savedRequestId = window.sessionStorage.getItem(requestStorageKey);
    if (savedRequestId && requestIdPattern.test(savedRequestId)) {
      queueMicrotask(() => setRequestId(savedRequestId));
    }
  }, []);

  useEffect(() => {
    if (state.status !== "success") return;
    formRef.current?.reset();
    window.sessionStorage.removeItem(requestStorageKey);
    queueMicrotask(() => setRequestId(crypto.randomUUID()));
    router.refresh();
  }, [state, router]);

  return (
    <form
      ref={formRef}
      className="space-y-5"
      onSubmit={event => {
        event.preventDefault();
        window.sessionStorage.setItem(requestStorageKey, requestId);
        formAction(new FormData(event.currentTarget));
      }}
    >
      <input type="hidden" name="create_request_id" value={requestId} />
      {children}
      {state.status === "success" ? (
        <p className="border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">{state.message}</p>
      ) : state.status === "error" ? (
        <p className="border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{state.message}</p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-sm bg-[#da291c] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#b51f17] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#da291c] disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? (
          <>
            <svg className="size-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
              <path d="M21 12a9 9 0 0 1-9 9" stroke="currentColor" strokeWidth="3" />
            </svg>
            Creating…
          </>
        ) : "Create match"}
      </button>
    </form>
  );
}
