const DEFAULT_FAST_MS = 120;
const DEFAULT_BASE_MS = 200;
const DEFAULT_EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/** Returns true when the user prefers reduced motion. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Reads a CSS duration token (e.g. "120ms" or "0.2s") in milliseconds. */
export function readDurationMs(token: "--dur-fast" | "--dur-base", fallback: number): number {
  if (typeof document === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  if (!raw) return fallback;
  if (raw.endsWith("ms")) {
    const parsed = Number.parseFloat(raw.slice(0, -2));
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  if (raw.endsWith("s")) {
    const parsed = Number.parseFloat(raw.slice(0, -1));
    return Number.isFinite(parsed) ? parsed * 1000 : fallback;
  }
  return fallback;
}

/** Reads the shared easing curve token from CSS. */
export function readEasing(token = "--ease-out", fallback = DEFAULT_EASE_OUT): string {
  if (typeof document === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return raw || fallback;
}

/** Returns token-backed motion timings, respecting reduced motion preferences. */
export function getMotion(): {
  fastMs: number;
  baseMs: number;
  easeOut: string;
  reduced: boolean;
} {
  const reduced = prefersReducedMotion();
  return {
    fastMs: reduced ? 0 : readDurationMs("--dur-fast", DEFAULT_FAST_MS),
    baseMs: reduced ? 0 : readDurationMs("--dur-base", DEFAULT_BASE_MS),
    easeOut: readEasing("--ease-out", DEFAULT_EASE_OUT),
    reduced,
  };
}
