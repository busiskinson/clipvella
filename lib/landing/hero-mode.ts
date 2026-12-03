/** Which hero the landing page shows: real 3D, the light CSS-3D version, or a still image. */
export type HeroMode = "webgl" | "css" | "static";

export interface HeroEnv {
  webgl: boolean;
  reducedMotion: boolean;
  /** navigator.hardwareConcurrency (not every browser reports it) */
  cores?: number;
  /** navigator.deviceMemory in GB (Chromium only) */
  memoryGb?: number;
}

const LOW_END = 2;

export function heroMode(env: HeroEnv): HeroMode {
  if (env.reducedMotion) return "static";
  if (!env.webgl) return "css";
  if ((env.cores !== undefined && env.cores <= LOW_END) || (env.memoryGb !== undefined && env.memoryGb <= LOW_END)) return "css";
  return "webgl";
}

/** Reads the visitor's device (browser only). */
export function detectHeroEnv(): HeroEnv {
  let webgl = false;
  try {
    const canvas = document.createElement("canvas");
    webgl = !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    webgl = false;
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    webgl,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    cores: nav.hardwareConcurrency || undefined,
    memoryGb: nav.deviceMemory,
  };
}
