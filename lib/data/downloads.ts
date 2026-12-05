"use client";

import { createClient } from "@/lib/supabase/client";
import type { ResolveResponse } from "@/lib/platforms";

/** Calls the resolve-link Edge Function (public oEmbed metadata, signed-in users only). */
export async function resolveLink(url: string): Promise<ResolveResponse> {
  const { data, error } = await createClient().functions.invoke<ResolveResponse>("resolve-link", { body: { url } });
  if (data) return data;
  // Non-2xx responses carry the JSON body on error.context
  const ctx = (error as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === "function") {
    try {
      return (await ctx.json()) as ResolveResponse;
    } catch {
      /* fall through */
    }
  }
  return { ok: false, code: "upstream_error", message: error?.message ?? "Couldn't reach the link checker." };
}
