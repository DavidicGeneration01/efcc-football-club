"use server";

import { revalidatePath } from "next/cache";
import { newsStaffRoles, requireStaffRole } from "@/lib/auth/require-staff-role";
import { isUuid } from "@/lib/news/validation";
import { createClient } from "@/lib/supabase/server";
import type { TeamPhotoPosition } from "@/lib/team/photo-position";

export type TeamPhotoPositionSaveState = {
  status: "idle" | "success" | "error";
  message: string;
  position?: TeamPhotoPosition;
};

function readPositionValue(formData: FormData, key: string, min: number, max: number) {
  const value = formData.get(key);
  if (typeof value !== "string" || !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max
    ? Number(number.toFixed(2))
    : null;
}

export async function saveTeamPhotoPositionAction(
  _previousState: TeamPhotoPositionSaveState,
  formData: FormData
): Promise<TeamPhotoPositionSaveState> {
  await requireStaffRole(newsStaffRoles, "/admin");

  const recordType = formData.get("recordType");
  const recordId = formData.get("recordId");
  const x = readPositionValue(formData, "x", 0, 100);
  const y = readPositionValue(formData, "y", 0, 100);
  const zoom = readPositionValue(formData, "zoom", 1, 2.5);
  if (
    (recordType !== "player" && recordType !== "staff")
    || typeof recordId !== "string"
    || !isUuid(recordId)
    || x === null
    || y === null
    || zoom === null
  ) {
    return { status: "error", message: "The image adjustment values are invalid." };
  }

  const supabase = await createClient();
  const position = { x, y, zoom };
  const update = {
    photo_position_x: x,
    photo_position_y: y,
    photo_zoom: zoom,
    updated_at: new Date().toISOString()
  };

  if (recordType === "player") {
    const { data, error } = await supabase
      .from("players")
      .update(update)
      .eq("id", recordId)
      .select("slug")
      .maybeSingle();
    if (error) {
      console.error("Could not save the player photo position.", error);
      return { status: "error", message: "The image adjustment could not be saved. Try again." };
    }
    if (!data) return { status: "error", message: "The player profile was not found." };
    revalidatePath("/admin/team");
    revalidatePath(`/admin/team/${recordId}/edit`);
    revalidatePath("/team");
    revalidatePath("/first-team");
    revalidatePath(`/team/${data.slug}`);
  } else {
    const { data, error } = await supabase
      .from("team_staff")
      .update(update)
      .eq("id", recordId)
      .select("slug")
      .maybeSingle();
    if (error) {
      console.error("Could not save the staff photo position.", error);
      return { status: "error", message: "The image adjustment could not be saved. Try again." };
    }
    if (!data) return { status: "error", message: "The staff profile was not found." };
    revalidatePath("/admin/team/staff");
    revalidatePath(`/admin/team/staff/${recordId}/edit`);
    revalidatePath("/team");
    revalidatePath(`/team/staff/${data.slug}`);
  }

  return { status: "success", message: "Image adjustment saved.", position };
}
