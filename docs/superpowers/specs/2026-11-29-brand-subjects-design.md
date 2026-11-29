# Brand subjects: content about the place, the experience and the brand

Status: design, approved in conversation on 2026-11-29. Build in the five phases below, in order.

## Intent

Brandwright plans every post around an offering (a product or a service). Cafes, gyms, studios, restaurants and
salons sell something else: the space, the ritual, a group of things ("our coffees"), a programme ("personal
training"), the brand as a whole. Product brands want this too (a clothing brand's brand film). Today such a
business gets a vague "brand and value post" (`agents/planner/prompt.ts`: offering null) and product-shaped styles.

The goal: every business can promote **brand subjects** as well as offerings, and the result looks like a
professional director made it: creative, true to the brand, realistic. Output quality is the bar.

## Goals

- A post can be about an offering, a brand subject, or both (a collection plus one hero item).
- Four subject kinds, for every business type: `space`, `collection`, `experience`, `story`.
- A third onboarding card, "A place people visit", as a preset over the same flow.
- The client's own photos and videos are analysed once, tagged per subject, and the right few are picked for each post.
- Brand-subject videos get a director step (treatment → critic → Seedance prompt) and a quality check after the render.
- Space shots always come from the client's real space (references or an edit of the real photo), never an invented interior.

## Non-goals

- The recurring AI brand character or avatar. The client will plan it separately after this ships; until then
  each video casts its own AI person when needed.
- Re-rendering after the quality check. It records and learns; it never makes another video.
- The scenes pipeline (`VIDEO_MODE = "scenes"`). Brand subjects are built for direct mode only; scenes mode is untouched.
- Changing the product and service flows, their prompts or their output. They only gain an optional subject branch.

## Anti-goals (a failure even if it works)

- A made-up interior, equipment, view or feature shown as the client's place.
- Hard-coded brand names, menus, numbers or fixed splits ("40% brand posts") in prompts or code.
- Lower quality on product and service posts than today.
- Seedance prompts so long and over-specified that the video looks stiff or drops instructions.
- A video that costs more because of references than it would without them.

## Constraints and facts found

- **Seedance 2.5 on Kie** (checked 2026-11-29 on kie.ai/seedance-2-5 and docs.kie.ai/market/bytedance/seedance-2-5):
  - Without video input: $0.14/s (480p), $0.315/s (720p), billed on output seconds.
  - With video input: $0.085/s (480p), $0.19/s (720p), billed on (reference seconds + output seconds).
  - `reference_video_urls`: up to 10, each 2–30 s, total ≤ 30 s, mp4/mov/mkv, 480p or 720p, 24–60 fps,
    width × height 409,600–927,408 pixels, aspect 0.4–2.5. Can't be combined with first/last frame.
  - `reference_image_urls`: up to 30, no extra cost. `omni_reference_task_type`: `auto | reference | edit | extend`.
  - Prompt up to 20,480 characters. No documented way to tie a reference to a shot (no `@image1` syntax).
  - These prices go only in `config/pricing.ts`.
- Seedance generates every frame. References guide look and motion; real footage is never pasted in, except in
  `edit` mode, which keeps one real clip and changes it.
- Already built: photo descriptions and tags (`prompts/agents/photo-descriptions.ts`), the video watcher's moment
  log (`prompts/agents/footage.ts`, `brand_assets.analysis`), direct video (`agents/weekly/produce-video-direct.ts`,
  `prompts/agents/video-direct.ts`), the run estimate (`agents/weekly/estimate.ts`), learnings (`learnings` table).
- Facts only (CLAUDE.md): claims about a subject (hours, classes, "best in town") need stored facts; found subjects
  stay unconfirmed until the client says yes.

## Approaches considered

- **A. A third business type with its own pipeline.** Clean isolation, but two prompt sets and two onboarding
  paths, and product brands still can't make brand films. Rejected.
- **B. Brand subjects for every business, with "place" as an onboarding preset. Chosen.** It fixes the real gap
  (a post can only be about an offering), helps every business type, and leaves today's flows untouched by default.
- **C. Squeeze into offerings** (menu items as products, personal training as a service). Ambience can't be an
  offering; price fields get in the way; output stays product-shaped. Rejected.

## Design

### 1. Data

- New table **`brand_subjects`**: `id`, `business_id`, `kind` (`space | collection | experience | story`), `name`,
  `description`, `highlights text[]` (what makes it special, in the client's or the website's words), `is_hero`,
  `priority`, `source_id`, `verified`, `active`, timestamps. Archived with `active = false`, never deleted. Same
  composite foreign keys and RLS as `offerings`.
- New join table **`brand_subject_offerings`** (`subject_id`, `offering_id`, `business_id`): the items in a
  collection, or the service behind an experience (personal training's price stays on its offering).
- `brand_assets.subject_id` (nullable FK): the main subject a photo shows. Video moments carry `subjectId` inside
  `analysis.moments[]`, since one video can show several subjects.
- `plan_items.subject_id` and `media.subject_id` (nullable FKs, `on delete set null`), next to `offering_id`.
- `business_profile.business_type` check gains `'place'` (and `BUSINESS_TYPES` in `core/onboarding/options.ts`).
  Every place in code that branches on `product | service` gets a `place` case (a place usually has services too,
  so its products/services step stays, after subjects).
- `media.video_qa jsonb`: the quality-check report (see 6).
- Update `schema.sql`, `docs/database.md`, `src/types/database.ts`.

### 2. Media library: analyse once, pick per post

- **Photos**: the existing description gains structured fields: `subjectId`, angle (`wide | medium | detail`),
  light and time of day, people (`none | hands | person | group`), quality 1–5, hero-worthy.
- **Video moments**: the existing moment log gains `subjectId` and a saved still frame per usable moment
  (a `brand` key, so it is kept), usable as a reference image.
- Analysis runs once at upload (or on the next brand refresh for files already stored), never per post.
- **At post time**: code shortlists the subject's files (quality, variety of angles); the director
  picks 3–6. Chosen moments are trimmed and converted by our ffmpeg (`providers/ffmpeg/local.ts`) into clips that
  meet Kie's limits (resolution, fps, pixel count, 2 s minimum), saved as `work/` keys.
- **Reference seconds cap**, derived from `config/pricing.ts`, never a fixed number: references may never make the
  video cost more than it would without them: `(refSec + outSec) × videoRate ≤ outSec × plainRate`. At 480p this
  allows about 0.65 × output length (≈ 13 s for a 20 s ad), and never more than Kie's 30 s total.
- **Faces**: no special handling. The client's uploads are taken with consent, so frames with people and faces are
  used like any other; the pick is simply the best frame for the shot (quality, angle, light, what it shows).

### 3. Onboarding and research

- "What do you sell?" gets a third card, **A place people visit**. It is a preset: the subjects step comes first
  and the content-style defaults lean to brand styles. Product and service keep their flow, plus one optional
  section: "Anything about your brand you want promoted beyond products?"
- New step schema and saver (`core/onboarding/schemas.ts`, `save-subjects.ts`), the same pattern as products and
  services: client-made UUIDs, `found: true` rows from the scan, saving confirms them.
- Website Analyst and Visual Identity Analyst suggest subjects (unconfirmed, with `source_id`); the photo and video
  analysis links assets to them. The Brand Strategist adds subjects and the brand story to the Brand Bible.
- Settings → Business profile edits subjects. Existing businesses get a **Suggest brand subjects** action (one text
  call over stored data) and suggestions on the next Refresh brand. No one is sent back through onboarding.

### 4. Styles

- New styles, open to every business type, written in the same shape as `IMAGE_BRIEFS`, `VIDEO_BRIEFS` and
  `DIRECT_STYLES`: **Brand film** (anthem), **Atmosphere**, **A day here** (walkthrough; an AI person only when
  the people choice allows), **Ritual** (close-up craft), **Collection**.
- Which formats each can carry, its sound default, and whether it needs people go in `core/content/styles.ts`.
- The style pickers (onboarding, Settings → Content, Create an ad) list them. Existing style wording is unchanged.

### 5. Planner

- Each slot names an offering, a subject, or both. Subjects get labels like offerings (`B1`, `B2`…).
- Code gives facts only: subjects, how often each was used lately, which have real footage, goals, business type.
  The Planner decides the balance; there is no fixed share. Same spreading rule as offerings (no subject twice in a row).
- The Performance Analyst learns offering vs subject posts, and subject kinds, through a new learnings dimension
  (`subject_kind`), so the balance follows results.

### 6. Director step and quality check (brand-subject videos)

Today `produce-video-direct.ts` makes one OpenAI call from context to Seedance prompt. When the slot has a subject,
it becomes:

1. **Treatment** (OpenAI, sees the chosen references): three concepts, the best one developed: logline, emotional
   arc, casting, shot list (subject, action, framing, camera move, light, and for each shot the reference it uses or
   "AI"), sound (voice-over script or music only, and why), words on screen, length. Stored on the brief.
2. **Treatment critic** (OpenAI): truth (the space matches the references, nothing about the place invented, every
   claim backed), realism against `REALISM_CHECKLIST`, hook, brand voice. Below the bar → one rewrite of the treatment.
3. **Seedance prompt** (OpenAI): a compact translation. Look, casting and sound stated once, then the shots in one or
   two lines each, each tied to its reference by plain description ("the coffee bar in reference image 1"). Micro-motion
   and transitions are left to the model. Prompt length is scaled to the shot count; the exact budget is settled by
   measuring today's prompts and a short-vs-long comparison render (paid; ask first).
4. **Seedance** (unchanged call, plus `reference_video_urls` when clips are chosen).
5. **Quality check** after the render, never a re-render: our video watcher (`ai.analyzeVideo`) reads the finished
   video against the treatment and references. Stored in `media.video_qa`: score, shot-by-shot match, drift (invented
   details, the space changed, extra people, stiff motion, unreadable text, wrong length).

The product and service path keeps its single call and its prompt. Once brand videos prove the director step, it is
compared side by side on product videos before any switch (a separate decision).

**Where quality-check lessons go**:
- Per business, automatically: recent drift patterns feed that business's next treatments.
- Across businesses: repeated patterns are listed in the admin panel (`/admin`) for a person to review and decide
  on prompt changes. Never fed into prompts automatically; no client content shown across businesses.

All new knowledge (directing, treatment, critic, reference use) goes into `prompts/knowledge.ts` in its existing
vocabulary and the ROLE, KNOWLEDGE, PROCEDURE, OUTPUT, SELF-CHECK shape. Existing prompts only gain a subject branch.

### 7. Images

- **Space**: start from the client's real photo: relight, recompose, add life (GPT Image 2 with the photo as
  input). Never a generated interior.
- **Collection**: carousel or static with the real items as references; can be fully AI-styled.
- **Experience, story, mood shots**: AI with the subject's references. The existing image QA checks them.
- Manual Create an ad and Media → Create let the client pick a subject.

### 8. Credits and cost

- Folded into existing prices (your call, not asked again): the new text calls (treatment, critic, quality check)
  are cents. Worst case for a 30 s 480p video with a full 30 s of references is $5.10 at the video-input rate, inside
  `video` (70 credits = $7); 720p worst case $11.40 inside `video_720p` (140 = $14). Upload analysis stays under
  `brand_video` and onboarding / brand refresh.
- `weekly/estimate.ts` covers the worst case: max(plain rate × 30 s, video-input rate × (cap + 30 s)) plus the text
  calls, so the run never costs more than was checked.

## Phases (each one usable and checked)

1. **Media library**: analysis fields, subject tags on assets and moments, still frames, trimming and converting clips.
2. **Data and onboarding**: tables, the place card, the subjects step, research suggestions, Settings, the Suggest action.
3. **Planner and styles**: subject slots, new styles, the learnings dimension.
4. **Director, critic and quality check**: treatment, critic, compact prompt, reference clips, `video_qa`, the admin view.
5. **Images and manual create**: subject-aware image ads, carousels, the pickers.

Each phase runs the checks in CLAUDE.md and updates `docs/technical.md`, `docs/database.md` and CLAUDE.md.
New offline checks: reference picking and the seconds cap, clip conversion rules, subject slot rules in the
Planner, the treatment and critic schemas.

## Testing

- Offline checks (free) for every rule above.
- A test set of three brands: a cafe, a gym, and one current product brand (regression check). The client shoots
  the cafe and gym if needed. Comparing prompts before and after costs a few cents of OpenAI; ask first.
- Paid renders only with the client's OK: a short-vs-long prompt comparison, then a handful of
  brand films.

## Decided by the builder (marked as Claude's calls)

- Subject labels (`B1…`), table and column names above, `highlights` as `text[]`.
- `brand_assets.subject_id` as one main subject per photo; moments carry their own subject.
- The exact prompt-length budget, after measurement.
