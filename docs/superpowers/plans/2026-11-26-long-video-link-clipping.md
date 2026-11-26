# Long-video link clipping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Paste a TikTok / YouTube / Facebook link (including finished livestreams up to 3 h). The source is validated, then one job turns it into up to 20 captioned 1080-wide Shorts that can be previewed, edited, downloaded and kept in My Projects.

**Architecture:** Two new job types run on the local worker:
- `check_link`: metadata only, a few seconds.
- `clip_link`: the full pipeline.

Videos of 10 minutes or less reuse today's full import plus analyze. Longer videos go audio-first: download audio → Whisper (chunked, waits out free-tier limits) → Gemini over transcript windows → download only the chosen sections → render. The audio is stored as an `audio` asset under the project prefix, so clips and transcripts keep their NOT NULL references and restarts can resume.

**Tech Stack:** Python 3.12 worker (yt-dlp, FFmpeg, httpx, pytest); Supabase (Postgres enum migration, Deno Edge Function `create-job`); Next.js 16 client components; Vercel.

**Spec:** `docs/superpowers/specs/2026-11-26-long-video-link-clipping-design.md`

## Global Constraints

- Max import length: `WORKER_MAX_IMPORT_MINUTES`, default **180**. Short path when duration ≤ **600 s**.
- Refuse `live_status` in `is_live`, `is_upcoming`, `post_live`. Allow `was_live` / `not_live`.
- Keep the existing guardrails unchanged:
  - supported platforms only (`check_link` in `import_url.py`);
  - `rights_confirmed` must be `true`;
  - no private, login-only, paid or DRM videos;
  - no cookies.
- Audio asset path: `{uid}/projects/{projectId}/audio/source.ogg`, bucket `media`, kind `audio`, 16 kHz mono Opus 24 kbps.
- Section downloads are padded **±2 s**, at height ≤ **1080**. Render size stays `OUTPUT_SIZE` (1080 × 1920 for 9:16).
- Groq 429: wait for `retry-after`, reporting `Waiting for the free transcription limit — resumes around HH:MM`. Give up after **5400 s** of total waiting with the plain message `Groq's free transcription limit was reached. Try again later.`
- Gemini windows: **1800 s** of transcript each.
- Storage check before each clip upload against `STORAGE_LIMIT_BYTES` (default 1073741824). On failure, show exactly `Storage is full — delete old projects to save more clips`.
- Clip length values: `auto | 30 | 60 | 90`, with targets `auto` = 15–60 s, `30` = 25–35, `60` = 55–65, `90` = 85–95. The legacy values `15-30 | 30-60 | 60-90` map to `30 | 60 | 90`.
- Clip count: 1–20 (UI slider 3–20).
- UI copy, exactly:
  - long-project note: "Long video — only the clips are saved, not the full stream."
  - button: "Get clips".
- UI work goes through the `ui-ux-pro-max` skill and `design-system/clipvella/MASTER.md`. Never show fake progress.
- Worker commands run from `worker/`, with `export PATH="$LOCALAPPDATA/Microsoft/WinGet/Links:$PATH"` for FFmpeg.

## Review Focus

1. **Worker restarted mid-job** (attempts > 1): resume reuses the stored audio and transcript and keeps `ready` clips. It must not re-download, re-transcribe or delete clips → test in Task 7.
2. **Groq returns 429 with a long `retry-after`** (for example 1800 s): the job waits and keeps heartbeating instead of failing after 3 tries → test in Task 3.
3. **Storage fills up in the middle of a run:** clips saved so far stay `ready`, the rest fail with the storage message, and the job succeeds if at least one clip was saved → test in Task 6.
4. **A moment near the very start or end of the video:** padding never asks for negative times or times past the duration, and captions line up after the section offset → test in Task 6.
5. **The old `length` values `"15-30"` etc. still arrive** (saved defaults, old jobs): they keep working → test in Task 2.

---

### Task 1: Job types and config

**Files:**
- Create: `supabase/migrations/20261126000003_link_clip_jobs.sql`
- Modify: `lib/database.types.ts` (the `job_type` union)
- Modify: `worker/clipvella_worker/pipelines/import_url.py` (`max_import_seconds` default)
- Modify: `worker/.env.example`, `worker/README.md`
- Test: `worker/tests/test_import.py`

**Interfaces:**
- Produces: job types `check_link`, `clip_link`; `max_import_seconds()` default 10800.

- [ ] **Step 1:** Change `test_guardrails_refuse_before_downloading`'s long case to `({**INFO, "duration": 181 * 60}, "longer than 180 minutes")`. Add `test_ended_livestream_is_allowed` with `live_status: "was_live"`: `check_info` raises nothing.
- [ ] **Step 2:** Run `uv run pytest -q tests/test_import.py`. Expected: FAIL on 180.
- [ ] **Step 3:** Set the default to `"180"`. The migration is `alter type public.job_type add value if not exists 'check_link'; ... 'clip_link';`. Apply it with the Supabase MCP `apply_migration` (project `wtobecjnjmhovvpwdcic`). Add both values to the TS union. Document `WORKER_MAX_IMPORT_MINUTES=180`.
- [ ] **Step 4:** Run `uv run pytest -q tests/test_import.py`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(db): check_link and clip_link job types; 3-hour import limit`.

### Task 2: Clip length targets and 20 clips

**Files:**
- Modify: `worker/clipvella_worker/pipelines/clips.py` (`LENGTH_RANGE`)
- Modify: `supabase/functions/create-job/index.ts`
- Modify: `stores/clipper-store.ts`, `stores/settings-store.ts`, `components/clipper/clip-settings.tsx`, `components/settings/settings-view.tsx` (if it lists lengths)
- Test: `worker/tests/test_pipelines.py`

**Interfaces:**
- Produces:
  - `length_range(value: str | None) -> tuple[float, float]` in `clips.py` (legacy-aware);
  - TS `type ClipLength = "auto" | "30" | "60" | "90"`;
  - `normalizeClipLength(v: string): ClipLength` in `stores/clipper-store.ts`.

- [ ] **Step 1:** Add `test_length_targets_and_legacy_values`:
  ```python
  assert length_range("60") == (55.0, 65.0)
  assert length_range("60-90") == (85.0, 95.0)
  assert length_range(None) == (15.0, 60.0)
  ```
- [ ] **Step 2:** Run it. Expected: FAIL (`length_range` is not defined).
- [ ] **Step 3:** Implement `length_range` and use it in `run_analyze`.
  - In `create-job`, accept `auto | 30 | 60 | 90` plus the legacy values, and normalise legacy values to the new ones in the stored input. Count is `1–20`.
  - In the UI, the Segmented options are Auto / ~30s / ~60s / ~90s and the slider max is 20. Persisted legacy values go through `normalizeClipLength`.
- [ ] **Step 4:** Run `uv run pytest -q` and `npx tsc --noEmit -p .`. Expected: PASS, with no TS errors.
- [ ] **Step 5:** Commit: `feat(clipper): ~30/~60/~90 s clip targets and up to 20 clips`.

### Task 3: Groq free-tier waits

**Files:**
- Modify: `worker/clipvella_worker/ai/groq_whisper.py`
- Test: `worker/tests/test_foundation.py`

**Interfaces:**
- Produces: `GroqWhisper(model, api_key=None, client=None, sleep=time.sleep, max_wait_s=5400.0)`; the attribute `on_wait: Callable[[float], None] | None`, called with the seconds about to be waited (pipelines set it to report progress); `QuotaExhausted(RuntimeError)`.

- [ ] **Step 1:** Add `test_groq_waits_out_long_rate_limit`. Use an httpx MockTransport that returns 429 `retry-after: 1800` twice, then 200. Record the fake `sleep` calls: they equal `[1800.0, 1800.0]`, `on_wait` received `[1800.0, 1800.0]`, and the transcript is returned. Add `test_groq_gives_up_after_max_wait`: 429 `retry-after: 3000` every time, `max_wait_s=5400`, and `QuotaExhausted` is raised with the message `Groq's free transcription limit was reached. Try again later.` after waiting at most 5400 s in total.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Replace the 3-attempt loop with total-wait accounting. Short retries with no header use 2, 4, 8 s.
- [ ] **Step 4:** Run `uv run pytest -q tests/test_foundation.py`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): wait out Groq free-tier limits instead of failing`.

### Task 4: Fetcher — audio only, sections, quick check

**Files:**
- Modify: `worker/clipvella_worker/media/fetch.py`
- Modify: `worker/clipvella_worker/pipelines/import_url.py` (export the reasons)
- Create: `worker/clipvella_worker/pipelines/check_link.py`
- Test: `worker/tests/test_link_clip.py` (new)

**Interfaces:**
- Produces:
  - `YtDlpFetcher.download_audio(url, workdir, progress) -> Path`;
  - `YtDlpFetcher.download_section(url, start: float, end: float, workdir: Path, max_height: int = 1080) -> Path`;
  - pure builders `audio_options(workdir) -> dict` and `section_options(start, end, workdir, max_height) -> dict`;
  - `refusal_reason(info: dict) -> str | None` in `import_url.py` (`check_info` raises `RuntimeError(refusal_reason(info))`);
  - `check_link.run(job, ctx, deps) -> dict` returning `{"ok": bool, "reason": str|None, "title", "duration", "channel", "thumbnail", "live_status", "long": bool}`.

- [ ] **Step 1:** Write the tests:
  - `test_section_options_pad_and_clamp`: `section_options(1.0, 31.0, p, 1080)` has `download_ranges` producing `[{"start_time": 0.0, "end_time": 33.0}]` (start clamped at 0) and a format string containing `height<=1080`.
  - `test_audio_options_audio_only`: the format starts with `bestaudio`.
  - `test_check_link_reports_reason_without_failing`: with a `FakeFetcher` whose info is `live_status: "is_live"`, the output is `ok` False and its reason contains "Live streams".
  - `test_check_link_ok_for_ended_stream`: with `was_live` and duration 7200, the output is `ok` True and `long` True.
- [ ] **Step 2:** Run `uv run pytest -q tests/test_link_clip.py`. Expected: FAIL.
- [ ] **Step 3:** Implement the builders with `yt_dlp.utils.download_range_func(None, [(s, e)])` and `force_keyframes_at_cuts: True`. Audio postprocessing produces the Opus 24 kbps mono 16 kHz file via `ffmpeg.extract_audio`. `check_link.run` probes, applies `refusal_reason`, and never raises for a refusal (the job succeeds with `ok: False`).
- [ ] **Step 4:** Run `uv run pytest -q tests/test_link_clip.py`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): audio-only and section downloads; check_link job`.

### Task 5: Windowed highlights

**Files:**
- Modify: `worker/clipvella_worker/highlights.py`
- Test: `worker/tests/test_highlights.py`

**Interfaces:**
- Consumes: `HighlightModel.find_moments`, `validate_moments`.
- Produces: `find_moments_windowed(model, transcript, duration, speech, count, min_len, max_len, window_s=1800.0) -> list[Moment]`.

- [ ] **Step 1:** Add `test_windowed_asks_each_window_and_keeps_best`.
  - Setup: a 5400 s transcript with one segment every 60 s, and a fake model that records the windows it gets (first and last segment time). It returns one moment per call, at window start + 100 s, with score = window index × 10.
  - Assert: there are 3 calls; their segment ranges fall within [0,1800), [1800,3600) and [3600,5400); with `count=2`, the result is the two highest-scored moments, non-overlapping and sorted by score.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement it.
  - Slice `transcript.segments`/`words` into each window (keeping absolute times) and ask for `ceil(count * 1.5 / n) + 1` per window.
  - Collect all raw moments, then run a single `validate_moments(raw, duration, speech, [], count, min_len, max_len)`.
  - Transcripts no longer than one window use one call.
- [ ] **Step 4:** Run `uv run pytest -q tests/test_highlights.py`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): highlight search over long transcripts in 30-minute windows`.

### Task 6: Render from a section, storage guard

**Files:**
- Modify: `worker/clipvella_worker/pipelines/clips.py` (`_render_one`)
- Modify: `worker/clipvella_worker/pipelines/common.py`
- Modify: `worker/clipvella_worker/db.py`
- Test: `worker/tests/test_pipelines.py`

**Interfaces:**
- Produces:
  - `_render_one(deps, ctx, clip, src, info, aspect, words, style, src_offset: float = 0.0)` — `src` starts at `src_offset` seconds of the original timeline;
  - `class StorageFull(RuntimeError)` and `ensure_space(deps, owner_id: str, incoming_bytes: int) -> None` in `common.py`;
  - `Db.owner_storage_bytes(owner_id) -> int`, which `FakeDb` mirrors.

- [ ] **Step 1:** Write the tests:
  - `test_render_from_offset_section`: the source is the 6 s test video treated as offset 100.0, and the clip is 101.0–104.0. The output lasts about 3 s, and the ASS captions use words at 101.2 shifted to 1.2.
  - `test_storage_full_stops_upload`: `FakeDb.owner_storage_bytes` returns limit − 10, so `ensure_space` raises `StorageFull("Storage is full — delete old projects to save more clips")`, and `_render_one` uploads nothing.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement them.
  - Cut at `start - src_offset`. Caption words still use `offset=clip["start_s"]` (absolute).
  - `ensure_space` sums `media_assets.size_bytes` for the owner and compares against `STORAGE_LIMIT_BYTES`. Call it with the rendered file's size before the video upload.
  - In `run_analyze`'s per-clip loop: on `StorageFull`, mark this clip and all remaining clips failed with its message, then stop rendering.
- [ ] **Step 4:** Run `uv run pytest -q tests/test_pipelines.py`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): render clips from downloaded sections; stop cleanly when storage is full`.

### Task 7: `clip_link` pipeline (short and long paths, resume)

**Files:**
- Create: `worker/clipvella_worker/pipelines/clip_link.py`
- Modify: `worker/clipvella_worker/pipelines/import_url.py` (extract `import_full(deps, ctx, owner, project_id, url, info) -> dict`, returning the asset row)
- Modify: `worker/clipvella_worker/pipelines/clips.py` (extract `analyze_local(deps, ctx, owner, project_id, asset_id, src, info, settings: dict) -> dict` out of `run_analyze`)
- Modify: `worker/clipvella_worker/loop.py` (`settle_job`), `worker/clipvella_worker/__main__.py` (register `check_link`, `clip_link`)
- Test: `worker/tests/test_link_clip.py`

**Interfaces:**
- Consumes: Tasks 3–6.
- Produces: `clip_link.run(job, ctx, deps) -> {"clips": int, "failed": int, "duration": float, "long": bool}`. Job input: `{project_id, url, platform, rights_confirmed, count, length, aspect, subtitles, language, caption_style}`.

- [ ] **Step 1:** Write the tests. They use the fakes from `test_import.py` and `test_pipelines.py`, plus a `FakeLinkFetcher` whose `download_audio` writes a short Opus file made from the test video and whose `download_section` copies the test video.
  - `test_short_link_imports_then_clips`: duration 6 → the project has a `source_asset_id` and at least 1 ready clip.
  - `test_long_link_audio_first`:
    - Setup: duration 3600 (with the fake probe reporting 3600 while the files are short; patch `ffmpeg.probe` where needed).
    - Assert: an `audio` asset exists at `u1/projects/{pid}/audio/source.ogg`; there's no `projects.source_asset_id`; one `download_section` call per moment; the clips are ready with `source_asset_id` = the audio asset.
  - `test_resume_skips_finished_work`: `attempts: 2`, with an existing audio asset, a transcript and 1 ready clip. `download_audio` and `transcribe` aren't called, and the ready clip keeps its id.
  - `test_regenerate_reuses_transcript`: `attempts: 1`, with an existing audio asset and a transcript in the same language. There's no transcription, the old clips are replaced, and `download_audio` isn't called.
  - `test_settle_clip_link_failure`: pending clips become failed, and a long project with no clips goes to `draft`.
- [ ] **Step 2:** Run `uv run pytest -q tests/test_link_clip.py`. Expected: FAIL.
- [ ] **Step 3:** Implement `run`.
  - Check: same as `import_url`, plus the guardrails.
  - Duration ≤ 600: `import_full`, then `analyze_local`.
  - Otherwise:
    1. Audio: reuse the stored `audio` asset, else `download_audio`, upload it and insert the asset.
    2. Transcript: reuse the newest transcript for that asset whose language matches the input, else transcribe in chunks. Set the transcriber's `on_wait` to report the wait stage.
    3. Gate the transcript with VAD.
    4. Moments: `find_moments_windowed`.
    5. Clips: replace the previous ones unless `attempts > 1`; when resuming, keep the ready clips and render only the rest.
    6. Render each clip: `download_section`, then `_render_one(..., src_offset=max(0, start-2))`.
    7. Project update: `link` gets title, thumbnail and duration; `status` becomes `ready`; `settings.clipper` is stored.
  - Progress stages are the ones in the spec's flow table.
  - If `download_section` raises `FetchError`, fall back to one full ≤720p download (reused for the remaining clips) only when duration ≤ 1800 s; otherwise fail that clip with the platform's plain message. Pin it with `test_section_failure_falls_back_for_30_min_videos`.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: the whole worker suite passes.
- [ ] **Step 5:** Commit: `feat(worker): clip_link — paste a link, get clips (long videos audio-first, resumable)`.

### Task 8: Re-trim clips of long videos

**Files:**
- Modify: `worker/clipvella_worker/pipelines/clips.py` (`run_render_clip`)
- Test: `worker/tests/test_link_clip.py`

**Interfaces:**
- Consumes: `download_section`, `_render_one(src_offset=...)`.

- [ ] **Step 1:** Add `test_retrim_long_clip_downloads_section`. The project has no `source_asset_id` and has `link.url`; a clip runs 1200–1230 and the new times are 1205–1240. The test asserts one `download_section(url, 1203.0, 1242.0, …)` call and new times saved after success.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** In `run_render_clip`: when the clip's source asset kind is `audio` and the project has `link.url`, download the padded section, render with `src_offset`, and validate the end against `link.duration`.
- [ ] **Step 4:** Run `uv run pytest -q`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(worker): re-trim long-video clips by downloading just that section`.

### Task 9: create-job validation and deploy

**Files:**
- Modify: `supabase/functions/create-job/index.ts`

**Interfaces:**
- Produces: `check_link` input `{url}`. `url` is canonicalised by `parseVideoLink`, needs no project, and doesn't mark anything busy. `clip_link` input: the Task 7 shape. It requires `project_id`, `rights_confirmed === true`, a valid link and Task 2's settings rules, and marks the project `processing`.

- [ ] **Step 1:** Implement both cases, reusing the existing `analyze_and_clip` settings validation (factor out `validateClipSettings(input)`).
- [ ] **Step 2:** Deploy with Supabase MCP `deploy_edge_function` (`create-job`, files `create-job/index.ts`, `_shared/http.ts`, `_shared/platforms.ts`, `verify_jwt: true`).
- [ ] **Step 3:** Verify with `curl` and the publishable key, with no auth: a POST returns 401 `unauthorized`, which shows the deploy is live. Signed-in validation is checked in Task 10's browser run.
- [ ] **Step 4:** Commit: `feat(edge): create-job accepts check_link and clip_link`.

### Task 10: Clipper UI — validate, configure, get clips, download all

**Files:**
- Modify: `components/clipper/link-import.tsx`, `components/clipper/source-panel.tsx`, `components/clipper/clipper-workspace.tsx`, `components/clipper/clip-results.tsx`
- Create: `components/clipper/link-check-card.tsx`

**Interfaces:**
- Consumes: `resolveLink(url)` from `lib/data/downloads.ts`; `createJob` / `useJob` / `latestJob` from `lib/data/jobs.ts`; job outputs from Tasks 4 and 7.
- Produces: `LinkCheckCard({ meta, check, workerOnline })`.

- [ ] **Step 1:** Run the `ui-ux-pro-max` skill (searches: "validation status card", "bulk download") and read `design-system/clipvella/MASTER.md`.
- [ ] **Step 2:** Build the paste flow.
  - On a valid paste, call `resolveLink`. Show the title, channel and thumbnail at once, then `createJob("check_link", {url})` and show its result: length, plus "Recording of a livestream ✓" when `live_status === "was_live"`, or the reason.
  - If the worker is offline, say so and keep **Get clips** enabled.
  - **Get clips** is enabled when the link is valid and rights are ticked, and is disabled when the check returned `ok: false`. It creates the project (`name` = title, `link` = meta), then `createJob("clip_link", {...settings})`.
- [ ] **Step 3:** Long project Source card.
  - Show the thumbnail, title, length, platform and the exact note "Long video — only the clips are saved, not the full stream.".
  - Generate/Regenerate sends `clip_link` with `project.link.url`. The workspace loads `latestJob(projectId, "clip_link")` as well as `analyze_and_clip`, and shows whichever is newer.
- [ ] **Step 4:** Clip results: a **Download all** button that downloads each ready clip one after another (signed URL with a download name, about 400 ms apart). It is disabled when no clip is ready.
- [ ] **Step 5:** Run `npx tsc --noEmit -p .`, `npx eslint components/clipper` and `npx vitest run`. Expected: clean, with 19+ tests passing.
- [ ] **Step 6:** Commit: `feat(clipper): validate link, get clips in one step, long-video source card, download all`.

### Task 11: Live test, docs, ship

- [ ] **Step 1:** Restart the worker (`uv run python -m clipvella_worker` in the worker tab). Run `--check`; it shows `ytdlp OK`.
- [ ] **Step 2:** Live run on a long Creative Commons video (for example Blender's "Big Buck Bunny", 10:35, or a longer CC stream recording), with 6 clips at ~30 s. Expected:
  - a check card with a length;
  - a job succeeding with clips 1080×1920 and audio present;
  - the `audio` asset under 50 MB;
  - a re-trim of one clip working.
  Record the timings.
- [ ] **Step 3:** Delete the test project in My Projects, then confirm no rows or storage objects are left (SQL count).
- [ ] **Step 4:** Update `worker/README.md` (link clipping, limits, Groq waits).
- [ ] **Step 5:** Run `uv run pytest -q`, `npx vitest run` and `npx next build`. All pass.
- [ ] **Step 6:** Commit, `git push`, then `vercel deploy --prod --yes`. Verify that `https://clipvella.vercel.app/login` returns 200.
