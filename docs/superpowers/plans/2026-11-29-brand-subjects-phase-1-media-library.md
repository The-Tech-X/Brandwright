# Brand subjects — Phase 1: Media library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Understand every client photo and video moment once (angle, light, people, quality, hero-worthiness, best frame), keep a still of each usable moment, and give the producer the two tools a reference video needs: a clip converted to Kie's rules and a cap on reference seconds that never makes a video cost more.

**Architecture:** The photo describer and the video watcher already run once per file. Their schemas gain structured fields; the watcher's moments gain `bestAt`, and after watching we save a still per usable moment next to the video. Pure rules (reference-seconds cap, clip size) live in their own files so the offline check covers them; ffmpeg gains `frameAt` and `trimClip`. No subject linking yet (phase 2) and no use in prompts yet (phase 4).

**Tech Stack:** Next.js 15 / TypeScript, zod, Supabase (`schema.sql`), bundled `ffmpeg-static`, R2 keys via `providers/storage/paths.ts`, offline checks run with `npm run smoke`.

**Spec:** `docs/superpowers/specs/2026-11-29-brand-subjects-design.md` (Design → 2, 8; Phases → 1)

## Global Constraints

- Never commit or push (CLAUDE.md working rule); the user commits.
- No paid calls without asking. Everything in this phase is checked offline or with local ffmpeg (free).
- Kie prices only in `src/config/pricing.ts`: with video input $0.085/s (480p), $0.19/s (720p), $0.475/s (1080p); billed on reference + output seconds.
- Kie reference video rules: each clip 2–30 s, total ≤ 30 s, 480p or 720p, 24–60 fps, width × height 409,600–927,408, aspect 0.4–2.5, mp4.
- Storage keys only through `paths.ts` helpers; a still is `brandKey(businessId, "videos", "<asset id>-m<n>", "jpg")`.
- Faces: no special handling; pick the best frame.
- Docs updated in the same change: `docs/technical.md`, `docs/database.md`.
- Checks after every task: `npx tsc --noEmit`, `npm run lint`, `npm run smoke scripts/check/media-library.ts`, and at the end `NEXT_DIST_DIR=.next-build npm run build`.

## Review Focus

- A video whose watcher answer puts `bestAt` outside its moment (or omits it) must still get a still from inside the moment (the middle). Test in Task 4.
- A landscape or odd-sized source (e.g. 1920×1080, 3840×2160, 360×640) must come out within Kie's pixel bounds with even sides, keeping its aspect. Test in Task 2.
- A very short output (4 s) or a 30 s output must give a cap that is never below 0 and never above 30, and below 2 s means "no reference video". Test in Task 1.
- Deleting a video asset (Brand → Assets, onboarding resync, removing a business) must also delete its stills. Test in Task 4 (`assetFileKeys`).
- An older photo row with only `ai_description` (no `photo_analysis`) and an older moment without `bestAt`/`still` must keep working everywhere they are read. Test in Tasks 3 and 4 (schema defaults).

---

### Task 1: Reference-seconds cap and worst-case estimate

**Files:**
- Modify: `src/config/pricing.ts` (add `seedance25WithVideoPerSecond`)
- Modify: `src/config/video-direct.ts` (add `REFERENCE_VIDEO` limits)
- Create: `src/agents/weekly/reference-budget.ts`
- Modify: `src/agents/weekly/estimate.ts`
- Create: `scripts/check/media-library.ts` (same `check()` harness as `scripts/check/video-logic.ts`)

**Interfaces:**
- Produces: `PRICING.kie.seedance25WithVideoPerSecond: { "480p": 0.085, "720p": 0.19, "1080p": 0.475 }`
- Produces: `REFERENCE_VIDEO = { minClipSec: 2, maxClipSec: 30, maxTotalSec: 30, maxClips: 10, minPixels: 409_600, maxPixels: 927_408, minAspect: 0.4, maxAspect: 2.5, fps: 30 }` in `config/video-direct.ts`
- Produces: `referenceSecondsCap(outSec: number, resolution: VideoResolution): number` — largest whole-or-half second total so that `(ref + out) × withVideo ≤ out × plain`, clamped to `[0, maxTotalSec]`; returns 0 when below `minClipSec`.
- Produces: `directVideoCostUsd(outSec: number, refSec: number, resolution: VideoResolution): number`

- [ ] **Step 1: Write the failing checks** in `scripts/check/media-library.ts`:
  - `cap: 20 s at 480p allows about 13 s` → `referenceSecondsCap(20, "480p")` is between 12.5 and 13 inclusive.
  - `cap: never makes the video dearer` → for out in [4, 10, 20, 30] and both resolutions, `directVideoCostUsd(out, cap, r) <= directVideoCostUsd(out, 0, r) + 1e-9`.
  - `cap: 30 s output is capped at Kie's 30 s total` → `referenceSecondsCap(30, "480p") <= 30`.
  - `cap: 2 s is the least that counts` → `referenceSecondsCap(3, "480p") === 0` (3 × 0.647 < 2).
  - `estimate: covers the worst case` → `runEstimateUsd({ format: "video", video_resolution: "480p" })` ≥ `max(0.14 × 30, 0.085 × (30 + 30))`.
- [ ] **Step 2: Run** `npm run smoke scripts/check/media-library.ts` — expect FAIL (module not found).
- [ ] **Step 3: Implement** the pricing line, `REFERENCE_VIDEO`, and `reference-budget.ts` (round the cap down to 0.5 s). In `estimate.ts` the direct-video branch becomes `max(plain × maxSeconds, withVideo × (REFERENCE_VIDEO.maxTotalSec + maxSeconds)) + TEXT_CALLS_USD`; keep its comment style.
- [ ] **Step 4: Run** the check — expect all `ok`. Run `npx tsc --noEmit` and `npm run lint` — clean.
- [ ] **Step 5: Docs** — `docs/technical.md` Direct video paragraph: the with-video price and the cap rule in one sentence each. No commit (project rule).

### Task 2: Clip size, `frameAt` and `trimClip`

**Files:**
- Create: `src/creative/video/reference-clip.ts` (pure size rule)
- Modify: `src/providers/ffmpeg/local.ts`
- Modify: `scripts/check/media-library.ts`

**Interfaces:**
- Consumes: `REFERENCE_VIDEO` (Task 1)
- Produces: `clipSize(width: number, height: number): { width: number; height: number } | null` — scales to the largest even size within `[minPixels, maxPixels]` keeping aspect; `null` when the aspect is outside `[minAspect, maxAspect]`.
- Produces: `frameAt(file: string, sec: number, width: number, what: string): Promise<Buffer>` — one JPEG at `sec`.
- Produces: `trimClip(file: string, start: number, end: number, size: { width: number; height: number }, what: string): Promise<Buffer>` — H.264 mp4, `REFERENCE_VIDEO.fps`, no audio, `+faststart`, scaled to `size`, length `end − start` clamped to `[minClipSec, maxClipSec]`.

- [ ] **Step 1: Write the failing checks:**
  - `clip size: 1080×1920 → 720×1280` (921,600 px, within bounds).
  - `clip size: 3840×2160 → even sides, pixels within bounds, aspect within 1%`.
  - `clip size: 360×640 is scaled up to at least 409,600 px`.
  - `clip size: a 3:1 panorama returns null`.
  - `trim: a local test video gives a clip Kie accepts` — make a 6 s `testsrc` video with `ffmpeg-static` into a temp folder, `trimClip(file, 1, 4, clipSize(…), "check")`, write it out, probe it (export the existing `probe` as `probeVideo`): duration 3 ± 0.2, size equals `clipSize`, no audio. `frameAt(file, 2, 640, "check")` returns a buffer starting with JPEG bytes `ff d8`.
- [ ] **Step 2: Run** the check — expect FAIL.
- [ ] **Step 3: Implement** both, reusing `run()` and the error style of `local.ts` (`ffmpeg (<what>) …`). Seek with `-ss` before `-i` for speed.
- [ ] **Step 4: Run** the check and `npx tsc --noEmit`, `npm run lint` — clean.
- [ ] **Step 5: Docs** — `docs/technical.md` → Watching a video: one line that `local.ts` also cuts reference clips and single frames. No commit.

### Task 3: Richer photo understanding

**Files:**
- Modify: `supabase/schema.sql` (`brand_assets.photo_analysis jsonb`, comment)
- Modify: `src/types/database.ts` (add the column by hand to `brand_assets` Row/Insert/Update, matching the generated style; regenerated once the database exists)
- Modify: `src/prompts/agents/photo-descriptions.ts`
- Modify: `src/agents/visual-identity/photos.ts`
- Modify: `scripts/check/media-library.ts`, `docs/database.md`, `docs/technical.md`

**Interfaces:**
- Produces: `PHOTO_ANGLES = ["wide", "medium", "close-up", "detail", "flat-lay"]`, `PHOTO_PEOPLE` = the existing `MOMENT_PEOPLE`.
- Produces: `PhotoLook = { angle; light: string; people; quality: 1–5; hero: boolean }`, each with `.catch()` defaults (`"medium"`, `""`, `"none"`, 3, false) so a partial answer still saves.
- Produces: `brand_assets.photo_analysis` = `PhotoLook` (null for videos and photos not described yet).

- [ ] **Step 1: Write the failing checks:**
  - `photo look: a full answer parses` → all fields kept.
  - `photo look: a bare old-style answer still parses` → `{ image: 1, description: "x", tags: [] }` parses with the defaults above.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** Add the fields to each photo in `photoDescriptionsSchema`. In `PHOTO_DESCRIPTIONS_SYSTEM` add one short block in the existing voice: angle, light (direction, softness, time of day in a few words), people, quality (5 = sharp, well lit, well framed; judge as a photographer), hero (strong enough to lead an ad on its own). Don't change the existing description and tag rules. `describePhotos` saves `photo_analysis` with the same update as `ai_description`.
- [ ] **Step 4: Run** the check, `npx tsc --noEmit`, `npm run lint` — clean.
- [ ] **Step 5: Docs** — `database.md` `brand_assets` gets `photo_analysis`; `technical.md` Visual Identity row says what each photo now records. No commit.

### Task 4: Best frame and stills for video moments

**Files:**
- Modify: `src/prompts/agents/footage.ts` (`bestAt`, `still`)
- Modify: `src/agents/footage/watch.ts` (export `tidy`; `businessId` param; `saveStills`)
- Modify: `src/agents/visual-identity/index.ts`, `src/jobs/watch-footage.ts` (pass `businessId`)
- Modify: `src/core/brand/footage.ts` (`assetFileKeys`, export `MIN_QUALITY`)
- Modify: `src/core/brand/resource-store.ts`, `src/core/onboarding/sync.ts`, `src/core/accounts.ts` (delete stills too)
- Modify: `scripts/check/media-library.ts`, `docs/database.md`, `docs/technical.md`

**Interfaces:**
- Consumes: `frameAt` (Task 2)
- Produces: moment fields `bestAt: number` (seconds, the strongest frame: sharp, well framed, telling) and `still: string | null` (a storage key), both with `.catch()` so old rows parse (`bestAt` missing → middle of the moment in `tidy`; `still` → null).
- Produces: `watchVideo(db, video, business, businessId: string)`; after the analysis is saved, one `withVideo` download takes `frameAt(bestAt, 1080)` for each moment with `quality >= MIN_QUALITY`, uploads it to `brandKey(businessId, "videos", "<asset id>-m<index>", "jpg")`, and saves the keys on the moments. A failed still never fails the watch (the moment keeps `still: null`), but an account-wide error still stops it.
- Produces: `assetFileKeys(asset: { storage_key: string; analysis: unknown }): string[]` — the file plus every moment's still.

- [ ] **Step 1: Write the failing checks:**
  - `moments: bestAt outside its moment is moved to the middle` → `tidy({ duration: 20, summary: "", orientation: "vertical", moments: [moment(2, 6, { bestAt: 15 })] })` gives `bestAt` 4.
  - `moments: an old moment without bestAt or still parses` → `footageSchema.parse` of an old-shape moment gives `bestAt` within the moment after `tidy` and `still: null`.
  - `files: a video asset's stills are deleted with it` → `assetFileKeys({ storage_key: "b/brand/videos/a.mp4", analysis: { moments: [{ still: "b/brand/videos/a-m0.jpg" }, { still: null }] } })` equals both keys; a photo (analysis null) gives just its key.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** Add `bestAt` to the moment schema, `FOOTAGE_JSON_SCHEMA` (required) and one line in `footagePrompt` ("bestAt: the second of the strongest single frame in this moment: sharp, well framed and telling on its own"). `still` is ours, not in the JSON schema. Change the three deletion points to select `analysis` and pass `assetFileKeys(…)` to `removeFiles`.
- [ ] **Step 4: Run** the check, `npx tsc --noEmit`, `npm run lint` — clean. Then `NEXT_DIST_DIR=.next-build npm run build` — succeeds.
- [ ] **Step 5: Docs** — `database.md` moment shape gains `bestAt`, `still`; the files table gains `<business id>/brand/videos/<asset id>-m<n>.jpg` (kept, deleted with the asset); `technical.md` footage paragraph says a still is kept per usable moment. No commit.
