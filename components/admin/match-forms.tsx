import { randomUUID } from "node:crypto";
import Link from "next/link";
import type {
  CompetitionRecord,
  MatchRecord,
  MatchVideoRecord,
  StandingsRecord,
} from "@/lib/matches/types";
import { MatchCreateForm } from "@/components/admin/match-create-form";
import {
  addMatchEventAction,
  recordMatchSubstitutionAction,
  recordTacticalChangeAction,
  addMatchLineupPlayerAction,
  addMatchPhotoAction,
  changeMatchStatusAction,
  removeCompetitionStandingAction,
  removeMatchLineupPlayerAction,
  removeMatchPhotoAction,
  saveCompetitionAction,
  saveCompetitionStandingAction,
  saveMatchAction,
  saveMatchStatisticsAction,
  savePlayerMatchStatisticsAction,
  setMatchScoreAction,
} from "@/app/admin/(dashboard)/matches/actions";

const fieldClass = "mt-2 block w-full rounded-sm border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-neutral-900 focus:border-[#da291c] focus:outline-none focus:ring-2 focus:ring-red-100";
const labelClass = "block text-xs font-bold uppercase tracking-wider text-neutral-700";
const buttonClass = "inline-flex min-h-10 items-center justify-center rounded-sm bg-[#da291c] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#b51f17] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#da291c] disabled:opacity-50";
const neutralButtonClass = "inline-flex min-h-10 items-center justify-center rounded-sm border border-neutral-300 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-neutral-700 transition hover:border-[#da291c] hover:text-[#a71916] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#da291c]";

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

export function MatchEditorForm({
  match,
  competitions,
  videos,
  media,
}: {
  match: MatchRecord | null;
  competitions: CompetitionRecord[];
  videos: MatchVideoRecord[];
  media: Array<{ id: string; title: string; category: string | null }>;
}) {
  const fixtureFields = (
    <>
      {match ? <input type="hidden" name="id" value={match.id} /> : null}
      <input type="hidden" name="status" value={match?.status ?? "upcoming"} />
      <section className="match-admin-panel">
        <div className="match-admin-panel-heading">
          <div><p className="match-admin-kicker">Match setup</p><h2>{match ? "Fixture details" : "Create a fixture"}</h2></div>
          <span className="match-admin-tag">{match ? match.status.replace("_", " ") : "New fixture"}</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={`${labelClass} sm:col-span-2`}>Opponent
            <input name="opponent" required minLength={1} maxLength={160} defaultValue={match?.opponent ?? ""} className={fieldClass} />
          </label>
          <label className={labelClass}>Competition
            <select name="competition_id" defaultValue={match?.competition_id ?? ""} className={fieldClass}>
              <option value="">No competition selected</option>
              {competitions.map(competition => (
                <option key={competition.id} value={competition.id}>{competition.name}{competition.season ? ` · ${competition.season}` : ""}</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>Competition name (legacy display)
            <input name="competition" maxLength={160} defaultValue={match?.competition ?? ""} className={fieldClass} />
          </label>
          <label className={labelClass}>EFCC home or away
            <select name="home_away" required defaultValue={match?.home_away ?? "home"} className={fieldClass}>
              <option value="home">Home</option><option value="away">Away</option>
            </select>
          </label>
          <label className={labelClass}>Kickoff date and time (Abuja time)
            <input name="kickoff_at" type="datetime-local" defaultValue={localDateTime(match?.kickoff_at ?? null)} className={fieldClass} />
          </label>
          <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 sm:col-span-2">Venue / stadium
            <input name="venue" maxLength={180} defaultValue={match?.venue ?? ""} className={fieldClass} />
          </label>
          <div className="sm:col-span-2">
            <p className={labelClass}>API-Football fixture mapping (optional)</p>
            <p className="mt-1 text-xs leading-5 text-neutral-500">
              Enter the fixture ID and the provider&apos;s actual home and away team IDs together. These differ from EFCC&apos;s internal team IDs; the API key is configured server-side.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <label className={labelClass}>Fixture ID
                <input name="api_football_fixture_id" type="number" min={1} max={2147483647} step={1} defaultValue={match?.api_football_fixture_id ?? ""} className={fieldClass} />
              </label>
              <label className={labelClass}>Provider home team ID
                <input name="api_football_home_team_id" type="number" min={1} max={2147483647} step={1} defaultValue={match?.api_football_home_team_id ?? ""} className={fieldClass} />
              </label>
              <label className={labelClass}>Provider away team ID
                <input name="api_football_away_team_id" type="number" min={1} max={2147483647} step={1} defaultValue={match?.api_football_away_team_id ?? ""} className={fieldClass} />
              </label>
            </div>
          </div>
          <label className={labelClass}>Opponent crest from Media Library
            <select name="opponent_crest_media_id" defaultValue={match?.opponent_crest_media_id ?? ""} className={fieldClass}>
              <option value="">No crest selected</option>
              {media.map(item => <option key={item.id} value={item.id}>{item.title}{item.category ? ` · ${item.category}` : ""}</option>)}
            </select>
          </label>
          <label className={labelClass}>Match highlights video
            <select name="highlight_video_item_id" defaultValue={match?.highlight_video_item_id ?? ""} className={fieldClass}>
              <option value="">No video linked</option>
              {videos.filter(video => video.youtube_video_id).map(video => (
                <option key={video.id} value={video.id}>{video.title} · {video.category.replace("_", " ")}</option>
              ))}
            </select>
          </label>
          {!match ? (
            <label className={labelClass}>Temporary opponent logo (optional)
              <input
                name="opponent_crest_file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className={fieldClass}
              />
              <span className="mt-1 text-[10px] font-normal normal-case tracking-normal text-neutral-500">
                Use this instead of selecting a Media Library crest. JPEG, PNG or WebP up to 10 MB. It is removed after the match ends, is cancelled, or is archived.
              </span>
            </label>
          ) : null}
          <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 sm:col-span-2">Match summary
            <textarea name="match_summary" rows={3} maxLength={5000} defaultValue={match?.match_summary ?? ""} className={`${fieldClass} resize-y leading-6`} />
          </label>
          <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 sm:col-span-2">Match report
            <textarea name="match_report" rows={8} maxLength={20000} defaultValue={match?.match_report ?? ""} className={`${fieldClass} resize-y leading-6`} />
          </label>
        </div>
      </section>

      <section className="match-admin-panel">
        <div className="match-admin-panel-heading">
          <div><p className="match-admin-kicker">Visibility</p><h2>Publication workflow</h2></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>Match status
            <select name="status" defaultValue={match?.status ?? "upcoming"} className={fieldClass} disabled>
              <option value="upcoming">Upcoming</option><option value="live">Live</option><option value="half_time">Half-time</option>
              <option value="full_time">Full-time</option><option value="postponed">Postponed</option><option value="cancelled">Cancelled</option>
            </select>
            <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-neutral-500">
              {match ? "Change live state with the match controls to preserve event history." : "New matches start as upcoming. Use match controls after saving."}
            </span>
          </label>
          <label className={labelClass}>Publication status
            <select name="publication_status" defaultValue={match?.publication_status ?? "draft"} className={fieldClass}>
              <option value="draft">Draft</option><option value="scheduled">Scheduled publication</option>
              <option value="published">Published</option><option value="archived">Archived</option>
            </select>
          </label>
          <label className={labelClass}>Publish at (Abuja time, scheduled only)
            <input name="scheduled_publish_at" type="datetime-local" defaultValue={localDateTime(match?.scheduled_publish_at ?? null)} className={fieldClass} />
          </label>
          <p className="self-end text-xs leading-5 text-neutral-500">Scheduled items become public when their time arrives. Draft and archived matches remain private.</p>
        </div>
      </section>
    </>
  );

  if (!match) {
    return <MatchCreateForm initialRequestId={randomUUID()}>{fixtureFields}</MatchCreateForm>;
  }

  return (
    <form action={saveMatchAction} className="space-y-5">
      {fixtureFields}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={buttonClass}>Save match</button>
        <Link href={`/admin/matches/${match.id}/preview`} className={neutralButtonClass}>Preview</Link>
        <Link href="/admin/matches" className={neutralButtonClass}>Back to Match Centre</Link>
      </div>
    </form>
  );
}

export function CompetitionForm({ competition }: { competition?: CompetitionRecord }) {
  return (
    <form action={saveCompetitionAction} className="match-admin-subpanel">
      {competition ? <input type="hidden" name="id" value={competition.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={labelClass}>Competition name<input name="name" required maxLength={160} defaultValue={competition?.name ?? ""} className={fieldClass} /></label>
        <label className={labelClass}>URL slug<input name="slug" required maxLength={180} defaultValue={competition?.slug ?? ""} className={fieldClass} /></label>
        <label className={labelClass}>Season<input name="season" maxLength={80} placeholder="e.g. 2026/27" defaultValue={competition?.season ?? ""} className={fieldClass} /></label>
        <label className={labelClass}>Competition type
          <select name="competition_type" defaultValue={competition?.competition_type ?? "league"} className={fieldClass}>
            <option value="league">League</option><option value="cup">Cup</option><option value="friendly">Friendly</option><option value="other">Other</option>
          </select>
        </label>
        <label className={labelClass}>Standings calculation
          <select name="standings_mode" defaultValue={competition?.standings_mode ?? "manual"} className={fieldClass}>
            <option value="manual">Manual, verified by staff</option><option value="automatic">Calculate from full-time results</option>
          </select>
        </label>
        <label className={labelClass}>Publication
          <select name="publication_status" defaultValue={competition?.publication_status ?? "draft"} className={fieldClass}>
            <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
          </select>
        </label>
      </div>
      <button type="submit" className={buttonClass}>{competition ? "Update competition" : "Add competition"}</button>
    </form>
  );
}

export function CompetitionStandingForm({
  competition,
  standing,
  media,
}: {
  competition: CompetitionRecord;
  standing?: StandingsRecord;
  media: Array<{ id: string; title: string; category: string | null }>;
}) {
  return (
    <div className="match-standing-row">
      <form action={saveCompetitionStandingAction} className="match-standing-form">
        <input type="hidden" name="competition_id" value={competition.id} />
        {standing?.id ? <input type="hidden" name="standing_id" value={standing.id} /> : null}
        <label className={labelClass}>Club name<input name="team_name" required maxLength={160} defaultValue={standing?.team_name ?? ""} className={fieldClass} /></label>
        <label className={labelClass}>Crest from Media Library
          <select name="crest_media_id" defaultValue={standing?.crest_media_id ?? ""} className={fieldClass}>
            <option value="">No crest selected</option>
            {media.map(item => <option key={item.id} value={item.id}>{item.title}{item.category ? ` · ${item.category}` : ""}</option>)}
          </select>
        </label>
        {([
          ["position", "Pos"], ["played", "P"], ["won", "W"], ["drawn", "D"],
          ["lost", "L"], ["goals_for", "GF"], ["goals_against", "GA"], ["points", "Pts"],
        ] as const).map(([field, label]) => (
          <label key={field} className={labelClass}>{label}
            <input name={field} type="number" min={field === "position" ? 1 : 0} max={1000} required defaultValue={standing?.[field] ?? ""} className={fieldClass} />
          </label>
        ))}
        <button type="submit" className={neutralButtonClass}>{standing ? "Save row" : "Add row"}</button>
      </form>
      {standing?.id ? (
        <form action={removeCompetitionStandingAction}>
          <input type="hidden" name="competition_id" value={competition.id} />
          <input type="hidden" name="standing_id" value={standing.id} />
          <button type="submit" className="px-3 py-2 text-xs font-bold uppercase text-red-700 hover:bg-red-50">Remove</button>
        </form>
      ) : null}
    </div>
  );
}

export function MatchStatusControls({ match }: { match: MatchRecord }) {
  const transitions: Record<string, Array<[string, string]>> = {
    upcoming: [["live", "Start match"], ["postponed", "Postpone"], ["cancelled", "Cancel match"]],
    live: [["half_time", "Set half-time"], ["full_time", "End match"]],
    half_time: [["live", "Resume match"], ["full_time", "End match"]],
    postponed: [["upcoming", "Reschedule"], ["cancelled", "Cancel match"]],
  };
  return (
    <div className="flex flex-wrap gap-2">
      {(transitions[match.status] ?? []).map(([status, label]) => (
        <form action={changeMatchStatusAction} key={status}>
          <input type="hidden" name="match_id" value={match.id} />
          <input type="hidden" name="status" value={status} />
          <button type="submit" className={status === "full_time" || status === "cancelled" ? neutralButtonClass : buttonClass}>{label}</button>
        </form>
      ))}
    </div>
  );
}

export function MatchScoreForm({ match }: { match: MatchRecord }) {
  const editable = match.status === "live" || match.status === "half_time" || match.status === "full_time";
  if (!editable) return <p className="text-sm text-neutral-500">Start the match before correcting the score. Goals recorded as events update the score automatically.</p>;
  return (
    <form action={setMatchScoreAction} className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_2fr_auto] sm:items-end">
      <input type="hidden" name="match_id" value={match.id} />
      <input type="hidden" name="idempotency_key" value={crypto.randomUUID()} />
      <label className={labelClass}>EFCC score<input name="efcc_score" type="number" min={0} max={99} required defaultValue={match.efcc_score ?? 0} className={fieldClass} /></label>
      <span className="hidden pb-3 text-neutral-400 sm:block">–</span>
      <label className={labelClass}>Opponent score<input name="opponent_score" type="number" min={0} max={99} required defaultValue={match.opponent_score ?? 0} className={fieldClass} /></label>
      <label className={labelClass}>Correction reason<input name="note" required maxLength={500} className={fieldClass} /></label>
      <button type="submit" className={neutralButtonClass}>Correct score</button>
    </form>
  );
}

export function MatchEventForm({
  match,
  players,
}: {
  match: MatchRecord;
  players: Array<{ id: string; full_name: string; shirt_number: number | null }>;
}) {
  const live = match.status === "live" || match.status === "half_time";
  if (!live) return <p className="text-sm text-neutral-500">Live events can be recorded after the match starts and before full-time.</p>;
  return (
    <form action={addMatchEventAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="match_id" value={match.id} />
      <input type="hidden" name="idempotency_key" value={crypto.randomUUID()} />
      <label className={labelClass}>Event
        <select name="event_type" className={fieldClass}>
          <option value="goal">Goal</option><option value="yellow_card">Yellow card</option><option value="red_card">Red card</option><option value="substitution">Substitution</option>
        </select>
      </label>
      <label className={labelClass}>Team
        <select name="team_side" className={fieldClass}><option value="efcc">EFCC FC</option><option value="opponent">{match.opponent}</option></select>
      </label>
      <label className={labelClass}>Player (EFCC roster)
        <select name="player_id" defaultValue="" className={fieldClass}>
          <option value="">Use name below</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.shirt_number ? `${player.shirt_number} · ` : ""}{player.full_name}</option>)}
        </select>
      </label>
      <label className={labelClass}>Player name<input name="player_name" maxLength={160} className={fieldClass} /></label>
      <label className={labelClass}>Minute<input name="minute" type="number" min={0} max={150} className={fieldClass} /></label>
      <label className={labelClass}>Added minute<input name="added_minute" type="number" min={0} max={30} className={fieldClass} /></label>
      <label className={labelClass}>Incoming player (substitution)
        <select name="related_player_id" defaultValue="" className={fieldClass}>
          <option value="">Use name below</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.full_name}</option>)}
        </select>
      </label>
      <label className={labelClass}>Incoming player name<input name="related_player_name" maxLength={160} className={fieldClass} /></label>
      <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 sm:col-span-2 lg:col-span-3">Event note<input name="note" maxLength={1000} className={fieldClass} /></label>
      <button type="submit" className={buttonClass}>Record event</button>
    </form>
  );
}

export function MatchSubstitutionForm({
  match,
  lineups,
}: {
  match: MatchRecord;
  lineups: Array<{
    team_side: "efcc" | "opponent";
    player_id: string | null;
    player_name: string | null;
    lineup_type?: "possible" | "confirmed" | "current";
    is_on_pitch?: boolean;
    active_status?: "on_pitch" | "bench" | "subbed_off";
  }>;
}) {
  const current = lineups.filter(row => (row.lineup_type ?? "confirmed") === "current");
  return (
    <form action={recordMatchSubstitutionAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <input type="hidden" name="match_id" value={match.id} />
      <input type="hidden" name="idempotency_key" value={crypto.randomUUID()} />
      <label className={labelClass}>Team
        <select name="team_side" className={fieldClass}><option value="efcc">EFCC FC</option><option value="opponent">{match.opponent}</option></select>
      </label>
      <label className={labelClass}>Player coming off
        <select name="outgoing_player_id" className={fieldClass}>
          <option value="">Select outgoing player</option>
          {current.filter(row => row.team_side === "efcc" && (row.is_on_pitch ?? row.active_status === "on_pitch")).map(row => (
            <option key={row.player_id ?? row.player_name ?? ""} value={row.player_id ?? ""}>{row.player_name ?? "EFCC player"}</option>
          ))}
        </select>
      </label>
      <label className={labelClass}>Player coming on
        <select name="incoming_player_id" className={fieldClass}>
          <option value="">Select incoming player</option>
          {current.filter(row => row.team_side === "efcc" && !(row.is_on_pitch ?? row.active_status === "on_pitch")).map(row => (
            <option key={row.player_id ?? row.player_name ?? ""} value={row.player_id ?? ""}>{row.player_name ?? "EFCC player"}</option>
          ))}
        </select>
      </label>
      <label className={labelClass}>Minute
        <input name="minute" type="number" min={0} max={150} className={fieldClass} />
      </label>
      <label className={labelClass}>Added minute
        <input name="added_minute" type="number" min={0} max={30} className={fieldClass} />
      </label>
      <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 sm:col-span-2 lg:col-span-4">Reason
        <input name="reason" maxLength={1000} className={fieldClass} />
      </label>
      <button type="submit" className={buttonClass}>Record substitution</button>
    </form>
  );
}

export function MatchTacticalChangeForm({
  match,
}: {
  match: MatchRecord;
}) {
  return (
    <form action={recordTacticalChangeAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <input type="hidden" name="match_id" value={match.id} />
      <input type="hidden" name="idempotency_key" value={crypto.randomUUID()} />
      <label className={labelClass}>Team
        <select name="team_side" className={fieldClass}><option value="efcc">EFCC FC</option><option value="opponent">{match.opponent}</option></select>
      </label>
      <label className={labelClass}>Change type
        <select name="event_type" className={fieldClass}>
          <option value="formation_change">Formation</option>
          <option value="position_change">Player position</option>
          <option value="coach_change">Coach / manager</option>
        </select>
      </label>
      <label className={labelClass}>Minute
        <input name="minute" type="number" min={0} max={150} className={fieldClass} />
      </label>
      <label className={labelClass}>Previous state (JSON)
        <input name="previous_state" placeholder='{"formation":"4-3-3"}' className={fieldClass} />
      </label>
      <label className={labelClass}>New state (JSON)
        <input name="new_state" placeholder='{"formation":"4-4-2"}' className={fieldClass} />
      </label>
      <label className="block text-xs font-bold uppercase tracking-wider text-neutral-700 sm:col-span-2 lg:col-span-4">Note
        <input name="note" maxLength={1000} className={fieldClass} />
      </label>
      <button type="submit" className={buttonClass}>Record tactical change</button>
    </form>
  );
}

export function MatchLineupForm({
  match,
  players,
}: {
  match: MatchRecord;
  players: Array<{ id: string; full_name: string; shirt_number: number | null; position: string | null }>;
}) {
  return (
    <form action={addMatchLineupPlayerAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="match_id" value={match.id} />
      <label className={labelClass}>Team
        <select name="team_side" className={fieldClass}><option value="efcc">EFCC FC</option><option value="opponent">{match.opponent}</option></select>
      </label>
      <label className={labelClass}>Player from First Team
        <select name="player_id" defaultValue="" className={fieldClass}>
          <option value="">Use name below</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.full_name}</option>)}
        </select>
      </label>
      <label className={labelClass}>Player name<input name="player_name" maxLength={160} className={fieldClass} /></label>
      <label className={labelClass}>Shirt number<input name="shirt_number" type="number" min={1} max={999} className={fieldClass} /></label>
      <label className={labelClass}>Position<input name="position" maxLength={40} placeholder="e.g. Goalkeeper" className={fieldClass} /></label>
      <label className={labelClass}>Display order<input name="display_order" type="number" min={0} max={100} defaultValue={0} className={fieldClass} /></label>
      <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider"><input name="is_starter" type="checkbox" className="accent-[#da291c]" /> Starting XI</label>
      <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider"><input name="is_captain" type="checkbox" className="accent-[#da291c]" /> Captain</label>
      <button type="submit" className={buttonClass}>Add lineup player</button>
    </form>
  );
}

export function MatchLineupList({
  matchId,
  lineups,
  players,
}: {
  matchId: string;
  lineups: Array<{ id: string; team_side: string; player_id: string | null; player_name: string | null; shirt_number: number | null; position: string | null; is_starter: boolean; is_captain: boolean }>;
  players: Array<{ id: string; full_name: string }>;
}) {
  const playerNames = new Map(players.map(player => [player.id, player.full_name]));
  return (
    <ul className="divide-y divide-neutral-200">
      {lineups.map(player => (
        <li key={player.id} className="flex flex-wrap items-center gap-3 py-3">
          <span className="grid size-8 place-items-center rounded-full bg-neutral-100 text-xs font-bold">{player.shirt_number ?? "—"}</span>
          <span className="min-w-0 flex-1">
            <strong className="block text-sm">{player.player_id ? playerNames.get(player.player_id) ?? "Player" : player.player_name}{player.is_captain ? " (C)" : ""}</strong>
            <small className="text-xs text-neutral-500">{player.team_side === "efcc" ? "EFCC FC" : "Opponent"} · {player.position ?? "Position TBC"} · {player.is_starter ? "Starter" : "Substitute"}</small>
          </span>
          <form action={removeMatchLineupPlayerAction}>
            <input type="hidden" name="match_id" value={matchId} /><input type="hidden" name="lineup_id" value={player.id} />
            <button type="submit" className="text-xs font-bold uppercase text-red-700 hover:underline">Remove</button>
          </form>
        </li>
      ))}
      {!lineups.length ? <li className="py-3 text-sm text-neutral-500">No lineup has been recorded.</li> : null}
    </ul>
  );
}

export function MatchStatisticsForms({
  matchId,
  statistics,
}: {
  matchId: string;
  statistics: Array<{ team_side: string; shots: number | null; shots_on_target: number | null; possession_percent: number | null; corners: number | null; fouls: number | null; offsides: number | null; yellow_cards: number | null; red_cards: number | null }>;
}) {
  const fields = [
    ["shots", "Shots"], ["shots_on_target", "On target"], ["possession_percent", "Possession %"],
    ["corners", "Corners"], ["fouls", "Fouls"], ["offsides", "Offsides"], ["yellow_cards", "Yellow cards"], ["red_cards", "Red cards"],
  ] as const;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(["efcc", "opponent"] as const).map(side => {
        const row = statistics.find(item => item.team_side === side);
        return (
          <form key={side} action={saveMatchStatisticsAction} className="match-admin-subpanel">
            <input type="hidden" name="match_id" value={matchId} /><input type="hidden" name="team_side" value={side} />
            <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider">{side === "efcc" ? "EFCC FC" : "Opponent"}</h3>
            <div className="grid grid-cols-2 gap-3">
              {fields.map(([name, label]) => (
                <label key={name} className={labelClass}>{label}
                  <input name={name} type="number" min={0} max={name === "possession_percent" ? 100 : 1000} step={name === "possession_percent" ? "0.01" : "1"} defaultValue={row?.[name] ?? ""} className={fieldClass} />
                </label>
              ))}
            </div>
            <button type="submit" className={`${neutralButtonClass} mt-4`}>Save {side === "efcc" ? "EFCC" : "opponent"} statistics</button>
          </form>
        );
      })}
    </div>
  );
}

export function PlayerStatisticsForm({
  matchId,
  players,
  initial,
}: {
  matchId: string;
  players: Array<{ id: string; full_name: string }>;
  initial?: {
    player_id: string;
    minutes_played: number | null;
    goals: number;
    assists: number;
    shots: number | null;
    passes: number | null;
    tackles: number | null;
    rating: number | null;
  };
}) {
  return (
    <form action={savePlayerMatchStatisticsAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="match_id" value={matchId} />
      <label className={labelClass}>EFCC player
        <select name="player_id" required defaultValue={initial?.player_id ?? ""} className={fieldClass}>
          <option value="">Select player</option>{players.map(player => <option key={player.id} value={player.id}>{player.full_name}</option>)}
        </select>
      </label>
      {([
        ["minutes_played", "Minutes"], ["goals", "Goals"], ["assists", "Assists"],
        ["shots", "Shots"], ["passes", "Passes"], ["tackles", "Tackles"], ["rating", "Rating / 10"],
      ] as const).map(([name, label]) => (
        <label key={name} className={labelClass}>{label}
          <input name={name} type="number" min={0} max={name === "minutes_played" ? 150 : name === "rating" ? 10 : 10000} step={name === "rating" ? "0.1" : "1"} defaultValue={initial?.[name] ?? ""} className={fieldClass} />
        </label>
      ))}
      <button type="submit" className={initial ? neutralButtonClass : buttonClass}>{initial ? "Update player stats" : "Add player stats"}</button>
    </form>
  );
}

export function MatchPhotoForm({
  matchId,
  media,
}: {
  matchId: string;
  media: Array<{ id: string; title: string; category: string | null }>;
}) {
  return (
    <form action={addMatchPhotoAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="match_id" value={matchId} />
      <label className={labelClass}>Published Media Library image
        <select name="media_id" required className={fieldClass}>
          <option value="">Choose photo</option>{media.map(item => <option key={item.id} value={item.id}>{item.title}{item.category ? ` · ${item.category}` : ""}</option>)}
        </select>
      </label>
      <label className={labelClass}>Alternative text<input name="alt_text" required maxLength={300} className={fieldClass} /></label>
      <label className={labelClass}>Caption<input name="caption" maxLength={500} className={fieldClass} /></label>
      <button type="submit" className={buttonClass}>Add photo</button>
    </form>
  );
}

export function MatchPhotoList({
  matchId,
  photos,
  media,
}: {
  matchId: string;
  photos: Array<{ id: string; media_id: string; caption: string; alt_text: string }>;
  media: Array<{ id: string; title: string }>;
}) {
  const titleById = new Map(media.map(item => [item.id, item.title]));
  return (
    <ul className="divide-y divide-neutral-200">
      {photos.map(photo => (
        <li key={photo.id} className="flex items-center gap-3 py-3">
          <span className="min-w-0 flex-1">
            <strong className="block truncate text-sm">{titleById.get(photo.media_id) ?? "Media Library photograph"}</strong>
            <small className="text-xs text-neutral-500">{photo.alt_text}{photo.caption ? ` · ${photo.caption}` : ""}</small>
          </span>
          <form action={removeMatchPhotoAction}>
            <input type="hidden" name="match_id" value={matchId} /><input type="hidden" name="photo_id" value={photo.id} />
            <button type="submit" className="text-xs font-bold uppercase text-red-700 hover:underline">Unlink</button>
          </form>
        </li>
      ))}
      {!photos.length ? <li className="py-3 text-sm text-neutral-500">No Media Library images are linked.</li> : null}
    </ul>
  );
}
