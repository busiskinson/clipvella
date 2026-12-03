import Link from "next/link";
import { LogIn } from "lucide-react";
import { LogoMark } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";

export function LandingHeader() {
  return (
    <header className="absolute inset-x-0 top-0 z-30">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-3 rounded-xl outline-offset-4" aria-label="Clipvella home">
          <LogoMark />
          <span className="font-heading text-[17px] font-semibold tracking-tight">
            Clip<span className="text-lavender">vella</span>
          </span>
        </Link>
        <Button asChild variant="glass" className="h-10 px-4">
          <Link href="/login">
            <LogIn aria-hidden /> Sign in
          </Link>
        </Button>
      </div>
    </header>
  );
}
