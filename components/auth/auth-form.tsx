"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { safeNext } from "@/lib/safe-next";

/** Maps Supabase auth errors to plain-language messages. */
export function authMessage(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("signups not allowed") || m.includes("signup is disabled")) return "Sign-ups are closed for this workspace.";
  if (m.includes("invalid login credentials")) return "That email and password don't match an account.";
  if (m.includes("already registered") || m.includes("already been registered")) return "An account with this email already exists. Log in instead.";
  if (m.includes("email not confirmed")) return "Confirm your email first, or turn off email confirmation in Supabase.";
  if (m.includes("rate limit")) return "Too many attempts. Wait a minute and try again.";
  return `Couldn't log in: ${raw}`;
}

/** Owner sign-in. Sign-ups are closed (the block_extra_signups trigger refuses any second account). */
export function AuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Use at least 8 characters for the password.");
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) return setError(authMessage(err.message));
    if (!data.session) return setError("Couldn't log in. Try again.");
    router.replace(safeNext(params.get("next")));
    router.refresh();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-11"
          required
        />
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy}>
        {busy && <Loader2 aria-hidden className="animate-spin" />}
        Log in
      </Button>
      <p className="text-center text-xs text-muted-foreground">Private workspace. Sign-ups are closed.</p>
    </form>
  );
}
