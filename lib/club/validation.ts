import { isUuid, slugify } from "@/lib/news/validation";
import type { ClubLeadershipGroup, ClubSocialLink } from "@/lib/club/types";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const leadershipGroups: ClubLeadershipGroup[] = ["ownership", "board", "executive", "administration"];

export type ClubInputResult<T> =
  | { success: true; data: T }
  | { success: false; message: string };

export type ClubProfileInput = {
  clubName: string;
  introduction: string;
  historicalBackground: string;
  vision: string;
  mission: string;
  coreValues: string[];
  philosophy: string;
  intent: "save" | "draft" | "publish";
};

export type ClubOfficialInput = {
  id: string | null;
  fullName: string;
  slug: string;
  leadershipGroup: ClubLeadershipGroup;
  roleTitle: string;
  department: string | null;
  responsibilities: string | null;
  introduction: string | null;
  biography: string | null;
  appointmentDate: string | null;
  tenure: string | null;
  publicEmail: string | null;
  publicPhone: string | null;
  socialLinks: ClubSocialLink[];
  displayOrder: number;
  portraitMediaId: string | null;
  intent: "save" | "draft" | "publish";
};

export type ClubMilestoneInput = {
  id: string | null;
  title: string;
  dateLabel: string | null;
  description: string;
  displayOrder: number;
  intent: "save" | "draft" | "publish";
};

export type ClubHonourInput = {
  id: string | null;
  name: string;
  competition: string | null;
  achievementYear: number | null;
  description: string | null;
  photoMediaId: string | null;
  intent: "save" | "draft" | "publish";
};

function readText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function readOrder(formData: FormData, key: string): number | null {
  const raw = readText(formData, key);
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 && value <= 10000 ? value : null;
}

function parseSocialLinks(value: string): ClubSocialLink[] | null {
  const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length > 10) return null;
  const links: ClubSocialLink[] = [];
  for (const line of lines) {
    const separator = line.indexOf("|");
    if (separator <= 0) return null;
    const label = line.slice(0, separator).trim();
    const url = line.slice(separator + 1).trim();
    if (!label || label.length > 60 || url.length > 500) return null;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    } catch {
      return null;
    }
    links.push({ label, url });
  }
  return links;
}

export function parseClubProfileInput(formData: FormData): ClubInputResult<ClubProfileInput> {
  const clubName = readText(formData, "club_name");
  const introduction = readText(formData, "introduction");
  const historicalBackground = readText(formData, "historical_background");
  const vision = readText(formData, "vision");
  const mission = readText(formData, "mission");
  const coreValuesText = readText(formData, "core_values");
  const philosophy = readText(formData, "philosophy");
  const intent = readText(formData, "intent");
  const coreValues = coreValuesText.split(/\r?\n/).map(value => value.trim()).filter(Boolean);

  if (!clubName || clubName.length > 160) return { success: false, message: "Enter a club name of 1 to 160 characters." };
  if (introduction.length > 3000 || historicalBackground.length > 20000 || vision.length > 5000 ||
      mission.length > 5000 || philosophy.length > 10000) {
    return { success: false, message: "One or more club profile sections exceed the allowed length." };
  }
  if (coreValues.length > 30 || coreValues.some(value => value.length > 100)) {
    return { success: false, message: "Enter up to 30 core values, with no more than 100 characters each." };
  }
  if (intent !== "save" && intent !== "draft" && intent !== "publish") {
    return { success: false, message: "Choose whether to save, draft, or publish the club profile." };
  }
  return {
    success: true,
    data: { clubName, introduction, historicalBackground, vision, mission, coreValues, philosophy, intent }
  };
}

export function parseClubOfficialInput(formData: FormData): ClubInputResult<ClubOfficialInput> {
  const idValue = readText(formData, "id");
  const fullName = readText(formData, "full_name");
  const suppliedSlug = readText(formData, "slug");
  const slug = slugify(suppliedSlug || fullName);
  const leadershipGroup = readText(formData, "leadership_group");
  const roleTitle = readText(formData, "role_title");
  const department = readText(formData, "department");
  const responsibilities = readText(formData, "responsibilities");
  const introduction = readText(formData, "introduction");
  const biography = readText(formData, "biography");
  const appointmentDate = readText(formData, "appointment_date");
  const tenure = readText(formData, "tenure");
  const publicEmail = readText(formData, "public_email");
  const publicPhone = readText(formData, "public_phone");
  const socialLinks = parseSocialLinks(readText(formData, "social_links"));
  const displayOrder = readOrder(formData, "display_order");
  const portraitMediaValue = readText(formData, "portrait_media_id");
  const intent = readText(formData, "intent");

  if (idValue && !isUuid(idValue)) return { success: false, message: "The official identifier is invalid." };
  if (!fullName || fullName.length > 200) return { success: false, message: "Enter a full name of 1 to 200 characters." };
  if (!slug || slug.length > 160 || !slugPattern.test(slug)) {
    return { success: false, message: "Enter a valid profile slug using letters, numbers, and hyphens." };
  }
  if (!leadershipGroups.includes(leadershipGroup as ClubLeadershipGroup)) {
    return { success: false, message: "Choose a leadership section." };
  }
  if (!roleTitle || roleTitle.length > 120) return { success: false, message: "Enter a role title of 1 to 120 characters." };
  if (department.length > 120 || responsibilities.length > 5000 || introduction.length > 1000 ||
      biography.length > 20000 || tenure.length > 160 || publicPhone.length > 40) {
    return { success: false, message: "One or more profile fields exceed the allowed length." };
  }
  if (appointmentDate) {
    const appointmentTime = /^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)
      ? Date.parse(`${appointmentDate}T00:00:00.000Z`)
      : Number.NaN;
    if (!Number.isFinite(appointmentTime) ||
        new Date(appointmentTime).toISOString().slice(0, 10) !== appointmentDate) {
      return { success: false, message: "Enter a valid appointment date." };
    }
  }
  if (publicEmail && (publicEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(publicEmail))) {
    return { success: false, message: "Enter a valid public email address." };
  }
  if (publicPhone && !/^[+0-9().\-\s]+$/.test(publicPhone)) {
    return { success: false, message: "Enter a valid public phone number." };
  }
  if (!socialLinks) return { success: false, message: "Enter social links as one label and http(s) URL per line." };
  if (displayOrder === null) return { success: false, message: "Display order must be a whole number from 0 to 10,000." };
  if (portraitMediaValue && !isUuid(portraitMediaValue)) {
    return { success: false, message: "The portrait media identifier is invalid." };
  }
  if (intent !== "save" && intent !== "draft" && intent !== "publish") {
    return { success: false, message: "Choose whether to save, draft, or publish this profile." };
  }

  return {
    success: true,
    data: {
      id: idValue || null,
      fullName,
      slug,
      leadershipGroup: leadershipGroup as ClubLeadershipGroup,
      roleTitle,
      department: department || null,
      responsibilities: responsibilities || null,
      introduction: introduction || null,
      biography: biography || null,
      appointmentDate: appointmentDate || null,
      tenure: tenure || null,
      publicEmail: publicEmail || null,
      publicPhone: publicPhone || null,
      socialLinks,
      displayOrder,
      portraitMediaId: portraitMediaValue || null,
      intent
    }
  };
}

export function parseClubMilestoneInput(formData: FormData): ClubInputResult<ClubMilestoneInput> {
  const idValue = readText(formData, "id");
  const title = readText(formData, "title");
  const dateLabel = readText(formData, "date_label");
  const description = readText(formData, "description");
  const displayOrder = readOrder(formData, "display_order");
  const intent = readText(formData, "intent");

  if (idValue && !isUuid(idValue)) return { success: false, message: "The milestone identifier is invalid." };
  if (!title || title.length > 200) return { success: false, message: "Enter a milestone title of 1 to 200 characters." };
  if (dateLabel.length > 80 || description.length > 10000) {
    return { success: false, message: "The date or description exceeds the allowed length." };
  }
  if (displayOrder === null) return { success: false, message: "Display order must be a whole number from 0 to 10,000." };
  if (intent !== "save" && intent !== "draft" && intent !== "publish") {
    return { success: false, message: "Choose whether to save, draft, or publish this milestone." };
  }
  return {
    success: true,
    data: { id: idValue || null, title, dateLabel: dateLabel || null, description, displayOrder, intent }
  };
}

export function parseClubHonourInput(formData: FormData): ClubInputResult<ClubHonourInput> {
  const idValue = readText(formData, "id");
  const name = readText(formData, "name");
  const competition = readText(formData, "competition");
  const yearValue = readText(formData, "achievement_year");
  const description = readText(formData, "description");
  const photoMediaValue = readText(formData, "photo_media_id");
  const intent = readText(formData, "intent");
  const achievementYear = yearValue ? Number(yearValue) : null;

  if (idValue && !isUuid(idValue)) return { success: false, message: "The honour identifier is invalid." };
  if (!name || name.length > 200) return { success: false, message: "Enter an achievement name of 1 to 200 characters." };
  if (competition.length > 200 || description.length > 10000) {
    return { success: false, message: "The competition or description exceeds the allowed length." };
  }
  if (yearValue && (!/^\d{1,4}$/.test(yearValue) || !Number.isInteger(achievementYear) ||
      (achievementYear ?? 0) < 1 || (achievementYear ?? 0) > 9999)) {
    return { success: false, message: "Enter a valid achievement year." };
  }
  if (photoMediaValue && !isUuid(photoMediaValue)) return { success: false, message: "The image identifier is invalid." };
  if (intent !== "save" && intent !== "draft" && intent !== "publish") {
    return { success: false, message: "Choose whether to save, draft, or publish this achievement." };
  }
  return {
    success: true,
    data: {
      id: idValue || null,
      name,
      competition: competition || null,
      achievementYear,
      description: description || null,
      photoMediaId: photoMediaValue || null,
      intent
    }
  };
}
