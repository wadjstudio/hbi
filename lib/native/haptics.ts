export type HapticKind = "tap" | "goal" | "save" | "warning" | "undo" | "error";

interface SesenHapticsBridge {
  trigger: (kind: string) => void;
}

declare global {
  interface Window {
    SesenHaptics?: SesenHapticsBridge;
  }
}

const STORAGE_KEY = "sesen:haptics:enabled";

export function isHapticsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage quota / privacy mode restrictions.
  }
}

const VIBRATE_PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 12,
  goal: [18, 30, 28],
  save: [16, 24, 16],
  warning: [35, 40, 35],
  undo: 18,
  error: [50, 35, 50],
};

export function triggerHaptic(kind: HapticKind): void {
  if (typeof window === "undefined" || !isHapticsEnabled()) return;
  try {
    if (window.SesenHaptics?.trigger) {
      window.SesenHaptics.trigger(kind);
      return;
    }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(VIBRATE_PATTERNS[kind]);
    }
  } catch {
    // Haptics must never interrupt match recording.
  }
}
