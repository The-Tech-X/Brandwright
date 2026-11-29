# Brand subjects, phase 4: Director, critic and quality check — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A video about a brand subject is made the way a director works:
- code shortlists the client's real photos, video stills and moments of that subject;
- a treatment picks the references and plans every shot, and a critic checks it (one rewrite when it's weak);
- a compact prompt goes to Seedance with the chosen photos and stills, plus real clips cut by our ffmpeg within the cost cap;
- after the render, the video watcher checks it against the treatment and stores the report.

The reports improve that business's next treatments automatically, and show as anonymous patterns in the admin panel.

**Architecture:** `produceDirectVideo` branches only when the slot has an active brand subject and isn't a "Copy a video". Product and service videos keep today's single call and prompt untouched. Pure logic is tested offline:
- reference shortlist and clip plan (`creative/video/references.ts`);
- the critic bar and the prompt budget (`prompts/agents/video-treatment.ts`);
- drift lessons and the admin summary (`core/creative/video-qa.ts`).

The OpenAI steps live in `agents/creative-director/treatment.ts`, the clip cutting in `agents/producer/reference-clips.ts` and the check in `agents/qa-critic/video-check.ts`. New directing knowledge goes in `prompts/knowledge.ts`.

**Tech Stack:** TypeScript, zod, Inngest steps (`taskFor`), OpenAI (`ai.structured`, `ai.analyzeVideo`), Kie Seedance 2.5 (`ai.videoFull`), bundled ffmpeg, Supabase.

**Spec:** `docs/superpowers/specs/2026-11-29-brand-subjects-design.md` (§2 at post time, §6, §8; phase 4)

## Global Constraints

- The product and service path keeps its single call and its prompt (`DIRECT_VIDEO_SYSTEM`, `directVideoPrompt`) unchanged.
- References never make a video cost more: total clip seconds ≤ `referenceSecondsCap(outSec, resolution)`, each clip 2–30 s, at most 10 clips (`REFERENCE_VIDEO`).
- The quality check never re-renders, never fails the post, and never changes its status. A failed check is recorded with its reason.
- No client content across businesses in the admin view: counts, scores and drift kinds only; no notes, prompts, names or media.
- Space shots come from the client's real place: the treatment and critic treat an invented interior, view or feature as a truth failure.
- Prices only in `config/pricing.ts`; with reference clips the Seedance cost is `directVideoCostUsd(outSec, refSec, resolution)`.
- New prompts follow ROLE, KNOWLEDGE, PROCEDURE, OUTPUT, SELF-CHECK and include `TRUTH`.
- Checks after every task: `npx tsc --noEmit`, `npm run lint`, the offline checks named; at the end every offline check and `NEXT_DIST_DIR=.next-build npm run build`. No paid calls; no commits; never prettier.
- Docs in the same change: `docs/technical.md`, `docs/database.md`.

## Review Focus

1. A subject with no photos, stills or moments: the treatment still runs with no references ("AI" for every shot), no clips, and the plain Seedance rate (Task 1 and 3 tests).
2. Old moments without `bestAt` / `still` / `subjectId` (watched before phase 1): they shortlist without a still and can still be cut as clips (Task 1 test).
3. The treatment picks more clip seconds than the cap allows: the extra moments become still images (when they have one) or are dropped, never over the cap (Task 1 test).
4. The watcher's reply is partly broken: the report keeps what parses, and unknown drift kinds become `other` (Task 4 test).
5. A business with no checked videos yet: no lessons line is added to the treatment (Task 4 test).

---

### Task 1: References: shortlist, clip plan and the Seedance call

**Files:**
- Create: `src/creative/video/references.ts`
- Modify: `src/core/brand/footage.ts` (`loadMoments` option `subjectId`: that subject's moments first), `src/agents/creative-director/context.ts` (assets carry `look: PhotoLook | null` from `photo_analysis`; moments sorted by the item's subject), `src/providers/ai/kie.ts` (`createFullVideoTask` takes `referenceVideoUrls?: string[]` and `referenceVideoSec?: number`; cost from `directVideoCostUsd`), `src/agents/weekly/estimate.ts` (`DIRECTOR_CALLS_USD` added for videos)
- Test: `scripts/check/video-director.ts` (new)

**Interfaces:**
- Produces:
  - `type RefCandidate = { label: string; kind: "photo" | "moment"; assetId: string; description: string; quality: number; angle: string | null; imageKey: string | null; clip: { storageKey: string; start: number; end: number } | null }`. A photo has `imageKey` = its storage key. A moment has `imageKey` = its still (or null) and `clip` = its source video and times.
  - `shortlistReferences(subjectId: string, assets: CreativeContext["assets"], moments: Moment[], max = 12): RefCandidate[]`: the subject's photos and moments (moments of quality ≥ `MIN_QUALITY`), best quality first, with no angle repeated before every angle has had a turn. Labels `R1…` in that order.
  - `planReferenceClips(picks: { candidate: RefCandidate; asClip: boolean }[], capSec: number): { clips: RefCandidate[]; images: RefCandidate[]; clipSec: number }`: clips are kept in order while the total of each clamped length (2–30 s) stays ≤ cap and there are ≤ 10 clips. A moment that doesn't fit goes to `images` if it has a still, or is dropped. Photos always go to `images`.
  - `kie.createFullVideoTask(prompt, { …, referenceVideoUrls?, referenceVideoSec? })` sends `reference_video_urls` when given.

- [ ] **Step 1: Failing checks:**
  - `refs: the subject's photos and moments are shortlisted, best first, angles varied`.
  - `refs: an old moment without a still is a clip-only candidate` (`imageKey` null, `clip` set).
  - `refs: clips never pass the cap; the rest become stills` (cap 6 s, three 4 s moments picked as clips, the second with a still and the third without → 1 clip, 1 image, 4 s).
  - `refs: no cap means no clips` (cap 0 → `clips` empty).
  - `refs: a clip with references costs no more than without` (for 10, 20 and 30 s at 480p and 720p, `directVideoCostUsd(out, referenceSecondsCap(out, r), r) ≤ directVideoCostUsd(out, 0, r)`).
- [ ] **Step 2: Run** `npm run smoke scripts/check/video-director.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the check, `media-library`, `video-logic`, `weekly-logic`, tsc, lint. Expected: pass.
- [ ] **Step 5: Docs**: `technical.md` direct video (the reference shortlist and the clip plan).

### Task 2: Directing knowledge and the three prompts

**Files:**
- Modify: `src/prompts/knowledge.ts` (`DIRECTING`)
- Create: `src/prompts/agents/video-treatment.ts`
- Modify: `src/config/video-direct.ts` (`DIRECTOR = { passScore: 7, promptBase: 900, promptPerShot: 280, promptMax: 4500, maxShots: 10 }`)
- Test: `scripts/check/video-director.ts`

**Interfaces:**
- Produces:
  - `treatmentSchema` (lenient, keeps the items that parse):
    - `concept`, `alternatives[≤2]`, `logline`, `arc`, `casting` (who appears and how they look; "" when nobody does), `durationSec` (4–30);
    - `shots[1–10]`, each `{ start, end, shows, action, framing, camera, light, reference: "R1" | "AI", asClip: boolean, sound }`;
    - `sound { mode: "music" | "voice_music" | "natural" | "speech", why, voiceover }`, `words { onScreen: string[], spoken: string[] }`;
    - `title`, `hook`, `message`, `ctaLabel`, `captions`.
  - `TREATMENT_SYSTEM`; `treatmentPrompt({ context, style, references, platforms, language, musicMood, logo, recent, lessons, critique })`.
  - `critiqueSchema { truth, realism, hook, voice: 0–10; problems: string[]; fixes: string[] }`; `CRITIC_SYSTEM`; `critiquePrompt(treatment, references, context)`; `passes(c: Critique): boolean` = every score ≥ `DIRECTOR.passScore` and `truth ≥ 8`.
  - `seedancePromptSchema { videoPrompt }`; `SEEDANCE_PROMPT_SYSTEM`; `seedancePromptRequest(treatment, references, budget)`; `promptBudget(shots: number): number` = `min(promptMax, promptBase + promptPerShot × shots)`.
- Knowledge (`DIRECTING`), in the house vocabulary:
  - one emotional idea per film, and an arc: hook, build, payoff, ending;
  - casting stated once and kept the same;
  - each shot is one subject, one action, one camera move;
  - a real place is shown only as its references show it (never an invented interior, view, sign or feature);
  - a reference image keeps what it shows (place, product, people);
  - a clip reference guides movement and look, while every frame is new;
  - leave micro-motion and transitions to the model;
  - a short prompt beats a long one: look, casting and sound once, then a line or two per shot.

- [ ] **Step 1: Failing checks:**
  - `director: a broken shot doesn't lose the treatment` (one bad shot is dropped and the rest are kept).
  - `director: the bar` (`passes` false with truth 7 or any score 6; true with all scores ≥ 7 and truth ≥ 8).
  - `director: the prompt budget grows with shots and stops at the max` (`promptBudget(3)` = 1740; `promptBudget(40)` = 4500).
  - `director: the prompts carry the truth rules and the references` (`TREATMENT_SYSTEM` contains `TRUTH` and `DIRECTING`; `treatmentPrompt` text lists `[R1]` and the lessons when given).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the check, tsc, lint. Expected: pass.
- [ ] **Step 5: Docs**: `technical.md` (the director step, its knowledge and the bar).

### Task 3: The director path in direct video

**Files:**
- Create: `src/agents/creative-director/treatment.ts`, `src/agents/producer/reference-clips.ts`
- Modify: `src/agents/weekly/produce-video-direct.ts`
- Test: `scripts/check/video-director.ts`

**Interfaces:**
- Consumes: Task 1 and Task 2 exports; `directContext`, `fitReference` (moved to be exported from `produce-video-direct.ts` or reused by passing urls), `referenceSecondsCap`, `trimClip`, `probeVideo`, `withVideo`, `clipSize`, `workKey`.
- Produces:
  - `usesDirector(ctx: CreativeContext): boolean` = `!!ctx.subject && !ctx.reference`.
  - `writeTreatment(cd, db, itemId, lessons): Promise<Written>` runs these steps: `director-treatment` → `director-critique` → (when not `passes`) `director-rewrite` → `director-prompt`. It saves the brief with `treatment`, `critique`, `videoPrompt`, `videoConcept`, `references` (labels and what each is) and `clipPlan`. `Written` = today's shape plus `clips: { storageKey; start; end }[]`, `clipSec`.
  - `cutReferenceClips(businessId, mediaId, clips): Promise<string[]>` returns the public URLs of the trimmed MP4s (`workKey(businessId, mediaId, "clip-<n>.mp4")`). A clip that fails to cut is skipped, and its reason goes in the step summary.
- Flow (subject path): treatment steps → start media (`subject_id` set) → `direct-video-clips` → `direct-video-start` with images + clips → wait → keep.

- [ ] **Step 1: Failing checks:**
  - `director: only an active subject without a reference video takes the director path` (`usesDirector`).
  - `director: references in the brief map back to their files` (pure `pickedReferences(treatment, shortlist)` returns the candidates the shots name, without repeats, in shot order, and `asClip` true only for moments).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Media rows of every direct video also get `subject_id` from the item.
- [ ] **Step 4: Run** the check, `weekly-logic`, `video-logic`, tsc, lint. Expected: pass.
- [ ] **Step 5: Docs**: `technical.md` direct video (the subject path, step by step).

### Task 4: Quality check after the render, and lessons for the next video

**Files:**
- Modify: `supabase/schema.sql` (`media.video_qa jsonb`)
- Create: `src/prompts/agents/video-check.ts`, `src/agents/qa-critic/video-check.ts`, `src/core/creative/video-qa.ts`
- Modify: `src/agents/weekly/produce-video-direct.ts` (after keep, subject path only), `src/agents/creative-director/treatment.ts` (lessons)
- Test: `scripts/check/video-director.ts`

**Interfaces:**
- Produces:
  - `DRIFT_KINDS = ["invented_detail", "space_changed", "product_changed", "extra_people", "identity_drift", "stiff_motion", "unreadable_text", "wrong_length", "off_brief", "other"]`;
  - `videoCheckSchema { score: 0–10, summary, shots: [{ index, match: "yes" | "partly" | "no", note }], drift: [{ kind, note }] }`, lenient (an unknown kind becomes `other`);
  - `media.video_qa = { score, summary, shots, drift, checkedAt } | { error, checkedAt }`;
  - `checkVideo(videoUrl, treatment, references)` (one `ai.analyzeVideo` call), run in the step `director-quality-check` (agent `qa_critic`) inside `optional()`, never throwing;
  - `driftLessons(reports: VideoQa[], max = 3): string[]`: drift kinds seen in ≥ 2 of the last 8 reports become plain rules (a fixed sentence per kind from `DRIFT_RULES`), most frequent first;
  - `loadDriftLessons(db)` reads the business's last 8 `media.video_qa`.

- [ ] **Step 1: Failing checks:**
  - `qa: a partly broken report keeps what parses; unknown kinds are "other"`.
  - `qa: a kind seen twice becomes a lesson, once doesn't`.
  - `qa: no reports, no lessons`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the check, tsc, lint. Expected: pass.
- [ ] **Step 5: Docs**: `database.md` (`media.video_qa`), `technical.md` (the check and the lessons).

### Task 5: Patterns across businesses in the admin panel

**Files:**
- Create: `src/core/admin/video-quality.ts`, `src/app/api/admin/video-quality/route.ts`, `src/app/admin/video-quality/page.tsx`, `src/modules/admin/pages/VideoQualityPage.tsx`
- Modify: `src/modules/admin/components/AdminShell.tsx` (tab "Video quality"), `src/modules/admin/hooks/useAdmin.ts`
- Test: `scripts/check/video-director.ts`

**Interfaces:**
- Produces: `summariseVideoQuality(rows: { businessId: string; qa: VideoQa }[]): { checked: number; failed: number; averageScore: number | null; kinds: { kind; label; videos; businesses }[] }`, where `failed` counts reports with an error. Kinds are sorted by videos, and nothing from a report but its kind and score leaves the function. `GET /api/admin/video-quality?days=30|90` (`adminHandler`, `createAdminClient`).

- [ ] **Step 1: Failing checks:**
  - `admin: patterns count videos and businesses per drift kind`.
  - `admin: no note or business id leaves the summary` (`JSON.stringify` of the result contains neither).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The page uses kit components only: `PageHeader`, a days picker as `Pills`, `Card`, and `EmptyState`.
- [ ] **Step 4: Run** every offline check, tsc, lint, `NEXT_DIST_DIR=.next-build npm run build`. Expected: all pass.
- [ ] **Step 5: Docs**: `technical.md` admin panel section; CLAUDE.md admin line gains "video quality".
