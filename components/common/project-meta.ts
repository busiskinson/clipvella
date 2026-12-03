import { Captions, Clapperboard, Download, Scissors, type LucideIcon } from "lucide-react";
import type { ProjectKind, ProjectStatus } from "@/lib/types";

/** Every project opens in the AI Video Clipper; older edit/captions/import projects keep their label. */
export const PROJECT_KIND_META: Record<ProjectKind, { label: string; href: string; icon: LucideIcon }> = {
  clip: { label: "AI Clips", href: "/clipper", icon: Scissors },
  edit: { label: "Video edit", href: "/clipper", icon: Clapperboard },
  captions: { label: "Captions", href: "/clipper", icon: Captions },
  import: { label: "Imported video", href: "/clipper", icon: Download },
};

export const STATUS_META: Record<ProjectStatus, { label: string; className: string }> = {
  ready: { label: "Ready", className: "border-success/30 bg-success/10 text-success" },
  draft: { label: "Draft", className: "border-white/15 bg-white/[0.06] text-muted-foreground" },
  processing: { label: "Processing", className: "border-ice/30 bg-ice/10 text-ice" },
};
