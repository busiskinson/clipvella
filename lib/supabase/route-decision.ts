/** Where a request goes, before any page renders (used by proxy.ts via updateSession). */
export type RouteDecision = { kind: "next" } | { kind: "redirect"; to: string } | { kind: "rewrite"; to: string };

const AUTH_PATHS = ["/login", "/signup"];
/** Owner-only workspace: there is no sign-up page any more. */
const SIGNUP_PATH = "/signup";
/** Public landing page; visitors see it at "/" (rewritten), so the owner never needs it. */
export const LANDING_PATH = "/welcome";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

export function routeDecision(path: string, search: string, signedIn: boolean): RouteDecision {
  const isAuth = AUTH_PATHS.some((p) => under(path, p));
  if (!signedIn && under(path, SIGNUP_PATH)) return { kind: "redirect", to: "/login" };
  const isLanding = under(path, LANDING_PATH);
  // The owner can still open /welcome to preview the public landing page.
  if (signedIn) return isAuth ? { kind: "redirect", to: "/" } : { kind: "next" };
  if (path === "/") return { kind: "rewrite", to: LANDING_PATH };
  if (isAuth || isLanding) return { kind: "next" };
  return { kind: "redirect", to: `/login?next=${encodeURIComponent(path + search)}` };
}
