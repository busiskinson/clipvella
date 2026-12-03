import Image from "next/image";
import { SHOWCASE, SHOWCASE_CREDIT } from "@/lib/landing/content";

/** Frames from real Clipvella output, shown in phone frames. */
export function Showcase() {
  return (
    <section id="showcase" aria-labelledby="showcase-title" className="scroll-mt-8 mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
      <h2 id="showcase-title" className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
        Made with Clipvella
      </h2>
      <p className="mt-3 max-w-xl text-muted-foreground">Real clips, picked and captioned by the AI — no hand editing.</p>
      <div className="mt-10 grid grid-cols-1 justify-items-center gap-8 sm:grid-cols-3">
        {SHOWCASE.map((clip, i) => (
          <figure key={clip.image} className={i === 1 ? "sm:-translate-y-6" : ""}>
            <div className="w-[min(78vw,260px)] overflow-hidden rounded-[2rem] border border-white/15 bg-black p-1.5 shadow-[0_30px_80px_-30px_rgb(139_92_246/0.6)]">
              <Image
                src={clip.image}
                alt={`Frame from the Clipvella clip "${clip.title}"`}
                width={480}
                height={854}
                sizes="260px"
                className="aspect-[9/16] w-full rounded-[1.6rem] object-cover"
              />
            </div>
            <figcaption className="mt-3 text-center text-sm font-medium">{clip.title}</figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-6 text-center text-xs text-muted-foreground">{SHOWCASE_CREDIT}</p>
    </section>
  );
}
