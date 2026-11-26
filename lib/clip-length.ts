/** Clip length targets (±5 s). "auto" lets the AI choose 15–60 s. Mirrors length_range() in the worker. */
export type ClipLength = "auto" | "30" | "60" | "90";

const LEGACY: Record<string, ClipLength> = { "15-30": "30", "30-60": "60", "60-90": "90" };

/** Accepts saved values from before the ~30/~60/~90 s targets (e.g. "30-60") and anything unknown. */
export function normalizeClipLength(value: string | null | undefined): ClipLength {
  if (value === "auto" || value === "30" || value === "60" || value === "90") return value;
  return (value && LEGACY[value]) || "auto";
}
