# Clipvella 3D Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public, 3D-animated landing page at `/` for signed-out visitors (portfolio showcase), while the signed-in owner still gets the dashboard at `/`.

**Architecture:** `proxy.ts` rewrites signed-out `/` to a new `/welcome` route outside the app shell. The page is static Server Components plus two client leaves: a React Three Fiber hero scene (dynamic, `ssr:false`) with a CSS-3D fallback, and Framer Motion scroll effects. Showcase clips are real Clipvella output from NASA public-domain footage, served from `public/showcase/`.

**Tech Stack:** Next.js 16 (App Router, `cacheComponents`), React, Tailwind + existing design tokens, Framer Motion (installed), `three` + `@react-three/fiber` (new), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-landing-page-design.md`

## Global Constraints

- Signups stay closed; header CTA is `Sign in` → `/login` only. No pricing/waitlist/contact form.
- No fake numbers, users, testimonials or AI results. Showcase = real Clipvella clips from NASA public-domain footage, with credit "Made with Clipvella from NASA public-domain footage".
- Footer text: "Built by Clipvella Team". No GitHub link (repo is private).
- Hero headline: "Long videos in. Viral shorts out." (copy polish allowed); primary button `See it work` scrolls to Showcase.
- Design system `design-system/clipvella/MASTER.md`: dark glass, `--violet #8B5CF6`, `--primary #7C3AED`, `--ice #38BDF8`, `--lavender #C4B5FD`, Space Grotesk + DM Sans, Lucide icons, no emoji, contrast ≥ 4.5:1, visible focus rings.
- Responsive checkpoints 375 / 768 / 1024 / 1440. `prefers-reduced-motion` → no 3D animation.
- 3D: DPR cap 1.5, pause when off-screen or tab hidden; fallback when no WebGL, reduced motion, `hardwareConcurrency <= 2` or `deviceMemory <= 2`.
- Showcase MP4s ≤ 3 MB each, 720×1280, muted, looping, `playsInline`, with poster JPGs.
- Read `node_modules/next/dist/docs/` before routing code (Next 16 differs from training data). Use UI UX Pro Max skill for UI choices.
- No Supabase calls and no new env vars on the landing page.

## Review Focus

1. Signed-in owner opening `/` → must still see the dashboard (not the landing page). Pinned in Task 1 test.
2. Signed-out visitor requesting `/showcase/*.mp4` or `/og.jpg` → file served, not redirected to `/login`. Pinned in Task 1 test.
3. Old/low-end phone or WebGL failure mid-render → page still readable with fallback, no blank hero. Pinned in Task 2 test + Task 4 error boundary.
4. Signed-out visitor deep-linking an app page (e.g. `/clipper`) → still redirected to `/login?next=…` (unchanged). Pinned in Task 1 test.
5. Phone at 375 px → no horizontal scroll, hero copy readable over the 3D scene. Checked in Task 3/4 browser verification (`scrollWidth === clientWidth`).

---

### Task 1: Route signed-out `/` to the landing page

**Files:**
- Create: `lib/supabase/route-decision.ts`, `lib/supabase/route-decision.test.ts`, `app/(marketing)/welcome/page.tsx` (placeholder `<h1>Clipvella</h1>` for now), `app/(marketing)/layout.tsx` (bare: no sidebar/topbar)
- Modify: `lib/supabase/proxy.ts` (use the decision), `proxy.ts` (matcher also skips `mp4|webm`)

**Interfaces:**
- Produces: `routeDecision(path: string, search: string, signedIn: boolean): { kind: "next" } | { kind: "redirect"; to: string } | { kind: "rewrite"; to: string }`

- [ ] **Step 1: Write failing tests** in `lib/supabase/route-decision.test.ts`:
  - `routeDecision("/", "", false)` → `{ kind: "rewrite", to: "/welcome" }`
  - `routeDecision("/", "", true)` → `{ kind: "next" }`
  - `routeDecision("/welcome", "", false)` → `{ kind: "next" }`; `routeDecision("/welcome", "", true)` → `{ kind: "redirect", to: "/" }`
  - `routeDecision("/clipper", "?project=1", false)` → `{ kind: "redirect", to: "/login?next=%2Fclipper%3Fproject%3D1" }`
  - `routeDecision("/login", "", true)` → `{ kind: "redirect", to: "/" }`; `routeDecision("/login", "", false)` → `{ kind: "next" }`
  - matcher: `new RegExp("^" + MATCHER_SOURCE + "$")` (export the source string from `proxy.ts` as `MATCHER_SOURCE` if needed, or test a copy in `route-decision.ts`) does **not** match `/showcase/a.mp4`, `/showcase/a.webm`, `/og.jpg`; does match `/` and `/clipper`.
- [ ] **Step 2:** `npx vitest run lib/supabase/route-decision.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `routeDecision`; `/welcome` joins the public paths. In `updateSession`, map `rewrite` to `NextResponse.rewrite(url)` copying refreshed cookies like the existing redirect helper. Add `mp4|webm` to the matcher's extension list.
- [ ] **Step 4:** Tests PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5:** Browser check on `npm run dev`: signed in, `/` shows dashboard. (Signed-out check happens in Task 6 with a private window / cleared cookies.)
- [ ] **Step 6:** Commit `feat(landing): public /welcome route; signed-out / rewrites to it`.

### Task 2: Hero render-mode decision

**Files:**
- Create: `lib/landing/hero-mode.ts`, `lib/landing/hero-mode.test.ts`

**Interfaces:**
- Produces: `heroMode(env: { webgl: boolean; reducedMotion: boolean; cores?: number; memoryGb?: number }): "webgl" | "css" | "static"` and `detectHeroEnv(): Parameters<typeof heroMode>[0]` (browser-only; reads `matchMedia`, `navigator.hardwareConcurrency`, `navigator.deviceMemory`, tries `canvas.getContext("webgl2") || getContext("webgl")`).

- [ ] **Step 1: Failing tests:** reducedMotion → `"static"`; no webgl → `"css"`; cores 2 → `"css"`; memoryGb 2 → `"css"`; cores 8 + memory 8 + webgl → `"webgl"`; cores/memory undefined + webgl → `"webgl"`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(landing): pick WebGL, CSS or static hero per device`.

### Task 3: Landing page sections (static)

**Files:**
- Create: `components/landing/landing-header.tsx`, `hero-copy.tsx`, `how-it-works.tsx` (client: Framer Motion 3D tilt-in cards), `showcase.tsx`, `features.tsx`, `built-with.tsx`, `landing-footer.tsx`, `lib/landing/content.ts` (all copy + feature list + showcase manifest `SHOWCASE: { src: string; poster: string; title: string }[]`)
- Modify: `app/(marketing)/welcome/page.tsx` (compose sections; `export const metadata` with title "Clipvella — AI video clipper", description, `openGraph.images: ["/og.jpg"]`)

**Interfaces:**
- Consumes: none. Produces: `<Showcase />` reads `SHOWCASE` (Task 5 fills real files); `<HeroCopy />` renders inside the hero section that Task 4's scene sits behind.

- [ ] **Step 1:** Build sections per spec order: Header · Hero (copy only + gradient backdrop) · How it works (① Paste a link ② AI finds the best moments — Whisper + Gemini ③ Ready-to-post shorts with captions) · Showcase (3 phone frames; `<video muted loop playsInline autoPlay preload="metadata" poster>`; until Task 5, `SHOWCASE` is empty and the section shows nothing) · Features (links up to 5-hour videos, AI highlight detection, auto captions with styles, 9:16 / 1:1 / 4:5 / 16:9, Editor, Caption Studio, Downloader) · Built with (Next.js, Supabase, Groq Whisper, Google Gemini, FFmpeg, Three.js) · Footer "Built by Clipvella Team".
- [ ] **Step 2:** Verify in browser (signed out, or temporarily visit `/welcome` signed out) at 375 and 1440: no horizontal scroll (`document.documentElement.scrollWidth === clientWidth`), focus rings visible on tab, `See it work` scrolls to `#showcase`.
- [ ] **Step 3:** `npx tsc --noEmit && npx eslint components/landing app/(marketing)` clean.
- [ ] **Step 4:** Commit `feat(landing): sections, copy and metadata`.

### Task 4: 3D hero scene + fallbacks

**Files:**
- Create: `components/landing/hero-scene.tsx` (R3F `<Canvas>`), `components/landing/hero-css.tsx` (CSS-3D version from the approved mockup `.superpowers/brainstorm/*/content/hero-3d-concepts.html`, concept A), `components/landing/hero-stage.tsx` (client: runs `detectHeroEnv` → `heroMode`, renders scene / CSS / static gradient; `next/dynamic(() => import("./hero-scene"), { ssr: false })`; error boundary falls back to CSS)
- Modify: `package.json` (`three`, `@react-three/fiber`; `@types/three` dev), hero section in `app/(marketing)/welcome/page.tsx`

**Interfaces:**
- Consumes: `heroMode`, `detectHeroEnv` (Task 2).

- [ ] **Step 1:** `npm i three @react-three/fiber && npm i -D @types/three`.
- [ ] **Step 2:** Scene: curved strip of ~14 frame planes scrolling sideways (emissive violet/navy gradients), a glowing vertical ice-blue scanner line, and 3 rounded vertical "phone" cards (caption text drawn on a `CanvasTexture`: "WAIT FOR IT", "BEST MOMENT", "NO WAY") that emerge from the strip and float toward the camera in a loop. Ambient + two point lights (violet, ice). Pointer parallax on desktop. `dpr={[1, 1.5]}`, `frameloop` set to `"never"` when the hero is not intersecting (IntersectionObserver) or `document.hidden`.
- [ ] **Step 3:** Browser verify at 1440 and 375: scene animates, copy readable, `read_console_messages` has no errors; emulate reduced motion → static hero; force `heroMode` to `"css"` (temporary query `?hero=css` handled in `hero-stage.tsx`, kept for testing) → CSS version renders.
- [ ] **Step 4:** `npx tsc --noEmit`, `npx vitest run`, `npx eslint components/landing` clean.
- [ ] **Step 5:** Commit `feat(landing): 3D hero (Three.js) with CSS and static fallbacks`.

### Task 5: Real NASA showcase clips

**Files:**
- Create: `public/showcase/clip-1.mp4`…`clip-3.mp4`, `clip-1.jpg`…`clip-3.jpg`, `public/og.jpg` (1200×630 screenshot of the hero)
- Modify: `lib/landing/content.ts` (`SHOWCASE` entries with titles from the clips)

- [ ] **Step 1:** With the worker running, paste a NASA public-domain video link (official NASA YouTube channel upload, NASA-produced footage, 10–60 min) into the Clipper and Generate clips (Auto length, 9:16, subtitles on).
- [ ] **Step 2:** Download 3 ready clips (Clipper "Download"), re-encode for web: `ffmpeg -i in.mp4 -t 20 -vf scale=720:1280 -c:v libx264 -preset slow -crf 28 -c:a aac -b:a 96k -movflags +faststart clip-N.mp4`; poster `ffmpeg -ss 1 -i clip-N.mp4 -frames:v 1 -q:v 4 clip-N.jpg`. Each mp4 ≤ 3 MB (raise CRF if not).
- [ ] **Step 3:** Fill `SHOWCASE`; browser check videos autoplay muted on 375 and 1440; credit line visible.
- [ ] **Step 4:** Commit `feat(landing): real NASA showcase clips made with Clipvella`.

### Task 6: Verify, commit pending work, deploy

- [ ] **Step 1:** Full checks: `npx vitest run`, `npx tsc --noEmit`, `npx eslint --ignore-pattern "worker/**"`, `npm run build`, worker `uv run pytest -q`.
- [ ] **Step 2:** Signed-out check (clear cookies in the pane): `/` shows landing, `/clipper` redirects to `/login?next=%2Fclipper`, `/showcase/clip-1.mp4` returns the video; signed-in: `/` shows dashboard.
- [ ] **Step 3:** Commit the earlier uncommitted worker change (background uploads overlapping the next clip's encode, 98 tests) as its own commit, then push `master`.
- [ ] **Step 4:** `vercel deploy --prod`; verify `https://clipvella.vercel.app/` signed out on phone size.
