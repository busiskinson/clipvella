/**
 * Caption style helpers for the clip caption editor. The fonts listed here are the ones bundled with the
 * worker (worker/clipvella_worker/fonts), so the burned-in captions use the same font as the preview.
 */
import type { CSSProperties } from "react";
import type { CaptionAnimation, CaptionFont, CaptionStyle, HighlightMode } from "@/lib/types";
import { DEFAULT_CAPTION_STYLE } from "@/lib/sample-data";

type Weight = CaptionStyle["fontWeight"];

export const CAPTION_FONTS: { name: CaptionFont; weights: Weight[] }[] = [
  { name: "Montserrat", weights: [400, 600, 700, 800] },
  { name: "Poppins", weights: [400, 600, 700, 800] },
  { name: "Roboto", weights: [400, 600, 700] },
  { name: "Oswald", weights: [400, 600, 700] },
  { name: "Anton", weights: [400] },
  { name: "Bebas Neue", weights: [400] },
];

export const WEIGHT_LABEL: Record<Weight, string> = { 400: "Regular", 600: "SemiBold", 700: "Bold", 800: "ExtraBold" };

/** Loads the caption fonts in the browser for the live preview. */
export const CAPTION_FONTS_CSS =
  "https://fonts.googleapis.com/css2?family=Anton&family=Bebas+Neue&family=Montserrat:wght@400;600;700;800&family=Oswald:wght@400;600;700&family=Poppins:wght@400;600;700;800&family=Roboto:wght@400;600;700&display=swap";

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** A complete, valid style: defaults for missing fields, a bundled font, a weight that font has, numbers in range. */
export function normalizeCaptionStyle(partial: Partial<CaptionStyle> | null | undefined): CaptionStyle {
  const s = { ...DEFAULT_CAPTION_STYLE, ...(partial ?? {}) };
  const font = CAPTION_FONTS.find((f) => f.name === s.font) ?? CAPTION_FONTS[0];
  const want = Number(s.fontWeight) || 700;
  const fontWeight = font.weights.reduce((best, w) => (Math.abs(w - want) < Math.abs(best - want) ? w : best), font.weights[0]);
  return {
    ...s,
    font: font.name,
    fontWeight,
    fontSize: clamp(s.fontSize, 40, 120, DEFAULT_CAPTION_STYLE.fontSize),
    outlineWidth: clamp(s.outlineWidth, 0, 8, DEFAULT_CAPTION_STYLE.outlineWidth),
    shadowBlur: clamp(s.shadowBlur, 0, 24, DEFAULT_CAPTION_STYLE.shadowBlur),
    bgOpacity: clamp(s.bgOpacity, 0, 100, DEFAULT_CAPTION_STYLE.bgOpacity),
    wordsPerLine: Math.round(clamp(s.wordsPerLine, 2, 8, DEFAULT_CAPTION_STYLE.wordsPerLine)),
  };
}

/** Sample words for the preview: the start of the clip title (the video itself uses the spoken words). */
export function captionSample(title: string | null | undefined, wordsPerLine: number): string[] {
  const words = (title ?? "").split(/\s+/).filter(Boolean);
  return (words.length ? words : ["Your", "caption", "here"]).slice(0, Math.max(1, wordsPerLine));
}

/** Size in container-width units: the worker sizes captions against a 1080 px wide frame. */
const cq = (px1080: number) => `${(px1080 / 1080) * 100}cqw`;

function hexAlpha(hex: string, opacity: number) {
  const h = hex.replace("#", "");
  const a = Math.round((opacity / 100) * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${h.length === 6 ? h : "080B14"}${a}`;
}

/** CSS that approximates how the worker burns the caption in (font, size, colours, outline, shadow, box). */
export function captionPreviewCss(s: CaptionStyle): CSSProperties {
  return {
    fontFamily: `"${s.font}", sans-serif`,
    fontWeight: s.fontWeight,
    fontSize: cq(s.fontSize),
    lineHeight: 1.15,
    color: s.textColor,
    textTransform: s.uppercase ? "uppercase" : "none",
    textAlign: s.align,
    // the stroke is centred on the glyph edge; paint-order keeps the fill on top, like an ASS outline
    WebkitTextStroke: s.outlineWidth > 0 ? `${cq(s.outlineWidth * 2)} ${s.outlineColor}` : undefined,
    paintOrder: "stroke fill",
    textShadow: s.shadowBlur > 0 ? `0 0 ${cq(s.shadowBlur)} ${s.shadowColor}` : undefined,
    backgroundColor: s.bgOpacity > 0 ? hexAlpha(s.bgColor, s.bgOpacity) : undefined,
    padding: s.bgOpacity > 0 ? `${cq(8)} ${cq(18)}` : undefined,
    borderRadius: s.bgOpacity > 0 ? cq(10) : undefined,
  };
}

/** How word `i` looks in the preview while word `active` is being spoken, matching the worker's ASS output. */
export function previewWord(i: number, active: number, mode: HighlightMode, animation: CaptionAnimation) {
  const spoken = i === active;
  return {
    hidden: animation === "typewriter" && i > active,
    highlight: mode === "karaoke" ? i <= active : (mode === "word-pop" || mode === "underline") && spoken,
    pop: mode === "word-pop" && spoken,
    underline: mode === "underline" && spoken,
  };
}

export const HIGHLIGHT_OPTIONS: { value: HighlightMode; label: string }[] = [
  { value: "none", label: "None" },
  { value: "karaoke", label: "Karaoke" },
  { value: "word-pop", label: "Word pop" },
  { value: "underline", label: "Underline" },
];

export const ANIMATION_OPTIONS: { value: CaptionAnimation; label: string }[] = [
  { value: "none", label: "None" },
  { value: "fade", label: "Fade" },
  { value: "pop", label: "Pop" },
  { value: "bounce", label: "Bounce" },
  { value: "slide-up", label: "Slide up" },
  { value: "typewriter", label: "Typewriter" },
];
