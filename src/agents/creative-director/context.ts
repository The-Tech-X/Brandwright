import type { SubjectKind } from "@/core/brand/subjects";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getItem, getPlan, approvedBible } from "@/core/plans/plans";
import type { BibleStrategy } from "@/core/brand/bible";
import type { PlanItem } from "@/core/plans/types";
import { TEMPLATE_IDS, type TemplateId } from "@/core/creative/brief";
import { contentRules, type ContentRules } from "@/core/content/prefs";
import { layoutsFor } from "@/core/content/styles";
import { loadMoments, referenceLessons, type Moment } from "@/core/brand/footage";
import type { ReferenceVideo } from "@/prompts/agents/reference-video";
import type { PhotoLook } from "@/prompts/agents/photo-descriptions";
import { loadReference } from "./reference";
import { interleave } from "./direct-context";
import { ai } from "@/providers/ai/registry";
import type { Usage } from "@/providers/usage";

// Everything the Creative Director may use for one slot. Only confirmed facts: active offerings,
// verified offers and proof. Brand Brain passages are searched by the slot's angle. The client's
// content choices (styles, people, logo, next step, music) come along as rules.

type Offering = { id: string; name: string; kind: string; description: string | null; price: number | null; currency: string | null; priceModel: string | null; benefits: string[]; objections: string[]; audience: string | null; url: string | null; attributes?: Record<string, unknown> };

export interface CreativeContext {
  item: PlanItem;
  weekStart: string;
  business: { name: string; language: string; description: string; tone: string; goals: string[]; yearsInBusiness?: number | null };
  /** The client's onboarding choices */
  rules: ContentRules;
  ctaLinks: Record<string, string>;
  avoidWords: string[];
  bible: { positioning: string; valueProp: string; /** Who the brand is and why it exists; "" when the Bible has none */ brandStory: string; tone: string; traits: string[]; examples: string[]; dos: string[]; donts: string[]; neverSay: string[]; visualRules: string[]; strategy: BibleStrategy | null };
  persona: { id: string; name: string; summary: string | null; pains: string[]; desires: string[]; objections: string[]; triggers: string[]; phrases: string[] } | null;
  pillar: { name: string; description: string | null } | null;
  offering: Offering | null;
  /**
   * Copy a video with several products: every active one the owner picked, in the order they appear in the
   * reference (the first is `offering`). One product, or none, leaves it with at most that one.
   */
  products: Offering[];
  /** The brand subject the post is about (only an active one), with the names of its products or services */
  subject: { id: string; kind: SubjectKind; name: string; description: string | null; highlights: string[]; offerings: string[]; offeringIds: string[] } | null;
  /** A post about the brand (no offering): every active product and service, so the range is known. Empty otherwise */
  range: { name: string; kind: string; description: string | null; price: number | null; currency: string | null; priceModel: string | null }[];
  offer: { id: string; title: string; details: string | null; code: string | null; endsAt: string | null } | null;
  proof: { id: string; kind: string; content: string; author: string | null; rating: number | null }[];
  /** The client's own photos; `offeringName` says which product a product photo shows, `subjectId` which brand subject a photo shows */
  /** `look`: how the photo was shot (brand_assets.photo_analysis), or null before it was analysed */
  assets: { id: string; kind: string; description: string | null; offeringId: string | null; offeringName: string | null; subjectId: string | null; storageKey: string; look: PhotoLook | null }[];
  passages: { id: string; text: string }[];
  recentHooks: string[];
  photoStyle: string | null;
  /** How the brand's layouts look, and its website's signature look and motion (brand kit) */
  layoutStyle: string | null;
  designLanguage: string | null;
  /** Ad layouts this slot may use: its style's, narrowed to the brand kit's picks when they fit */
  layouts: TemplateId[];
  /** The business's last image ads' designs, newest first, so the next one looks different */
  recentDesigns: { layout: TemplateId; align: string; headlineCase: string; priceStyle: string }[];
  /** The idea and picture of the business's last image ads, newest first, so a free ad is a different idea */
  recentConcepts: string[];
  /** What the brand's logo looks like to the art director, or null when no logo goes on the ad */
  logoTone: "dark" | "light" | "both" | null;
  /** Video slots: usable moments of the client's own videos (best first) */
  moments: Moment[];
  /** Video slots: what the client's reference videos do well (pacing, structure), never copied */
  lessons: string[];
  /** Video slots made from a reference video: its scene-by-scene breakdown, to make the same video for this product */
  reference?: ReferenceVideo | null;
  /** Brand tone sliders (0–100), for the video look */
  tone: Record<string, number>;
  industry: string | null;
}

const TONE_WORDS: Record<string, [string, string]> = { formal: ["casual", "formal"], playful: ["serious", "playful"], bold: ["calm", "bold"], technical: ["simple", "technical"] };

function toneLine(tone: Record<string, number> | null): string {
  return Object.entries(TONE_WORDS)
    .map(([axis, [left, right]]) => {
      const v = Number(tone?.[axis] ?? 50);
      return v >= 60 ? right : v <= 40 ? left : `between ${left} and ${right}`;
    })
    .join(", ");
}

/** The post's brand subject when it's still active (an archived one makes the post a plain brand post), its offerings named. */
export function activeSubject(row: Record<string, any> | null, offerings: { id: string; name: string }[]): CreativeContext["subject"] {
  if (!row || row.active !== true) return null;
  const names = new Map(offerings.map((o) => [o.id, o.name]));
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    description: row.description ?? null,
    highlights: row.highlights ?? [],
    offerings: ((row.offering_ids ?? []) as string[]).map((id) => names.get(id)).filter((n): n is string => !!n),
    // Only the active ones (those the names list knows), so an archived product's photos never go
    offeringIds: ((row.offering_ids ?? []) as string[]).filter((id) => names.has(id)),
  };
}

const texts = (claims: any[] | undefined) => (claims ?? []).map((c) => c?.text).filter(Boolean) as string[];

/** An offering row as the Creative Director reads it */
function toOffering(o: Record<string, any>): Offering {
  return {
    id: o.id,
    name: o.name,
    kind: o.kind,
    description: o.description,
    price: o.price,
    currency: o.currency,
    priceModel: o.price_model,
    benefits: o.benefits ?? [],
    objections: o.objections ?? [],
    audience: o.audience,
    url: o.url,
    // A service's details: what's included, turnaround, how it works, where it's offered
    attributes: o.attributes ?? {},
  };
}

/**
 * A post about the brand: the brand's own photos and each product's, taken in turn (brand, product A,
 * product B… then again), so the first few show the brand and its range instead of one product.
 */
function mixed<T extends { offering_id: string | null }>(rows: T[]): T[] {
  const groups = new Map<string, T[]>([["brand", []]]);
  for (const r of rows) {
    const key = r.offering_id ?? "brand";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out: T[] = [];
  for (let i = 0; out.length < rows.length; i++) for (const g of groups.values()) if (g[i]) out.push(g[i]);
  return out;
}

export async function loadCreativeContext(db: SupabaseClient, itemId: string): Promise<{ ctx: CreativeContext; usage: Usage | null }> {
  const item = await getItem(db, itemId);
  // Copy a video may name several products (offering_ids, in order); every other post has one at most
  const productIds = [...new Set([...(item.offering_id ? [item.offering_id] : []), ...(item.offering_ids ?? [])])];
  const several = productIds.length > 1;
  const [plan, bible] = await Promise.all([getPlan(db, item.plan_id), approvedBible(db)]);
  const [subjectRow, profile, persona, pillar, offering, range, offer, proof, assets, kit, hooks] = await Promise.all([
    item.subject_id ? db.from("brand_subjects").select("*").eq("id", item.subject_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    db.from("business_profile").select("*").single(),
    item.persona_id ? db.from("personas").select("*").eq("id", item.persona_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    item.pillar_id ? db.from("content_pillars").select("name, description").eq("id", item.pillar_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    productIds.length ? db.from("offerings").select("*").in("id", productIds).eq("active", true) : Promise.resolve({ data: [], error: null }),
    item.offering_id
      ? Promise.resolve({ data: [], error: null })
      : db.from("offerings").select("id, name, kind, description, price, currency, price_model").eq("active", true).order("created_at").limit(40),
    item.offer_id ? db.from("offers").select("*").eq("id", item.offer_id).eq("active", true).maybeSingle() : Promise.resolve({ data: null, error: null }),
    db
      .from("proof_items")
      .select("id, kind, content, author, rating, offering_id")
      .eq("verified", true)
      .or(productIds.length ? `offering_id.is.null,offering_id.in.(${productIds.join(",")})` : "offering_id.is.null")
      .limit(12),
    // The client's own photos only: references are other brands' posts, never used as ours
    db
      .from("brand_assets")
      .select("id, kind, ai_description, offering_id, subject_id, storage_key, tags, photo_analysis, offerings(name)")
      .in("kind", ["product_photo", "person", "general", "team", "location", "work"])
      .order("created_at")
      .limit(60),
    db.from("brand_kit").select("photo_style, layout_style, design_language, template_ids, logo_variants").single(),
    db.from("hook_library").select("text").order("created_at", { ascending: false }).limit(25),
  ]);
  for (const r of [subjectRow, profile, persona, pillar, offering, range, offer, proof, assets, kit, hooks]) if (r.error) throw r.error;
  // The picked products in the owner's order (an archived one drops out); the first is the post's product
  const productRows = productIds.flatMap((id) => (offering.data ?? []).filter((o) => o.id === id));
  const lead = productRows[0] ?? null;
  // Several products: each one's own photos, even when the business has more photos than the general read takes
  const extraPhotos = several
    ? await db
        .from("brand_assets")
        .select("id, kind, ai_description, offering_id, subject_id, storage_key, tags, photo_analysis, offerings(name)")
        .in("offering_id", productIds)
        .order("created_at")
        .limit(40)
    : { data: [], error: null };
  if (extraPhotos.error) throw extraPhotos.error;

  // A collection or experience names its products or services (only active ones)
  const subjectOfferingIds: string[] = subjectRow.data?.active ? (subjectRow.data.offering_ids ?? []) : [];
  const subjectOfferings = subjectOfferingIds.length ? await db.from("offerings").select("id, name").in("id", subjectOfferingIds).eq("active", true) : { data: [], error: null };
  if (subjectOfferings.error) throw subjectOfferings.error;

  // Image ads: the last image ads' designs (any week), so this one doesn't repeat them
  const { data: recent, error: recentError } =
    item.format === "static"
      ? await db.from("plan_items").select("brief").eq("format", "static").neq("id", item.id).not("brief", "is", null).order("created_at", { ascending: false }).limit(4)
      : { data: [], error: null };
  if (recentError) throw recentError;
  const recentDesigns = (recent ?? []).flatMap((r) => {
    const b = r.brief as { layout?: string; design?: { align?: string; headlineCase?: string; priceStyle?: string } } | null;
    return b?.layout && (TEMPLATE_IDS as readonly string[]).includes(b.layout)
      ? [{ layout: b.layout as TemplateId, align: b.design?.align ?? "left", headlineCase: b.design?.headlineCase ?? "normal", priceStyle: b.design?.priceStyle ?? "circle" }]
      : [];
  });

  const recentConcepts = (recent ?? []).flatMap((r) => {
    const b = r.brief as { message?: string; imagePrompt?: string } | null;
    return b?.message ? [`${b.message}${b.imagePrompt ? ` · picture: ${b.imagePrompt.replace(/\s+/g, " ").slice(0, 160)}` : ""}`] : [];
  });

  // Videos: the client's own footage and their reference videos' lessons
  const video = item.format === "video";
  const people = contentRules(profile.data).people;
  const [moments, lessons] = video ? await Promise.all([loadMoments(db, { offeringId: item.offering_id, subjectId: item.subject_id, people }), referenceLessons(db)]) : [[], []];
  // The post's own reference video, watched before the brief (produce-item)
  const reference = video && item.reference_video_id ? await loadReference(db, item.reference_video_id) : null;

  // Brand Brain passages about this slot's angle and offering
  const query = [item.angle, ...productRows.map((o) => o.name), item.objective].filter(Boolean).join(" · ");
  let usage: Usage | null = null;
  let passages: { id: string; text: string }[] = [];
  if (query) {
    const vec = await ai.embed([query]);
    usage = vec.usage;
    const { data, error } = await db.rpc("match_brand_chunks", { query_embedding: JSON.stringify(vec.data[0]), match_count: 6, filter: {} });
    if (error) throw error;
    passages = (data ?? []).filter((r: any) => r.metadata?.kind !== "competitor").map((r: any) => ({ id: r.id, text: String(r.content).slice(0, 900) }));
  }

  const p = profile.data;
  const c = bible.content ?? {};
  const offerRow = offer.data;
  const rules = contentRules(p);
  // Photos of this offering first, then general brand photos; a post about the brand gets the brand's and each
  // product's in turn (mixed). No photos of people when the client wants none
  const known = new Set((assets.data ?? []).map((a) => a.id));
  const usable = [...(assets.data ?? []), ...(extraPhotos.data ?? []).filter((a) => !known.has(a.id))]
    .filter((a) => !/\.(mp4|mov)$/i.test(a.storage_key))
    .filter((a) => rules.people !== "none" || !["person", "team"].includes(a.kind));
  // Several products: each one's photos in turn, in the owner's order (product 1, 2, 3, then 1 again…), then the rest
  const assetRows = (
    several
      ? [...interleave(productIds.map((id) => usable.filter((a) => a.offering_id === id))), ...usable.filter((a) => !a.offering_id || !productIds.includes(a.offering_id))]
      : lead
        ? usable.sort((a, b) => Number(b.offering_id === lead.id) - Number(a.offering_id === lead.id))
        : mixed(usable)
  ).slice(0, several ? 16 : 12);

  return {
    usage,
    ctx: {
      item,
      weekStart: plan.week_start,
      business: {
        name: p.name,
        language: p.language || "en",
        description: p.description ?? "",
        tone: toneLine(p.tone),
        goals: rules.goals,
        // Services step: how long the business has been going, a fact ads may use
        yearsInBusiness: typeof p.onboarding?.yearsInBusiness === "number" ? p.onboarding.yearsInBusiness : null,
      },
      rules,
      ctaLinks: Object.fromEntries(Object.entries({ website: p.website, ...(p.cta_links ?? {}) }).filter(([, v]) => typeof v === "string" && v)) as Record<string, string>,
      // The client's list, plus the claims their industry may never make in ads
      avoidWords: [...new Set([...(p.compliance?.avoid_words ?? []), ...rules.industryNeverSay])],
      bible: {
        positioning: c.positioning?.text ?? "",
        valueProp: c.value_prop?.text ?? "",
        brandStory: c.brand_story?.text ?? "",
        tone: c.tone_guide?.summary?.text ?? "",
        traits: texts(c.tone_guide?.traits),
        examples: c.tone_guide?.examples ?? [],
        dos: texts(c.do_dont?.do),
        donts: texts(c.do_dont?.dont),
        neverSay: c.never_say ?? [],
        visualRules: texts(c.visual_rules),
        strategy: c.strategy ?? null,
      },
      persona: persona.data
        ? {
            id: persona.data.id,
            name: persona.data.name,
            summary: persona.data.summary,
            pains: persona.data.pains ?? [],
            desires: persona.data.desires ?? [],
            objections: persona.data.objections ?? [],
            triggers: persona.data.triggers ?? [],
            phrases: persona.data.phrases ?? [],
          }
        : null,
      pillar: pillar.data ?? null,
      offering: lead ? toOffering(lead) : null,
      products: productRows.map(toOffering),
      subject: activeSubject(subjectRow.data, subjectOfferings.data ?? []),
      range: (range.data ?? []).map((o) => ({ name: o.name, kind: o.kind, description: o.description, price: o.price, currency: o.currency, priceModel: o.price_model })),
      // An offer the client hasn't confirmed is never used
      offer: offerRow && offerRow.verified !== false ? { id: offerRow.id, title: offerRow.title, details: offerRow.details, code: offerRow.code, endsAt: offerRow.ends_at } : null,
      proof: (proof.data ?? []).map((r) => ({ id: r.id, kind: r.kind, content: r.content, author: r.author, rating: r.rating })),
      assets: assetRows.map((a) => ({
        id: a.id,
        kind: a.kind,
        description: a.ai_description ?? (a.tags ?? []).join(", ") ?? null,
        offeringId: a.offering_id,
        offeringName: (a.offerings as unknown as { name: string } | null)?.name ?? null,
        subjectId: a.subject_id ?? null,
        storageKey: a.storage_key,
        look: (a.photo_analysis as PhotoLook | null) ?? null,
      })),
      passages,
      recentHooks: (hooks.data ?? []).map((h) => h.text),
      photoStyle: kit.data?.photo_style ?? null,
      layoutStyle: kit.data?.layout_style ?? null,
      designLanguage: kit.data?.design_language ?? null,
      moments,
      lessons,
      reference,
      tone: (p.tone ?? {}) as Record<string, number>,
      industry: p.industry ?? null,
      layouts: layoutsFor(
        item.style,
        ((kit.data?.template_ids ?? []) as string[]).filter((t): t is TemplateId => (TEMPLATE_IDS as readonly string[]).includes(t))
      ),
      recentDesigns,
      recentConcepts,
      logoTone: !rules.showLogo
        ? null
        : (() => {
            const v = (kit.data?.logo_variants ?? {}) as { full?: string; light?: string; dark?: string | null };
            const forLight = v.light ?? v.full ?? p.logo_key;
            return forLight && v.dark ? "both" : v.dark ? "light" : forLight ? "dark" : null;
          })(),
    },
  };
}
