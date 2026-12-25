export type FrameSample = {
  timeMs: number;
  histogram: number[]; // normalized 24-bin RGB histogram (8 bins per channel)
  meanLuma: number;
};

export type BrowserScanCandidate = {
  id: string;
  kind: "camera_cut_candidate" | "motion_peak_candidate";
  startMs: number;
  endMs: number;
  score: number; // normalized change score 0..1 (not accuracy)
};

export type BrowserScanReport = {
  schema: "sesen.browser-quick-scan.v1";
  durationMs: number;
  sampledFrames: number;
  stepMs: number;
  limitations: string[];
  candidates: BrowserScanCandidate[];
};

const BINS_PER_CHANNEL = 8;

export function extractFrameSample(
  pixels: Uint8ClampedArray,
  timeMs: number,
): FrameSample {
  const hist = new Array<number>(BINS_PER_CHANNEL * 3).fill(0);
  const pixelCount = Math.max(1, Math.floor(pixels.length / 4));
  let lumaSum = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] ?? 0;
    const g = pixels[i + 1] ?? 0;
    const b = pixels[i + 2] ?? 0;
    hist[Math.min(BINS_PER_CHANNEL - 1, r >> 5)]! += 1;
    hist[BINS_PER_CHANNEL + Math.min(BINS_PER_CHANNEL - 1, g >> 5)]! += 1;
    hist[BINS_PER_CHANNEL * 2 + Math.min(BINS_PER_CHANNEL - 1, b >> 5)]! += 1;
    lumaSum += 0.299 * r + 0.587 * g + 0.114 * b;
  }

  for (let i = 0; i < hist.length; i++) {
    hist[i] = hist[i]! / pixelCount;
  }

  return { timeMs, histogram: hist, meanLuma: lumaSum / pixelCount };
}

export function histogramDistance(a: number[], b: number[]): number {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    sum += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  }
  // Max L1 distance across 3 normalized channels is 6.0.
  return Math.min(1, sum / 6);
}

/**
 * Pure classification step (easily unit-tested without a video decoder).
 * Flags candidate scene/replay cuts and sharp motion/action spikes.
 * Never infers goals, shots, player identities, or confirmed match events.
 */
export function classifyFrameChanges(
  samples: FrameSample[],
  durationMs: number,
  options?: {
    cutThreshold?: number;
    motionThreshold?: number;
    minGapMs?: number;
    maxCandidates?: number;
  },
): BrowserScanCandidate[] {
  const cutThreshold = options?.cutThreshold ?? 0.22;
  const motionThreshold = options?.motionThreshold ?? 0.095;
  const minGapMs = options?.minGapMs ?? 4000;
  const maxCandidates = options?.maxCandidates ?? 80;
  const out: BrowserScanCandidate[] = [];

  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1]!;
    const curr = samples[i]!;
    const dist = histogramDistance(prev.histogram, curr.histogram);
    const lumaShift = Math.abs(curr.meanLuma - prev.meanLuma) / 255;
    const score = Math.min(1, dist * 0.85 + lumaShift * 0.45);

    const last = out.at(-1);
    if (last && curr.timeMs - last.startMs < minGapMs) continue;

    if (dist >= cutThreshold) {
      out.push({
        id: `cut-${curr.timeMs}`,
        kind: "camera_cut_candidate",
        startMs: Math.max(0, curr.timeMs - 1500),
        endMs: Math.min(durationMs, curr.timeMs + 3500),
        score: Math.round(score * 100) / 100,
      });
    } else if (dist >= motionThreshold) {
      out.push({
        id: `motion-${curr.timeMs}`,
        kind: "motion_peak_candidate",
        startMs: Math.max(0, curr.timeMs - 2000),
        endMs: Math.min(durationMs, curr.timeMs + 4000),
        score: Math.round(score * 100) / 100,
      });
    }

    if (out.length >= maxCandidates) break;
  }

  return out;
}

function seekVideo(video: HTMLVideoElement, targetMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Scan cancelled", "AbortError"));
      return;
    }
    const onAbort = () => {
      cleanup();
      reject(new DOMException("Scan cancelled", "AbortError"));
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Could not decode frame during local scan"));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 4500);
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    video.currentTime = Math.max(0, targetMs / 1000);
  });
}

export async function scanLocalVideoInBrowser({
  url,
  durationMs,
  maxSamples = 120,
  signal,
  onProgress,
}: {
  url: string;
  durationMs: number;
  maxSamples?: number;
  signal?: AbortSignal;
  onProgress?: (percent: number, sampled: number, total: number) => void;
}): Promise<BrowserScanReport> {
  if (!url || !Number.isFinite(durationMs) || durationMs <= 0) {
    throw new Error("A local video with known duration is required");
  }

  const totalSamples = Math.max(4, Math.min(maxSamples, Math.ceil(durationMs / 2000)));
  const stepMs = Math.max(1000, Math.floor(durationMs / totalSamples));
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 72;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error("Could not load local video for scanning"));
    };
    const cleanup = () => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onErr);
    };
    video.addEventListener("loadeddata", onLoaded, { once: true });
    video.addEventListener("error", onErr, { once: true });
  });

  const samples: FrameSample[] = [];
  try {
    for (let i = 0; i < totalSamples; i++) {
      if (signal?.aborted) throw new DOMException("Scan cancelled", "AbortError");
      const timeMs = Math.min(durationMs - 100, i * stepMs);
      await seekVideo(video, timeMs, signal);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      samples.push(extractFrameSample(img.data, timeMs));
      onProgress?.(Math.round(((i + 1) / totalSamples) * 100), i + 1, totalSamples);
    }
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
  }

  return {
    schema: "sesen.browser-quick-scan.v1",
    durationMs,
    sampledFrames: samples.length,
    stepMs,
    limitations: [
      "Histogram scene/motion scan runs locally in your browser (no upload, no GPU).",
      "Detects possible camera/replay cuts and action spikes only — never confirmed goals, shots, or player identities.",
    ],
    candidates: classifyFrameChanges(samples, durationMs),
  };
}
