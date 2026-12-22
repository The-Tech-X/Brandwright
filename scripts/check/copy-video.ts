// Offline checks of Copy a video with several products or a brand subject, and the text choice on posts made by hand
// (no vendor calls, no database): the photos sent and their order, the PRODUCTS section, the writer's rules, and the
// Words lines for images and videos.
// Run: npm run smoke scripts/check/copy-video.ts
import assert from "node:assert/strict";
import { activeSubject, type CreativeContext } from "@/agents/creative-director/context";
import { directContext, directPhotos, directPrompt, directRequest, interleave } from "@/agents/creative-director/direct-context";
import { contentRules } from "@/core/content/prefs";
import { AD_TEXT, adTextOf, imageWordsRule, videoWordsRule } from "@/core/creative/ad-text";
import { DIRECT_VIDEO } from "@/config/video-direct";
import { copySeconds, directVideoPrompt, directVideoSystem, severalProductsRule } from "@/prompts/agents/video-direct";
import { REAL_FOOTAGE } from "@/prompts/knowledge";
import { referenceVideoSchema } from "@/prompts/agents/reference-video";
import { seedancePromptRequest, treatmentPrompt } from "@/prompts/agents/video-treatment";

let passed = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}\n     ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  }
};

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RED = uuid(1);
const LEMON = uuid(2);
const CHOC = uuid(3);
const SHOP = uuid(10);

const product = (id: string, name: string, price: number | null = null) => ({
  id,
  name,
  kind: "product",
  description: `${name}, baked daily`,
  price,
  currency: price === null ? null : "INR",
  priceModel: null,
  benefits: [],
  objections: [],
  audience: null,
  url: null,
  attributes: {},
});
const photo = (id: string, offeringId: string | null, offeringName: string | null, subjectId: string | null = null) => ({
  id,
  kind: offeringId ? "product_photo" : "location",
  description: id,
  offeringId,
  offeringName,
  subjectId,
  storageKey: `k-${id}`,
  look: null,
});
const shopRow = { id: SHOP, kind: "space", name: "Our bakery", description: "A tiny corner bakery.", highlights: ["Ovens on show"], offering_ids: [], active: true };

const post = (over: Record<string, unknown> = {}) => {
  const products = [product(RED, "Red velvet", 650), product(LEMON, "Lemon tart", 420), product(CHOC, "Chocolate truffle")];
  return {
    item: { id: "i1", platforms: ["instagram"], format: "video", style: null, angle: "The reference video, made again with these 3 products", objective: "Sell" },
    rules: contentRules(null),
    ctaLinks: {},
    avoidWords: [],
    business: { name: "Crumb", language: "en", description: "A bakery", tone: "warm", goals: ["sales"] },
    bible: { positioning: "", valueProp: "", brandStory: "", tone: "", traits: [], examples: [], dos: [], donts: [], neverSay: [], visualRules: [], strategy: null },
    persona: null,
    pillar: null,
    offering: products[0],
    products,
    range: [],
    offer: null,
    proof: [],
    passages: [],
    subject: null,
    // The loader's order: each product's photos in turn, then the rest
    assets: [photo("r1", RED, "Red velvet"), photo("l1", LEMON, "Lemon tart"), photo("r2", RED, "Red velvet"), photo("l2", LEMON, "Lemon tart"), photo("r3", RED, "Red velvet"), photo("g1", null, null)],
    ...over,
  } as unknown as CreativeContext;
};

// ---------- Photos ----------
check("interleave: one of each before any second", () => {
  assert.deepEqual(interleave([["a1", "a2", "a3"], ["b1"], [], ["d1", "d2"]]), ["a1", "b1", "d1", "a2", "d2", "a3"]);
});

check("photos: one of each product first, in the owner's order", () => {
  const ids = directPhotos(post(), DIRECT_VIDEO.maxPhotosSeveral).map((a) => a.id);
  assert.deepEqual(ids.slice(0, 2), ["r1", "l1"]);
  // Then the next of each, and never the brand's general photo while products have more
  assert.deepEqual(ids, ["r1", "l1", "r2", "l2", "r3"]);
});

check("photos: the cap keeps every product's first photo", () => {
  const ids = directPhotos(post(), 3).map((a) => a.id);
  assert.deepEqual(ids, ["r1", "l1", "r2"]);
});

check("photos: a brand subject's own photos come right after the first round", () => {
  const assets = [...post().assets, photo("s1", null, null, SHOP), photo("s2", null, null, SHOP), photo("s3", null, null, SHOP)];
  const ids = directPhotos(post({ assets, subject: activeSubject(shopRow, []) }), 6).map((a) => a.id);
  assert.deepEqual(ids, ["r1", "l1", "s1", "s2", "r2", "l2"]);
});

check("photos: no product photo at all falls back to two of the brand's own", () => {
  const ids = directPhotos(post({ assets: [photo("g1", null, null), photo("g2", null, null), photo("g3", null, null)] }), 6).map((a) => a.id);
  assert.deepEqual(ids, ["g1", "g2"]);
});

check("photos: one product keeps the old rule", () => {
  const one = post({ products: [product(RED, "Red velvet")] });
  assert.deepEqual(directPhotos(one, 4).map((a) => a.id), ["r1", "r2", "r3"]);
});

// ---------- Context ----------
check("context: several products are listed in order, each with its facts", () => {
  const images = [{ url: "u1", what: "red", offeringId: RED }, { url: "u2", what: "lemon", offeringId: LEMON }];
  const text = directContext(post(), null, images);
  assert.ok(text.includes("PRODUCTS (3, in the order the owner wants them shown"), text);
  const red = text.indexOf("1. PRODUCT: Red velvet · price 650 INR");
  const lemon = text.indexOf("2. PRODUCT: Lemon tart · price 420 INR");
  const choc = text.indexOf("3. PRODUCT: Chocolate truffle");
  assert.ok(red > 0 && lemon > red && choc > lemon, text);
  // Only the product with no photo is told to stay plain
  assert.equal(text.split("No photo of it is attached").length - 1, 1);
  assert.ok(text.indexOf("No photo of it is attached") > choc);
});

check("context: one product is shown as before", () => {
  const text = directContext(post({ products: [product(RED, "Red velvet", 650)] }), null, []);
  assert.ok(!text.includes("PRODUCTS (") && text.includes("\nPRODUCT: Red velvet · price 650 INR"), text);
});

// ---------- The video writer ----------
const writer = (over: Partial<Parameters<typeof directVideoPrompt>[0]> = {}) =>
  directVideoPrompt({ context: "CTX", style: null, platforms: [{ key: "instagram", label: "Instagram", captionMax: 2200 }], language: "en", musicMood: null, logo: false, reference: "20 seconds. Three cakes in turn.", recent: [], ...over });

check("writer: several products get the mapping rule, in order", () => {
  const text = writer({ products: ["Red velvet", "Lemon tart", "Chocolate truffle"] });
  assert.ok(text.includes(severalProductsRule(["Red velvet", "Lemon tart", "Chocolate truffle"])));
  assert.ok(text.includes("1. Red velvet, 2. Lemon tart, 3. Chocolate truffle"));
  assert.match(text, /made with their products \(SEVERAL PRODUCTS\)/);
  assert.match(severalProductsRule(["A", "B"]), /never an invented product/);
});

check("writer: one product, no mapping rule", () => {
  const text = writer({ products: ["Red velvet"] });
  assert.ok(!text.includes("SEVERAL PRODUCTS"));
  assert.match(text, /made with their product or service/);
});

check("writer: a brand subject in a copy is set in its real place", () => {
  const text = writer({ products: [], subject: "Our bakery" });
  assert.match(text, /BRAND SUBJECT IN THE COPY: this video is also about Our bakery/);
  assert.match(text, /made with their brand subject/);
  assert.ok(!writer({ reference: null, subject: "Our bakery" }).includes("BRAND SUBJECT IN THE COPY"), "only for a copy");
});

check("breakdown: a description over its limit is cut, never emptied", () => {
  const scene = { start: 0, end: 9.3, shows: "s".repeat(5000), shot: "x".repeat(5000), camera: "c".repeat(5000), action: "a".repeat(5000) };
  const r = referenceVideoSchema.parse({ duration: 9.3, look: "l".repeat(5000), pacing: "p".repeat(5000), sound: { voice: "none", music: "m".repeat(5000), effects: 3 }, scenes: [scene] });
  for (const t of [r.look, r.pacing, r.sound.music, r.scenes[0].shows, r.scenes[0].shot, r.scenes[0].camera, r.scenes[0].action]) assert.ok(t.length >= 300 && t.endsWith("…"), String(t.length));
  // What isn't text at all is still left out
  assert.equal(r.sound.effects, "");
  assert.equal(r.captions, "");
});

check("writer: a copy matches its reference, an original has its own idea, and both look filmed", () => {
  const copy = directVideoSystem(true);
  const original = directVideoSystem(false);
  assert.ok(copy.includes("match it, not to improve it") && !copy.includes("Imagine three clearly different ways"));
  assert.ok(original.includes("Imagine three clearly different ways") && !original.includes("Study the REFERENCE VIDEO"));
  for (const s of [copy, original]) {
    assert.ok(s.includes(REAL_FOOTAGE));
    assert.match(s, /never ask for a web address/);
  }
});

check("writer: a copy keeps the reference's length and isn't told to differ from recent videos", () => {
  assert.deepEqual([9.3, 2, 45].map(copySeconds), [9, 4, 30]);
  const text = writer({ referenceSec: 9.3, recent: ["A bell and a bowl"] });
  assert.ok(text.includes("Length: 9 seconds, as the reference.") && !text.includes("RECENT VIDEOS"), text);
  assert.match(writer({ referenceSec: 9.3, products: ["A", "B"] }), /Length: 9 seconds, as the reference; longer, up to 30/);
  assert.match(writer({ referenceSec: 45 }), /longer than the video model can make/);
  const original = writer({ reference: null, recent: ["A bell and a bowl"] });
  assert.ok(original.includes("RECENT VIDEOS") && original.includes("Length: 4 to 30 seconds"));
});

// ---------- Text on the ad ----------
check("text: null and unknown values mean full", () => {
  assert.equal(adTextOf(null), "full");
  assert.equal(adTextOf("nonsense"), "full");
  for (const t of AD_TEXT) assert.equal(adTextOf(t), t);
});

check("text: images keep their words line unless the owner chose otherwise", () => {
  // The full choice is the request as it always was
  assert.equal(directRequest(true), directRequest(true, "full"));
  assert.ok(directRequest(true).includes("the price as given") && directRequest(true).includes("free of words and the main subject"));
  const noPrice = directRequest(true, "no_price");
  assert.ok(!noPrice.includes("the price as given") && noPrice.includes("no price, amount or discount figure anywhere"));
  const none = directRequest(true, "none");
  assert.ok(none.includes(imageWordsRule("none")) && !none.includes("short headline") && !none.includes("the words sit"), none);
  assert.ok(directPrompt("CTX", false, null, "none").includes("Words: none"));
});

check("text: videos get the owner's choice, and nothing when it's full", () => {
  assert.equal(videoWordsRule("full"), null);
  assert.ok(!writer().includes("Words on screen: NONE"));
  assert.ok(writer({ words: "none" }).includes(videoWordsRule("none")!));
  assert.match(videoWordsRule("none")!, /may still speak/);
  assert.ok(writer({ words: "no_price" }).includes(videoWordsRule("no_price")!));
});

check("text: directed videos carry it into the treatment and the Seedance prompt", () => {
  const input = { context: "CTX", style: null, references: [], platforms: [], language: "en", musicMood: null, logo: false, recent: [], lessons: [], critique: null };
  assert.ok(treatmentPrompt({ ...input, words: "none" }).includes(videoWordsRule("none")!));
  assert.ok(!treatmentPrompt(input).includes("Words on screen"));
  const t = { shots: [] } as unknown as Parameters<typeof seedancePromptRequest>[0];
  assert.ok(seedancePromptRequest(t, { images: [], clips: [], logo: false }, 1000, "no_price").includes(videoWordsRule("no_price")!));
});

check("limits: at most 5 products, and room for one photo of each", () => {
  assert.equal(DIRECT_VIDEO.maxProducts, 5);
  assert.ok(DIRECT_VIDEO.maxPhotosSeveral >= DIRECT_VIDEO.maxProducts);
});

console.log(`\n${passed} checks passed${process.exitCode ? ", some failed" : ""}`);
