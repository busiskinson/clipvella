import { ArrowDown, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HERO } from "@/lib/landing/content";

export function HeroCopy() {
  return (
    <div className="relative z-10 mx-auto flex max-w-6xl flex-col items-start px-5 pb-20 pt-32 sm:px-8 sm:pt-40 lg:pb-32">
      <p className="glass mb-6 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-lavender">
        <span className="size-1.5 rounded-full bg-ice shadow-[0_0_10px_2px_rgb(56_189_248/0.7)]" aria-hidden />
        {HERO.eyebrow}
      </p>
      <h1 className="max-w-[14ch] font-heading text-[2.6rem] font-bold leading-[1.02] tracking-[-0.03em] sm:text-6xl lg:text-7xl">
        <span className="text-gradient">{HERO.title}</span>
      </h1>
      <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">{HERO.subtitle}</p>
      <div className="mt-9 flex flex-wrap items-center gap-3">
        <Button asChild size="lg" className="h-12 px-6 text-base">
          <a href="#how-it-works">
            {HERO.cta} <ArrowDown aria-hidden />
          </a>
        </Button>
        <Button asChild size="lg" variant="glass" className="h-12 px-6 text-base">
          <a href="#features">{HERO.secondary}</a>
        </Button>
      </div>
      <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm text-muted-foreground">
        {HERO.facts.map((f) => (
          <li key={f} className="flex items-center gap-2">
            <span className="grid size-5 place-items-center rounded-full bg-violet/15 text-lavender ring-1 ring-violet/30">
              <Check aria-hidden className="size-3" />
            </span>
            {f}
          </li>
        ))}
      </ul>
    </div>
  );
}
