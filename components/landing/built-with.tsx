import { BUILT_WITH } from "@/lib/landing/content";

export function BuiltWith() {
  return (
    <section aria-labelledby="built-title" className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
      <div className="glass rounded-3xl px-6 py-10 text-center">
        <h2 id="built-title" className="font-heading text-sm font-semibold uppercase tracking-[0.18em] text-lavender">
          Built with
        </h2>
        <ul className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-4">
          {BUILT_WITH.map((name) => (
            <li key={name} className="font-heading text-lg font-semibold text-foreground/85 sm:text-xl">
              {name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
