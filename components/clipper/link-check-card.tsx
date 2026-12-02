"use client";

import { AlertTriangle, CheckCircle2, Loader2, PlugZap, Radio } from "lucide-react";
import type { JobRow } from "@/lib/data/jobs";
import type { ResolvedMedia } from "@/lib/platforms";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface LinkCheckResult {
  ok: boolean;
  reason: string | null;
  title: string | null;
  duration: number | null;
  channel: string | null;
  thumbnail: string | null;
  live_status: string | null;
  long: boolean;
}

/** The check result of a finished check_link job, or null while it runs / if it failed. */
export function checkResult(job: JobRow | null): LinkCheckResult | null {
  return job?.status === "succeeded" ? (job.output as unknown as LinkCheckResult) : null;
}

/**
 * "Validate source": what the link points to (instant, from oEmbed) plus the worker's quick check
 * (length, livestream status, refusal reason). Shows only real results — never a guessed length.
 */
export function LinkCheckCard({ meta, check, workerOnline }: { meta: ResolvedMedia | null; check: JobRow | null; workerOnline: boolean }) {
  const result = checkResult(check);
  const title = result?.title ?? meta?.title ?? "Video";
  const channel = result?.channel ?? meta?.author ?? null;
  const thumb = meta?.thumbnail ?? result?.thumbnail ?? null;
  const running = !!check && (check.status === "queued" || check.status === "running");

  let status: { icon: typeof Loader2; tone: string; text: string; spin?: boolean };
  if (result && !result.ok) status = { icon: AlertTriangle, tone: "text-destructive", text: result.reason ?? "This video can't be used." };
  else if (result?.ok && result.live_status === "was_live") status = { icon: Radio, tone: "text-success", text: "Recording of a livestream ✓" };
  else if (result?.ok) status = { icon: CheckCircle2, tone: "text-success", text: "Ready to clip ✓" };
  else if (check?.status === "failed") status = { icon: AlertTriangle, tone: "text-warning", text: "Couldn't check this link. You can still try Generate clips." };
  else if (running && !workerOnline) status = { icon: PlugZap, tone: "text-warning", text: "Your worker is offline, so the length can't be checked yet. Generate clips will wait for it." };
  else status = { icon: Loader2, tone: "text-muted-foreground", text: "Checking length and availability…", spin: true };
  const Icon = status.icon;

  return (
    <div className="flex gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3" aria-live="polite">
      <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-black/40 sm:w-36">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- platform thumbnails come from varying CDN hosts
          <img src={thumb} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />
        ) : null}
        {result?.duration ? (
          <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium tabular-nums">{formatDuration(result.duration)}</span>
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm font-medium">{title}</p>
        {channel && <p className="mt-0.5 truncate text-xs text-muted-foreground">{channel}</p>}
        <p className={cn("mt-2 flex items-start gap-1.5 text-xs", status.tone)}>
          <Icon aria-hidden className={cn("mt-px size-3.5 shrink-0", status.spin && "animate-spin")} />
          <span>{status.text}</span>
        </p>
        {result?.ok && result.long && (
          <p className="mt-1 text-xs text-muted-foreground">Long video — only the clips are saved, not the full stream.</p>
        )}
      </div>
    </div>
  );
}
