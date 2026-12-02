"use client";

import { useRef, useState } from "react";
import { ExternalLink, FileVideo, Link2, Loader2, Replace, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LinkImport } from "./link-import";
import { CardHeader, GlassCard } from "@/components/common/page";
import { MAX_UPLOAD_MB, validateVideo } from "@/lib/upload";
import type { AssetRow, ProjectRow } from "@/lib/data/projects";
import { PLATFORM_LABEL, type ResolvedMedia } from "@/lib/platforms";
import { formatBytes, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

export function SourcePanel({
  project,
  asset,
  videoUrl,
  uploadPct,
  onFile,
  onLinkReady,
  onLinkSubmit,
  importing,
  linkSource,
}: {
  project: ProjectRow | null;
  asset: AssetRow | null;
  videoUrl: string | null;
  uploadPct: number | null;
  onFile: (file: File) => void;
  onLinkReady: (link: { url: string; meta: ResolvedMedia | null } | null) => void;
  onLinkSubmit: () => void;
  importing: boolean;
  /** the project's clips come from a pasted link (clip_link), so its source is the link itself */
  linkSource: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const uploading = uploadPct !== null;
  const [mode, setMode] = useState<"file" | "link">(project?.link && !asset ? "link" : "file");

  const accept = (file: File | undefined) => {
    if (!file) return;
    const check = validateVideo(file);
    if (!check.ok) return setError(check.message);
    setError(null);
    setChanging(false);
    onFile(file);
  };

  const dropZone = (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          accept(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-10 text-center transition-colors duration-200",
          dragging ? "border-violet/70 bg-violet/[0.08]" : "border-white/15 bg-white/[0.015]",
        )}
      >
        {uploading ? (
          <>
            <Loader2 aria-hidden className="size-6 animate-spin text-lavender" />
            <p className="text-sm" aria-live="polite">
              Uploading… {uploadPct}%
            </p>
            <div className="h-1.5 w-56 overflow-hidden rounded-full bg-white/[0.08]">
              <div className="h-full rounded-full bg-gradient-to-r from-violet to-ice" style={{ width: `${uploadPct}%` }} />
            </div>
          </>
        ) : (
          <>
            <span className="grid size-12 place-items-center rounded-2xl bg-violet/15 text-lavender ring-1 ring-violet/25">
              <UploadCloud aria-hidden className="size-6" />
            </span>
            <div>
              <p className="font-medium">Drag and drop a video here</p>
              <p className="mt-1 text-sm text-muted-foreground">MP4, MOV or WebM up to {MAX_UPLOAD_MB} MB. Uploads to your private storage.</p>
            </div>
            <Button onClick={() => input.current?.click()}>Choose file</Button>
          </>
        )}
        <input
          ref={input}
          type="file"
          accept="video/*"
          className="sr-only"
          aria-label="Choose a video file"
          onChange={(e) => {
            accept(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
  );

  const picker = (
    <Tabs value={mode} onValueChange={(v) => setMode(v as "file" | "link")} className="gap-4">
        <TabsList className="grid h-10 w-full grid-cols-2 bg-black/25 p-1 sm:w-80">
          <TabsTrigger value="file" disabled={importing}>
            <UploadCloud aria-hidden /> Upload file
          </TabsTrigger>
          <TabsTrigger value="link" disabled={uploading}>
            <Link2 aria-hidden /> Paste link
          </TabsTrigger>
        </TabsList>
        <TabsContent value="file">{dropZone}</TabsContent>
        <TabsContent value="link">
          <LinkImport onReady={onLinkReady} onSubmit={onLinkSubmit} busy={importing} initialUrl={(project?.link as { url?: string } | null)?.url ?? ""} />
        </TabsContent>
      </Tabs>
  );

  return (
    <GlassCard className="p-5 sm:p-6">
      <CardHeader icon={FileVideo} title="Source video" description="Paste a link or upload a video. The AI finds the best moments and makes them into Shorts, Reels and TikToks." />
      <div className="mt-5">
        {asset && !changing ? (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] sm:items-center">
            <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-black">
              {videoUrl ? (
                <video src={videoUrl} controls preload="metadata" className="aspect-video w-full">
                  <track kind="captions" />
                </video>
              ) : (
                <div className="grid aspect-video place-items-center text-sm text-muted-foreground">Loading preview…</div>
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" title={asset.file_name ?? ""}>
                {asset.file_name ?? project?.name}
              </p>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
                  <dt className="text-xs text-muted-foreground">Size</dt>
                  <dd className="mt-0.5 font-medium">{formatBytes(asset.size_bytes)}</dd>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
                  <dt className="text-xs text-muted-foreground">Length</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">{asset.duration_s ? formatDuration(asset.duration_s) : "Unknown"}</dd>
                </div>
              </dl>
              <Button variant="glass" size="sm" className="mt-3" onClick={() => setChanging(true)}>
                <Replace aria-hidden /> Use a different video
              </Button>
            </div>
          </div>
        ) : linkSource && project?.link && !changing ? (
          <LinkSourceCard link={project.link as unknown as LinkSource} fallbackTitle={project.name} onChange={() => setChanging(true)} />
        ) : project?.link && !asset && !importing && !linkSource ? (
          <div className="grid gap-4">
            <p className="rounded-xl border border-warning/25 bg-warning/[0.07] p-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{project.name}</span> is a linked video without a file yet. Import it from the link
              (if you own it or have permission) or upload your own copy.
            </p>
            {picker}
          </div>
        ) : (
          picker
        )}
      </div>
    </GlassCard>
  );
}

interface LinkSource {
  url: string;
  platform?: keyof typeof PLATFORM_LABEL;
  title?: string | null;
  thumbnail?: string | null;
  duration?: number | null;
  author?: string | null;
}

/** Source card for a project clipped from a link: the full video isn't stored, only its clips (and audio). */
function LinkSourceCard({ link, fallbackTitle, onChange }: { link: LinkSource; fallbackTitle: string; onChange: () => void }) {
  const long = (link.duration ?? 0) > 600;
  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] sm:items-center">
      <div className="relative aspect-video overflow-hidden rounded-xl border border-white/[0.08] bg-black">
        {link.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element -- platform thumbnails come from varying CDN hosts
          <img src={link.thumbnail} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center text-sm text-muted-foreground">No preview</div>
        )}
      </div>
      <div className="min-w-0">
        <p className="line-clamp-2 text-sm font-medium">{link.title || fallbackTitle}</p>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
            <dt className="text-xs text-muted-foreground">Platform</dt>
            <dd className="mt-0.5 font-medium">{link.platform ? PLATFORM_LABEL[link.platform] : "Link"}</dd>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
            <dt className="text-xs text-muted-foreground">Length</dt>
            <dd className="mt-0.5 font-medium tabular-nums">{link.duration ? formatDuration(link.duration) : "Checking…"}</dd>
          </div>
        </dl>
        {long && <p className="mt-2 text-xs text-muted-foreground">Long video — only the clips are saved, not the full stream.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="glass" size="sm" onClick={onChange}>
            <Replace aria-hidden /> Use a different video
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <a href={link.url} target="_blank" rel="noreferrer noopener">
              <ExternalLink aria-hidden /> Open original
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}
