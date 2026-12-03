import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { routeDecision } from "./route-decision";

// Next needs the matcher as a literal in proxy.ts, so read it from there (the real thing, not a copy).
const MATCHER_SOURCE = JSON.parse(/matcher:\s*\[(".*")\]/.exec(readFileSync("proxy.ts", "utf8"))![1]) as string;

describe("routeDecision", () => {
  it("shows signed-out visitors the landing page at /", () => {
    expect(routeDecision("/", "", false)).toEqual({ kind: "rewrite", to: "/welcome" });
  });

  it("keeps the dashboard at / for the signed-in owner", () => {
    expect(routeDecision("/", "", true)).toEqual({ kind: "next" });
  });

  it("serves /welcome to visitors and to the signed-in owner (to preview the landing page)", () => {
    expect(routeDecision("/welcome", "", false)).toEqual({ kind: "next" });
    expect(routeDecision("/welcome", "", true)).toEqual({ kind: "next" });
  });

  it("still sends signed-out deep links to login with next", () => {
    expect(routeDecision("/clipper", "?project=1", false)).toEqual({ kind: "redirect", to: "/login?next=%2Fclipper%3Fproject%3D1" });
  });

  it("has no sign-up page: /signup goes to login (owner-only workspace)", () => {
    expect(routeDecision("/signup", "", false)).toEqual({ kind: "redirect", to: "/login" });
    expect(routeDecision("/signup", "", true)).toEqual({ kind: "redirect", to: "/" });
  });

  it("keeps the auth pages rules", () => {
    expect(routeDecision("/login", "", true)).toEqual({ kind: "redirect", to: "/" });
    expect(routeDecision("/login", "", false)).toEqual({ kind: "next" });
  });
});

describe("proxy matcher", () => {
  const matches = (path: string) => new RegExp(`^${MATCHER_SOURCE}$`).test(path);

  it("skips static media so signed-out visitors can load it", () => {
    expect(matches("/showcase/a.mp4")).toBe(false);
    expect(matches("/showcase/a.webm")).toBe(false);
    expect(matches("/og.jpg")).toBe(false);
  });

  it("still runs on pages", () => {
    expect(matches("/")).toBe(true);
    expect(matches("/clipper")).toBe(true);
  });
});
