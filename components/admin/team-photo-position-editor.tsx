"use client";

import Image from "next/image";
import { useActionState, useEffect, useRef, useState, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import {
  saveTeamPhotoPositionAction,
  type TeamPhotoPositionSaveState
} from "@/app/admin/team-photo-actions";
import {
  DEFAULT_TEAM_PHOTO_POSITION,
  getTeamPhotoStyle,
  type TeamPhotoPosition
} from "@/lib/team/photo-position";

const initialState: TeamPhotoPositionSaveState = { status: "idle", message: "" };

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  width: number;
  height: number;
  basePosition: TeamPhotoPosition;
};

export function TeamPhotoPositionEditor({
  recordType,
  recordId,
  label,
  imageUrl,
  initialPosition,
  onSaved
}: {
  recordType: "player" | "staff";
  recordId: string;
  label: string;
  imageUrl: string;
  initialPosition: TeamPhotoPosition | null;
  onSaved: (position: TeamPhotoPosition) => void;
}) {
  const [savedPosition, setSavedPosition] = useState(initialPosition);
  const [position, setPosition] = useState(initialPosition ?? DEFAULT_TEAM_PHOTO_POSITION);
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(saveTeamPhotoPositionAction, initialState);
  const drag = useRef<DragState | null>(null);
  const handledState = useRef<TeamPhotoPositionSaveState | null>(null);
  const router = useRouter();

  useEffect(() => {
    setSavedPosition(initialPosition);
    setPosition(initialPosition ?? DEFAULT_TEAM_PHOTO_POSITION);
  }, [initialPosition]);

  useEffect(() => {
    if (state.status !== "success" || !state.position || handledState.current === state) return;
    handledState.current = state;
    setSavedPosition(state.position);
    setPosition(state.position);
    setEditing(false);
    onSaved(state.position);
    router.refresh();
  }, [onSaved, router, state]);

  function beginDrag(event: PointerEvent<HTMLDivElement>) {
    if (pending || (event.pointerType === "mouse" && event.button !== 0)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      width: bounds.width,
      height: bounds.height,
      basePosition: position
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const activeDrag = drag.current;
    if (!activeDrag || activeDrag.pointerId !== event.pointerId) return;
    setPosition({
      ...activeDrag.basePosition,
      x: Math.max(0, Math.min(100, activeDrag.basePosition.x - ((event.clientX - activeDrag.startX) / activeDrag.width) * 100)),
      y: Math.max(0, Math.min(100, activeDrag.basePosition.y - ((event.clientY - activeDrag.startY) / activeDrag.height) * 100))
    });
    event.preventDefault();
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  }

  function openEditor() {
    setPosition(savedPosition ?? DEFAULT_TEAM_PHOTO_POSITION);
    setEditing(true);
  }

  function cancelEditor() {
    setPosition(savedPosition ?? DEFAULT_TEAM_PHOTO_POSITION);
    setEditing(false);
    drag.current = null;
  }

  function renderPreview(title: string, aspectClass: string) {
    return (
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-700">{title}</p>
        <div
          className={`relative ${aspectClass} touch-none overflow-hidden bg-neutral-100`}
          role="group"
          aria-label={`${title} image preview. Drag to reposition, or use the controls below.`}
          onPointerDown={beginDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <Image
            src={imageUrl}
            alt=""
            fill
            unoptimized
            draggable={false}
            sizes="(max-width: 768px) 100vw, 40vw"
            className="pointer-events-none select-none object-cover"
            style={getTeamPhotoStyle(position)}
          />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55 px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-white">
            Drag to reposition
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={openEditor}
        aria-label={`Adjust ${label} image`}
        className="group relative block aspect-[4/3] w-full max-w-md overflow-hidden bg-neutral-100 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#da291c]"
      >
        <Image
          src={imageUrl}
          alt={`${label} photograph`}
          fill
          unoptimized
          sizes="448px"
          className="object-contain"
          style={getTeamPhotoStyle(savedPosition)}
        />
        <span className="absolute inset-x-0 bottom-0 bg-black/65 px-4 py-3 text-center text-xs font-bold uppercase tracking-wider text-white group-hover:bg-[#111]/80">
          Select image to adjust position and zoom
        </span>
      </button>

      {editing ? (
        <section className="mt-4 border border-neutral-200 bg-white p-4 sm:p-5" aria-label={`${label} image adjustment`}>
          <h3 className="text-sm font-bold uppercase tracking-wider">Adjust image</h3>
          <p className="mt-2 text-xs leading-5 text-neutral-600">
            Drag a preview or use the sliders. All layouts use the same saved focal position.
          </p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            {renderPreview("Squad listing", "aspect-[4/5]")}
            {renderPreview("Profile detail (desktop)", "aspect-[6/5]")}
            {renderPreview("Profile detail (mobile)", "aspect-[4/5]")}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-bold">
              Horizontal position: {Math.round(position.x)}%
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={position.x}
                onChange={event => setPosition(current => ({ ...current, x: Number(event.currentTarget.value) }))}
                disabled={pending}
                aria-label="Horizontal image position"
                className="mt-2 block w-full accent-[#da291c]"
              />
            </label>
            <label className="block text-xs font-bold">
              Vertical position: {Math.round(position.y)}%
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={position.y}
                onChange={event => setPosition(current => ({ ...current, y: Number(event.currentTarget.value) }))}
                disabled={pending}
                aria-label="Vertical image position"
                className="mt-2 block w-full accent-[#da291c]"
              />
            </label>
            <label className="block text-xs font-bold sm:col-span-2">
              Zoom: {position.zoom.toFixed(2)}×
              <input
                type="range"
                min="1"
                max="2.5"
                step="0.05"
                value={position.zoom}
                onChange={event => setPosition(current => ({ ...current, zoom: Number(event.currentTarget.value) }))}
                disabled={pending}
                aria-label="Image zoom"
                className="mt-2 block w-full accent-[#da291c]"
              />
            </label>
          </div>

          <form action={formAction} className="mt-5 flex flex-wrap items-center gap-2">
            <input type="hidden" name="recordType" value={recordType} />
            <input type="hidden" name="recordId" value={recordId} />
            <input type="hidden" name="x" value={position.x} />
            <input type="hidden" name="y" value={position.y} />
            <input type="hidden" name="zoom" value={position.zoom} />
            <button type="submit" disabled={pending} className="bg-[#da291c] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#b51f17] disabled:opacity-50">
              {pending ? "Saving..." : "Save adjustment"}
            </button>
            <button
              type="button"
              onClick={() => setPosition(DEFAULT_TEAM_PHOTO_POSITION)}
              disabled={pending}
              className="border border-neutral-300 bg-white px-4 py-3 text-xs font-bold uppercase tracking-wider hover:border-[#da291c] disabled:opacity-50"
            >
              Reset preview
            </button>
            <button
              type="button"
              onClick={cancelEditor}
              disabled={pending}
              className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-neutral-600 hover:bg-neutral-100 disabled:opacity-50"
            >
              Cancel
            </button>
          </form>
          {state.status === "error" ? <p className="mt-3 text-sm text-red-700" role="alert">{state.message}</p> : null}
        </section>
      ) : null}
      {state.status === "success" && !editing ? <p className="mt-3 text-sm text-green-800" role="status">{state.message}</p> : null}
    </div>
  );
}
