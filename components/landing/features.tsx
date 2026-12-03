import { Captions, Clapperboard, Download, Link2, RectangleVertical, Sparkles, Type } from "lucide-react";
import { FEATURES } from "@/lib/landing/content";
import { cn } from "@/lib/utils";
import { SectionHeading } from "./section-heading";

const ICONS = { Captions, Clapperboard, Download, Link2, RectangleVertical, Sparkles, Type };

/** Illustration: a transcript timeline with the AI's picks lit up (decorative, not real data). */
function HighlightsVisual() {
  const bars = [28, 44, 36, 60, 82, 74, 40, 30, 52, 90, 96, 70, 38, 26, 48, 64, 42, 34, 58, 86, 78, 46, 32, 40];
  const picked = (i: number) => (i >= 3 && i <= 5) || (i >= 9 && i <= 11) || (i >= 19 && i <= 20);
  return (
    <div aria-hidden className="mt-6 flex h-24 items-end gap-1.5 rounded-xl border border-white/[0.06] bg-black/20 p-3">
      {bars.map((h, i) => (
        <span
          key={i}
          style={{ height: `${h}%` }}
          className={cn(
            "flex-1 rounded-sm",
            picked(i) ? "bg-gradient-to-t from-violet to-ice shadow-[0_0_12px_rgb(139_92_246/0.5)]" : "bg-white/10",
          )}
        />
      ))}
    </div>
  );
}

/** Illustration: a karaoke caption with the spoken word highlighted. */
function CaptionsVisual() {
  return (
    <div aria-hidden className="mt-6 grid h-24 place-items-center rounded-xl border border-white/[0.06] bg-[radial-gradient(60%_80%_at_50%_0%,rgb(124_58_237/0.25),transparent)] p-3">
      <p className="font-heading text-xl font-bold tracking-tight text-white [text-shadow:0_2px_8px_rgb(0_0_0/0.8)] sm:text-2xl">
        THIS IS <span className="rounded-md bg-violet px-1.5 text-white">THE</span> MOMENT
      </p>
    </div>
  );
}

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-20 mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
      <SectionHeading
        id="features-title"
        eyebrow="Features"
        title="Everything after the upload"
        sub="One workspace for finding, captioning, framing and exporting your best moments."
      />
      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => {
          const Icon = ICONS[f.icon];
          const wide = "wide" in f && f.wide;
          return (
            <li key={f.title} className={cn("glass glow-hover flex flex-col rounded-2xl p-6", wide && "sm:col-span-2")}>
              <span className="grid size-10 place-items-center rounded-xl bg-ice/10 text-ice ring-1 ring-ice/20">
                <Icon aria-hidden className="size-5" />
              </span>
              <h3 className="mt-4 font-heading text-base font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
              {"visual" in f && (f.visual === "highlights" ? <HighlightsVisual /> : <CaptionsVisual />)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
