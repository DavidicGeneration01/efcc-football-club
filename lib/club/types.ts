export type ClubLeadershipGroup = "ownership" | "board" | "executive" | "administration";
export type ClubOfficialStatus = "draft" | "published" | "archived";
export type ClubPublicationStatus = "draft" | "published";

export type ClubSocialLink = {
  label: string;
  url: string;
};

export type ClubProfile = {
  id: "main";
  club_name: string;
  introduction: string;
  historical_background: string;
  vision: string;
  mission: string;
  core_values: string[];
  philosophy: string;
  publication_status: ClubPublicationStatus;
  published_at: string | null;
  updated_at: string;
};

export type ClubOfficial = {
  id: string;
  full_name: string;
  slug: string;
  leadership_group: ClubLeadershipGroup;
  role_title: string;
  department: string | null;
  responsibilities: string | null;
  introduction: string | null;
  biography: string | null;
  appointment_date: string | null;
  tenure: string | null;
  public_email: string | null;
  public_phone: string | null;
  social_links: ClubSocialLink[];
  display_order: number;
  portrait_media_id: string | null;
  publication_status: ClubOfficialStatus;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ClubHistoryMedia = {
  id: string;
  milestone_id: string;
  media_id: string;
  caption: string;
  alt_text: string;
  display_order: number;
  preview_url?: string;
};

export type ClubHistoryMilestone = {
  id: string;
  title: string;
  date_label: string | null;
  description: string;
  display_order: number;
  publication_status: ClubPublicationStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  images?: ClubHistoryMedia[];
};

export type ClubHonour = {
  id: string;
  name: string;
  competition: string | null;
  achievement_year: number | null;
  description: string | null;
  image_url: string | null;
  photo_media_id: string | null;
  published: boolean;
  created_at: string;
};

export type PublicClubProfile = Pick<
  ClubProfile,
  | "id"
  | "club_name"
  | "introduction"
  | "historical_background"
  | "vision"
  | "mission"
  | "core_values"
  | "philosophy"
  | "publication_status"
  | "published_at"
>;

export type PublicClubOfficial = Pick<
  ClubOfficial,
  | "id"
  | "full_name"
  | "slug"
  | "leadership_group"
  | "role_title"
  | "department"
  | "responsibilities"
  | "introduction"
  | "biography"
  | "appointment_date"
  | "tenure"
  | "public_email"
  | "public_phone"
  | "social_links"
  | "display_order"
  | "portrait_media_id"
  | "publication_status"
  | "published_at"
  | "archived_at"
>;

export type PublicClubHistoryMedia = Pick<
  ClubHistoryMedia,
  "id" | "milestone_id" | "media_id" | "caption" | "alt_text" | "display_order"
>;

export type PublicClubHistoryMilestone = Pick<
  ClubHistoryMilestone,
  "id" | "title" | "date_label" | "description" | "display_order" | "publication_status" | "published_at"
> & {
  images?: PublicClubHistoryMedia[];
};
