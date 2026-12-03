import { LogoMark } from "@/components/shell/logo";
import { FOOTER, NAV } from "@/lib/landing/content";

export function LandingFooter() {
  return (
    <footer className="border-t border-white/[0.06]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-7 rounded-lg" />
          <span className="font-heading font-semibold text-foreground">Clipvella</span>
          <span className="ml-2 hidden text-muted-foreground/80 sm:inline">AI video clipper</span>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="transition-colors hover:text-foreground">
              {n.label}
            </a>
          ))}
        </nav>
        <span>{FOOTER}</span>
      </div>
    </footer>
  );
}
