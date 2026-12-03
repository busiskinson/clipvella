import { Captions, Clapperboard, Download, Link2, RectangleVertical, Sparkles, Type } from "lucide-react";
import { FEATURES } from "@/lib/landing/content";

const ICONS = { Captions, Clapperboard, Download, Link2, RectangleVertical, Sparkles, Type };

export function Features() {
  return (
    <section aria-labelledby="features-title" className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
      <h2 id="features-title" className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
        Everything after the upload
      </h2>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => {
          const Icon = ICONS[f.icon];
          return (
            <li key={f.title} className="glass glow-hover rounded-2xl p-5">
              <Icon aria-hidden className="size-5 text-ice" />
              <h3 className="mt-3 font-heading text-base font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
