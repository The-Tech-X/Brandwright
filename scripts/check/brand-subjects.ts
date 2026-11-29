// Offline checks of brand subjects (no vendor calls, no database): the subject model, the onboarding schemas and the
// place flag, the Brand Hub list, how AI suggestions are merged with what the client has, and subjects in the Brand Bible.
// Run: npm run smoke scripts/check/brand-subjects.ts
import assert from "node:assert/strict";
import { SUBJECT_KIND_LABELS, SUBJECT_KINDS, subjectFromRow } from "@/core/brand/subjects";
import { contentSchema, productsSchema, servicesSchema, toFieldErrors } from "@/core/onboarding/schemas";
import { resourceSchema } from "@/core/brand/resources";
import { applySubjectSuggestions, subjectBook, type SubjectInput } from "@/agents/research/subjects";
import { subjectSuggestionsSchema } from "@/prompts/agents/brand-subjects";
import { buildSourceBook } from "@/agents/brand-strategist/sources";
import { assembleBible } from "@/agents/brand-strategist/checks";
import type { StrategistInput } from "@/agents/brand-strategist/inputs";
import { audienceSchema, bibleCoreSchema } from "@/prompts/agents/brand-bible";
import { bibleContentSchema } from "@/core/brand/bible";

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

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  // The subject model
  await check("subjects: a row becomes a subject", () => {
    const s = subjectFromRow({ id: uuid(1), kind: "space", name: "Rooftop", description: null, highlights: null, offering_ids: null, is_hero: true, active: true, verified: false });
    assert.deepEqual(s, { id: uuid(1), kind: "space", name: "Rooftop", description: null, highlights: [], offeringIds: [], isHero: true, active: true, verified: false });
  });
  await check("subjects: every kind has a label and a description", () => {
    for (const k of SUBJECT_KINDS) assert.ok(SUBJECT_KIND_LABELS[k].label && SUBJECT_KIND_LABELS[k].description, k);
  });

  // Onboarding: the place flag and subjects in the business step
  const product = (id: string) => ({ id, name: "Cold brew", price: 4, currency: "USD", url: "", isHero: false, photos: [], benefits: [], audience: "", objections: [] });
  const subject = (over: Record<string, unknown> = {}) => ({ id: uuid(20), kind: "collection", name: "Signature cold brews", description: "", highlights: [], offeringIds: [], isHero: false, ...over });
  const productsDraft = (subjects: unknown[]) => ({ products: [product(uuid(10))], offers: [], reviews: [], dates: [], subjects });
  await check("onboarding: a subject needs a name", () => {
    const r = productsSchema.safeParse(productsDraft([subject({ name: " " })]));
    assert.ok(!r.success && toFieldErrors(r.error)["subjects.0.name"]);
  });
  await check("onboarding: a collection can only point at listed products", () => {
    const r = productsSchema.safeParse(productsDraft([subject({ offeringIds: [uuid(99)] })]));
    assert.ok(!r.success && toFieldErrors(r.error)["subjects.0.offeringIds"]);
    assert.ok(productsSchema.safeParse(productsDraft([subject({ offeringIds: [uuid(10)] })])).success);
  });
  await check("onboarding: products without subjects still validate", () => {
    assert.ok(productsSchema.safeParse(productsDraft([])).success);
  });
  await check("onboarding: services check their subjects against the services", () => {
    const service = { id: uuid(30), name: "Personal training", priceModel: "subscription", price: 99, currency: "USD", included: "", url: "", turnaround: "", steps: [] };
    const base = { services: [service], area: "local", areas: "", caseStudies: [], yearsInBusiness: null, credentials: [], teamPhotos: [], leadMagnetUrl: "", faqs: [] };
    assert.ok(servicesSchema.safeParse({ ...base, subjects: [subject({ kind: "experience", offeringIds: [uuid(30)] })] }).success);
    assert.ok(!servicesSchema.safeParse({ ...base, subjects: [subject({ kind: "experience", offeringIds: [uuid(10)] })] }).success);
  });
  await check("onboarding: the place flag is a plain yes or no", () => {
    assert.equal(contentSchema.shape.isPlace.safeParse(undefined).success, false);
    assert.equal(contentSchema.shape.isPlace.parse(true), true);
  });

  // Brand Hub: the subjects list and linking an asset to a subject
  await check("hub: a subject can be created with offerings", () => {
    const v: Record<string, unknown> = resourceSchema("subjects", "create").parse({ name: "Signature cold brews", kind: "collection", offering_ids: [uuid(10)] });
    assert.deepEqual(v.offering_ids, [uuid(10)]);
  });
  await check("hub: an asset can be linked to a subject", () => {
    assert.equal((resourceSchema("assets", "update").parse({ subject_id: uuid(20) }) as Record<string, unknown>).subject_id, uuid(20));
  });
  await check("hub: a kind that isn't one of the four is rejected", () => {
    assert.equal(resourceSchema("subjects", "create").safeParse({ name: "x", kind: "menu" }).success, false);
  });

  // Suggesting subjects and linking photos and video moments: how the AI's answer is merged
  const clientSubject = { id: uuid(40), kind: "space" as const, name: "The Rooftop", description: null, highlights: [], offeringIds: [], isHero: false, active: true, verified: true };
  const input: SubjectInput = {
    business: "Business: Ember Coffee",
    subjects: [clientSubject],
    offerings: [{ id: uuid(10), name: "Cold brew", kind: "product" }],
    passages: [{ id: uuid(50), text: "Our slow-drip cold brews steep for 18 hours.", sourceId: uuid(51) }],
    photos: [
      { id: uuid(60), description: "Wide shot of the bar at dusk", subjectId: null },
      { id: uuid(61), description: "Rooftop seats", subjectId: uuid(40) },
    ],
    moments: [{ assetId: uuid(70), index: 2, shows: "barista pouring cold brew over ice", subjectId: null }],
    dismissed: [],
  };
  const book = subjectBook(input);
  const reply = (r: unknown) => subjectSuggestionsSchema.parse(r);
  await check("suggest: the book labels every source", () => {
    for (const label of ["[B1]", "[O1]", "[C1]", "[P1]", "[P2]", `[V1.3]`]) assert.ok(book.text.includes(label), label);
  });
  await check("suggest: a new subject waits for the client, with its source", () => {
    const r = applySubjectSuggestions(input, book, reply({ subjects: [{ kind: "collection", name: "Slow-drip cold brews", description: "Steeped 18 hours.", highlights: ["18-hour steep"], offerings: ["O1"], sources: ["C1"], existing: null }], links: [] }));
    assert.equal(r.inserts.length, 1);
    const row = r.inserts[0];
    assert.deepEqual({ active: row.active, verified: row.verified, source_id: row.source_id, offering_ids: row.offering_ids, kind: row.kind }, { active: false, verified: false, source_id: uuid(51), offering_ids: [uuid(10)], kind: "collection" });
  });
  await check("suggest: the same name as a client subject is not added again", () => {
    const r = applySubjectSuggestions(input, book, reply({ subjects: [{ kind: "space", name: "the rooftop ", description: "x", highlights: [], offerings: [], sources: ["C1"], existing: null }], links: [] }));
    assert.equal(r.inserts.length, 0);
  });
  await check("suggest: a client's own photo link is kept", () => {
    const r = applySubjectSuggestions(input, book, reply({ subjects: [], links: [{ asset: "P2", subject: "B1" }, { asset: "P1", subject: "B1" }] }));
    assert.deepEqual(r.assetLinks, [{ assetId: uuid(60), subjectId: uuid(40) }]);
  });
  await check("suggest: a video moment is linked by its V label, also to a new subject", () => {
    const r = applySubjectSuggestions(input, book, reply({ subjects: [{ kind: "collection", name: "Slow-drip cold brews", description: "", highlights: [], offerings: [], sources: ["C1"], existing: null }], links: [{ asset: "V1.3", subject: "Slow-drip cold brews" }] }));
    assert.deepEqual(r.momentLinks, [{ assetId: uuid(70), index: 2, subjectId: r.inserts[0].id }]);
  });
  await check("suggest: a subject the client rejected or archived is not suggested again", () => {
    const withDismissed = { ...input, dismissed: ["Live jazz nights"] };
    const r = applySubjectSuggestions(withDismissed, subjectBook(withDismissed), reply({ subjects: [{ kind: "experience", name: "Live Jazz Night", description: "", highlights: [], offerings: [], sources: ["C1"], existing: null }], links: [] }));
    assert.equal(r.inserts.length, 0);
  });
  await check("suggest: unknown labels are dropped", () => {
    const r = applySubjectSuggestions(input, book, reply({ subjects: [{ kind: "space", name: "Garden", description: "", highlights: [], offerings: ["O9"], sources: ["C9"], existing: null }], links: [{ asset: "P9", subject: "B1" }, { asset: "P1", subject: "B7" }] }));
    assert.deepEqual(r.inserts[0].offering_ids, []);
    assert.equal(r.inserts[0].source_id, null);
    assert.deepEqual(r.assetLinks, []);
  });
  await check("suggest: one broken item doesn't lose the rest", () => {
    const parsed = reply({ subjects: [{ kind: "menu", name: "x" }, { kind: "story", name: "Why we roast", description: "", highlights: [], offerings: [], sources: [], existing: null }], links: [{ asset: 3 }, { asset: "P1", subject: "B1" }] });
    assert.equal(parsed.subjects.length, 1);
    assert.equal(parsed.links.length, 1);
  });

  // The Brand Bible: subjects are numbered sources, and an optional brand story
  const strategist: StrategistInput = {
    businessName: "Ember Coffee",
    language: "en",
    answers: { description: "Rooftop specialty coffee bar" },
    offerings: [{ id: uuid(10), name: "Cold brew", kind: "product", price: null, currency: null, benefits: [], audience: null, isHero: true, pending: false }],
    subjects: [{ ...clientSubject, highlights: ["Sunset views"] }],
    proof: [],
    kit: "",
    marketNotes: [],
    winningHooks: [],
    avoidWords: [],
  };
  const passagesB = [{ id: uuid(50), text: "Founded by two baristas in 2019.", title: null }];
  const coreWith = (brandStory: unknown) =>
    bibleCoreSchema.parse({
      positioning: { text: "Coffee with a view", sources: ["A1", "B1"] },
      valueProp: { text: "Slow coffee above the city", sources: ["B1"] },
      tone: { summary: { text: "Warm", sources: ["A1"] }, traits: [], examples: [] },
      brandStory,
    });
  const audienceB = audienceSchema.parse({
    personas: [1, 2, 3].map((n) => ({ name: `P${n}`, summary: "s", sources: ["A1"] })),
    pillars: [1, 2, 3, 4].map((n) => ({ name: `L${n}`, description: "d", share: 25, funnelStage: "tofu", examples: [] })),
  });
  await check("bible: subjects are numbered sources", () => {
    const bookB = buildSourceBook(strategist, passagesB);
    assert.ok(bookB.text.includes("[B1] The Rooftop (space)"));
    assert.ok(bookB.text.includes("Sunset views"));
    assert.deepEqual(bookB.toRefs(["B1"]), [`subject:${uuid(40)}`]);
  });
  await check("bible: a sourced brand story is kept", () => {
    const { content } = assembleBible(coreWith({ text: "Two baristas opened it in 2019.", sources: ["C1"] }), audienceB, buildSourceBook(strategist, passagesB), [], null);
    assert.equal(content.brand_story?.text, "Two baristas opened it in 2019.");
  });
  await check("bible: a story without a source is dropped", () => {
    const { content } = assembleBible(coreWith({ text: "Born from a dream.", sources: [] }), audienceB, buildSourceBook(strategist, passagesB), [], null);
    assert.equal(content.brand_story ?? null, null);
  });
  await check("bible: an old bible without a story still parses", () => {
    const { content } = assembleBible(coreWith(undefined), audienceB, buildSourceBook(strategist, passagesB), [], null);
    const old: Record<string, unknown> = { ...content };
    delete old.brand_story;
    assert.ok(bibleContentSchema.safeParse(old).success);
  });

  console.log(`\n${passed} passed${process.exitCode ? ", some failed" : ""}`);
}

main();
