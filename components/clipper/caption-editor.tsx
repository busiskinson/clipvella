"use client";

import { useEffect, useState } from "react";
import { Loader2, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ColorField, Segmented, SliderField } from "@/components/common/fields";
import { CAPTION_TEMPLATES } from "@/lib/sample-data";
import {
  ANIMATION_OPTIONS,
  CAPTION_FONTS,
  CAPTION_FONTS_CSS,
  HIGHLIGHT_OPTIONS,
  WEIGHT_LABEL,
  captionPreviewCss,
  captionSample,
  normalizeCaptionStyle,
  previewWord,
} from "@/lib/caption-style";
import type { AspectRatio, CaptionAnimation, CaptionFont, CaptionPosition, CaptionStyle } from "@/lib/types";
import { cn } from "@/lib/utils";

const ASPECT_CLASS: Record<AspectRatio, string> = { "9:16": "aspect-[9/16]", "1:1": "aspect-square", "4:5": "aspect-[4/5]", "16:9": "aspect-video" };
const POSITION_CLASS: Record<CaptionPosition, string> = { top: "top-[12%]", middle: "top-1/2 -translate-y-1/2", bottom: "bottom-[12%]" };

export type ApplyScope = "clip" | "all";

/**
 * Caption look for burned-in captions: a live sample over the clip's frame while editing, then Apply asks the
 * worker to re-render with the new style (captions are part of the video, so changing them needs a render).
 */
export function CaptionEditor({
  open,
  onOpenChange,
  title,
  thumbUrl,
  aspect,
  initialStyle,
  clipCount,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  thumbUrl: string | null;
  aspect: AspectRatio;
  initialStyle: Partial<CaptionStyle> | null;
  clipCount: number;
  onApply: (style: CaptionStyle, scope: ApplyScope) => Promise<void>;
}) {
  const [style, setStyle] = useState<CaptionStyle>(() => normalizeCaptionStyle(initialStyle));
  const [applying, setApplying] = useState<ApplyScope | null>(null);
  const set = (patch: Partial<CaptionStyle>) => setStyle((s) => normalizeCaptionStyle({ ...s, ...patch }));
  const weights = CAPTION_FONTS.find((f) => f.name === style.font)?.weights ?? [400];
  const words = captionSample(title, style.wordsPerLine);
  const highlight = style.highlightMode !== "none";

  const apply = async (scope: ApplyScope) => {
    setApplying(scope);
    try {
      await onApply(style, scope);
      onOpenChange(false);
    } finally {
      setApplying(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !applying && onOpenChange(o)}>
      <DialogContent className="glass-strong max-h-[92svh] overflow-y-auto bg-[rgb(17_26_43/0.96)]! sm:max-w-4xl">
        {/* React 19 hoists this into <head>; it loads the caption fonts for the preview only */}
        <link rel="stylesheet" href={CAPTION_FONTS_CSS} precedence="default" />
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-lg">
            <Type aria-hidden className="size-4 text-lavender" /> Caption style
          </DialogTitle>
          <DialogDescription>
            The preview shows sample words from the title. Apply re-renders the clip on your PC&apos;s worker with its spoken words in this style.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          {/* on one column the preview stays pinned at the top while the controls scroll under it */}
          <div className="sticky -top-4 z-10 -mx-4 bg-background/90 px-4 py-2 backdrop-blur-md md:static md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <div
            className={cn(
              "relative mx-auto w-full overflow-hidden rounded-xl bg-black [container-type:inline-size]",
              ASPECT_CLASS[aspect],
              // children are absolute: set the width, the aspect gives the height
              aspect === "9:16" ? "max-w-[calc(36svh*9/16)] md:max-w-[calc(60svh*9/16)]" : "max-w-[calc(36svh*16/9)] md:max-w-none",
            )}
            aria-label="Caption preview"
            role="img"
          >
            {thumbUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- signed Supabase URL
              <img src={thumbUrl} alt="" className="absolute inset-0 size-full object-cover" />
            )}
            <div className={cn("absolute inset-x-[5.5%] flex", POSITION_CLASS[style.position], style.align === "left" ? "justify-start" : style.align === "right" ? "justify-end" : "justify-center")}>
              <PreviewLine style={style} words={words} />
            </div>
          </div>
          </div>

          <div className="grid content-start gap-5">
            <div className="grid gap-2">
              <span className="text-sm text-muted-foreground">Template</span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {CAPTION_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStyle(normalizeCaptionStyle({ ...style, ...t.style }))}
                    className="min-h-11 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-left text-xs transition-colors duration-200 hover:border-violet/40 focus-visible:outline-2 focus-visible:outline-violet"
                  >
                    <span className="block font-medium text-foreground" style={{ fontFamily: `"${t.style.font}", sans-serif` }}>
                      {t.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-sm text-muted-foreground">Font</Label>
                <Select value={style.font} onValueChange={(font) => set({ font: font as CaptionFont })}>
                  <SelectTrigger aria-label="Font" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CAPTION_FONTS.map((f) => (
                      <SelectItem key={f.name} value={f.name}>
                        <span style={{ fontFamily: `"${f.name}", sans-serif` }}>{f.name}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-sm text-muted-foreground">Weight</Label>
                <Select value={String(style.fontWeight)} onValueChange={(w) => set({ fontWeight: Number(w) as CaptionStyle["fontWeight"] })} disabled={weights.length < 2}>
                  <SelectTrigger aria-label="Font weight" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {weights.map((w) => (
                      <SelectItem key={w} value={String(w)}>
                        {WEIGHT_LABEL[w]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label className="text-sm text-muted-foreground">Animation</Label>
              <Select value={style.animation} onValueChange={(animation) => set({ animation: animation as CaptionAnimation })}>
                <SelectTrigger aria-label="Caption animation" className="h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ANIMATION_OPTIONS.map((a) => (
                    <SelectItem key={a.value} value={a.value}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <SliderField label="Size" value={style.fontSize} min={40} max={120} onChange={(fontSize) => set({ fontSize })} />
            <SliderField label="Words per line" value={style.wordsPerLine} min={2} max={8} onChange={(wordsPerLine) => set({ wordsPerLine })} />

            <div className="grid gap-2">
              <span className="text-sm text-muted-foreground">Position</span>
              <Segmented
                label="Caption position"
                value={style.position}
                onChange={(position) => set({ position })}
                options={[
                  { value: "top", label: "Top" },
                  { value: "middle", label: "Middle" },
                  { value: "bottom", label: "Bottom" },
                ]}
              />
            </div>

            <div className="grid gap-3">
              <ColorField label="Text colour" value={style.textColor} onChange={(textColor) => set({ textColor })} />
              <div className="grid gap-2">
                <span className="text-sm text-muted-foreground">Highlight the spoken word</span>
                <Segmented label="Highlight" size="sm" value={style.highlightMode} onChange={(highlightMode) => set({ highlightMode })} options={HIGHLIGHT_OPTIONS} />
              </div>
              {highlight && <ColorField label="Highlight colour" value={style.highlightColor} onChange={(highlightColor) => set({ highlightColor })} />}
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="ce-upper" className="text-sm text-muted-foreground">
                  All caps
                </Label>
                <Switch id="ce-upper" checked={style.uppercase} onCheckedChange={(uppercase) => set({ uppercase })} />
              </div>
            </div>

            <SliderField label="Outline" value={style.outlineWidth} min={0} max={8} onChange={(outlineWidth) => set({ outlineWidth })} />
            {style.outlineWidth > 0 && <ColorField label="Outline colour" value={style.outlineColor} onChange={(outlineColor) => set({ outlineColor })} />}
            <SliderField label="Background box" value={style.bgOpacity} min={0} max={100} step={5} format={(v) => (v ? `${v}%` : "Off")} onChange={(bgOpacity) => set({ bgOpacity })} />
            {style.bgOpacity > 0 && <ColorField label="Box colour" value={style.bgColor} onChange={(bgColor) => set({ bgColor })} />}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:items-center">
          <p className="mr-auto text-xs text-muted-foreground">Re-rendering takes a few minutes per clip. Keep the worker running.</p>
          {clipCount > 1 && (
            <Button type="button" variant="glass" onClick={() => void apply("all")} disabled={!!applying}>
              {applying === "all" && <Loader2 aria-hidden className="animate-spin" />}
              Apply to all {clipCount} clips
            </Button>
          )}
          <Button type="button" onClick={() => void apply("clip")} disabled={!!applying}>
            {applying === "clip" && <Loader2 aria-hidden className="animate-spin" />}
            Apply to this clip
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* Line entrance animations, mirroring the worker's ASS tags (fade 120 ms, pop 80%→100%, bounce 70%→115%→100%, slide up). */
const PREVIEW_CSS = `
@media (prefers-reduced-motion: no-preference) {
  .ce-anim-fade { animation: ce-fade 120ms ease-out both; }
  .ce-anim-pop { animation: ce-pop 120ms ease-out both; }
  .ce-anim-bounce { animation: ce-bounce 200ms ease-out both; }
  .ce-anim-slide-up { animation: ce-slide 180ms ease-out both; }
}
@keyframes ce-fade { from { opacity: 0; } }
@keyframes ce-pop { from { transform: scale(0.8); } }
@keyframes ce-bounce { 0% { transform: scale(0.7); } 55% { transform: scale(1.15); } 100% { transform: scale(1); } }
@keyframes ce-slide { from { transform: translateY(3.7cqw); } }
`;

const WORD_MS = 420;

/** The sample line, replayed: words are "spoken" one by one, then the line starts again with its entrance. */
function PreviewLine({ style, words }: { style: CaptionStyle; words: string[] }) {
  const [tick, setTick] = useState(0);
  // only rendered inside the open dialog (client-side), so window is available
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (still) return;
    const id = window.setInterval(() => setTick((t) => t + 1), WORD_MS);
    return () => window.clearInterval(id);
  }, [still]);
  const cycle = words.length + 2; // a short pause on the full line before it replays
  const step = tick % cycle;
  const active = still ? 1 : Math.min(step, words.length - 1);
  return (
    <>
      <style href="clipvella-caption-preview" precedence="default">
        {PREVIEW_CSS}
      </style>
      <p key={still ? 0 : Math.floor(tick / cycle)} style={captionPreviewCss(style)} className={cn("max-w-full break-words", `ce-anim-${style.animation}`)}>
        {words.map((w, i) => {
          const s = previewWord(i, active, style.highlightMode, style.animation);
          return (
            <span key={i}>
              {i > 0 ? " " : ""}
              <span
                className={cn("inline-block transition-transform duration-75", s.hidden && "invisible", s.underline && "underline decoration-[0.08em] underline-offset-[0.12em]")}
                style={{ color: s.highlight ? style.highlightColor : undefined, transform: s.pop ? "scale(1.15)" : undefined }}
              >
                {w}
              </span>
            </span>
          );
        })}
      </p>
    </>
  );
}
