import { platformMeta } from "@/config/platforms";
import { CTA_LINK_KEY, ctaWords, peopleRule } from "@/core/content/prefs";
import { isImageStyle, styleBrief } from "@/core/content/styles";
import { briefSchema, type Brief, type CtaLink } from "@/core/creative/brief";
import { SUBJECT_KIND_LABELS, type SubjectKind } from "@/core/brand/subjects";
import { imageWordsRule, type AdText } from "@/core/creative/ad-text";
import type { CreativeContext } from "./context";

// "Direct" image ads (the mode in config/image-ads.ts): no Creative Director. Everything the Creative Director
// would have read goes to the image model as plain facts, after a short creative brief (directRequest), together
// with the product photos and the logo; the QA Critic then checks the picture. The brief that goes with the post
// is made by code, since the post still needs a title, captions and a call to action.

/** What the images attached to the request are, in order (so the model knows which is the product and which the logo) */
export interface DirectImage {
  url: string;
  what: string;
  /** The product or service a product photo shows, so the context can say which picked products have none */
  offeringId?: string | null;
}

export interface DirectColours {
  primary: string;
  accent: string;
  heading: string;
  body: string;
}

/** One from each list in turn (a1, b1, c1, a2, b2…), so every list gets its first item in before any gets a second */
export function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

const list = (label: string, values: string[]) => (values.length ? [`${label}: ${values.join("; ")}`] : []);

/** The price as the owner set it (" · price …", or nothing): a service may be "from", per hour, monthly or a quote */
function priceText(price: number | null, currency: string | null, model: string | null): string {
  const amount = `${price} ${currency ?? ""}`.trim();
  if (model === "quote") return " · price on request";
  if (price === null) return "";
  return ` · price ${model === "from" ? `from ${amount}` : model === "hourly" ? `${amount} per hour` : model === "subscription" ? `${amount} (monthly or per package)` : amount}`;
}

/** A post about the brand lists this many products and services, so the range fits in the image model's prompt */
const MAX_RANGE = 12;

/**
 * The photos sent with a direct image or video: the product's own; for a post about the brand, the
 * brand's photos and each product's in turn (the context's order); a product with no photo of its own
 * gets a couple of the brand's own (never another product's, which would pull it into the picture). A post about a
 * brand subject gets the photos that show it first, then the rest in the same order.
 */
export function directPhotos(ctx: CreativeContext, max: number): CreativeContext["assets"] {
  const s = ctx.subject;
  // The subject's own photos, its hero photos first, then the best
  const own = s ? ctx.assets.filter((a) => a.subjectId === s.id).sort((x, y) => Number(!!y.look?.hero) - Number(!!x.look?.hero) || (y.look?.quality ?? 3) - (x.look?.quality ?? 3)) : [];
  const products = ctx.products ?? [];
  if (products.length > 1) {
    // Several products (Copy a video): one photo of each first, in the owner's order, so every product is seen as it
    // really is; then two of the brand subject's own; then each product's next photo in turn, then the subject's rest
    const each = interleave(products.map((p) => ctx.assets.filter((a) => a.offeringId === p.id && !own.includes(a))));
    const firsts = products.length - products.filter((p) => !each.some((a) => a.offeringId === p.id)).length;
    const picks = [...each.slice(0, firsts), ...own.slice(0, 2), ...each.slice(firsts), ...own.slice(2)];
    // No photo of any of them: a couple of the brand's own, never another product's
    return (picks.length ? picks : ctx.assets.filter((a) => !a.offeringId).slice(0, 2)).slice(0, max);
  }
  if (!ctx.offering && s) {
    const rest = ctx.assets.filter((a) => a.subjectId !== s.id);
    // A place is only ever its own photos: another place's photo would become its interior. With none, no place photo goes
    if (s.kind === "space") return (own.length ? own : rest.filter((a) => a.kind !== "location")).slice(0, max);
    // A collection's items look like their real photos
    const items = s.kind === "collection" ? rest.filter((a) => a.offeringId && s.offeringIds.includes(a.offeringId)) : [];
    return [...own, ...items, ...rest.filter((a) => !items.includes(a))].slice(0, max);
  }
  if (!ctx.offering) return ctx.assets.slice(0, max);
  const product = ctx.assets.filter((a) => a.offeringId === ctx.offering!.id);
  // A product with a brand subject: its photos lead, then the subject's own (the product on the real rooftop)
  if (product.length) return [...product, ...own.filter((a) => !product.includes(a))].slice(0, max);
  return [...own, ...ctx.assets.filter((a) => !a.offeringId && !own.includes(a))].slice(0, own.length ? max : 2);
}

/**
 * How the image model treats the post's brand subject, by its kind: a place starts from its real photos and is never
 * invented; a collection keeps each item as in its photo; an experience or a story is staged freely around what's real.
 */
export function subjectImageRule(kind: SubjectKind, ownPhotos: number): string {
  if (kind === "space")
    return ownPhotos
      ? "- The place (BRAND SUBJECT): start from its real photos attached: the same room, layout, materials, colours, furniture, windows and view. Relight it, recompose it and bring it to life with people, light and the moment, but never invent a room, a view, a feature or a sign it doesn't have."
      : "- The place (BRAND SUBJECT): there is no photo of it, so don't show the room or the building (never a made-up interior). Carry its spirit through a close detail, people, hands, a cup or the light, nothing that could contradict the real place.";
  if (kind === "collection")
    return "- The collection (BRAND SUBJECT): show its items together as one family, each looking exactly like its real photo; the setting, styling and light around them are yours.";
  if (kind === "experience")
    return "- The experience (BRAND SUBJECT): show the moment of living it. Anything real that's attached (the place, the team, the items) looks as in its photos; the people, light and styling are yours, but nothing about how or where it happens is invented.";
  return "- The story (BRAND SUBJECT): tell it in one picture that carries its feeling. Any real place or person shown looks as in its photos; the facts of the story come only from the details.";
}

/** What the post's brand subject is, from the client's own words (the Creative Director's book uses it too). */
export function subjectLines(s: NonNullable<CreativeContext["subject"]>): string[] {
  return [
    `BRAND SUBJECT (what this post is about): ${s.name} (${SUBJECT_KIND_LABELS[s.kind].label.toLowerCase()}: ${SUBJECT_KIND_LABELS[s.kind].description.toLowerCase()})`,
    ...(s.description ? [s.description] : []),
    ...list("What makes it special", s.highlights),
    ...list("Includes", s.offerings),
  ];
}

/** One product or service as plain lines: its name, price, details, benefits and FAQs */
function offeringLines(o: NonNullable<CreativeContext["offering"]>, prefix = ""): string[] {
  const price = priceText(o.price, o.currency, o.priceModel);
  const a = o.attributes ?? {};
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const steps = Array.isArray(a.process) ? a.process.filter((s): s is string => typeof s === "string" && !!s.trim()) : [];
  const where = [text(a.area), text(a.areas)].filter(Boolean).join(": ");
  return [
    `${prefix}${o.kind === "service" ? "SERVICE" : "PRODUCT"}: ${o.name}${price}${o.description ? ` · ${o.description}` : ""}`,
    ...(text(a.included) ? [`What's included: ${text(a.included)}`] : []),
    ...(text(a.turnaround) ? [`Turnaround: ${text(a.turnaround)}`] : []),
    ...(steps.length ? [`How it works: ${steps.map((s, i) => `${i + 1}. ${s}`).join(" ")}`] : []),
    ...(where ? [`Where it's offered: ${where}`] : []),
    ...list("Benefits", o.benefits),
    ...(o.audience ? [`For: ${o.audience}`] : []),
    ...list("Objections and FAQs", o.objections),
  ];
}

/** The business, the post and the research as plain text: the same information the Creative Director gets. */
export function directContext(ctx: CreativeContext, colours: DirectColours | null, images: DirectImage[]): string {
  const b = ctx.bible;
  const it = ctx.item;
  const lines: string[] = [];

  lines.push(`BUSINESS: ${ctx.business.name} (language: ${ctx.business.language})`, `About: ${ctx.business.description}`);
  if (ctx.business.yearsInBusiness) lines.push(`In business for ${ctx.business.yearsInBusiness} years`);
  if (ctx.business.goals.length) lines.push(`Goals, in order: ${ctx.business.goals.join(", then ")}`);
  if (b.positioning) lines.push(`Positioning: ${b.positioning}`);
  if (b.valueProp) lines.push(`Value proposition: ${b.valueProp}`);
  if (b.brandStory) lines.push(`Brand story: ${b.brandStory}`);

  lines.push("", "VOICE", `Tone sliders: ${ctx.business.tone}`);
  if (b.tone) lines.push(`Tone: ${b.tone}`);
  lines.push(...b.traits.map((t) => `- ${t}`));
  lines.push(...(b.examples.length ? [`Example lines: ${b.examples.map((e) => `"${e}"`).join(" ")}`] : []), ...list("Do", b.dos), ...list("Don't", b.donts));
  const never = [...new Set([...ctx.avoidWords, ...b.neverSay])];
  lines.push(...list("Never say", never));

  const st = b.strategy;
  if (st) {
    lines.push("", "MARKET", `Sophistication: ${st.sophistication}/5${st.sophisticationWhy ? ` (${st.sophisticationWhy})` : ""}`);
    lines.push(...list("Desires buyers bring", st.desires), ...list("Beliefs they hold", st.beliefs), ...(st.identity ? [`Who they become: ${st.identity}`] : []));
    if (st.mechanism) lines.push(`How it works differently: ${st.mechanism.text}`);
    lines.push(...list("Brand cues", st.distinctiveAssets));
  }

  lines.push("", "BRAND LOOK");
  if (colours) lines.push(`Colours: primary ${colours.primary}, accent ${colours.accent}`, `Fonts: ${colours.heading} (headings), ${colours.body} (text)`);
  if (ctx.photoStyle) lines.push(`Photo style: ${ctx.photoStyle}`);
  if (ctx.layoutStyle) lines.push(`Layout style: ${ctx.layoutStyle}`);
  if (ctx.designLanguage) lines.push(`Design language (the brand's website: its signature look and how it moves): ${ctx.designLanguage}`);
  lines.push(...list("Visual rules", b.visualRules));

  lines.push("", "THIS POST", `Platforms: ${it.platforms.map((p) => platformMeta(p).label).join(", ")}`, `Angle: ${it.angle ?? "brand post"}`);
  if (it.objective) lines.push(`What it should do: ${it.objective}`);
  if (!ctx.offering && ctx.subject) lines.push("Product: none picked; this post is about the brand subject below (BRAND SUBJECT)");
  else if (!ctx.offering) lines.push(`Product: none picked, so no single product or service is the star of this post${ctx.range.length ? "; where it shows what the business sells, it shows the range (WHAT THE BUSINESS SELLS)" : ""}`);
  if (it.ad_objective) lines.push(`Objective: ${it.ad_objective}`);
  if (it.desire) lines.push(`Desire: ${it.desire}`);
  if (it.awareness_level) lines.push(`Audience awareness: ${it.awareness_level}`);
  if (it.style && isImageStyle(it.style)) lines.push(`Content style the owner chose: ${styleBrief(it.style, "static")}`);
  const people = peopleRule(ctx.rules.people);
  if (people) lines.push(`People: ${people}`);
  if (ctx.pillar) lines.push(`Content pillar: ${ctx.pillar.name}${ctx.pillar.description ? ` (${ctx.pillar.description})` : ""}`);

  if (ctx.persona) {
    const p = ctx.persona;
    lines.push("", `AUDIENCE: ${p.name}`, ...(p.summary ? [p.summary] : []), ...list("Pains", p.pains), ...list("Desires", p.desires), ...list("Objections", p.objections), ...list("Buying triggers", p.triggers), ...list("Words they use", p.phrases));
  }

  if (ctx.subject) lines.push("", ...subjectLines(ctx.subject));

  if (!ctx.offering && ctx.range.length) {
    const shown = ctx.range.slice(0, MAX_RANGE);
    lines.push(
      "",
      "WHAT THE BUSINESS SELLS",
      ...shown.map((o) => {
        const about = o.description?.replace(/\s+/g, " ").trim();
        return `- ${o.kind === "service" ? "Service" : "Product"}: ${o.name}${priceText(o.price, o.currency, o.priceModel)}${about ? ` · ${about.length > 110 ? `${about.slice(0, 110).trimEnd()}…` : about}` : ""}`;
      }),
      ...(ctx.range.length > shown.length ? [`- and ${ctx.range.length - shown.length} more`] : [])
    );
  }

  const products = ctx.products ?? [];
  if (products.length > 1) {
    // Copy a video with several products: each its own block, in the order they appear in the video
    lines.push("", `PRODUCTS (${products.length}, in the order the owner wants them shown: each one takes its own place in the video, in this order)`);
    products.forEach((o, i) => {
      lines.push(...offeringLines(o, `${i + 1}. `));
      // Without a photo the model would invent its look: it stays plain and true to the description
      if (!images.some((im) => im.offeringId === o.id)) lines.push("No photo of it is attached: show it only as its description says, plainly, with no made-up design details.");
    });
  } else if (ctx.offering) lines.push("", ...offeringLines(ctx.offering));
  if (ctx.offer) {
    const o = ctx.offer;
    lines.push("", `OFFER: ${o.title}${o.details ? ` · ${o.details}` : ""}${o.code ? ` · code ${o.code}` : ""}${o.endsAt ? ` · ends ${o.endsAt.slice(0, 10)}` : ""}`);
  }
  if (ctx.proof.length) {
    // Reviews, and for services also case studies, certifications and awards
    lines.push("", "REVIEWS AND PROOF");
    ctx.proof.forEach((p) => lines.push(`- ${p.kind}${p.author ? ` by ${p.author}` : ""}${p.rating ? ` (${p.rating}/5)` : ""}: ${p.content}`));
  }
  if (ctx.passages.length) {
    lines.push("", "FROM THE WEBSITE");
    ctx.passages.forEach((p) => lines.push(`- ${p.text.replace(/\s+/g, " ")}`));
  }

  lines.push("", "WHERE PEOPLE GO NEXT");
  lines.push(...Object.entries(ctx.ctaLinks).map(([k, v]) => `${k}: ${v}`));
  if (ctx.rules.cta) lines.push(`Owner's chosen next step: ${ctaWords(ctx.rules.cta)}`);

  if (images.length) lines.push("", "ATTACHED IMAGES", ...images.map((im, i) => `Image ${i + 1}: ${im.what}`));
  return lines.join("\n");
}

/**
 * What goes to the image model: the request and a short creative brief (concept, golden-ratio composition, the
 * words), then everything above. Left to itself the model made plain product photos with no words. The model never
 * draws the logo (it redraws it badly, in a painted box): it keeps the top corners clear and our code places the
 * real logo file there (creative/logo-overlay.ts) when the owner shows it.
 */
export const directRequest = (logo: boolean, text: AdText = "full") =>
  [
    "Create one new, scroll-stopping ad image for this business's post, based on the details below. The attached images are references (see ATTACHED IMAGES): make a new picture, not a collage or a copy of them.",
    "",
    "HOW TO MAKE IT",
    "- Concept: one bold, creative idea that brings the post's angle (THIS POST) to life through a striking setting, styling, light or point of view, at the level of a top agency campaign. Never a plain catalogue shot or a copy of the reference photo.",
    "- Product: what is sold looks exactly like its photos (shape, colours, pattern, details). A person in a product photo is not part of the product: show a new person or none, as the People line says.",
    text === "none"
      ? "- Composition: golden ratio. The main subject sits on a golden-ratio line or point (about 0.618 of the width or height, not dead centre unless the concept needs symmetry), balanced by calm, open space; nothing important touches the edges."
      : "- Composition: golden ratio. The main subject sits on a golden-ratio line or point (about 0.618 of the width or height, not dead centre unless the concept needs symmetry); the words sit in the calm, open part of the picture, balanced against the subject; nothing important touches the edges.",
    imageWordsRule(text),
    logo
      ? `- Logo: don't draw any logo, signature or brand mark. Keep the top-left and top-right corners calm and free of ${text === "none" ? "" : "words and "}the main subject: the brand's real logo is added in one of them afterwards.`
      : "- Logo: no logo goes on this ad. Don't draw one or invent a brand mark.",
    "- Colours: the brand's colours (BRAND LOOK) where they fit. Colour codes are values, never text to write.",
    `- An ad the owner likes (when ATTACHED IMAGES has one): make this ad the same way, with its layout, composition, camera angle, styling, type and mood. It comes before the concept and composition lines above; the product, ${text === "none" ? "" : "the words, "}the facts and the logo are still this business's, never the other brand's${text === "none" ? ", and the owner's choice of no words stands even if that ad has words" : ""}.`,
  ].join("\n");

/** Kie's prompt box is large but not endless; the context rarely comes near this. */
const MAX_PROMPT = 12_000;

/** The research labels the Brand Bible keeps for itself: "(sources: ["A2", "O1"])" means nothing to a picture */
const withoutSources = (text: string) => text.replace(/\s*\(sources: \[[^\]]*\]\)/g, "");

export function directPrompt(context: string, logo: boolean, subjectRule: string | null = null, words: AdText = "full"): string {
  const text = withoutSources(`${directRequest(logo, words)}${subjectRule ? `\n${subjectRule}` : ""}\n\n${context}`);
  return text.length > MAX_PROMPT ? `${text.slice(0, MAX_PROMPT).trimEnd()}…` : text;
}

/** The post's brief, made by code (no AI): a title, a caption per platform and the call to action. */
export function directBrief(ctx: CreativeContext, referenceAssetId: string | null): Brief {
  const it = ctx.item;
  const angle = (it.angle ?? "").trim() || `${ctx.offering?.name ?? ctx.business.name}`;
  const key = ctx.rules.cta ? CTA_LINK_KEY[ctx.rules.cta] : null;
  const link: CtaLink = (key && ctx.ctaLinks[key] ? key : "website") as CtaLink;
  const next = ctx.rules.cta ? ctaWords(ctx.rules.cta) : "Learn more";
  const url = ctx.ctaLinks[link] ?? ctx.ctaLinks.website ?? "";
  const captions: Record<string, string> = {};
  for (const platform of it.platforms) {
    const text = [angle, [next, url].filter(Boolean).join(" · ")].filter(Boolean).join("\n\n");
    captions[platform] = text.slice(0, platformMeta(platform).captionMaxLength);
  }
  return briefSchema.parse({
    kind: "static",
    message: angle.slice(0, 300).padEnd(5, "."),
    hook: { type: "bold_claim", text: angle.slice(0, 200).padEnd(3, ".") },
    framework: "aida",
    levers: [],
    cta: { label: next.split(/\s+/).slice(0, 4).join(" ").slice(0, 40).padEnd(2, "."), link },
    claims: [],
    captions,
    referenceAssetId,
    style: it.style,
    headline: angle.slice(0, 80).padEnd(2, "."),
    imagePrompt: "Direct ad: the image model made the whole ad from the full business context and the attached images.",
    layout: "spotlight",
  });
}
