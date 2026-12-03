import { LogoMark } from "@/components/shell/logo";
import { FOOTER } from "@/lib/landing/content";

export function LandingFooter() {
  return (
    <footer className="border-t border-white/[0.06]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-sm text-muted-foreground sm:flex-row sm:px-8">
        <span className="flex items-center gap-2.5">
          <LogoMark className="size-7 rounded-lg" />
          <span className="font-heading font-semibold text-foreground">Clipvella</span>
        </span>
        <span>{FOOTER}</span>
      </div>
    </footer>
  );
}
