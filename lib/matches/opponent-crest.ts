import {
  getImageExtension,
  hasExpectedImageSignature,
  MAX_IMAGE_UPLOAD_BYTES,
} from "@/lib/media/upload-validation";

export const TEMPORARY_MATCH_MEDIA_BUCKET = "efcc-temporary-match-media";

export function validateOpponentCrestFile(file: File): string | null {
  if (file.size < 1 || file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return "Choose an opponent logo no larger than 10 MB.";
  }
  if (!getImageExtension(file.type)) {
    return "Choose a JPEG, PNG, or WebP opponent logo.";
  }
  return null;
}

export function opponentCrestExtension(file: File): string | null {
  const extension = getImageExtension(file.type);
  if (!extension) return null;
  return extension;
}

export function hasValidOpponentCrestSignature(type: string, bytes: Uint8Array): boolean {
  return hasExpectedImageSignature(type, bytes);
}
