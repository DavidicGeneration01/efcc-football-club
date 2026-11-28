import { isUuid, slugify } from "@/lib/news/validation";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const saveIntents = ["save", "draft", "publish"] as const;

export type TeamStaffSaveIntent = (typeof saveIntents)[number];

function isTeamStaffSaveIntent(value: string): value is TeamStaffSaveIntent {
  return (saveIntents as readonly string[]).includes(value);
}

export type TeamStaffInput = {
  id: string | null;
  fullName: string;
  slug: string;
  roleTitle: string;
  biography: string | null;
  displayOrder: number;
  intent: TeamStaffSaveIntent;
};

export type TeamStaffValidationResult =
  | { success: true; data: TeamStaffInput }
  | { success: false; message: string };

function readText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export function parseTeamStaffInput(formData: FormData): TeamStaffValidationResult {
  const idValue = readText(formData, "id");
  const fullName = readText(formData, "full_name");
  const slug = slugify(readText(formData, "slug") || fullName);
  const roleTitle = readText(formData, "role_title");
  const biography = readText(formData, "biography");
  const displayOrderValue = readText(formData, "display_order");
  const displayOrder = displayOrderValue ? Number(displayOrderValue) : 0;
  const intentValue = readText(formData, "intent");

  if (idValue && !isUuid(idValue)) return { success: false, message: "The staff profile identifier is invalid." };
  if (!fullName || fullName.length > 200) {
    return { success: false, message: "Enter a staff name of 1 to 200 characters." };
  }
  if (!slug || slug.length > 160 || !slugPattern.test(slug)) {
    return { success: false, message: "Enter a valid profile slug using letters, numbers, and hyphens." };
  }
  if (!roleTitle || roleTitle.length > 120) {
    return { success: false, message: "Enter a role or title of 1 to 120 characters." };
  }
  if (biography.length > 10000) {
    return { success: false, message: "Biography must be 10,000 characters or fewer." };
  }
  if (!Number.isSafeInteger(displayOrder) || displayOrder < 0 || displayOrder > 10000) {
    return { success: false, message: "Display order must be a whole number from 0 to 10,000." };
  }
  if (!isTeamStaffSaveIntent(intentValue)) {
    return { success: false, message: "Choose a valid save or publish action." };
  }

  return {
    success: true,
    data: {
      id: idValue || null,
      fullName,
      slug,
      roleTitle,
      biography: biography || null,
      displayOrder,
      intent: intentValue
    }
  };
}
