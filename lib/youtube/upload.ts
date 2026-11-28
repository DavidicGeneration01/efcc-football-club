export const YOUTUBE_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
const minimumChunkBytes = 256 * 1024;

export type YoutubeUploadSession = {
  jobId: string;
  sessionUri: string;
  accessToken: string;
  expiresAt: number;
  uploadedBytes: number;
  fileSize: number;
};

export function parseAcknowledgedBytes(range: string | null, fileSize: number): number | null {
  if (!range) return null;
  const match = range.match(/^bytes=0-(\d+)$/);
  if (!match) return null;
  const uploaded = Number(match[1]) + 1;
  return Number.isSafeInteger(uploaded) && uploaded > 0 && uploaded <= fileSize ? uploaded : null;
}

export function nextYoutubeChunk(offset: number, fileSize: number, chunkSize = YOUTUBE_UPLOAD_CHUNK_BYTES) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(fileSize) ||
    offset < 0 || offset >= fileSize ||
    chunkSize < minimumChunkBytes || chunkSize % minimumChunkBytes !== 0) {
    throw new Error("YouTube upload chunk range is invalid.");
  }
  const endExclusive = Math.min(fileSize, offset + chunkSize);
  return {
    start: offset,
    endExclusive,
    contentRange: `bytes ${offset}-${endExclusive - 1}/${fileSize}`,
  };
}

export async function makeUploadFingerprint(file: File): Promise<string> {
  const chunkDigests: string[] = [];
  for (let offset = 0; offset < file.size; offset += YOUTUBE_UPLOAD_CHUNK_BYTES) {
    const bytes = await file.slice(offset, offset + YOUTUBE_UPLOAD_CHUNK_BYTES).arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    chunkDigests.push([...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join(""));
  }
  const value = `${file.size}\u0000${chunkDigests.join("")}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function uploadFileDirectlyToYoutube(input: {
  file: File;
  session: YoutubeUploadSession;
  recover: () => Promise<{ session: YoutubeUploadSession; completedVideoId?: string }>;
  saveProgress: (bytesUploaded: number) => Promise<void>;
  onProgress: (bytesUploaded: number) => void;
}): Promise<string> {
  let session = input.session;
  let offset = session.uploadedBytes;
  let retries = 0;

  while (offset < input.file.size) {
    if (session.expiresAt <= Date.now() + 30_000) {
      const recovered = await input.recover();
      if (recovered.completedVideoId) return recovered.completedVideoId;
      session = recovered.session;
      offset = session.uploadedBytes;
    }

    const chunk = nextYoutubeChunk(offset, input.file.size);
    const response = await sendChunk(input.file, session, chunk.start, chunk.endExclusive, bytes => {
      input.onProgress(Math.min(chunk.start + bytes, input.file.size));
    });
    if (response.status === 201) {
      const resource = JSON.parse(response.body) as { id?: unknown };
      if (typeof resource.id !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(resource.id)) {
        throw new Error("YouTube completed the upload but returned an invalid video identifier.");
      }
      input.onProgress(input.file.size);
      return resource.id;
    }

    if (response.status === 308) {
      const acknowledged = parseAcknowledgedBytes(response.range, input.file.size);
      if (acknowledged === null) {
        const recovered = await input.recover();
        if (recovered.completedVideoId) return recovered.completedVideoId;
        session = recovered.session;
        offset = session.uploadedBytes;
      } else {
        offset = acknowledged;
        session = { ...session, uploadedBytes: offset };
      }
      await input.saveProgress(offset);
      input.onProgress(offset);
      retries = 0;
      continue;
    }

    if (response.status === 0 || response.status === 401 || response.status >= 500) {
      if (retries >= 5) throw new Error("Upload was interrupted repeatedly. Resume it from the same file.");
      await delay(Math.min(1000 * 2 ** retries, 15_000));
      const recovered = await input.recover();
      if (recovered.completedVideoId) return recovered.completedVideoId;
      session = recovered.session;
      offset = session.uploadedBytes;
      retries += 1;
      continue;
    }

    throw new Error(`YouTube rejected the upload chunk (HTTP ${response.status}).`);
  }

  const recovered = await input.recover();
  if (recovered.completedVideoId) return recovered.completedVideoId;
  throw new Error("YouTube has not confirmed completion. Use Resume to check the upload.");
}

function sendChunk(
  file: File,
  session: YoutubeUploadSession,
  start: number,
  endExclusive: number,
  onProgress: (loaded: number) => void,
) {
  return new Promise<{ status: number; body: string; range: string | null }>(resolve => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", session.sessionUri, true);
    xhr.setRequestHeader("Authorization", `Bearer ${session.accessToken}`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("Content-Range", `bytes ${start}-${endExclusive - 1}/${file.size}`);
    xhr.onload = () => resolve({
      status: xhr.status,
      body: xhr.responseText,
      range: xhr.getResponseHeader("Range"),
    });
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(event.loaded);
    };
    xhr.onerror = () => resolve({ status: 0, body: "", range: null });
    xhr.ontimeout = () => resolve({ status: 0, body: "", range: null });
    xhr.timeout = 120_000;
    xhr.send(file.slice(start, endExclusive));
  });
}

function delay(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
