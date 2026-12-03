"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Project } from "@/lib/types";

/**
 * Opens a project in the AI Video Clipper, which loads the project (and its media from
 * Supabase Storage) from the `project` query parameter.
 */
export function useOpenProject() {
  const router = useRouter();

  const openInClipper = (project: Pick<Project, "id" | "sourceAssetId" | "source">) => {
    if (!project.sourceAssetId && project.source?.type === "link") {
      toast.info("Upload the video file to clip it", {
        description: "Linked videos have no file in your storage yet. Paste the link again or upload your own copy in the clipper.",
      });
    }
    router.push(`/clipper?project=${project.id}`);
  };

  return { openInClipper };
}
