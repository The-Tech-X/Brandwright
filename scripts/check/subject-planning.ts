// Offline checks of planning posts about brand subjects (no vendor calls, no database): the five subject styles and
// when they rotate in, the Planner's subject labels and the code that checks its choices, the subject reaching the
// post's context, and the learnings tag.
// Run: npm run smoke scripts/check/subject-planning.ts
import assert from "node:assert/strict";
import { DIRECT_STYLES } from "@/prompts/agents/video-direct";
import { IMAGE_STYLE_FORMATS, SUBJECT_STYLES, styleBrief, styleName, stylesFor } from "@/core/content/styles";
import { isImageStyle, isVideoStyle } from "@/core/content/styles";
import type { ImageStyle, VideoStyle } from "@/core/onboarding/options";
import type { PlannerContext } from "@/agents/planner/context";
import type { SlotPlan } from "@/agents/planner/slots";
import { buildPlannerPrompt } from "@/agents/planner/prompt";
import { mergePlan } from "@/agents/planner/merge";
import { plannerSchema } from "@/prompts/agents/planner";
import { activeSubject, type CreativeContext } from "@/agents/creative-director/context";
import { directContext, directPhotos, directPrompt, directRequest, subjectImageRule } from "@/agents/creative-director/direct-context";
import { contentRules } from "@/core/content/prefs";
import { tagsOf } from "@/agents/performance-analyst/data";
import { adObjective } from "@/core/plans/ad-objective";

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

const none = { image: [] as ImageStyle[], video: [] as VideoStyle[] };
const OLD_VIDEO = ["showcase", "faceless", "talking", "ugc", "howto", "bts", "ba", "slides"];
const OLD_STATIC = ["product", "life", "people", "promo", "review", "ba", "bts"];
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ROOFTOP = uuid(1);
const GARDEN = uuid(2);
const BREWS = uuid(3);
const COLD = uuid(10);
const planner = (over: Partial<PlannerContext> = {}): PlannerContext =>
  ({
    businessName: "Ember Coffee",
    language: "en",
    timezone: "UTC",
    goals: ["awareness"],
    rules: { cta: null } as unknown as PlannerContext["rules"],
    talkingFootage: true,
    description: "Rooftop coffee bar",
    postsPerWeek: {},
    bibleId: uuid(99),
    positioning: "",
    valueProp: "",
    offerStack: [],
    pillars: [],
    personas: [{ id: uuid(30), name: "Regular", summary: null, pains: [] }],
    subjects: [
      { id: ROOFTOP, name: "The Rooftop", kind: "space", isHero: true, photos: 2, moments: 1 },
      { id: GARDEN, name: "The Garden", kind: "space", isHero: false, photos: 0, moments: 0 },
      { id: BREWS, name: "Slow brews", kind: "collection", isHero: false, photos: 1, moments: 0 },
    ],
    offerings: [{ id: COLD, name: "Cold brew", kind: "product", isHero: true, priority: 1, price: null, currency: null }],
    offers: [],
    events: [],
    learnings: [],
    recent: [{ angle: "x", offeringId: null, subjectId: ROOFTOP, hookType: null, format: "video" }],
    ...over,
  }) as PlannerContext;
const slot = (index: number, style: SlotPlan["style"], platforms = ["instagram"]): SlotPlan => ({
  index,
  day: `2026-12-0${index + 1}`,
  time: "18:00",
  slotAt: `2026-12-0${index + 1}T18:00:00Z`,
  platforms,
  format: "video",
  style,
  goal: "awareness",
  pillarId: null,
  pillarName: null,
  adObjective: "awareness",
  funnelStage: "tofu",
  isExperiment: false,
});
const choice = (s: string, over: Record<string, unknown> = {}) => ({ slot: s, angle: `angle ${s}`, objective: "feel it", rationale: "because it fits the week", hookType: "question", ...over });

async function main() {
  // ---------- Styles ----------
  await check("styles: no picks and no subjects = today's styles", () => {
    assert.deepEqual(stylesFor("video", none, "real", true), OLD_VIDEO);
    assert.deepEqual(stylesFor("static", none, "real"), OLD_STATIC);
  });
  await check("styles: a space lets in atmosphere and a day here", () => {
    const v = stylesFor("video", none, "real", true, ["space"]);
    for (const s of ["atmosphere", "walkthrough", "film"]) assert.ok(v.includes(s as VideoStyle), s);
    assert.ok(!v.includes("collection" as VideoStyle));
    assert.ok(stylesFor("static", none, "real", false, ["space"]).includes("atmosphere" as ImageStyle));
  });
  await check("styles: a picked subject style is kept without subjects", () => {
    assert.deepEqual(stylesFor("video", { image: [], video: ["film" as VideoStyle] }, "real"), ["film"]);
  });
  await check("styles: every new style has a brief, a name and a sound", () => {
    for (const s of SUBJECT_STYLES) {
      assert.ok(styleName(s), `name ${s}`);
      if (isVideoStyle(s)) {
        assert.ok(styleBrief(s, "video"), `video brief ${s}`);
        assert.ok(DIRECT_STYLES[s], `direct ${s}`);
      }
      if (isImageStyle(s)) for (const f of IMAGE_STYLE_FORMATS[s]) assert.ok(styleBrief(s, f), `${f} brief ${s}`);
    }
  });

  // ---------- Planner ----------
  await check("planner: subjects are labelled with their use and footage", () => {
    const { prompt, labels } = buildPlannerPrompt(planner(), [slot(0, "atmosphere" as VideoStyle)]);
    assert.ok(prompt.includes("[B1] The Rooftop (space, hero) · 2 real photos, 1 video moments · 1 posts in the last 3 weeks"), prompt);
    assert.equal(labels.subject.get("B1"), ROOFTOP);
    assert.ok(prompt.includes("about a brand subject: space"));
  });
  await check("planner: a subject label maps to its id; unknown labels are dropped", () => {
    const ctx = planner();
    const slots = [slot(0, "showcase"), slot(1, "showcase")];
    const reply = plannerSchema.parse({ theme: "Week", rationale: "a good week", slots: [choice("S1", { subject: "B3" }), choice("S2", { subject: "B9" })] });
    const items = mergePlan(ctx, slots, reply, buildPlannerPrompt(ctx, slots).labels);
    assert.equal(items[0].subjectId, BREWS);
    assert.equal(items[1].subjectId, null);
  });
  await check("planner: a subject-style slot without a subject gets the least-used fitting one", () => {
    const ctx = planner();
    const slots = [slot(0, "atmosphere" as VideoStyle), slot(1, "collection" as VideoStyle, ["tiktok"])];
    const reply = plannerSchema.parse({ theme: "Week", rationale: "a good week", slots: [choice("S1"), choice("S2")] });
    const items = mergePlan(ctx, slots, reply, buildPlannerPrompt(ctx, slots).labels);
    assert.equal(items[0].subjectId, GARDEN, "the rooftop had a post lately");
    assert.equal(items[1].subjectId, BREWS);
    const noCollection = planner({ subjects: [{ id: ROOFTOP, name: "The Rooftop", kind: "space", isHero: true, photos: 0, moments: 0 }] });
    const only = mergePlan(noCollection, [slot(0, "collection" as VideoStyle)], plannerSchema.parse({ theme: "Week", rationale: "a good week", slots: [choice("S1")] }), buildPlannerPrompt(noCollection, [slot(0, "collection" as VideoStyle)]).labels);
    assert.equal(only[0].subjectId, null);
  });
  await check("planner: an offering and a subject together are both kept", () => {
    const ctx = planner();
    const slots = [slot(0, "collection" as VideoStyle)];
    const reply = plannerSchema.parse({ theme: "Week", rationale: "a good week", slots: [choice("S1", { subject: "B3", offering: "O1" })] });
    const [item] = mergePlan(ctx, slots, reply, buildPlannerPrompt(ctx, slots).labels);
    assert.deepEqual([item.subjectId, item.offeringId], [BREWS, COLD]);
  });
  await check("planner: the same subject twice in a row is swapped when it can be", () => {
    const ctx = planner();
    const slots = [slot(0, "film" as VideoStyle), slot(1, "film" as VideoStyle), slot(2, "film" as VideoStyle)];
    const reply = plannerSchema.parse({ theme: "Week", rationale: "a good week", slots: [choice("S1", { subject: "B1" }), choice("S2", { subject: "B1" }), choice("S3", { subject: "B3" })] });
    const items = mergePlan(ctx, slots, reply, buildPlannerPrompt(ctx, slots).labels);
    assert.notEqual(items[0].subjectId, items[1].subjectId);
  });

  // ---------- The post ----------
  const subjectRow = { id: ROOFTOP, kind: "space", name: "The Rooftop", description: "Open-air seats over the old town.", highlights: ["Sunset over the domes"], offering_ids: [COLD], active: true, verified: true, is_hero: true, priority: 0 };
  const post = (over: Record<string, unknown> = {}) =>
    ({
      item: { id: "i1", platforms: ["instagram"], format: "video", style: "atmosphere", angle: "Golden hour up here", objective: "Feel the place" },
      rules: contentRules(null),
      ctaLinks: {},
      avoidWords: [],
      business: { name: "Ember Coffee", language: "en", description: "Rooftop coffee bar", tone: "warm", goals: ["awareness"] },
      bible: { positioning: "", valueProp: "", brandStory: "", tone: "", traits: [], examples: [], dos: [], donts: [], neverSay: [], visualRules: [], strategy: null },
      persona: null,
      pillar: null,
      offering: null,
      range: [{ name: "Cold brew", kind: "product", description: null, price: null, currency: null, priceModel: null }],
      offer: null,
      proof: [],
      passages: [],
      subject: activeSubject(subjectRow, [{ id: COLD, name: "Cold brew" }]),
      assets: [
        { id: "a1", kind: "general", description: "Logo wall", offeringId: null, offeringName: null, subjectId: null, storageKey: "k1" },
        { id: "a2", kind: "location", description: "Rooftop at dusk", offeringId: null, offeringName: null, subjectId: ROOFTOP, storageKey: "k2" },
        { id: "a3", kind: "product_photo", description: "Cold brew bottle", offeringId: COLD, offeringName: "Cold brew", subjectId: null, storageKey: "k3" },
      ],
      ...over,
    }) as unknown as CreativeContext;
  await check("post: the subject's facts are in the context", () => {
    const text = directContext(post(), null, []);
    assert.ok(text.includes("BRAND SUBJECT (what this post is about): The Rooftop"), text);
    assert.ok(text.includes("Sunset over the domes") && text.includes("Includes: Cold brew"));
  });
  await check("post: the subject's photos go first", () => {
    // A place sends only its own photos (phase 5): another photo could become its interior
    assert.deepEqual(directPhotos(post(), 2).map((a) => a.id), ["a2"]);
  });
  await check("post: without a subject the context is as before", () => {
    const text = directContext(post({ subject: null }), null, []);
    assert.ok(!text.includes("BRAND SUBJECT"));
    assert.deepEqual(directPhotos(post({ subject: null }), 2).map((a) => a.id), ["a1", "a2"]);
  });
  await check("post: an archived subject is ignored", () => {
    assert.equal(activeSubject({ ...subjectRow, active: false }, []), null);
    assert.equal(activeSubject(null, []), null);
  });

  // ---------- Image ads ----------
  const look = (quality: number, hero = false) => ({ angle: "wide", light: "", people: "none", quality, hero });
  const placePhotos = [
    { id: "a1", kind: "general", description: "Logo wall", offeringId: null, offeringName: null, subjectId: null, storageKey: "k1", look: null },
    { id: "a2", kind: "location", description: "Rooftop at dusk", offeringId: null, offeringName: null, subjectId: ROOFTOP, storageKey: "k2", look: look(3) },
    { id: "a3", kind: "product_photo", description: "Cold brew bottle", offeringId: COLD, offeringName: "Cold brew", subjectId: null, storageKey: "k3", look: null },
    { id: "a4", kind: "location", description: "Rooftop bar", offeringId: null, offeringName: null, subjectId: ROOFTOP, storageKey: "k4", look: look(5, true) },
    { id: "a5", kind: "location", description: "Another branch", offeringId: null, offeringName: null, subjectId: null, storageKey: "k5", look: null },
  ];
  const imagePost = (over: Record<string, unknown> = {}) => post({ item: { id: "i1", platforms: ["instagram"], format: "static", style: "atmosphere", angle: "Golden hour", objective: "Feel it" }, assets: placePhotos, ...over });

  await check("image: a space starts from its own photos and never another place's", () => {
    assert.deepEqual(directPhotos(imagePost(), 4).map((a) => a.id), ["a4", "a2"]);
    assert.match(subjectImageRule("space", 2), /never invent/i);
  });
  await check("image: a space without photos is never drawn", () => {
    const unlinked = placePhotos.map((a) => ({ ...a, subjectId: null }));
    const ids = directPhotos(imagePost({ assets: unlinked }), 4).map((a) => a.id);
    assert.ok(!ids.includes("a2") && !ids.includes("a4") && !ids.includes("a5"), ids.join());
    assert.match(subjectImageRule("space", 0), /don't show the room/i);
  });
  await check("image: a collection sends its items' photos", () => {
    const collection = activeSubject({ ...subjectRow, kind: "collection", name: "Cold range" }, [{ id: COLD, name: "Cold brew" }]);
    assert.deepEqual(directPhotos(imagePost({ subject: collection }), 3).map((a) => a.id), ["a4", "a2", "a3"]);
    assert.match(subjectImageRule("collection", 1), /each looking exactly like its real photo/i);
  });
  await check("image: an offering post keeps its own photos and gets the subject line", () => {
    const offering = { id: COLD, name: "Cold brew" };
    // The product leads; the subject's own photos follow, so a product on the rooftop shows the real rooftop
    assert.deepEqual(directPhotos(imagePost({ offering }), 4).map((a) => a.id), ["a3", "a4", "a2"]);
    assert.deepEqual(directPhotos(imagePost({ offering, subject: null }), 4).map((a) => a.id), ["a3"]);
    assert.ok(directPrompt("CONTEXT", false, subjectImageRule("space", 2)).includes(subjectImageRule("space", 2)));
  });
  await check("image: no subject, no subject line", () => {
    assert.ok(directPrompt("CONTEXT", true, null).startsWith(directRequest(true)));
    assert.equal(directPrompt("CONTEXT", true, null), `${directRequest(true)}\n\nCONTEXT`);
  });

  // ---------- Create an ad ----------
  await check("create: the objective follows the product, then the subject, never a fact", () => {
    assert.deepEqual(adObjective(COLD, { name: "The Rooftop" }), { objective: "Sell this product", funnel: "bofu" });
    const s = adObjective(null, { name: "The Rooftop" });
    assert.equal(s.funnel, "tofu");
    assert.ok(!s.objective.includes("Rooftop") && /experience/i.test(s.objective));
    assert.deepEqual(adObjective(null, null), { objective: "Make people want to discover the brand", funnel: "tofu" });
  });

  // ---------- Learnings ----------
  const tagItem = (over: Record<string, unknown>) =>
    ({ id: "i1", angle: null, hook_type: null, hook_text: null, format: "video", framework: null, levers: [], pillar_id: null, persona_id: null, offering_id: null, subject: null, ...over }) as Parameters<typeof tagsOf>[0];
  const kindTag = (item: Parameters<typeof tagsOf>[0]) => tagsOf(item, "video", "2026-12-01T18:00:00Z", "UTC").find((t) => t.dimension === "subject_kind")?.value;
  await check("learn: a subject post is tagged with its kind", () => {
    assert.equal(kindTag(tagItem({ subject: { kind: "space" }, offering_id: COLD })), "space");
  });
  await check("learn: an offering post is \"offering\", neither is \"brand\"", () => {
    assert.equal(kindTag(tagItem({ offering_id: COLD })), "offering");
    assert.equal(kindTag(tagItem({})), "brand");
  });

  console.log(`\n${passed} passed${process.exitCode ? ", some failed" : ""}`);
}

main();
