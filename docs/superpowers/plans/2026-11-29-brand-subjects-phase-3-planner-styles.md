# Brand subjects, phase 3: Planner and styles — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The weekly Planner can plan posts about brand subjects (a cafe's space, its coffee range, a gym's training session, the brand story) in five new content styles. The subject reaches the post's production, and the Performance Analyst learns how subject posts do.

**Architecture:** Five style ids join `IMAGE_STYLES` / `VIDEO_STYLES`, each with the same records the existing styles have. A style's subject kinds (`SUBJECT_STYLE_KINDS`) keep them out of "any style" rotation for businesses without a fitting subject, so product and service brands plan exactly as today. The Planner sees subjects as `[B1]` labels and picks one per slot next to the offering. Code checks the label, fills a missing subject on a subject-style slot and spreads repeats, then saves `plan_items.subject_id`. The creative context carries the subject's facts and prefers its photos. A new learnings dimension `subject_kind` tags each post as a subject kind, `offering` or `brand`.

**Tech Stack:** TypeScript, zod, Supabase (`supabase/schema.sql`), offline checks via `npm run smoke`.

**Spec:** `docs/superpowers/specs/2026-11-29-brand-subjects-design.md` (§4 Styles, §5 Planner; phase 3)

## Global Constraints

- Scenes mode is untouched: new `STORYLINES` entries only satisfy the type (they reuse existing shapes).
- Existing style ids, wording, briefs and layouts stay exactly as they are; new entries are added beside them.
- No fixed share of subject posts anywhere: the Planner decides from facts (use counts, footage, goals, learnings).
- A business with no active brand subjects and no style picks gets the same style rotation as today.
- Facts only: a subject's description and highlights are facts the brand confirmed (or suggested ones, never used: only `active = true` subjects are planned or produced).
- Checks after every task: `npx tsc --noEmit`, `npm run lint`, the offline checks named; at the end `NEXT_DIST_DIR=.next-build npm run build`.
- Never run prettier. No commits (CLAUDE.md: only when the user asks).
- Docs in the same change: `docs/technical.md`, `docs/database.md`.

## Review Focus

1. A product brand with no subjects and no style picks: `stylesFor` and the slot rotation return what they return today (Task 1 test).
2. A subject archived between planning and production: the post is made as a brand post, not with the archived subject's facts (Task 3 test).
3. A slot whose style is a subject style but the Planner gave no subject (or an unknown label): code fills the least-used fitting active subject, or leaves it null when none fits (Task 2 test).
4. Old plan items with no subject: learnings tag them `offering` or `brand`, and nothing breaks (Task 4 test).
5. The Planner gives both an offering and a subject (a collection plus its hero item): both are kept (Task 2 test).

---

### Task 1: Five new content styles

**Files:**
- Modify: `src/core/onboarding/options.ts` (style ids, `VIDEO_STYLE_SOUND`), `src/core/content/styles.ts` (formats, briefs, layouts, names, `SUBJECT_STYLES`, `SUBJECT_STYLE_KINDS`, `stylesFor`), `src/prompts/agents/video-direct.ts` (`DIRECT_STYLES`), `src/core/creative/video.ts` (`STORYLINES`, type only), `src/modules/onboarding/steps/content/labels.ts`, `StyleArt.tsx`, `StylePicker.tsx`, `ContentStep.tsx`, `src/agents/planner/slots.ts` (`SlotInput.subjectKinds`), `src/agents/planner/index.ts` (pass it)
- Test: `scripts/check/subject-planning.ts` (new)

**Interfaces:**
- Produces: image styles gain `atmosphere`, `collection`, `ritual`; video styles gain `film`, `atmosphere`, `walkthrough`, `ritual`, `collection`. `SUBJECT_STYLES: readonly (ImageStyle | VideoStyle)[]`; `SUBJECT_STYLE_KINDS: Record<SubjectStyle, readonly SubjectKind[]>` = film: all four; atmosphere: space; walkthrough: space, experience; ritual: experience, collection, story; collection: collection. `stylesFor(format, picked, people, talkingFootage = false, subjectKinds: readonly SubjectKind[] = [])`: with no picks, a subject style is included only when one of its kinds is in `subjectKinds`; picked styles are always honoured. `SlotInput.subjectKinds?: SubjectKind[]`.
- Values: formats: atmosphere and ritual ["static", "carousel"], collection ["carousel", "static"]. Sound: film voice_music, atmosphere music, walkthrough music, ritual natural, collection music. Names: Brand film, Atmosphere, A day here, Ritual, Collection. No new style goes in `PEOPLE_STYLES` (a walkthrough casts a person only when the people choice allows).

- [ ] **Step 1: Failing checks** in `scripts/check/subject-planning.ts`:
  - `styles: no picks and no subjects = today's styles`: `stylesFor("video", {image:[],video:[]}, "real")` deep-equals the old eight video styles; `stylesFor("static", …)` equals the old static ones.
  - `styles: a space lets in atmosphere and a day here`: `stylesFor("video", none, "real", false, ["space"])` includes `atmosphere`, `walkthrough`, `film`; excludes `collection`.
  - `styles: a picked subject style is kept without subjects`: picks `{video:["film"]}` → `["film"]`.
  - `styles: every new style has a brief, a name and a sound`: `styleBrief(s, format)` non-empty for every format in its list; `styleName(s)` non-null; `DIRECT_STYLES[s]` non-empty for the video ones.
- [ ] **Step 2: Run** `npm run smoke scripts/check/subject-planning.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Brief wording, in the house style (a product and a service read from the same line; the director's language, real place only):
  - image atmosphere: the feel of the place, photographed from the business's own space: light, textures, a corner people love, life in it; never an invented interior.
  - image collection: a group that belongs together (a range, a menu, a set) shown as one, each item recognisable from its photos; a carousel gives one per slide with the set as the cover.
  - image ritual: close-up craft: hands and tools at the moment of making or giving it (a pour, a fold, a cue), texture and light.
  - video film: a brand film: who the brand is and what it feels like to be part of it, told in images, music and a few lines; the product or service appears as part of the story, not the star.
  - video atmosphere: the place and its mood: light changing, details, sound of the room, people living in it; music carries it, no voice-over.
  - video walkthrough: a day here, or a first visit: we move through the real space from arriving to the best moment, from a guest's eyes or following someone (only when people are allowed).
  - video ritual: the craft up close in real time: the sounds and motions of making or giving it; natural sound under soft music.
  - video collection: the range together: each item gets its moment, cut on the beat, ending on the set.
  Screen words (`labels.ts`, product/service) and a simple `StyleArt` case for each, kit tokens only. `StylePicker` takes `place?: boolean` and lists the subject styles first when true; `ContentStep` passes `v.isPlace`. Planner `index.ts` loads active subject kinds and passes `subjectKinds` into the slot input; `slots.ts` passes it to `stylesFor`.
- [ ] **Step 4: Run** the check, `weekly-logic`, `video-logic`, tsc, lint. Expected: all pass.
- [ ] **Step 5: Docs**: `technical.md` content styles section (the five styles, their kinds and the "any" rule).

### Task 2: The Planner picks subjects

**Files:**
- Modify: `src/agents/planner/context.ts`, `prompt.ts`, `merge.ts`, `save.ts`, `src/prompts/agents/planner.ts`
- Test: `scripts/check/subject-planning.ts`

**Interfaces:**
- Consumes: `SUBJECT_STYLE_KINDS`, `loadSubjects` (`core/brand/subjects.ts`, active only).
- Produces: `PlannerContext.subjects: { id; name; kind: SubjectKind; isHero: boolean; photos: number; moments: number }[]`; `recent[].subjectId`; `Labels.subject: Map<string, string>`; slot choice `subject: string | null`; `PlannedItem.subjectId: string | null`; plan item row `subject_id`; `export function fillSubjects(ctx, items)` in `merge.ts` (called by `mergePlan`).
- Prompt: a `BRAND SUBJECTS` section `[B1] name (kind, hero?) · N real photos, M video moments · K posts in the last 3 weeks`; a subject-style slot's line adds `· about a brand subject: <kinds>`; the PROCEDURE gains one `subject:` line (label of the brand subject the post is about, or null; a slot that says "about a brand subject" takes one of those kinds; spread subjects like offerings; a subject with real photos or footage looks truer; it can go with an offering, e.g. a collection with its hero item). The offering line's "null for a pure brand or value post" becomes "null for a post about a brand subject or the brand as a whole". The OUTPUT JSON gains `"subject": "B1" | null`. Nothing else in the prompt changes.

- [ ] **Step 1: Failing checks:**
  - `planner: subjects are labelled with their use and footage` (prompt text has `[B1] The Rooftop (space` and `2 real photos` and `1 posts in the last 3 weeks`; `labels.subject.get("B1")` is the id).
  - `planner: a subject label maps to its id; unknown labels are dropped`.
  - `planner: a subject-style slot without a subject gets the least-used fitting one` (two space subjects, one used twice lately → the other; a `collection` slot with only a space subject → null).
  - `planner: an offering and a subject together are both kept`.
  - `planner: the same subject twice in a row is swapped when it can be`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `context.ts` loads subjects plus `brand_assets` (`subject_id, analysis`) for the counts (photos: assets with `subject_id`; moments: `analysis.moments[].subjectId`), and `subject_id` on recent items. `mergePlan` maps the label, then `fillSubjects`, then `avoidRepeats(items, (s) => s.subjectId, swapContent)` with `subjectId` added to the swapped fields. `itemRow` writes `subject_id`.
- [ ] **Step 4: Run** the check, `weekly-logic`, tsc, lint. Expected: pass.
- [ ] **Step 5: Docs**: `technical.md` Planner section.

### Task 3: The subject reaches the post

**Files:**
- Modify: `src/agents/creative-director/context.ts`, `direct-context.ts`, `book.ts`
- Test: `scripts/check/subject-planning.ts`

**Interfaces:**
- Produces: `CreativeContext.subject: { id; kind: SubjectKind; name; description: string | null; highlights: string[]; offerings: string[] } | null` (only an active subject); `assets[].subjectId: string | null`. `directPhotos(ctx, max)`: with a subject and no offering, the subject's photos first, then the brand's; with an offering, unchanged. `directContext`: a `BRAND SUBJECT (what this post is about): name (kind label)` section with description, highlights and "Includes: …" offering names; the "Product: none picked" line then reads that the post is about the brand subject below. The Creative Director's book (`book.ts`) gets the same section.

- [ ] **Step 1: Failing checks:**
  - `post: the subject's facts are in the context` (`directContext` text has `BRAND SUBJECT` and a highlight).
  - `post: the subject's photos go first`.
  - `post: without a subject the context is as before` (no `BRAND SUBJECT`; the offering's section unchanged for an offering post).
  - `post: an archived subject is ignored` (the loader's mapping `subjectFromRow` result with `active: false` → `ctx.subject` null; test the pure mapping function `activeSubject(row)` exported from `context.ts`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The loader reads the subject by `item.subject_id` and names its offerings; the asset query adds `subject_id`.
- [ ] **Step 4: Run** the check, `weekly-logic`, `video-logic`, tsc, lint. Expected: pass.
- [ ] **Step 5: Docs**: `technical.md` direct image and video sections (the subject section and photo order).

### Task 4: Learning from subject posts

**Files:**
- Modify: `supabase/schema.sql` (learnings dimension check), `src/agents/performance-analyst/score.ts` (`Dimension`), `data.ts` (select and tag), `learn.ts` (insight label)
- Test: `scripts/check/subject-planning.ts`

**Interfaces:**
- Produces: dimension `subject_kind` with value the subject's kind, else `offering` when the item has an offering, else `brand`. `ItemTags` gains `offering_id` and `subject?: { kind: string } | null`.

- [ ] **Step 1: Failing checks:** `learn: a subject post is tagged with its kind`; `learn: an offering post is "offering", neither is "brand"`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Both post queries embed `offering_id, subject:brand_subjects(kind)`; the label in `learn.ts` uses `SUBJECT_KIND_LABELS` and "Posts about an offering" / "Posts about the brand".
- [ ] **Step 4: Run** every offline check (`subject-planning`, `brand-subjects`, `media-library`, `research-logic`, `weekly-logic`, `video-logic`, `learning-logic`, `error-messages`), tsc, lint, `NEXT_DIST_DIR=.next-build npm run build`. Expected: all pass.
- [ ] **Step 5: Docs**: `database.md` learnings dimensions; `technical.md` Performance Analyst.
