# Brand subjects — Phase 2: Data and onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Brand subjects exist end to end on the input side: stored, entered in onboarding (with the "A place people visit" card), edited in the Brand Hub, suggested by AI from the website, photos and videos (which also get linked to subjects), and written into the Brand Bible.

**Architecture:** One new table `brand_subjects` (with `offering_ids uuid[]` checked by a trigger), `subject_id` on `brand_assets`, `plan_items`, `media`, and `business_profile.is_place`. Product and service flows keep `business_type` exactly as today; "place" is a flag on top, so every existing branch on `business_type` is untouched. Subjects ride inside the products and services step slices (`products.subjects`, `services.subjects`), saved by one `saveSubjects`. One AI call (`suggestSubjects`) both suggests subjects and links assets; it runs in the Brand Strategist and behind a Brand Hub button.

**Tech Stack:** Next.js 15, TypeScript, zod, Supabase (`schema.sql`), Inngest, the kit components, offline checks via `npm run smoke`.

**Spec:** `docs/superpowers/specs/2026-11-29-brand-subjects-design.md` (Design → 1, 3; Phases → 2)

## Global Constraints

- Never commit; no paid calls (all checks offline). The AI prompt is checked by schema and merge tests, not by calling OpenAI.
- Subject kinds exactly: `space`, `collection`, `experience`, `story`.
- Found rows: `active = false`, `verified = false`, with `source_id`; saving or editing confirms; client rows are never changed by agents; archived, never deleted.
- `business_type` stays `product | service`; product and service screens, prompts and saves behave exactly as before when `is_place = false` and no subjects exist.
- UI uses only the kit (`Select`, `MultiSelect`, `ChoiceCards`, `TagInput`, `TextArea`, `Switch`, `Modal`), `ob-*` tokens only.
- Every change updates `docs/database.md`, `docs/technical.md`, and CLAUDE.md where it states counts or rules.
- Checks per task: `npx tsc --noEmit`, `npm run lint`, `npm run smoke scripts/check/brand-subjects.ts`, the existing checks the task touches; build at the end with `NEXT_DIST_DIR=.next-build npm run build`.

## Review Focus

- A collection that names an offering the client then removes (archived) must still save and load; readers ignore archived ids. Test in Task 2 (`saveSubjects` input built with a removed id is rejected by the schema only when not in the list being saved).
- An AI suggestion with the same name as a client subject (different case, extra spaces) must not create a duplicate. Test in Task 5.
- An AI asset link must never overwrite a link the client set. Test in Task 5.
- A business switching from "place" back to products must keep its subjects (they are brand data, not place-only). Test in Task 2 (`is_place` false still loads subjects).
- Old Bibles without `brand_story` must still load, view and save. Test in Task 6.

---

### Task 1: The table, the columns and the subject model

**Files:**
- Modify: `supabase/schema.sql` (new table near `offerings`; columns; trigger; RLS like `offerings`; `credit_prices` row)
- Create: `src/core/brand/subjects.ts`
- Create: `scripts/check/brand-subjects.ts` (harness as in `scripts/check/media-library.ts`)
- Modify: `docs/database.md`, CLAUDE.md (table count 32 → 33)

**Interfaces:**
- Produces (SQL): `brand_subjects(id, business_id, kind text check in (space, collection, experience, story), name, description, highlights text[] default '{}', offering_ids uuid[] default '{}', is_hero bool default false, priority smallint default 0, source_id uuid → brand_sources set null, verified bool default true, active bool default true, created_at, updated_at, unique (id, business_id))`; trigger `check_subject_offerings` rejects an `offering_ids` entry that isn't an offering of the same business; `brand_assets.subject_id`, `plan_items.subject_id`, `media.subject_id` → `brand_subjects (id, business_id)` on delete set null (subject_id); `business_profile.is_place boolean not null default false`; `credit_prices ('brand_subjects', 1, 'Suggest brand subjects', 45)`. Same policies, grants, business-id triggers and indexes as `offerings`.
- Produces (TS) in `core/brand/subjects.ts`: `SUBJECT_KINDS`, `type SubjectKind`, `SUBJECT_KIND_LABELS: Record<SubjectKind, { label: string; description: string }>` (Space "The place itself: a room, a view, a corner people love", Collection "A group of what you sell: our coffees, the summer range", Experience "What it feels like: a class, a ritual, personal training", Brand story "Who you are and why: the whole brand"), `interface BrandSubject { id; kind; name; description: string | null; highlights: string[]; offeringIds: string[]; isHero: boolean; active: boolean; verified: boolean }`, `subjectFromRow(row): BrandSubject`, `loadSubjects(db, opts?: { pending?: boolean }): Promise<BrandSubject[]>` (active, plus unconfirmed when `pending`).

- [ ] **Step 1: Failing checks** — `subjects: a row becomes a subject` (snake → camel, null arrays → []); `subjects: every kind has a label and description`.
- [ ] **Step 2: Run** `npm run smoke scripts/check/brand-subjects.ts` — expect FAIL (module missing).
- [ ] **Step 3: Implement** `core/brand/subjects.ts` and the SQL. Read the `offerings` block in `schema.sql` and copy its policy, grant, index and business-id trigger lines for the new table.
- [ ] **Step 4: Run** the check, `npx tsc --noEmit`, `npm run lint` — clean.
- [ ] **Step 5: Docs** — `database.md`: the new table, the four columns, the trigger, the FK rows in the on-delete table, the credit price. CLAUDE.md schema count.

### Task 2: Onboarding data — place flag and subjects

**Files:**
- Modify: `src/core/onboarding/options.ts` (nothing for `BUSINESS_TYPES`), `schemas.ts`, `load.ts`, `save-content.ts`, `save-products.ts`, `save-services.ts`, `submit.ts` (no change in rule), `src/core/profile.ts`, `src/agents/research/context.ts`
- Create: `src/core/onboarding/save-subjects.ts`
- Modify: `src/prompts/agents/website-profile.ts`, `src/agents/website-analyst/profile.ts` (guess `isPlace` when unanswered)
- Modify: `scripts/check/brand-subjects.ts`, `docs/technical.md`

**Interfaces:**
- Produces: `contentSchema.isPlace: z.boolean()`; `subjectSchema = { id, kind: z.enum(SUBJECT_KINDS), name: required("Name it", 120), description: text(1000), highlights: list(8, 200), offeringIds: z.array(id).max(30), isHero: z.boolean(), found?: boolean }`; `productsSchema` and `servicesSchema` gain `subjects: z.array(subjectSchema).max(LIMITS.subjectsMax)` (add `subjectsMax: 12` to `config/limits.ts`), and `productsSchema`'s superRefine also checks each `offeringIds` entry is in `products` (message "Pick from your products"); `servicesSchema` gets the same check against `services`.
- Produces: `saveSubjects(db, subjects: Subject[]): Promise<void>` — upsert by client id, `active/verified = true`, `priority` by order; removed confirmed rows archived, removed found rows rejected (same helpers as `saveProducts`: `removeMissing`, `rejectFound`). Called at the end of `saveProducts` and `saveServices` (before `saveProgress`).
- Produces: `load.ts` fills `products.subjects` and `services.subjects` (same list, active plus found) and `content.isPlace`; `ResearchContext.isPlace: boolean`, and `businessBrief` adds "Customers come to the business's own place" when true.

- [ ] **Step 1: Failing checks** — `onboarding: a subject needs a name`; `onboarding: a collection can only point at listed products` (error path `subjects.0.offeringIds`); `onboarding: products without subjects still validate` (old draft shape with `subjects: []`); `onboarding: content saves isPlace false by default` (`contentSchema` requires the boolean; `load` default false — assert the draft default helper in `load.ts`, exported as `emptyContent()` if not already).
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** In `website-profile.ts` add `isPlace: boolean | null` with one rule ("true when customers come to the business's own premises to use what it sells: a cafe, restaurant, gym, studio, salon, hotel; false for shops that only sell online and for work done at the client's place; null when unclear"), filled only when the client hasn't answered (the same rule as `businessType`).
- [ ] **Step 4: Run** the check plus `weekly-logic.ts` and `research-logic.ts`; `npx tsc --noEmit`; `npm run lint` — clean.
- [ ] **Step 5: Docs** — `technical.md` Onboarding flow: the place card, subjects in the business step, how they save.

### Task 3: Onboarding screens

**Files:**
- Modify: `src/modules/onboarding/config.ts` (three cards), `steps/content/ContentStep.tsx`
- Create: `src/modules/onboarding/steps/subjects/SubjectsSection.tsx`, `SubjectCard.tsx`
- Modify: `steps/products/ProductsStep.tsx`, `steps/services/ServicesStep.tsx`, `steps/review/ReviewStep.tsx` (+ `SubjectsReview.tsx`), `steps/review/ContentReview.tsx`, `src/modules/settings/components/BusinessProfileForm.tsx` (badge), the onboarding store's empty-row helper if it has one

**Interfaces:**
- Consumes: `subjectSchema`, `SUBJECT_KIND_LABELS`, `contentSchema.isPlace` (Tasks 1–2).
- Produces: "What do you sell?" shows three cards: Products, Services, **A place people visit** ("Customers come to you: a cafe, restaurant, gym, studio, salon"). Picking the third sets `isPlace = true` and shows "What do people pay for?" with `Pills` Products / Services (sets `businessType`); picking Products or Services sets `isPlace = false`. `SubjectsSection({ slice: "products" | "services", lead: boolean })`: when `isPlace` it renders first with the title "Your place and what makes it special"; otherwise last, titled "Beyond your products" / "Beyond your services", marked optional. Each card: kind (`ChoiceCards` with the four labels), name, description, highlights (`TagInput`), offerings (`MultiSelect` from the same slice's products or services, shown for collection and experience), hero (`Switch`). Found rows show the existing "Found on your website" badge and confirm on save.

- [ ] **Step 1: Verify by build** (no UI test harness in this repo): `npx tsc --noEmit`, `npm run lint`.
- [ ] **Step 2: Run the app** (`npm run dev` is the user's; if not running, start it) and open `/onboarding/content` and `/onboarding/business` to check the three cards, the follow-up, and adding, editing and removing a subject in both themes. Report what was checked; if the app can't run here (no Supabase yet), say so and rely on the build.
- [ ] **Step 3: Docs** — `technical.md` Onboarding: the screens in a sentence each.

### Task 4: Brand Hub — subjects list and asset links

**Files:**
- Modify: `src/core/brand/resources.ts` (field types `offerings` and `subject`; resource `subjects`; `subject_id` on assets), `src/core/brand/resource-store.ts` (if any mapping is needed), `src/modules/brand/components/resources/ResourceForm.tsx`, `src/modules/brand/pages/BrandPage.tsx`
- Modify: `scripts/check/brand-subjects.ts`, `docs/technical.md`

**Interfaces:**
- Produces: `FieldType` gains `"offerings"` (array of uuids, `MultiSelect`, searchable, from `useResource("offerings")`) and `"subject"` (one uuid or null, `Select`, from `useResource("subjects")`). `RESOURCES.subjects = { table: "brand_subjects", noun: "brand subject", titleKey: "name", archive: true, verify: true, order: is_hero desc, priority desc, created_at, fields: name (required), kind (select, required, the four labels, inList), description (textarea, inList), highlights (lines), offering_ids (offerings, "Products or services in it"), is_hero (switch, inList) }`. `RESOURCES.assets.fields` gains `{ key: "subject_id", label: "Brand subject", type: "subject", placeholder: "None" }`. Brand page gets a "Brand subjects" tab after Offerings ("Your place, collections, experiences and story. Posts can be about these as well as what you sell.").

- [ ] **Step 1: Failing checks** — `hub: a subject can be created with offerings` (`resourceSchema("subjects", "create").parse({ name: "Signature cold brews", kind: "collection", offering_ids: [uuid] })` succeeds); `hub: an asset can be linked to a subject` (`resourceSchema("assets", "update").parse({ subject_id: uuid })`); `hub: a bad kind is rejected`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement**; `initialValues` treats `offerings` as `[]` default and `subject` like `offering`.
- [ ] **Step 4: Run** check, tsc, lint — clean.
- [ ] **Step 5: Docs** — `technical.md` Brand screen paragraph.

### Task 5: Suggest subjects and link assets (one AI call)

**Files:**
- Create: `src/prompts/agents/brand-subjects.ts` (schema, system prompt in ROLE / KNOWLEDGE / PROCEDURE / OUTPUT / SELF-CHECK)
- Create: `src/agents/research/subjects.ts` (`subjectBook`, `applySubjectSuggestions`, `suggestSubjects`)
- Create: `src/jobs/suggest-subjects.ts`, `src/app/api/brand/subjects/suggest/route.ts`
- Modify: `src/jobs/client.ts` (event type), the Inngest function list, `src/agents/brand-strategist/index.ts` (first step, `optional`), the Brand Hub subjects tab (a "Suggest from my website, photos and videos" button)
- Modify: `scripts/check/brand-subjects.ts`, `docs/technical.md`

**Interfaces:**
- Produces: `subjectSuggestionsSchema = { subjects: list({ kind, name, description, highlights: string[], offerings: string[] /* O labels */, sources: string[] /* C labels */, existing: string | null /* B label when it is a known subject */ }, 8), links: list({ asset: string /* P1 or V2.3 */, subject: string /* B label or the new subject's name */ }, 120) }`, parsed leniently (bad items dropped, like `website-facts.ts`).
- Produces: `subjectBook(input: { business: string; subjects: BrandSubject[]; offerings: {id,name,kind}[]; passages: {id,text,sourceId}[]; photos: {id, description}[]; moments: {assetId, index, shows}[] }): { text: string; resolve: … }` — labels `B1…` subjects, `O1…` offerings, `C1…` passages, `P1…` photos, `V<asset>.<moment>` moments.
- Produces: `applySubjectSuggestions(existing: BrandSubject[], assets: { id: string; subjectId: string | null; moments?: { subjectId?: string | null }[] }[], suggestion, book): { inserts: SubjectRow[]; assetLinks: { assetId: string; subjectId: string }[]; momentLinks: { assetId: string; index: number; subjectId: string }[] }` — pure. New subjects get client-made UUIDs, `active = false`, `verified = false`, `source_id` from the first cited passage; a name matching an existing subject (`sameName` from `research/text.ts`) becomes that subject; links only for assets and moments with no subject yet; unknown labels dropped.
- Produces: `suggestSubjects(db, ctx: ResearchContext, track): Promise<{ added: number; linked: number }>` — loads the book (top 24 passages by `match_brand_chunks` on the business description, or the newest chunks when there is no embedding), one `ai.structured` call (`MODELS.analyze`), writes inserts, sets `brand_assets.subject_id`, writes `analysis.moments[i].subjectId`.
- Produces: event `brand/suggest-subjects` `{ businessId }`; the route checks credits (`assertCredits(…, "brand_subjects")`), sends the event; the job charges `spendCredits` with key `subjects:<runId>` and refunds `onFailure`, logging through `agentStep` as `brand_strategist`.

Prompt content (the system prompt, in the house shape): ROLE — the brand's creative strategist finding what besides its products the brand can be shown through. KNOWLEDGE — the four kinds with one line each and what does not count (opening hours, generic features, a single product, things the sources don't show); TRUTH from `prompts/knowledge.ts`. PROCEDURE — read sources; find at most 8 subjects that are distinctive and filmable; prefer ones the photos or videos show; name them in the brand's own words; write a description from the sources only; then link each photo and video moment to the subject it clearly shows, or none. OUTPUT — the JSON. SELF-CHECK — every subject cites a passage or shows in a photo/moment; no duplicates of B subjects; nothing invented.

- [ ] **Step 1: Failing checks** — `suggest: a new subject waits for the client` (inactive, unverified, source from C label); `suggest: same name as a client subject is not added`; `suggest: a client's asset link is kept`; `suggest: a moment is linked by V label`; `suggest: unknown labels are dropped`; `suggest: a reply with one broken item keeps the rest`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** In the strategist, `optional(task("suggest-subjects", …), { failed: skipped.note("suggesting brand subjects") })` before `load-facts`.
- [ ] **Step 4: Run** check, `research-logic.ts`, tsc, lint — clean.
- [ ] **Step 5: Docs** — `technical.md`: the agent table row for the Strategist, the new job and route, credits table (`brand_subjects`, 1 credit).

### Task 6: Subjects and the brand story in the Brand Bible

**Files:**
- Modify: `src/agents/brand-strategist/inputs.ts`, `sources.ts`, `checks.ts`, `src/prompts/agents/brand-bible.ts`, `src/core/brand/bible.ts`, `src/modules/brand/components/bible/BibleView.tsx`, `BibleEditor.tsx`, `src/agents/creative-director/context.ts` (carry `brandStory`)
- Modify: `scripts/check/brand-subjects.ts`, `scripts/check/research-logic.ts` if it builds a source book, `docs/technical.md`

**Interfaces:**
- Produces: `StrategistInput.subjects: BrandSubject[]` (active and pending); source book section `BRAND SUBJECTS` with `[B1] name (kind, pending?) · description · highlights`, ref `subject:<id>`; `bibleCoreSchema.brandStory: claim.nullish().catch(null)` with one SOURCE-ruled line in the core prompt ("brandStory: who the brand is and why it exists, in two or three sentences, from the sources; null when the sources don't say"); `bibleContentSchema.brand_story: claimSchema.nullish()`; `assembleBible` maps it (dropped when its claim has no source); BibleView shows it under the value proposition when present, BibleEditor edits it; `CreativeContext.bible.brandStory: string`.

- [ ] **Step 1: Failing checks** — `bible: subjects are numbered sources` (`buildSourceBook` text has `[B1]`, `toRefs(["B1"])` → `subject:<id>`); `bible: an old bible without a story still parses` (`bibleContentSchema.parse(oldContent)`); `bible: a story without a source is dropped`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all checks (`brand-subjects`, `media-library`, `research-logic`, `weekly-logic`, `video-logic`, `learning-logic`), tsc, lint, then `NEXT_DIST_DIR=.next-build npm run build` — all pass.
- [ ] **Step 5: Docs** — `technical.md` Brand Strategist and Brand Bible sections.
