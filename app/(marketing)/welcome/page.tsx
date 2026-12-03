import type { Metadata } from "next";
import { LandingHeader } from "@/components/landing/landing-header";
import { HeroCopy } from "@/components/landing/hero-copy";
import { HeroStage } from "@/components/landing/hero-stage";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Showcase } from "@/components/landing/showcase";
import { Features } from "@/components/landing/features";
import { BuiltWith } from "@/components/landing/built-with";
import { LandingFooter } from "@/components/landing/landing-footer";

export const metadata: Metadata = {
  metadataBase: new URL("https://clipvella.vercel.app"),
  title: { absolute: "Clipvella — AI video clipper" },
  description: "Turn long videos and livestreams into captioned vertical shorts. Clipvella finds the best moments with AI.",
  openGraph: {
    title: "Clipvella — AI video clipper",
    description: "Long videos in. Viral shorts out.",
    images: ["/og.jpg"],
  },
};

export default function WelcomePage() {
  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <LandingHeader />
      <main id="main">
        <section aria-label="Clipvella" className="relative isolate min-h-[100svh] overflow-hidden">
          <HeroStage />
          <HeroCopy />
        </section>
        <HowItWorks />
        <Showcase />
        <Features />
        <BuiltWith />
      </main>
      <LandingFooter />
    </div>
  );
}
