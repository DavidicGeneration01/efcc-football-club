import Image from "next/image";
import Link from "next/link";
import type {
  ClubOfficial,
  ClubHonour,
  ClubLeadershipGroup,
  PublicClubHistoryMilestone,
  PublicClubOfficial
} from "@/lib/club/types";
import { ProfileBiography } from "@/components/team/profile-biography";

export const leadershipGroupLabels: Record<ClubLeadershipGroup, string> = {
  ownership: "Ownership",
  board: "Board leadership",
  executive: "Executive management",
  administration: "Club administration"
};

const groupOrder: ClubLeadershipGroup[] = ["ownership", "board", "executive", "administration"];

function safeSocialUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function officialImageUrl(official: PublicClubOfficial) {
  return official.portrait_media_id ? `/api/club-media/${official.portrait_media_id}` : null;
}

export function ClubOfficialCard({
  official,
  imageUrl
}: {
  official: PublicClubOfficial;
  imageUrl?: string | null;
}) {
  const portraitUrl = imageUrl ?? officialImageUrl(official);
  return (
    <article className="group border border-neutral-200 bg-white">
      <Link href={`/club/leadership/${official.slug}`} className="block">
        <div className="relative aspect-[4/5] overflow-hidden bg-neutral-100">
          {portraitUrl ? (
            <Image
              src={portraitUrl}
              alt={`${official.full_name}, ${official.role_title}`}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              className="object-contain transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full items-center justify-center px-6 text-center text-xs font-bold uppercase tracking-[.15em] text-neutral-500">
              Portrait not supplied
            </div>
          )}
        </div>
        <div className="border-t-2 border-[#da291c] p-5 sm:p-6">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#b51f17]">
            {leadershipGroupLabels[official.leadership_group]}
          </p>
          <h3 className="mt-2 text-xl font-bold uppercase leading-tight text-neutral-950">{official.full_name}</h3>
          <p className="mt-2 text-sm font-semibold text-neutral-600">{official.role_title}</p>
          {official.introduction ? (
            <p className="mt-4 line-clamp-3 text-sm leading-6 text-neutral-600">{official.introduction}</p>
          ) : null}
          <span className="mt-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-900 group-hover:text-[#b51f17]">
            View profile <span aria-hidden="true">→</span>
          </span>
        </div>
      </Link>
    </article>
  );
}

export function ClubLeadershipGroups({
  officials
}: {
  officials: PublicClubOfficial[];
}) {
  return (
    <div className="space-y-14">
      {groupOrder.map(group => {
        const members = officials.filter(official => official.leadership_group === group);
        if (!members.length) return null;
        return (
          <section key={group} aria-labelledby={`leadership-${group}`}>
            <div className="mb-6 flex items-end justify-between border-b border-neutral-300 pb-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#da291c]">Club leadership</p>
                <h2 id={`leadership-${group}`} className="mt-2 text-2xl font-bold uppercase text-neutral-950 sm:text-3xl">
                  {leadershipGroupLabels[group]}
                </h2>
              </div>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {members.map(official => <ClubOfficialCard key={official.id} official={official} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function ClubOfficialProfileView({
  official,
  imageUrl
}: {
  official: Pick<
    ClubOfficial,
    "full_name" | "slug" | "leadership_group" | "role_title" | "department" | "responsibilities" |
    "introduction" | "biography" | "appointment_date" | "tenure" | "public_email" | "public_phone" | "social_links" |
    "portrait_media_id"
  >;
  imageUrl?: string | null;
}) {
  const portraitUrl = imageUrl ?? (official.portrait_media_id ? `/api/club-media/${official.portrait_media_id}` : null);
  const socialLinks = (official.social_links ?? [])
    .map(link => ({ ...link, href: safeSocialUrl(link.url) }))
    .filter(link => Boolean(link.label) && Boolean(link.href));

  return (
    <div className="grid gap-9 lg:grid-cols-[minmax(280px,.8fr)_minmax(0,1.2fr)] lg:gap-14">
      <div>
        <div className="relative mx-auto aspect-[4/5] w-full max-w-[500px] overflow-hidden bg-neutral-100">
          {portraitUrl ? (
            <Image
              src={portraitUrl}
              alt={`${official.full_name}, ${official.role_title}`}
              fill
              sizes="(max-width: 1024px) 100vw, 40vw"
              className="object-contain"
            />
          ) : (
            <div className="flex h-full items-center justify-center px-6 text-center text-xs font-bold uppercase tracking-[.15em] text-neutral-500">
              Portrait not supplied
            </div>
          )}
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-[#da291c]">
          {leadershipGroupLabels[official.leadership_group]}
        </p>
        <h1 className="mt-3 text-3xl font-bold uppercase leading-tight text-neutral-950 sm:text-5xl">
          {official.full_name}
        </h1>
        <p className="mt-3 text-lg font-semibold text-neutral-600">{official.role_title}</p>
        {official.department ? <p className="mt-2 text-sm text-neutral-500">{official.department}</p> : null}

        {official.introduction ? (
          <p className="mt-7 border-l-2 border-[#da291c] pl-5 text-base leading-7 text-neutral-700">
            {official.introduction}
          </p>
        ) : null}

        {official.biography ? (
          <section className="mt-8 border-t border-neutral-200 pt-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">Biography</h2>
            <ProfileBiography biography={official.biography} />
          </section>
        ) : null}
        {official.responsibilities ? (
          <section className="mt-8 border-t border-neutral-200 pt-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">Responsibilities</h2>
            <ProfileBiography biography={official.responsibilities} />
          </section>
        ) : null}

        {(official.appointment_date || official.tenure) ? (
          <dl className="mt-8 grid gap-4 border-t border-neutral-200 pt-6 sm:grid-cols-2">
            {official.appointment_date ? (
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-[.15em] text-neutral-500">Appointed</dt>
                <dd className="mt-2 text-sm font-semibold text-neutral-900">
                  <time dateTime={official.appointment_date}>{official.appointment_date}</time>
                </dd>
              </div>
            ) : null}
            {official.tenure ? (
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-[.15em] text-neutral-500">Tenure</dt>
                <dd className="mt-2 text-sm font-semibold text-neutral-900">{official.tenure}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {(official.public_email || official.public_phone || socialLinks.length) ? (
          <section className="mt-8 border-t border-neutral-200 pt-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-950">Public contact</h2>
            <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold">
              {official.public_email ? (
                <li><a href={`mailto:${official.public_email}`} className="text-[#b51f17] hover:underline">{official.public_email}</a></li>
              ) : null}
              {official.public_phone ? (
                <li><a href={`tel:${official.public_phone}`} className="text-[#b51f17] hover:underline">{official.public_phone}</a></li>
              ) : null}
              {socialLinks.map(link => (
                <li key={`${link.label}-${link.url}`}>
                  <a href={link.href ?? "#"} target="_blank" rel="noreferrer" className="text-[#b51f17] hover:underline">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

export function ClubHistoryTimeline({
  milestones
}: {
  milestones: PublicClubHistoryMilestone[];
}) {
  if (!milestones.length) {
    return <p className="border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm leading-6 text-neutral-600">Approved club history will appear here when it is available.</p>;
  }

  return (
    <ol className="space-y-6 border-l border-neutral-300 pl-6 sm:pl-9">
      {milestones.map(milestone => (
        <li key={milestone.id} className="relative border border-neutral-200 bg-white p-5 sm:p-7">
          <span className="absolute -left-[31px] top-7 h-3 w-3 rounded-full border-2 border-white bg-[#da291c] ring-1 ring-[#da291c] sm:-left-[44px]" aria-hidden="true" />
          {milestone.date_label ? (
            <p className="text-xs font-bold uppercase tracking-[.15em] text-[#b51f17]">{milestone.date_label}</p>
          ) : null}
          <h3 className="mt-2 text-xl font-bold uppercase text-neutral-950">{milestone.title}</h3>
          {milestone.description ? <ProfileBiography biography={milestone.description} /> : null}
          {milestone.images?.length ? (
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {milestone.images.map(image => (
                <figure key={image.id} className="border border-neutral-200 bg-neutral-50">
                  <div className="relative aspect-[4/3] bg-neutral-100">
                    <Image
                      src={`/api/club-media/${image.media_id}`}
                      alt={image.alt_text}
                      fill
                      sizes="(max-width: 640px) 100vw, 50vw"
                      className="object-contain"
                    />
                  </div>
                  {image.caption ? <figcaption className="p-3 text-xs leading-5 text-neutral-600">{image.caption}</figcaption> : null}
                </figure>
              ))}
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function safeLegacyHonourImageUrl(value: string | null) {
  if (!value || value.startsWith("//")) return null;
  if (value.startsWith("/api/media/")) return value;
  return null;
}

export function ClubHonourCard({ honour }: { honour: ClubHonour }) {
  const imageUrl = honour.photo_media_id
    ? `/api/club-media/${honour.photo_media_id}`
    : safeLegacyHonourImageUrl(honour.image_url);
  return (
    <article className="border border-neutral-200 bg-white">
      <div className="relative aspect-[4/3] bg-neutral-100">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={honour.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-contain"
          />
        ) : (
          <div className="flex h-full items-center justify-center px-5 text-center text-xs font-bold uppercase tracking-[.15em] text-neutral-500">
            Achievement record
          </div>
        )}
      </div>
      <div className="border-t-2 border-[#da291c] p-5 sm:p-6">
        {honour.achievement_year ? <p className="text-xs font-bold uppercase tracking-[.15em] text-[#b51f17]">{honour.achievement_year}</p> : null}
        <h3 className="mt-2 text-lg font-bold uppercase text-neutral-950">{honour.name}</h3>
        {honour.competition ? <p className="mt-2 text-sm font-semibold text-neutral-600">{honour.competition}</p> : null}
        {honour.description ? <ProfileBiography biography={honour.description} /> : null}
      </div>
    </article>
  );
}
