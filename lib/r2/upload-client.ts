export type UploadProgress = {
  loaded: number;
  total: number;
  percent: number;
};

async function readJsonSafe(response: Response): Promise<Record<string, unknown>> {
  try {
    const data = await response.json();
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function putFileWithProgress(
  url: string,
  file: File,
  contentType: string,
  onProgress?: (progress: UploadProgress) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !onProgress) return;
      onProgress({
        loaded: event.loaded,
        total: event.total,
        percent: Math.min(100, Math.round((event.loaded / event.total) * 100)),
      });
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
        resolve();
      } else {
        reject(new Error(`Storage PUT failed (HTTP ${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error while uploading video"));
    xhr.ontimeout = () => reject(new Error("Upload timed out; retry on a stable connection"));
    xhr.timeout = 30 * 60 * 1000;
    xhr.send(file);
  });
}

export async function cancelR2Upload(videoId: string): Promise<void> {
  const response = await fetch("/api/r2/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ video_id: videoId }),
  });
  if (!response.ok) {
    const data = await readJsonSafe(response);
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : `Failed to release upload (HTTP ${response.status})`,
    );
  }
}

export async function uploadVideoToR2({
  videoId,
  file,
  flush,
  isVideoStillPending,
  onProgress,
}: {
  videoId: string;
  file: File;
  flush: () => Promise<void>;
  isVideoStillPending: () => boolean;
  onProgress?: (progress: UploadProgress) => void;
}): Promise<void> {
  await flush();
  if (isVideoStillPending()) {
    throw new Error("Video record is still syncing; wait for connection and retry.");
  }

  const signResponse = await fetch("/api/r2/sign-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ video_id: videoId }),
  });
  const signed = await readJsonSafe(signResponse);
  if (!signResponse.ok) {
    const msg =
      typeof signed.error === "string"
        ? signed.error
        : `Could not prepare upload (HTTP ${signResponse.status})`;
    throw new Error(msg);
  }

  const uploadUrl = typeof signed.url === "string" ? signed.url : "";
  const contentType =
    typeof signed.content_type === "string" && signed.content_type
      ? signed.content_type
      : file.type || "video/mp4";
  if (!uploadUrl) throw new Error("Storage upload URL missing");

  try {
    await putFileWithProgress(uploadUrl, file, contentType, onProgress);
  } catch (err) {
    try {
      await cancelR2Upload(videoId);
    } catch {
      // Preserve the original upload error.
    }
    throw err;
  }

  const completeResponse = await fetch("/api/r2/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ video_id: videoId }),
  });
  if (!completeResponse.ok) {
    const body = await readJsonSafe(completeResponse);
    throw new Error(
      typeof body.error === "string"
        ? body.error
        : `Upload finalization failed (HTTP ${completeResponse.status})`,
    );
  }
}
