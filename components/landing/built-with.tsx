import { BUILT_WITH } from "@/lib/landing/content";

export function BuiltWith() {
  return (
    <section id="built-with" aria-labelledby="built-title" className="scroll-mt-20 mx-auto max-w-6xl px-5 py-16 sm:px-8">
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[radial-gradient(80%_120%_at_50%_0%,rgb(124_58_237/0.18),transparent_70%)] px-6 py-12 text-center">
        <h2 id="built-title" className="text-xs font-semibold uppercase tracking-[0.2em] text-ice">
          Built with
        </h2>
        <p className="mx-auto mt-3 max-w-lg font-heading text-2xl font-bold tracking-tight sm:text-3xl">
          A modern stack, from transcript to final cut
        </p>
        <ul className="mt-8 flex flex-wrap justify-center gap-3">
          {BUILT_WITH.map((name) => (
            <li key={name} className="glass rounded-full px-4 py-2 text-sm font-medium text-foreground/90">
              {name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
