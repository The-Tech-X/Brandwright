# Brand subjects, phase 5: Images and manual create — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Image ads and carousels about a brand subject follow its kind:
- **space:** relight and recompose the client's real place, never a generated interior;
- **collection:** the real items as one family;
- **experience, story:** AI with the subject's references.

The client can also pick a subject in This week → Create an ad and in Media → Create (image and video).

**Architecture:** The direct image ad keeps its single request; it gains one subject line chosen by code (`subjectImageRule()`), and photos picked by kind (`directPhotos()`). The QA Critic already reads the whole request, so it judges the ad against that line too. The carousel's Creative Director book marks a collection's items. `/api/ads` takes `subjectId`; a shared `SubjectPicker` serves both screens.

**Tech Stack:** TypeScript, zod, Next.js route handlers, React with the kit `Select`, TanStack Query.

**Spec:** `docs/superpowers/specs/2026-11-29-brand-subjects-design.md` (§7, phase 5)

## Global Constraints

- Space: "start from the client's real photo: relight, recompose, add life… Never a generated interior."
- Collection: "carousel or static with the real items as references; can be fully AI-styled."
- Experience, story, mood shots: "AI with the subject's references. The existing image QA checks them."
- A post with an offering and no subject reads exactly as before (prompt and photos).
- Only an active subject is used (`activeSubject()`); `/api/ads` refuses an archived or unknown one.
- UI: kit components only, `ob-*` tokens.
- Checks: `npx tsc --noEmit`, `npm run lint`, the offline checks named, and at the end every offline check and `NEXT_DIST_DIR=.next-build npm run build`. No paid calls, no commits, never prettier. Docs in the same change.

## Review Focus

1. A space with no photo of its own: the line forbids showing the room, and other places' photos aren't sent (Task 1 test).
2. A collection whose items have no photos: the subject's own photos still go, and the line still applies (Task 1 test).
3. A post with both an offering and a subject: the offering's photos lead, and the subject line still applies (Task 1 test).
4. Create an ad with a subject and no product: the objective names no product fact, and video no longer demands a product (Task 2 test on `adObjective`; the VideoTab gate).
5. An archived subject's id sent to `/api/ads`: refused with a plain message, never planned (Task 2, `assertSubject`).

---

### Task 1: Subject-aware image ads and carousels

**Files:**
- Modify: `src/agents/creative-director/context.ts` (`subject.offeringIds`: its active offerings' ids)
- Modify: `src/agents/creative-director/direct-context.ts` (`subjectImageRule(kind, ownPhotos)`, `directPhotos` by kind, `directPrompt(context, logo, subjectRule)`)
- Modify: `src/agents/weekly/produce-direct.ts` (passes the rule), `src/agents/creative-director/book.ts` (marks a collection's items)
- Test: `scripts/check/subject-planning.ts`

**Interfaces:**
- Produces:
  - `subjectImageRule(kind: SubjectKind, ownPhotos: number): string`, one "- …" line per kind; a space with `ownPhotos = 0` gets the no-interior variant.
  - `directPhotos(ctx, max)`, when there is a subject:
    - with an offering, the offering's photos as today;
    - space: only the subject's photos (hero first, then quality); with none, the business's photos that aren't place photos;
    - collection: the subject's photos, then its items' product photos, then the rest;
    - experience, story: the subject's photos, then the rest.

- [ ] **Step 1: Failing checks:**
  - `image: a space starts from its own photos and never another place's` (a space with photos a2 and a4 and an unlinked location photo a5 → [a2, a4]; the rule includes "never invent").
  - `image: a space without photos is never drawn` (no linked photo → no `location` photo, and the rule says not to show the room).
  - `image: a collection sends its items' photos`.
  - `image: an offering post keeps its own photos and gets the subject line`.
  - `image: no subject, no subject line` (`directPrompt(context, false, null)` equals today's text).
- [ ] **Step 2: Run** `npm run smoke scripts/check/subject-planning.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the check, `weekly-logic`, `video-logic`, `video-director`, tsc, lint. Expected: pass.
- [ ] **Step 5: Docs**: `technical.md` Image ads → Direct mode (subject lines and photos).

### Task 2: Picking a subject in Create an ad and Media → Create

**Files:**
- Modify: `src/app/api/ads/route.ts` (`subjectId`, `assertSubject`, style options with the subject's kind, `adObjective`)
- Create: `src/core/plans/ad-objective.ts`, `src/modules/library/components/create-content/SubjectPicker.tsx`
- Modify: `src/modules/week/components/CreateAdModal.tsx`, `src/modules/library/components/create-content/ImageTab.tsx`, `VideoTab.tsx`, `src/modules/library/hooks/useMedia.ts` (`MakeAdInput.subjectId`), `src/modules/week/hooks/usePlan.ts` (its input type)
- Test: `scripts/check/subject-planning.ts`

**Interfaces:**
- Produces:
  - `adObjective(offeringId: string | null, subject: { name: string } | null): { objective: string; funnel: "bofu" | "tofu" }`: an offering → "Sell this product" / bofu; a subject only → "Make people want to experience this side of the brand" / tofu; neither → today's brand line. It never states a fact.
  - `SubjectPicker({ value, onChange })` lists active subjects ("None"); it hides itself when there are none.
  - `/api/ads` body `subjectId?: uuid | null`, refused for Copy a video.

- [ ] **Step 1: Failing check:** `create: the objective follows the product, then the subject, never a fact`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** VideoTab: a product or a subject is enough.
- [ ] **Step 4: Run** every offline check, tsc, lint, `NEXT_DIST_DIR=.next-build npm run build`. Expected: all pass.
- [ ] **Step 5: Docs**: `technical.md` (Create an ad, Media → Create, `/api/ads` row).
