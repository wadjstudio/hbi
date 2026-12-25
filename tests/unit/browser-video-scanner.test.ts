import { describe, expect, it } from "vitest";
import {
  classifyFrameChanges,
  extractFrameSample,
  histogramDistance,
  type FrameSample,
} from "@/features/analysis/browser-video-scanner";

function solidPixels(r: number, g: number, b: number, count = 64): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

describe("browser-video-scanner", () => {
  it("computes zero histogram distance for identical frames and high distance for cuts", () => {
    const a = extractFrameSample(solidPixels(20, 80, 120), 0);
    const b = extractFrameSample(solidPixels(20, 80, 120), 2000);
    const c = extractFrameSample(solidPixels(240, 200, 10), 4000);
    expect(histogramDistance(a.histogram, b.histogram)).toBe(0);
    expect(histogramDistance(a.histogram, c.histogram)).toBeCloseTo(1, 3);
  });

  it("flags camera cuts and motion peaks while enforcing minGapMs", () => {
    const steady = extractFrameSample(solidPixels(20, 80, 120), 0);
    const cut = extractFrameSample(solidPixels(240, 200, 10), 5000);
    const tooClose = extractFrameSample(solidPixels(10, 10, 10), 6500);
    const samples: FrameSample[] = [steady, cut, tooClose];
    const results = classifyFrameChanges(samples, 60000);
    expect(results).toHaveLength(1);
    expect(results[0]!.kind).toBe("camera_cut_candidate");
    expect(results[0]!.startMs).toBe(3500);
  });
});
