import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { routeDecision } from "./route-decision";

/**
 * Refreshes the Supabase session cookie on every request and gates the app:
 * signed-out visitors see the landing page at / and go to /login elsewhere; signed-in visitors skip the auth pages.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // getClaims verifies the JWT; do not put code between client creation and this call.
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims?.sub;
  const decision = routeDecision(request.nextUrl.pathname, request.nextUrl.search, signedIn);
  if (decision.kind === "next") return response;

  const url = new URL(decision.to, request.url);
  const next = decision.kind === "redirect" ? NextResponse.redirect(url) : NextResponse.rewrite(url);
  // keep refreshed auth cookies on the redirect / rewrite
  response.cookies.getAll().forEach((c) => next.cookies.set(c));
  return next;
}
