"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  confirmPossibleLineupAction,
  saveMatchLineupsAction,
} from "@/app/admin/(dashboard)/matches/actions";
import { initialLineupSaveActionState } from "@/lib/matches/lineup-action-state";
import {
  formationSlots,
  gridPositionToPercent,
  parseFormation,
} from "@/lib/matches/formations";
import type { MatchLineupRecord, MatchRecord } from "@/lib/matches/types";
import {
  SharedFormationPitch,
  type SharedPitchPlayer,
  type SharedPitchTeam,
} from "@/components/matches/shared-formation-pitch";

type PlayerChoice = {
  id: string;
  full_name: string;
  shirt_number: number | null;
  position: string | null;
};

type EditorRow = {
  localId: string;
  player_id: string;
  player_name: string;
  shirt_number: string;
  position: string;
  grid_position: string;
  pitch_x: number | null;
  pitch_y: number | null;
  is_captain: boolean;
};

type TeamEditorState = {
  formation: string;
  coach: string;
  starters: EditorRow[];
  substitutes: EditorRow[];
};

function emptyRow(localId: string): EditorRow {
  return {
    localId,
    player_id: "",
    player_name: "",
    shirt_number: "",
    position: "",
    grid_position: "",
    pitch_x: null,
    pitch_y: null,
    is_captain: false,
  };
}

function createTeamState(
  side: "efcc" | "opponent",
  formation: string,
  coach: string,
  lineups: MatchLineupRecord[],
  lineupType: "possible" | "confirmed" | "current" = "confirmed",
): TeamEditorState {
  const rows = lineups.filter(row => row.team_side === side
    && (row.lineup_type ?? "confirmed") === lineupType);
  const starterRows = rows.filter(row => row.is_starter);
  const substituteRows = rows.filter(row => !row.is_starter);
  const slots = formationSlots(formation) ?? [];
  const starters = Array.from({ length: 11 }, (_, index) => {
    const row = starterRows[index];
    return row
      ? {
          localId: `starter-${row.id}`,
          player_id: row.player_id ?? "",
          player_name: row.player_name ?? "",
          shirt_number: row.shirt_number === null ? "" : String(row.shirt_number),
          position: row.position ?? "",
          grid_position: row.grid_position ?? slots[index]?.grid ?? "",
          pitch_x: row.pitch_x ?? null,
          pitch_y: row.pitch_y ?? null,
          is_captain: row.is_captain,
        }
      : emptyRow(`starter-empty-${index}`);
  });
  return {
    formation,
    coach,
    starters,
    substitutes: substituteRows.map(row => ({
      localId: `substitute-${row.id}`,
      player_id: row.player_id ?? "",
      player_name: row.player_name ?? "",
      shirt_number: row.shirt_number === null ? "" : String(row.shirt_number),
      position: row.position ?? "",
      grid_position: "",
      pitch_x: null,
      pitch_y: null,
      is_captain: false,
    })),
  };
}

function payloadRows(
  teamSide: "efcc" | "opponent",
  team: TeamEditorState,
  isHome: boolean,
): Array<Record<string, unknown>> {
  const rows = [
    ...team.starters.map((row, index) => ({ row, isStarter: true, displayOrder: index })),
    ...team.substitutes.map((row, index) => ({ row, isStarter: false, displayOrder: index })),
  ];
  return rows
    .filter(({ row }) => row.player_id || row.player_name || row.shirt_number)
    .map(({ row, isStarter, displayOrder }) => {
      const normalized = gridPositionToPercent(row.grid_position, team.formation, isHome);
      return {
      team_side: teamSide,
      player_id: teamSide === "efcc" && row.player_id ? row.player_id : null,
      player_name: teamSide === "opponent" && row.player_name.trim() ? row.player_name.trim() : null,
      shirt_number: row.shirt_number ? Number(row.shirt_number) : null,
      position: row.position.trim() || null,
      grid_position: isStarter && row.grid_position ? row.grid_position : null,
      pitch_x: normalized?.leftPercent ?? row.pitch_x,
      pitch_y: normalized?.topPercent ?? row.pitch_y,
      is_starter: isStarter,
      is_captain: isStarter && row.is_captain,
      display_order: displayOrder,
      };
    });
}

function previewPlayers(
  team: TeamEditorState,
  playerNames: Map<string, string>,
  isHome: boolean,
): SharedPitchPlayer[] {
  const players: SharedPitchPlayer[] = [];
  for (const [index, row] of team.starters.entries()) {
    const name = row.player_id ? playerNames.get(row.player_id) ?? "" : row.player_name.trim();
    const number = Number(row.shirt_number);
    const position = typeof row.pitch_x === "number" && typeof row.pitch_y === "number"
      ? { leftPercent: row.pitch_x, topPercent: row.pitch_y }
      : gridPositionToPercent(row.grid_position, team.formation, isHome);
    if (!name || !Number.isSafeInteger(number) || number < 1 || !position) continue;
    players.push({
      key: `preview-${index}-${row.localId}`,
      name,
      number,
      position: row.position.trim() || null,
      leftPercent: position.leftPercent,
      topPercent: position.topPercent,
    });
  }
  return players;
}

function TeamEditor({
  title,
  team,
  setTeam,
  players,
  opponent,
  crestUrl,
  crestPreview,
  removeCrest,
  setCrestPreview,
  setRemoveCrest,
}: {
  title: string;
  team: TeamEditorState;
  setTeam: (updater: (current: TeamEditorState) => TeamEditorState) => void;
  players: PlayerChoice[];
  opponent: boolean;
  crestUrl: string | null;
  crestPreview: string | null;
  removeCrest: boolean;
  setCrestPreview: (url: string | null) => void;
  setRemoveCrest: (remove: boolean) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const playerById = useMemo(() => new Map(players.map(player => [player.id, player])), [players]);
  const selectedPlayerIds = useMemo(
    () => new Set([
      ...team.starters.map(row => row.player_id),
      ...team.substitutes.map(row => row.player_id),
    ].filter(Boolean)),
    [team.starters, team.substitutes],
  );
  const slots = formationSlots(team.formation) ?? [];
  const slotOptions = slots.map(slot => (
    <option key={slot.grid} value={slot.grid}>{slot.label} · {slot.grid}</option>
  ));

  function updateStarter(localId: string, patch: Partial<EditorRow>) {
    setTeam(current => ({
      ...current,
      starters: current.starters.map(row => row.localId === localId ? { ...row, ...patch } : row),
    }));
  }

  function selectPlayer(localId: string, playerId: string) {
    const player = playerById.get(playerId);
    updateStarter(localId, {
      player_id: playerId,
      player_name: "",
      shirt_number: player?.shirt_number ? String(player.shirt_number) : "",
      position: player?.position ?? "",
    });
  }

  function changeFormation(value: string) {
    const nextSlots = formationSlots(value) ?? [];
    setTeam(current => ({
      ...current,
      formation: value,
      starters: current.starters.map((row, index) => ({
        ...row,
        grid_position: nextSlots[index]?.grid ?? "",
      })),
    }));
  }

  function updateSubstitute(localId: string, patch: Partial<EditorRow>) {
    setTeam(current => ({
      ...current,
      substitutes: current.substitutes.map(row => row.localId === localId ? { ...row, ...patch } : row),
    }));
  }

  function selectSubstitutePlayer(localId: string, playerId: string) {
    const player = playerById.get(playerId);
    updateSubstitute(localId, {
      player_id: playerId,
      player_name: "",
      shirt_number: player?.shirt_number ? String(player.shirt_number) : "",
      position: player?.position ?? "",
    });
  }

  return (
    <section className="match-admin-subpanel">
      <header className="match-admin-panel-heading">
        <div><p className="match-admin-kicker">{opponent ? "Away/home opponent" : "Official club team"}</p><h3>{title}</h3></div>
        {opponent ? (
          <span className="match-admin-tag">Opponent crest</span>
        ) : (
          <span className="match-admin-tag">Official EFCC crest</span>
        )}
      </header>
      <div className="grid gap-4 sm:grid-cols-[120px_minmax(0,1fr)]">
        <div className="grid place-items-center rounded border border-neutral-200 bg-neutral-50 p-3">
          {crestPreview && !removeCrest
            ? <Image src={crestPreview} alt={`${title} crest preview`} width={80} height={80} unoptimized className="size-20 object-contain" />
            : crestUrl && !removeCrest
              ? <Image src={crestUrl} alt={`${title} crest`} width={80} height={80} unoptimized className="size-20 object-contain" />
              : <span className="grid size-20 place-items-center rounded-full bg-neutral-200 text-xl font-black">{title.slice(0, 1)}</span>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700">Formation
            <input
              value={team.formation}
              list={`formation-options-${opponent ? "opponent" : "efcc"}`}
              onChange={event => changeFormation(event.target.value)}
              placeholder="e.g. 4-3-3"
              className="mt-2 block w-full rounded-sm border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-neutral-900"
            />
            <datalist id={`formation-options-${opponent ? "opponent" : "efcc"}`}>
              {["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "3-4-3", "4-1-4-1", "5-3-2"].map(value => <option key={value} value={value} />)}
            </datalist>
          </label>
          <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700">Head coach
            <input value={team.coach} onChange={event => setTeam(current => ({ ...current, coach: event.target.value }))} maxLength={160} className="mt-2 block w-full rounded-sm border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-neutral-900" />
          </label>
          {opponent ? (
            <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 sm:col-span-2">Opponent crest (JPEG, PNG or WebP; up to 10 MB)
              <input
                ref={fileInputRef}
                name="opponent_crest_file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={event => {
                  const file = event.target.files?.[0] ?? null;
                  setRemoveCrest(false);
                  setCrestPreview(file ? URL.createObjectURL(file) : null);
                }}
                className="mt-2 block w-full text-sm"
              />
              {(crestUrl || crestPreview) ? (
                <button type="button" onClick={() => {
                  setRemoveCrest(true);
                  setCrestPreview(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }} className="mt-2 text-xs font-bold uppercase text-red-700 hover:underline">
                  Remove opponent crest
                </button>
              ) : null}
            </label>
          ) : null}
        </div>
      </div>

      <div className="mt-5">
        <h4 className="text-xs font-black uppercase tracking-wider">Starting XI</h4>
        {!parseFormation(team.formation) ? <p className="mt-2 text-xs text-red-700">Enter a valid formation that totals ten outfield positions.</p> : null}
        <div className="mt-3 grid gap-2">
          {team.starters.map((row, index) => (
            <div key={row.localId} className="grid gap-2 rounded border border-neutral-200 p-3 sm:grid-cols-[32px_minmax(0,1.4fr)_80px_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <span className="grid size-8 place-items-center rounded-full bg-neutral-100 text-xs font-black">{index + 1}</span>
              {opponent ? (
                <label className="text-[10px] font-bold uppercase text-neutral-600">Player name
                  <input value={row.player_name} onChange={event => updateStarter(row.localId, { player_name: event.target.value, player_id: "" })} maxLength={160} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm" />
                </label>
              ) : (
                <label className="text-[10px] font-bold uppercase text-neutral-600">EFCC player
                  <select value={row.player_id} onChange={event => selectPlayer(row.localId, event.target.value)} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm">
                    <option value="">Select player</option>
                    {players.map(player => (
                      <option key={player.id} value={player.id} disabled={player.id !== row.player_id && selectedPlayerIds.has(player.id)}>
                        {player.full_name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="text-[10px] font-bold uppercase text-neutral-600">Shirt
                <input value={row.shirt_number} onChange={event => updateStarter(row.localId, { shirt_number: event.target.value })} type="number" min={1} max={999} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm" />
              </label>
              <label className="text-[10px] font-bold uppercase text-neutral-600">Position
                <input value={row.position} onChange={event => updateStarter(row.localId, { position: event.target.value })} maxLength={40} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm" />
              </label>
              <label className="text-[10px] font-bold uppercase text-neutral-600">Pitch slot
                <select value={row.grid_position} onChange={event => updateStarter(row.localId, { grid_position: event.target.value })} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm">
                  <option value="">Select slot</option>
                  {slotOptions}
                </select>
              </label>
              <div className="flex items-center gap-2 pb-2">
                <label className="text-[10px] font-bold uppercase text-neutral-600">
                  <input type="checkbox" checked={row.is_captain} onChange={event => updateStarter(row.localId, { is_captain: event.target.checked })} className="mr-1 accent-[#da291c]" /> Captain
                </label>
                <button type="button" onClick={() => updateStarter(row.localId, emptyRow(row.localId))} className="text-[10px] font-bold uppercase text-red-700">Clear</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5 border-t border-neutral-200 pt-4">
        <div className="flex items-center justify-between gap-3">
          <h4 className="text-xs font-black uppercase tracking-wider">Substitutes</h4>
          <button type="button" onClick={() => setTeam(current => ({ ...current, substitutes: [...current.substitutes, emptyRow(`substitute-${crypto.randomUUID()}`)] }))} className="text-xs font-bold uppercase text-[#a71916]">Add substitute</button>
        </div>
        <div className="mt-3 grid gap-2">
          {team.substitutes.map(row => (
            <div key={row.localId} className="grid gap-2 rounded border border-neutral-200 p-3 sm:grid-cols-[minmax(0,1.4fr)_80px_minmax(0,1fr)_auto] sm:items-end">
              {opponent ? (
                <label className="text-[10px] font-bold uppercase text-neutral-600">Player name
                  <input value={row.player_name} onChange={event => updateSubstitute(row.localId, { player_name: event.target.value, player_id: "" })} maxLength={160} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm" />
                </label>
              ) : (
                <label className="text-[10px] font-bold uppercase text-neutral-600">EFCC player
                  <select value={row.player_id} onChange={event => selectSubstitutePlayer(row.localId, event.target.value)} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm">
                    <option value="">Select player</option>
                    {players.map(player => (
                      <option key={player.id} value={player.id} disabled={player.id !== row.player_id && selectedPlayerIds.has(player.id)}>
                        {player.full_name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="text-[10px] font-bold uppercase text-neutral-600">Shirt
                <input value={row.shirt_number} onChange={event => updateSubstitute(row.localId, { shirt_number: event.target.value })} type="number" min={1} max={999} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm" />
              </label>
              <label className="text-[10px] font-bold uppercase text-neutral-600">Position
                <input value={row.position} onChange={event => updateSubstitute(row.localId, { position: event.target.value })} maxLength={40} className="mt-1 block w-full border border-neutral-300 px-2 py-2 text-sm" />
              </label>
              <button type="button" onClick={() => setTeam(current => ({ ...current, substitutes: current.substitutes.filter(item => item.localId !== row.localId) }))} className="pb-2 text-[10px] font-bold uppercase text-red-700">Remove</button>
            </div>
          ))}
          {!team.substitutes.length ? <p className="text-xs text-neutral-500">No substitutes entered.</p> : null}
        </div>
      </div>
    </section>
  );
}

export function MatchLineupManager({
  match,
  lineups,
  players,
}: {
  match: MatchRecord;
  lineups: MatchLineupRecord[];
  players: PlayerChoice[];
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(saveMatchLineupsAction, initialLineupSaveActionState);
  const [confirmState, confirmAction, confirming] = useActionState(confirmPossibleLineupAction, initialLineupSaveActionState);
  const [opponentName, setOpponentName] = useState(match.opponent);
  const [lineupType, setLineupType] = useState<"possible" | "confirmed" | "current">("confirmed");
  const [efccTeam, setEfccTeam] = useState(() => createTeamState(
    "efcc",
    match.efcc_formation ?? "4-3-3",
    match.efcc_coach_name ?? "",
    lineups,
  ));
  const [opponentTeam, setOpponentTeam] = useState(() => createTeamState(
    "opponent",
    match.opponent_formation ?? "4-3-3",
    match.opponent_coach_name ?? "",
    lineups,
  ));
  const [crestPreview, setCrestPreview] = useState<string | null>(null);
  const [removeCrest, setRemoveCrest] = useState(false);
  const playerNames = useMemo(() => new Map(players.map(player => [player.id, player.full_name])), [players]);
  const opponentCrestUrl = match.opponent_crest_media_id
    ? `/api/media/${match.opponent_crest_media_id}`
    : null;

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state.status, router]);

  useEffect(() => {
    if (!crestPreview?.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(crestPreview);
  }, [crestPreview]);

  const efccAtHome = match.home_away !== "away";
  const homeTeamState = efccAtHome ? efccTeam : opponentTeam;
  const awayTeamState = efccAtHome ? opponentTeam : efccTeam;
  const homeName = efccAtHome ? "EFCC FC" : opponentName;
  const awayName = efccAtHome ? opponentName : "EFCC FC";
  const homeCrest = efccAtHome ? "/image/club/efcc-logo.webp.webp" : crestPreview && !removeCrest ? crestPreview : opponentCrestUrl;
  const awayCrest = efccAtHome ? crestPreview && !removeCrest ? crestPreview : opponentCrestUrl : "/image/club/efcc-logo.webp.webp";
  const homePlayers = previewPlayers(homeTeamState, playerNames, true);
  const awayPlayers = previewPlayers(awayTeamState, playerNames, false);
  const sharedHome: SharedPitchTeam = {
    name: homeName,
    crestUrl: homeCrest,
    formation: homeTeamState.formation,
    players: homePlayers,
    unavailableMessage: homePlayers.length === 11 ? null : "Complete the starting XI to preview this formation",
    isHome: true,
  };
  const sharedAway: SharedPitchTeam = {
    name: awayName,
    crestUrl: awayCrest,
    formation: awayTeamState.formation,
    players: awayPlayers,
    unavailableMessage: awayPlayers.length === 11 ? null : "Complete the starting XI to preview this formation",
    isHome: false,
  };
  const lineupPayload = [
    ...payloadRows("efcc", efccTeam, efccAtHome),
    ...payloadRows("opponent", opponentTeam, !efccAtHome),
  ];

  function movePreviewPlayer(team: "home" | "away", key: string, leftPercent: number, topPercent: number) {
    const targetTeam = team === "home" ? homeTeamState : awayTeamState;
    const updateTeam = team === "home"
      ? (efccAtHome ? setEfccTeam : setOpponentTeam)
      : (efccAtHome ? setOpponentTeam : setEfccTeam);
    const localId = targetTeam.starters.find(row => key.endsWith(row.localId))?.localId;
    if (!localId) return;
    updateTeam(current => ({
      ...current,
      starters: current.starters.map(row => row.localId === localId
        ? { ...row, pitch_x: Math.round(leftPercent * 100) / 100, pitch_y: Math.round(topPercent * 100) / 100 }
        : row),
    }));
  }

  function switchLineupType(nextType: "possible" | "confirmed" | "current") {
    setLineupType(nextType);
    const efccRowsExist = lineups.some(row => row.team_side === "efcc"
      && (row.lineup_type ?? "confirmed") === nextType);
    const opponentRowsExist = lineups.some(row => row.team_side === "opponent"
      && (row.lineup_type ?? "confirmed") === nextType);
    if (efccRowsExist) {
      setEfccTeam(createTeamState(
        "efcc",
        nextType === "possible" ? efccTeam.formation : match.efcc_formation ?? efccTeam.formation,
        nextType === "possible" ? efccTeam.coach : match.efcc_coach_name ?? efccTeam.coach,
        lineups,
        nextType,
      ));
    }
    if (opponentRowsExist) {
      setOpponentTeam(createTeamState(
        "opponent",
        nextType === "possible" ? opponentTeam.formation : match.opponent_formation ?? opponentTeam.formation,
        nextType === "possible" ? opponentTeam.coach : match.opponent_coach_name ?? opponentTeam.coach,
        lineups,
        nextType,
      ));
    }
  }

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="match_id" value={match.id} />
      <input type="hidden" name="lineups" value={JSON.stringify(lineupPayload)} />
      <input type="hidden" name="remove_opponent_crest" value={removeCrest ? "true" : "false"} />
      <input type="hidden" name="efcc_formation" value={efccTeam.formation} />
      <input type="hidden" name="opponent_formation" value={opponentTeam.formation} />
      <input type="hidden" name="efcc_coach" value={efccTeam.coach} />
      <input type="hidden" name="opponent_coach" value={opponentTeam.coach} />
      <input type="hidden" name="opponent_name" value={opponentName} />
      <input type="hidden" name="lineup_type" value={lineupType} />

      {state.status === "success" ? <p className="border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">{state.message}</p> : null}
      {state.status === "error" ? <p className="border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{state.message}</p> : null}
      {confirmState.status === "success" ? <p className="border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">{confirmState.message}</p> : null}
      {confirmState.status === "error" ? <p className="border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{confirmState.message}</p> : null}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => switchLineupType("possible")} aria-pressed={lineupType === "possible"} className={`border px-4 py-2 text-xs font-bold uppercase ${lineupType === "possible" ? "border-[#da291c] bg-[#da291c] text-white" : "border-neutral-300 bg-white text-neutral-700"}`}>
          Possible XI
        </button>
        <button type="button" onClick={() => switchLineupType("confirmed")} aria-pressed={lineupType === "confirmed"} className={`border px-4 py-2 text-xs font-bold uppercase ${lineupType === "confirmed" ? "border-[#da291c] bg-[#da291c] text-white" : "border-neutral-300 bg-white text-neutral-700"}`}>
          Confirmed XI
        </button>
        <button type="button" onClick={() => switchLineupType("current")} aria-pressed={lineupType === "current"} className={`border px-4 py-2 text-xs font-bold uppercase ${lineupType === "current" ? "border-[#da291c] bg-[#da291c] text-white" : "border-neutral-300 bg-white text-neutral-700"}`}>
          Live / Current XI
        </button>
      </div>

      <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700">Opponent team name
        <input value={opponentName} onChange={event => setOpponentName(event.target.value)} required maxLength={160} className="mt-2 block w-full rounded-sm border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-neutral-900" />
      </label>

      <div className="grid gap-5 xl:grid-cols-2">
        <TeamEditor
          title="EFCC FC"
          team={efccTeam}
          setTeam={setEfccTeam}
          players={players}
          opponent={false}
          crestUrl="/image/club/efcc-logo.webp.webp"
          crestPreview={null}
          removeCrest={false}
          setCrestPreview={() => undefined}
          setRemoveCrest={() => undefined}
        />
        <TeamEditor
          title={opponentName || "Opponent"}
          team={opponentTeam}
          setTeam={setOpponentTeam}
          players={players}
          opponent
          crestUrl={opponentCrestUrl}
          crestPreview={crestPreview}
          removeCrest={removeCrest}
          setCrestPreview={setCrestPreview}
          setRemoveCrest={setRemoveCrest}
        />
      </div>

      <section className="match-admin-subpanel">
        <div className="match-admin-panel-heading"><div><p className="match-admin-kicker">Live preview</p><h3>Both teams on one pitch</h3></div></div>
        <SharedFormationPitch
          home={sharedHome}
          away={sharedAway}
          onPlayerMove={movePreviewPlayer}
        />
      </section>

      <button type="submit" disabled={pending} className="inline-flex min-h-10 items-center justify-center rounded-sm bg-[#da291c] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white disabled:cursor-wait disabled:opacity-60">
        {pending ? "Saving lineup…" : "Save lineup"}
      </button>
      {lineupType === "possible" ? (
        <button
          type="button"
          disabled={confirming}
          onClick={() => {
            const data = new FormData();
            data.set("match_id", match.id);
            confirmAction(data);
          }}
          className="ml-3 inline-flex min-h-10 items-center justify-center rounded-sm border border-[#da291c] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#a71916] disabled:cursor-wait disabled:opacity-60"
        >
          {confirming ? "Confirming…" : "Copy Possible XI to Confirmed XI"}
        </button>
      ) : null}
    </form>
  );
}
