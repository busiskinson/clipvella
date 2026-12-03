import Link from "next/link";
import { LogIn } from "lucide-react";
import { LogoMark } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { NAV } from "@/lib/landing/content";

export function LandingHeader() {
  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-white/[0.06] bg-background/60 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-3 rounded-xl outline-offset-4" aria-label="Clipvella home">
          <LogoMark />
          <span className="font-heading text-[17px] font-semibold tracking-tight">
            Clip<span className="text-lavender">vella</span>
          </span>
        </Link>
        <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <a
              key={n.href}
              href={n.href}
              className="rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {n.label}
            </a>
          ))}
        </nav>
        <Button asChild variant="glass" className="h-10 px-4">
          <Link href="/login">
            <LogIn aria-hidden /> Sign in
          </Link>
        </Button>
      </div>
    </header>
  );
}
