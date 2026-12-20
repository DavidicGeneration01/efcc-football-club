import Image from "next/image";
import Link from "next/link";
import { ProfileBiography } from "@/components/team/profile-biography";
import type { PublicPlayerRecord, PublicTeamStaffRecord } from "@/lib/team/queries";
import { getTeamPhotoPosition, getTeamPhotoStyle, type TeamPhotoPosition } from "@/lib/team/photo-position";

function playerImageUrl(player: PublicPlayerRecord, imagePreviewUrl?: string | null) {
  return imagePreviewUrl ?? (player.photo_media_id ? `/api/team-media/${player.photo_media_id}` : player.photo_url);
}

function TeamProfilePhoto({
  src,
  alt,
  position,
  sizes,
  preload = false,
  eager = false
}: {
  src: string;
  alt: string;
  position: TeamPhotoPosition | null;
  sizes: string;
  preload?: boolean;
  eager?: boolean;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      quality={75}
      preload={preload}
      loading={preload ? undefined : eager ? "eager" : "lazy"}
      fetchPriority={preload || eager ? "high" : "auto"}
      className="object-contain"
      style={getTeamPhotoStyle(position)}
    />
  );
}

function PlayerPhoto({
  player,
  imagePreviewUrl,
  preload = false,
  eager = false
}: {
  player: PublicPlayerRecord;
  imagePreviewUrl?: string | null;
  preload?: boolean;
  eager?: boolean;
}) {
  const src = playerImageUrl(player, imagePreviewUrl);
  if (!src) {
    return (
      <div className="flex h-full items-center justify-center bg-neutral-100 px-5 text-center text-xs font-bold uppercase tracking-wider text-neutral-500">
        Photograph not provided
      </div>
    );
  }

  return (
    <TeamProfilePhoto
      src={src}
      alt={`${player.full_name} portrait`}
      position={getTeamPhotoPosition(player)}
      sizes={preload
        ? "(max-width: 1024px) 78vw, 30vw"
        : "(max-width: 640px) 90vw, (max-width: 1024px) 45vw, (max-width: 1280px) 29vw, (max-width: 1536px) 22vw, 18vw"}
      preload={preload}
      eager={eager}
    />
  );
}

export function PlayerCard({ player, priority = false }: { player: PublicPlayerRecord; priority?: boolean }) {
  const squadLabel = player.squad_group ? ({
    first_team: "First Team",
    academy: "Academy",
    u18: "U18",
    on_loan: "On Loan"
  }[player.squad_group]) : "Unassigned";

  return (
    <article className="group overflow-hidden border border-neutral-200 bg-white transition-colors duration-200 hover:border-[#da291c]">
      <Link href={`/team/${player.slug}`} className="block" aria-label={`View ${player.full_name}'s profile`}>
        <div className="relative aspect-[4/5] overflow-hidden bg-[#f5f5f3]">
          <PlayerPhoto player={player} eager={priority} />
          {player.shirt_number !== null ? (
            <span aria-hidden="true" className="absolute left-4 top-3 text-6xl font-black leading-none text-[#111]/75 drop-shadow sm:text-7xl">
              {player.shirt_number}
            </span>
          ) : null}
        </div>
        <div className="min-h-32 border-t-4 border-[#da291c] p-5 text-neutral-950 transition-colors duration-200 group-hover:bg-[#da291c] group-hover:text-white">
          <p className="text-[11px] font-bold uppercase tracking-[.16em] text-[#b51f17] group-hover:text-white/80">
            {player.roster_status === "former" ? "Former player" : squadLabel}
            {player.position ? ` · ${player.position}` : ""}
          </p>
          <h2 className="mt-2 break-words text-2xl font-black uppercase leading-tight tracking-tight sm:text-3xl">{player.full_name}</h2>
        </div>
      </Link>
    </article>
  );
}

export function PlayerProfileView({
  player,
  imagePreviewUrl
}: {
  player: PublicPlayerRecord;
  imagePreviewUrl?: string | null;
}) {
  const personalDetails = [
    ["Squad number", player.shirt_number === null ? null : `#${player.shirt_number}`],
    ["Position", player.position],
    ["Nationality", player.nationality],
    ["Squad", player.squad_group?.replace("_", " ") ?? "Unassigned"],
    ["Status", player.roster_status === "former" ? "Former player" : "First Team"]
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const photoUrl = playerImageUrl(player, imagePreviewUrl);

  return (
    <article>
      <section className="grid overflow-hidden bg-[#111] text-white lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,.8fr)]" aria-label={`${player.full_name} profile`}>
        <div className="relative flex min-h-[380px] flex-col justify-end overflow-hidden bg-[#111] p-7 text-white sm:p-10 lg:min-h-[400px]">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-white/75">
            {player.roster_status === "former" ? "Former player" : squadLabelFor(player.squad_group)}
            {player.position ? ` · ${player.position}` : ""}
          </p>
          {player.shirt_number !== null ? (
            <span aria-hidden="true" className="pointer-events-none absolute right-4 top-0 text-[12rem] font-black leading-none text-[#da291c]/20 sm:text-[17rem]">
              {player.shirt_number}
            </span>
          ) : null}
          <h1 className="relative mt-5 break-words text-5xl font-black uppercase leading-[.9] tracking-tight sm:text-7xl xl:text-8xl">
            {player.full_name}
          </h1>
          {player.shirt_number !== null ? (
            <p className="relative mt-6 text-sm font-bold uppercase tracking-[.2em]">Squad number {player.shirt_number}</p>
          ) : null}
        </div>
        <div className="relative aspect-square bg-[#da291c] lg:aspect-auto lg:min-h-[400px]">
          {photoUrl ? (
            <PlayerPhoto player={player} imagePreviewUrl={imagePreviewUrl} preload />
          ) : (
            <div className="flex h-full min-h-[420px] items-center justify-center px-8 text-center text-xs font-bold uppercase tracking-[.16em] text-white/75">
              Player portrait not provided
            </div>
          )}
        </div>
      </section>

      {personalDetails.length ? (
        <section className="mt-8 border border-neutral-200 bg-white p-6 sm:p-8" aria-labelledby="player-personal-heading">
          <h2 id="player-personal-heading" className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Player information</h2>
          <dl className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {personalDetails.map(([label, value]) => (
              <div key={label} className="border-t border-neutral-200 pt-3">
                <dt className="text-[10px] font-bold uppercase tracking-[.16em] text-neutral-500">{label}</dt>
                <dd className="mt-1 break-words text-sm font-bold text-neutral-900">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {player.biography ? (
        <section className="mt-8 border border-neutral-200 bg-white p-6 sm:p-8">
          <h2 className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Biography</h2>
          <div className="mt-4 whitespace-pre-line text-sm leading-7 text-neutral-600">{player.biography}</div>
        </section>
      ) : null}
    </article>
  );
}

function squadLabelFor(group: PublicPlayerRecord["squad_group"]) {
  if (!group) return "Unassigned";
  return {
    first_team: "EFCC First Team",
    academy: "EFCC Academy",
    u18: "EFCC U18",
    on_loan: "On loan"
  }[group];
}

export function TeamStaffCard({ staff, priority = false }: { staff: PublicTeamStaffRecord; priority?: boolean }) {
  const photoUrl = staff.photo_media_id ? `/api/team-media/${staff.photo_media_id}` : staff.photo_url;

  return (
    <article className="group overflow-hidden border border-neutral-200 bg-white transition-colors duration-200 hover:border-[#da291c]">
      <Link href={`/team/staff/${staff.slug}`} className="block" aria-label={`View ${staff.full_name}'s profile`}>
        <div className="relative aspect-[4/5] overflow-hidden bg-[#f5f5f3]">
          {photoUrl ? (
            <TeamProfilePhoto
              src={photoUrl}
              alt={`${staff.full_name} portrait`}
              position={getTeamPhotoPosition(staff)}
              sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, (max-width: 1280px) 29vw, (max-width: 1536px) 22vw, 18vw"
              eager={priority}
            />
          ) : (
            <div className="flex h-full items-center justify-center px-5 text-center text-xs font-bold uppercase tracking-wider text-neutral-500">
              Portrait not provided
            </div>
          )}
        </div>
        <div className="min-h-32 border-t-4 border-[#da291c] p-5 text-neutral-950 transition-colors duration-200 group-hover:bg-[#da291c] group-hover:text-white">
          <p className="text-[11px] font-bold uppercase tracking-[.16em] text-[#b51f17] group-hover:text-white/80">
            {staff.role_title}
          </p>
          <h2 className="mt-2 break-words text-2xl font-black uppercase leading-tight tracking-tight sm:text-3xl">{staff.full_name}</h2>
        </div>
      </Link>
    </article>
  );
}

export function TeamStaffProfileView({
  staff,
  imagePreviewUrl
}: {
  staff: PublicTeamStaffRecord;
  imagePreviewUrl?: string | null;
}) {
  const photoUrl = imagePreviewUrl ?? (staff.photo_media_id ? `/api/team-media/${staff.photo_media_id}` : staff.photo_url);

  return (
    <article aria-label={`${staff.full_name} profile`}>
      <section className="grid overflow-hidden bg-[#111] text-white lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,.8fr)]">
        <div className="relative flex min-h-[340px] flex-col justify-end overflow-hidden p-7 sm:p-10 lg:min-h-[400px]">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#ffaaa1]">EFCC Football Staff</p>
          <h1 className="relative mt-5 break-words text-5xl font-black uppercase leading-[.9] tracking-tight sm:text-7xl xl:text-8xl">
            {staff.full_name}
          </h1>
          <p className="relative mt-6 text-sm font-bold uppercase tracking-[.16em] text-white/75">{staff.role_title}</p>
          <span aria-hidden="true" className="pointer-events-none absolute -right-4 top-2 text-[10rem] font-black leading-none text-[#da291c]/15 sm:text-[14rem]">EF</span>
        </div>
        <div className="relative aspect-square bg-[#da291c] lg:aspect-auto lg:min-h-[400px]">
          {photoUrl ? (
            <TeamProfilePhoto
              src={photoUrl}
              alt={`${staff.full_name} portrait`}
              position={getTeamPhotoPosition(staff)}
              sizes="(max-width: 1024px) 78vw, 30vw"
              preload
            />
          ) : (
            <div className="flex h-full min-h-[380px] items-center justify-center px-8 text-center text-xs font-bold uppercase tracking-[.16em] text-white/75">
              Staff portrait not provided
            </div>
          )}
        </div>
      </section>
      {staff.biography ? (
        <section className="mt-8 border border-neutral-200 bg-white p-6 sm:p-8">
          <h2 className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Profile</h2>
          <ProfileBiography biography={staff.biography} />
        </section>
      ) : null}
    </article>
  );
}
