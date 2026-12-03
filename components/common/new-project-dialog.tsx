"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUIStore } from "@/stores/ui-store";
import { createProject } from "@/lib/data/projects";
import { useSettingsStore } from "@/stores/settings-store";
import type { AspectRatio, ProjectKind } from "@/lib/types";
import { PROJECT_KIND_META } from "./project-meta";
import { AspectPicker } from "./aspect-picker";

/** New projects are AI clip projects: the clipper is the only tool for now. */
const KIND: ProjectKind = "clip";

export function NewProjectDialog() {
  const open = useUIStore((s) => s.newProjectOpen);
  const setOpen = useUIStore((s) => s.setNewProject);
  const defaultAspect = useSettingsStore((s) => s.defaultAspect);
  const router = useRouter();

  const [name, setName] = useState("");
  const [aspect, setAspect] = useState<AspectRatio | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setName("");
    setAspect(null);
    setError(null);
  };

  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Give your project a name of at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      const project = await createProject({ name: trimmed, kind: KIND, aspect: aspect ?? defaultAspect });
      toast.success(`Created “${project.name}”`);
      setOpen(false);
      reset();
      router.push(`${PROJECT_KIND_META[KIND].href}?project=${project.id}`);
    } catch (err) {
      setError(err instanceof Error ? `Couldn't create the project: ${err.message}` : "Couldn't create the project.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogContent className="glass-strong sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-5" noValidate>
          <DialogHeader>
            <DialogTitle className="font-heading text-lg">New project</DialogTitle>
            <DialogDescription>Name your project, then add a video in the AI Video Clipper.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="np-name">Project name</Label>
            <Input
              id="np-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Podcast highlights — Ep. 43"
              aria-invalid={!!error}
              aria-describedby={error ? "np-name-error" : undefined}
              className="h-10"
              autoFocus
            />
            {error && (
              <p id="np-name-error" className="text-xs text-destructive">
                {error}
              </p>
            )}
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-medium">Aspect ratio</span>
            <AspectPicker value={aspect ?? defaultAspect} onChange={setAspect} />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating…" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
