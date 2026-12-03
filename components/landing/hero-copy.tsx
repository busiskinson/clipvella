import { ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HERO } from "@/lib/landing/content";

export function HeroCopy() {
  return (
    <div className="relative z-10 mx-auto flex max-w-6xl flex-col items-start px-5 pb-16 pt-32 sm:px-8 sm:pt-40 lg:pb-28">
      <p className="glass mb-5 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-lavender">
        <span className="size-1.5 rounded-full bg-ice shadow-[0_0_10px_2px_rgb(56_189_248/0.7)]" aria-hidden />
        {HERO.eyebrow}
      </p>
      <h1 className="max-w-[14ch] font-heading text-[2.6rem] font-bold leading-[1.02] tracking-[-0.03em] sm:text-6xl lg:text-7xl">
        <span className="text-gradient">{HERO.title}</span>
      </h1>
      <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">{HERO.subtitle}</p>
      <Button asChild size="lg" className="mt-8 h-12 px-6 text-base">
        <a href="#how-it-works">
          {HERO.cta} <ArrowDown aria-hidden />
        </a>
      </Button>
    </div>
  );
}
