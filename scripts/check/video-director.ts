// Offline checks of the director path for brand-subject videos (no vendor calls, no database): the reference
// shortlist and the clip plan within the cost cap, the treatment, critic and prompt rules, the quality check report
// and its lessons, and the admin summary across businesses.
// Run: npm run smoke scripts/check/video-director.ts
import assert from "node:assert/strict";
import { pickedReferences, planReferenceClips, shortlistReferences, type RefCandidate } from "@/creative/video/references";
import { usesDirector } from "@/agents/creative-director/treatment";
import { directVideoCostUsd, referenceSecondsCap } from "@/agents/weekly/reference-budget";
import type { CreativeContext } from "@/agents/creative-director/context";
import type { Moment } from "@/core/brand/footage";
import { DIRECTING } from "@/prompts/knowledge";
import { videoCheckSchema } from "@/prompts/agents/video-check";
import { driftLessons, type VideoQa } from "@/core/creative/video-qa";
import { videoCheckPrompt } from "@/prompts/agents/video-check";
import { summariseBrands, summariseVideoQuality } from "@/core/admin/video-quality";
import { VIDEO_TRUTH } from "@/prompts/agents/video-direct";
import { TREATMENT_SYSTEM, CRITIC_SYSTEM, critiqueSchema, passes, promptBudget, treatmentPrompt, treatmentSchema } from "@/prompts/agents/video-treatment";

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) =>
  Promise.resolve()
    .then(fn)
    .then(
      () => {
        passed++;
        console.log(`ok   ${name}`);
      },
      (e) => {
        console.error(`FAIL ${name}\n     ${e instanceof Error ? e.message : e}`);
        process.exitCode = 1;
      }
    );

const SUBJECT = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
type Asset = CreativeContext["assets"][number];
const photo = (id: string, over: Partial<Asset> = {}): Asset => ({
  id,
  kind: "location",
  description: `photo ${id}`,
  offeringId: null,
  offeringName: null,
  subjectId: SUBJECT,
  storageKey: `b/brand/photos/${id}.jpg`,
  look: { angle: "wide", light: "", people: "none", quality: 4, hero: false },
  ...over,
});
const moment = (assetId: string, over: Partial<Moment> = {}): Moment =>
  ({
    start: 0,
    end: 4,
    shows: `moment of ${assetId}`,
    shot: "wide",
    people: "none",
    talking: false,
    product: false,
    quality: 4,
    use: "place",
    subject: { x: "center", y: "middle" },
    textArea: "bottom",
    lines: [],
    bestAt: 2,
    still: `b/brand/videos/${assetId}-still.jpg`,
    subjectId: SUBJECT,
    assetId,
    offeringId: null,
    orientation: "portrait",
    storageKey: `b/brand/videos/${assetId}.mp4`,
    ...over,
  }) as Moment;

async function main() {
  await check("refs: the subject's photos and moments are shortlisted, best first, angles varied", () => {
    const assets = [
      photo("p1", { look: { angle: "wide", light: "", people: "none", quality: 5, hero: false } }),
      photo("p2", { look: { angle: "wide", light: "", people: "none", quality: 5, hero: false } }),
      photo("p3", { look: { angle: "detail", light: "", people: "none", quality: 3, hero: false } }),
      photo("x1", { subjectId: OTHER, look: { angle: "close-up", light: "", people: "none", quality: 5, hero: false } }),
    ];
    const moments = [moment("v1", { quality: 4, shot: "close-up" }), moment("v2", { quality: 2 }), moment("v3", { subjectId: OTHER })];
    const list = shortlistReferences(SUBJECT, assets, moments);
    assert.deepEqual(
      list.map((c) => c.assetId),
      ["p1", "v1", "p3", "p2"]
    );
    assert.deepEqual(
      list.map((c) => c.label),
      ["R1", "R2", "R3", "R4"]
    );
    assert.equal(list[1].kind, "moment");
    assert.deepEqual(list[1].clip, { storageKey: "b/brand/videos/v1.mp4", start: 0, end: 4 });
    assert.equal(list[0].imageKey, "b/brand/photos/p1.jpg");
  });

  await check("refs: a post with a product also shortlists the product's photos", () => {
    const product = photo("pp", { kind: "product_photo", subjectId: null, offeringId: "o1", look: { angle: "close-up", light: "", people: "none", quality: 4, hero: false } });
    const ids = (offeringId: string | null) => shortlistReferences(SUBJECT, [photo("p1"), product], [], 12, offeringId).map((c) => c.assetId);
    assert.deepEqual(ids("o1"), ["p1", "pp"]);
    assert.deepEqual(ids(null), ["p1"]);
  });

  await check("refs: an old moment without a still is a clip-only candidate", () => {
    const [c] = shortlistReferences(SUBJECT, [], [moment("v1", { still: undefined as unknown as null, bestAt: undefined as unknown as number })]);
    assert.equal(c.imageKey, null);
    assert.ok(c.clip);
  });

  const asMoment = (id: string, still: boolean): RefCandidate => ({
    label: id,
    kind: "moment",
    assetId: id,
    description: id,
    quality: 4,
    angle: "wide",
    imageKey: still ? `${id}.jpg` : null,
    clip: { storageKey: `${id}.mp4`, start: 0, end: 4 },
  });

  await check("refs: clips never pass the cap; the rest become stills", () => {
    const plan = planReferenceClips(
      [
        { candidate: asMoment("a", true), asClip: true },
        { candidate: asMoment("b", true), asClip: true },
        { candidate: asMoment("c", false), asClip: true },
      ],
      6
    );
    assert.deepEqual(
      plan.clips.map((c) => c.label),
      ["a"]
    );
    assert.deepEqual(
      plan.images.map((c) => c.label),
      ["b"]
    );
    assert.equal(plan.clipSec, 4);
  });

  await check("refs: no cap means no clips", () => {
    const plan = planReferenceClips([{ candidate: asMoment("a", true), asClip: true }], 0);
    assert.equal(plan.clips.length, 0);
    assert.equal(plan.images.length, 1);
  });

  await check("refs: a clip with references costs no more than without", () => {
    for (const r of ["480p", "720p"] as const)
      for (const out of [10, 20, 30]) assert.ok(directVideoCostUsd(out, referenceSecondsCap(out, r), r) <= directVideoCostUsd(out, 0, r) + 1e-9, `${out}s ${r}`);
  });


  const shot = (over: Record<string, unknown> = {}) => ({ start: 0, end: 3, shows: "the coffee bar at opening", action: "a barista lifts the shutter", framing: "wide", camera: "slow push-in", light: "early sun", reference: "R1", asClip: false, sound: "shutter rattle", ...over });
  const treatment = (over: Record<string, unknown> = {}) => ({
    concept: "The first ten minutes of the day",
    alternatives: ["A regular's ritual", "The room after dark"],
    logline: "The café wakes up before the city does.",
    arc: "Hook: the shutter. Build: the room fills with light. Payoff: the first cup. Ending: the door opens.",
    casting: "One barista, late 20s",
    durationSec: 12,
    shots: [shot(), shot({ start: 3, end: 7, reference: "AI" }), shot({ start: 7, end: 12, reference: "R2", asClip: true })],
    sound: { mode: "music", why: "warm and slow", voiceover: "" },
    words: { onScreen: ["Open from 7"], spoken: [] },
    title: "Morning at the café",
    hook: "The shutter goes up",
    message: "Mornings start here",
    ctaLabel: "Visit us",
    captions: { instagram: "Mornings start here." },
    ...over,
  });

  await check("director: a broken shot doesn't lose the treatment", () => {
    const t = treatmentSchema.parse(treatment({ shots: [shot(), { start: "x" }, shot({ start: 3, end: 6, reference: "nonsense" })] }));
    assert.equal(t.shots.length, 2);
    assert.equal(t.shots[1].reference, "AI");
  });

  await check("director: the bar", () => {
    const c = (o: Record<string, unknown>) => critiqueSchema.parse({ truth: 9, realism: 8, hook: 8, voice: 8, problems: [], fixes: [], ...o });
    assert.equal(passes(c({})), true);
    assert.equal(passes(c({ truth: 7 })), false);
    assert.equal(passes(c({ hook: 6 })), false);
    assert.equal(passes(c({ realism: 7, hook: 7, voice: 7, truth: 8 })), true);
  });

  await check("director: the prompt budget grows with shots and stops at the max", () => {
    assert.equal(promptBudget(3), 1740);
    assert.equal(promptBudget(40), 4500);
  });

  await check("director: the prompts carry the truth rules and the references", () => {
    for (const system of [TREATMENT_SYSTEM, CRITIC_SYSTEM]) {
      assert.ok(system.includes(VIDEO_TRUTH));
      assert.ok(system.includes(DIRECTING));
    }
    const text = treatmentPrompt({
      context: "BUSINESS: a café",
      style: "atmosphere",
      references: [{ label: "R1", kind: "photo", assetId: "p1", description: "the coffee bar", quality: 5, angle: "wide", imageKey: "k.jpg", clip: null }],
      platforms: [{ key: "instagram", label: "Instagram", captionMax: 2200 }],
      language: "English",
      musicMood: null,
      logo: false,
      recent: [],
      lessons: ["Keep the room exactly as in the references"],
      critique: null,
    });
    assert.ok(text.includes("[R1]"));
    assert.ok(text.includes("Keep the room exactly as in the references"));
  });

  await check("director: only an active subject without a reference video takes the director path", () => {
    const ctx = (o: Partial<CreativeContext>) => ({ subject: null, reference: null, ...o }) as CreativeContext;
    const subject = { id: SUBJECT, kind: "space", name: "Rooftop", description: "", highlights: [], offerings: [] } as unknown as CreativeContext["subject"];
    assert.equal(usesDirector(ctx({ subject })), true);
    assert.equal(usesDirector(ctx({})), false);
    assert.equal(usesDirector(ctx({ subject, reference: {} as CreativeContext["reference"] })), false);
  });

  await check("director: references in the brief map back to their files", () => {
    const list = shortlistReferences(SUBJECT, [photo("p1")], [moment("v1", { quality: 5 })]);
    const t = treatmentSchema.parse(
      treatment({
        shots: [
          shot({ reference: "R1", asClip: false }),
          shot({ start: 3, end: 6, reference: "R2", asClip: true }),
          shot({ start: 6, end: 9, reference: "R1", asClip: true }),
          shot({ start: 9, end: 12, reference: "R9" }),
          shot({ start: 9, end: 12, reference: "AI" }),
        ],
      })
    );
    const picks = pickedReferences(t, list);
    assert.deepEqual(
      picks.map((p) => [p.candidate.assetId, p.asClip]),
      [
        ["v1", true],
        ["p1", false],
      ]
    );
  });

  await check("qa: a partly broken report keeps what parses; unknown kinds are \"other\"", () => {
    const r = videoCheckSchema.parse({
      score: "7",
      summary: "Close to the plan",
      shots: [{ index: 1, match: "yes", note: "" }, { index: "x" }, { index: 2, match: "maybe", note: "drifts" }],
      drift: [{ kind: "space_changed", note: "the bar moved" }, { kind: "aliens", note: "?" }, "nonsense"],
    });
    assert.equal(r.score, 7);
    assert.equal(r.shots.length, 2);
    assert.equal(r.shots[1].match, "partly");
    assert.deepEqual(
      r.drift.map((d) => d.kind),
      ["space_changed", "other"]
    );
  });

  const qa = (kinds: string[]): VideoQa => ({ score: 6, summary: "", shots: [], drift: kinds.map((kind) => ({ kind, note: "n" })), checkedAt: "2026-11-29T00:00:00Z" }) as VideoQa;

  await check("qa: a kind seen twice becomes a lesson, once doesn't", () => {
    const lessons = driftLessons([qa(["space_changed", "stiff_motion"]), qa(["space_changed"]), qa(["extra_people"]), { error: "watcher down", checkedAt: "x" } as VideoQa]);
    assert.equal(lessons.length, 1);
    assert.match(lessons[0], /place|space|room/i);
  });

  await check("qa: no reports, no lessons", () => {
    assert.deepEqual(driftLessons([]), []);
  });

  await check("admin: patterns count videos and businesses per drift kind", () => {
    const rows = [
      { businessId: "biz-a", qa: qa(["space_changed", "space_changed", "stiff_motion"]) },
      { businessId: "biz-a", qa: qa(["space_changed"]) },
      { businessId: "biz-b", qa: qa(["space_changed"]) },
      { businessId: "biz-c", qa: { error: "watcher down", checkedAt: "x" } as VideoQa },
    ];
    const s = summariseVideoQuality(rows);
    assert.equal(s.checked, 3);
    assert.equal(s.failed, 1);
    assert.equal(s.averageScore, 6);
    assert.deepEqual(s.kinds[0], { kind: "space_changed", label: "The place changed", videos: 3, businesses: 2 });
    assert.equal(s.kinds[1].kind, "stiff_motion");
  });

  await check("admin: each brand gets its own count, average and top drift", () => {
    const rows = [
      { businessId: "biz-a", qa: qa(["space_changed", "stiff_motion"]) },
      { businessId: "biz-a", qa: qa(["space_changed"]) },
      { businessId: "biz-b", qa: { error: "watcher down", checkedAt: "x" } as VideoQa },
    ];
    const brands = summariseBrands(rows, new Map([["biz-a", "Royal Gypsy"]]));
    assert.deepEqual(brands[0], { businessId: "biz-a", name: "Royal Gypsy", checked: 2, failed: 0, averageScore: 6, topKinds: ["The place changed", "Stiff or slow motion"] });
    assert.deepEqual(brands[1], { businessId: "biz-b", name: "Unnamed business", checked: 0, failed: 1, averageScore: null, topKinds: [] });
  });

  await check("check: a video with no treatment is checked against its prompt", () => {
    const text = videoCheckPrompt({ prompt: "Shot 1: the espresso pours. Shot 2: the logo.", concept: "Morning ritual", durationSec: 12 }, []);
    assert.match(text, /Morning ritual/);
    assert.match(text, /12 seconds/);
    assert.match(text, /the espresso pours/);
  });

  await check("admin: the overall summary itself carries no note or business id", () => {
    const secret = { businessId: "biz-secret", qa: { score: 5, summary: "the Rooftop Café sign", shots: [{ index: 1, match: "no", note: "secret note" }], drift: [{ kind: "invented_detail", note: "secret note" }], checkedAt: "x" } as VideoQa };
    const out = JSON.stringify(summariseVideoQuality([secret]));
    assert.ok(!out.includes("biz-secret") && !out.includes("secret note") && !out.includes("Rooftop"));
  });

  console.log(`\n${passed} checks passed${process.exitCode ? ", some FAILED" : ""}`);
}

void main();
