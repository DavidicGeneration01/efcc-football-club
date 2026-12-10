export const uploadScope = "https://www.googleapis.com/auth/youtube.upload";
export const managementScope = "https://www.googleapis.com/auth/youtube.force-ssl";
const openIdScopes = ["openid", "email"];

export const youtubeScopes = {
  upload: [uploadScope, ...openIdScopes],
  management: [managementScope, ...openIdScopes],
} as const;

export function parseGrantedScopes(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((scope): scope is string => typeof scope === "string");
  }
  if (typeof value !== "string") return [];

  let decoded = value;
  try {
    decoded = decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return [];
  }
  return decoded.split(/\s+/).filter(Boolean);
}

export function hasRequiredScopes(
  grantedScopes: unknown,
  requiredScopes: readonly string[],
): boolean {
  const granted = new Set(parseGrantedScopes(grantedScopes));
  return requiredScopes.every(scope => granted.has(scope));
}
