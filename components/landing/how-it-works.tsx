"use client";

import { motion } from "framer-motion";
import { Clapperboard, Link2, Sparkles } from "lucide-react";
import { STEPS } from "@/lib/landing/content";

const ICONS = [Link2, Sparkles, Clapperboard];

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-8 mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
      <h2 id="how-title" className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
        How it works
      </h2>
      <p className="mt-3 max-w-xl text-muted-foreground">Three steps from a long video to clips you can post today.</p>
      <ol className="mt-10 grid gap-5 [perspective:1200px] md:grid-cols-3">
        {STEPS.map((step, i) => {
          const Icon = ICONS[i];
          return (
            <motion.li
              key={step.title}
              initial={{ opacity: 0, rotateX: 18, y: 40 }}
              whileInView={{ opacity: 1, rotateX: 0, y: 0 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.6, delay: i * 0.12, ease: [0.2, 0.7, 0.2, 1] }}
              whileHover={{ rotateX: -4, rotateY: 4, y: -4 }}
              className="glass glow-hover relative rounded-2xl p-6 [transform-style:preserve-3d]"
            >
              <span className="font-heading text-sm font-semibold text-lavender tabular-nums">0{i + 1}</span>
              <span className="mt-4 grid size-11 place-items-center rounded-xl bg-violet/15 text-lavender ring-1 ring-violet/25">
                <Icon aria-hidden className="size-5" />
              </span>
              <h3 className="mt-4 font-heading text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{step.body}</p>
            </motion.li>
          );
        })}
      </ol>
    </section>
  );
}
