"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { JobProgress } from "@/components/common/job-progress";
import { GlassCard } from "@/components/common/page";
import { useSettingsStore } from "@/stores/settings-store";
import { useClipperStore } from "@/stores/clipper-store";
import { createClient } from "@/lib/supabase/client";
import { createProject, deleteProject, getProjectRow, getSignedUrl, updateProject, type AssetRow, type ProjectRow } from "@/lib/data/projects";
import { parseVideoLink, type ResolvedMedia } from "@/lib/platforms";
import { createJob, latestJob, useJob } from "@/lib/data/jobs";
import { listClips, useClipsRealtime } from "@/lib/data/clips";
import { useQuery } from "@/lib/data/use-query";
import { uploadVideo } from "@/lib/upload";
import { CAPTION_TEMPLATES, DEFAULT_CAPTION_STYLE } from "@/lib/sample-data";
import type { AspectRatio, CaptionStyle } from "@/lib/types";
import type { Json } from "@/lib/database.types";
import { aspectFromSize } from "@/components/common/media";
import { SourcePanel } from "./source-panel";
import { ClipSettings } from "./clip-settings";
import { ClipResults } from "./clip-results";

export function ClipperWorkspace() {
  const router = useRouter();
  const projectId = useSearchParams().get("project");
  const settings = useClipperStore();
  const defaults = useSettingsStore();

  // Loaded state is tagged with the project id it belongs to, so switching projects never shows stale data.
  const [loaded, setLoaded] = useState<{ id: string; project: ProjectRow | null; asset: AssetRow | null; videoUrl: string | null; linkSource: boolean }>({
    id: "",
    project: null,
    asset: null,
    videoUrl: null,
    linkSource: false,
  });
  const [jobFor, setJobFor] = useState<{ id: string; jobId: string | null }>({ id: "", jobId: null });
  const current = projectId && loaded.id === projectId ? loaded : null;
  const project = current?.project ?? null;
  const asset = current?.asset ?? null;
  const videoUrl = current?.videoUrl ?? null;
  const linkSource = !!current?.linkSource && !asset;
  const jobId = projectId && jobFor.id === projectId ? jobFor.jobId : null;
  const setJobId = (id: string | null) => projectId && setJobFor({ id: projectId, jobId: id });
  const [importFor, setImportFor] = useState<{ id: string; jobId: string | null }>({ id: "", jobId: null });
  const importJobId = projectId && importFor.id === projectId ? importFor.jobId : null;
  const [startingImport, setStartingImport] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const job = useJob(jobId);
  // reload when a clipping job finishes: a short link import attaches its video, a long one fills in title/length
  const jobDone = job?.status === "succeeded";
  const importJob = useJob(importJobId);
  const importDone = importJob?.status === "succeeded";
  const importing = startingImport || importJob?.status === "queued" || importJob?.status === "running";
  const clipsQuery = useQuery(() => (projectId ? listClips(projectId) : Promise.resolve([])), [projectId]);
  useClipsRealtime(projectId);

  // apply workspace defaults from Settings once the profile is loaded
  const setClipper = settings.set;
  useEffect(() => {
    if (!defaults.loaded) return;
    setClipper({ aspect: defaults.defaultAspect, clipLength: defaults.defaultClipLength, autoSubtitles: defaults.autoCaptions, subtitleLanguage: defaults.captionLanguage });
  }, [defaults.loaded, defaults.defaultAspect, defaults.defaultClipLength, defaults.autoCaptions, defaults.captionLanguage, setClipper]);

  // load the project, its source video and its latest clipping job
  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    (async () => {
      try {
        const p = await getProjectRow(projectId);
        const [clipJob, linkJob] = await Promise.all([latestJob(projectId, "analyze_and_clip"), latestJob(projectId, "clip_link")]);
        // show whichever clipping run is newest
        const last = [clipJob, linkJob].filter(Boolean).sort((a, b) => Date.parse(b!.created_at) - Date.parse(a!.created_at))[0] ?? null;
        const lastImport = p.source_asset_id ? null : await latestJob(projectId, "import_url");
        let a: AssetRow | null = null;
        let url: string | null = null;
        if (p.source_asset_id) {
          const res = await createClient().from("media_assets").select("*").eq("id", p.source_asset_id).single();
          if (res.error) throw res.error;
          a = res.data;
          url = await getSignedUrl(a.bucket, a.path);
        }
        if (!alive) return;
        setLoaded({ id: projectId, project: p, asset: a, videoUrl: url, linkSource: !!linkJob });
        setJobFor({ id: projectId, jobId: last?.id ?? null });
        setImportFor({ id: projectId, jobId: lastImport?.id ?? null });
      } catch (e) {
        toast.error("Couldn't open that project", { description: e instanceof Error ? e.message : undefined });
      }
    })();
    return () => {
      alive = false;
    };
    // importDone / jobDone: reload once the worker has attached the video or finished clipping
  }, [projectId, importDone, jobDone]);


  const onFile = async (file: File) => {
    setUploadPct(0);
    try {
      const up = await uploadVideo(file, { onProgress: setUploadPct });
      if (project && !project.source_asset_id && (project.kind === "clip" || project.kind === "import")) {
        await updateProject(project.id, { source_asset_id: up.asset.id, thumbnail_asset_id: up.thumbnail?.id ?? null, status: "ready" });
        setLoaded({ id: project.id, project: { ...project, source_asset_id: up.asset.id }, asset: up.asset, videoUrl: await getSignedUrl(up.asset.bucket, up.asset.path), linkSource: false });
      } else {
        const p = await createProject({
          name: file.name.replace(/\.[^.]+$/, "").slice(0, 200) || "New clip project",
          kind: "clip",
          aspect: aspectFromSize(up.info.width, up.info.height),
          sourceAssetId: up.asset.id,
          thumbnailAssetId: up.thumbnail?.id ?? null,
          status: "ready",
        });
        router.replace(`/clipper?project=${p.id}`);
      }
      toast.success("Video uploaded");
    } catch (e) {
      toast.error("Upload failed", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setUploadPct(null);
    }
  };

  // Paste link → Generate clips: one clip_link job downloads (all of a short video, or only audio + the chosen moments of a long one) and clips it.
  const onLink = async (url: string, meta: ResolvedMedia | null) => {
    const parsed = parseVideoLink(url);
    if (!parsed.ok) return void toast.error(parsed.message);
    setStartingImport(true);
    let created: ProjectRow | null = null;
    try {
      const link = { url: parsed.url, platform: parsed.platform, title: meta?.title ?? null, thumbnail: meta?.thumbnail ?? null, author: meta?.author ?? null };
      const reuse = project && !project.source_asset_id && (project.kind === "clip" || project.kind === "import");
      const target =
        reuse && project
          ? project
          : (created = await createProject({ name: (meta?.title || "Importing video…").slice(0, 200), kind: "clip", aspect: settings.aspect, status: "processing", link }));
      if (reuse && project) await updateProject(project.id, { link }, { silent: true });
      const res = await createJob("clip_link", { project_id: target.id, url: parsed.url, rights_confirmed: true, ...clipSettings() });
      if (!res.ok) {
        if (created) await deleteProject(created.id).catch(() => undefined);
        toast.error("Couldn't start clipping", { description: res.message });
        return;
      }
      if (created) router.replace(`/clipper?project=${created.id}`);
      else {
        setLoaded((l) => (l.id === target.id ? { ...l, project: { ...l.project!, link }, linkSource: true } : l));
        setJobId(res.job.id);
      }
    } catch (e) {
      toast.error("Couldn't start clipping", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setStartingImport(false);
    }
  };

  const captionStyle = () => {
    const tpl = CAPTION_TEMPLATES.find((t) => t.id === settings.subtitleTemplate);
    return { ...DEFAULT_CAPTION_STYLE, ...(tpl?.style ?? {}) };
  };

  const clipSettings = () => ({
    count: settings.clipCount,
    length: settings.clipLength,
    aspect: settings.aspect,
    subtitles: settings.autoSubtitles,
    language: settings.subtitleLanguage,
    caption_style: settings.autoSubtitles ? captionStyle() : null,
  });

  // the link typed in the Paste link field (null when empty / invalid / refused)
  const [pendingLink, setPendingLink] = useState<{ url: string; meta: ResolvedMedia | null } | null>(null);
  const onLinkReady = useCallback((l: { url: string; meta: ResolvedMedia | null } | null) => setPendingLink(l), []);

  const generate = async () => {
    const linkUrl = (project?.link as { url?: string } | null)?.url;
    // a new link in the field: clip it (new project, or this one if it has no video yet)
    if (pendingLink && !(linkSource && pendingLink.url === linkUrl)) return onLink(pendingLink.url, pendingLink.meta);
    if (!project) return;
    const res = asset
      ? await createJob("analyze_and_clip", { project_id: project.id, asset_id: asset.id, ...clipSettings() })
      : linkSource && linkUrl
        ? await createJob("clip_link", { project_id: project.id, url: linkUrl, rights_confirmed: true, ...clipSettings() })
        : null;
    if (!res) return;
    if (!res.ok) {
      toast.error("Couldn't start clipping", { description: res.message });
      return;
    }
    setJobId(res.job.id);
    if (res.reused) toast.info("This video is already being processed");
  };

  // the caption style last used on this project (set by generation or the clip caption editor) wins over the panel template
  const savedCaptionStyle = ((project?.settings as { clipper?: { caption_style?: Partial<CaptionStyle> | null } } | null)?.clipper?.caption_style) ?? null;
  const clipCaptionStyle = savedCaptionStyle ?? (settings.autoSubtitles ? captionStyle() : null);
  const saveCaptionStyle = async (style: CaptionStyle) => {
    if (!project) return;
    const prev = (project.settings ?? {}) as { [key: string]: Json | undefined };
    const clipper = (prev.clipper ?? {}) as { [key: string]: Json | undefined };
    const next = { ...prev, clipper: { ...clipper, caption_style: style as unknown as Json, subtitles: true } };
    await updateProject(project.id, { settings: next }, { silent: true });
    setLoaded((l) => (l.id === project.id && l.project ? { ...l, project: { ...l.project, settings: next } } : l));
  };

  const busy = !!job && (job.status === "queued" || job.status === "running");
  const clips = clipsQuery.data ?? [];
  const aspect = (((project?.settings as { clipper?: { aspect?: string } } | null)?.clipper?.aspect as AspectRatio | undefined) ?? settings.aspect) as AspectRatio;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="grid min-w-0 content-start gap-6">
        <SourcePanel
          project={project}
          asset={asset}
          videoUrl={videoUrl}
          uploadPct={uploadPct}
          onFile={(f) => void onFile(f)}
          onLinkReady={onLinkReady}
          onLinkSubmit={() => void generate()}
          importing={importing}
          linkSource={linkSource}
          key={project?.id ?? "none"}
        />
        {importJob && !asset && (
          <GlassCard className="p-5">
            <h2 className="mb-3 text-[15px] font-semibold">Importing from link</h2>
            <JobProgress
              job={importJob}
              onRetry={() => {
                const url = (project?.link as { url?: string } | null)?.url;
                if (url) void onLink(url, null);
              }}
              className="border-0 bg-transparent p-0"
            />
          </GlassCard>
        )}
        {job && (
          <GlassCard className="p-5">
            <h2 className="mb-3 text-[15px] font-semibold">AI analysis</h2>
            <JobProgress job={job} onRetry={() => void generate()} className="border-0 bg-transparent p-0" />
          </GlassCard>
        )}
        <ClipResults
          clips={clips}
          aspect={aspect}
          subtitles={!!savedCaptionStyle || settings.autoSubtitles}
          captionStyle={clipCaptionStyle}
          loading={clipsQuery.loading}
          onSaveCaptionStyle={saveCaptionStyle}
        />
      </div>
      <div className="min-w-0 xl:sticky xl:top-22 xl:self-start">
        <ClipSettings
          onGenerate={() => void generate()}
          busy={busy || importing}
          canGenerate={(!!asset || linkSource || !!pendingLink) && uploadPct === null && !importing}
          hasClips={clips.length > 0}
          disabledReason={uploadPct !== null ? "Waiting for the upload to finish." : importing ? "Waiting for the import to finish." : "Paste a link or upload a video first."}
        />
      </div>
    </div>
  );
}
