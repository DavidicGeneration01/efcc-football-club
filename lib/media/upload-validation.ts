export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;

const imageExtensions = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);

export type UploadModule = "news" | "team" | "matches" | "club" | "honours" | "store";
export type UploadStaffRole =
  | "super_admin"
  | "admin"
  | "editor"
  | "media_manager"
  | "shop_manager";

export const uploadModuleRoles: Record<UploadModule, readonly UploadStaffRole[]> = {
  news: ["super_admin", "admin", "editor"],
  team: ["super_admin", "admin", "editor"],
  matches: ["super_admin", "admin", "editor"],
  club: ["super_admin", "admin", "editor"],
  honours: ["super_admin", "admin", "editor"],
  store: ["super_admin", "admin", "shop_manager"]
};

export type ModuleMediaScope =
  | "library"
  | "news_content"
  | "player_photo"
  | "team_staff_photo"
  | "club_content"
  | "club_official_photo"
  | "club_history_photo"
  | "honour_photo";

export function isUploadModule(value: unknown): value is UploadModule {
  return typeof value === "string"
    && ["news", "team", "matches", "club", "honours", "store"].includes(value);
}

export function canUploadModule(moduleName: UploadModule, role: UploadStaffRole) {
  return uploadModuleRoles[moduleName].includes(role);
}

export function getImageExtension(contentType: string) {
  return imageExtensions.get(contentType) ?? null;
}

export function isSupportedImageType(contentType: string) {
  return imageExtensions.has(contentType);
}

export function hasExpectedImageSignature(type: string, bytes: Uint8Array) {
  if (type === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (type === "image/png") {
    return String.fromCharCode(...bytes.slice(0, 8)) === "\x89PNG\r\n\u001a\n";
  }
  if (type === "image/webp") {
    return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
      && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

export function getModuleMediaScope(
  moduleName: UploadModule,
  references: { teamStaff: boolean; clubOfficial: boolean }
): ModuleMediaScope {
  if (moduleName === "news") return "news_content";
  if (moduleName === "team") return references.teamStaff ? "team_staff_photo" : "player_photo";
  if (moduleName === "club") {
    return references.clubOfficial ? "club_official_photo" : "club_history_photo";
  }
  if (moduleName === "honours") return "honour_photo";
  return "library";
}

export function canCleanupOwnedDraftMedia(
  media: {
    storage_path: string;
    uploaded_by: string;
    usage_scope: ModuleMediaScope;
    published: boolean;
  },
  expected: {
    storagePath: string;
    userId: string;
    scope: ModuleMediaScope;
  }
) {
  return media.storage_path === expected.storagePath
    && media.uploaded_by === expected.userId
    && media.usage_scope === expected.scope
    && !media.published;
}
