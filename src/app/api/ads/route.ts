import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiHandler } from "@/lib/api-handler";
import { currentBusiness } from "@/core/business";
import { referenceFolder } from "@/providers/storage/paths";
import { earlierBreakdown, referenceFromLink } from "@/core/brand/reference-link";
import { AppError, userMessage } from "@/core/errors";
import { FORMATS, type Format } from "@/core/creative/brief";
import { loadContentRules } from "@/core/content/prefs";
import { isVideoStyle, stylesFor } from "@/core/content/styles";
import { hasTalkingFootage } from "@/core/brand/footage";
import type { SupabaseClient } from "@supabase/supabase-js";
import { approvedBible, getItemView, planForWeek } from "@/core/plans/plans";
import { weekClock } from "@/core/plans/week";
import { allowedFormats } from "@/agents/planner/slots";
import { safeZone, weekStartOf, zonedParts } from "@/lib/zoned-time";
import { inngest } from "@/jobs/client";
import { assertVideoReady } from "@/providers/ffmpeg/client";
import { assertItemCredits } from "@/core/credits/check";
import { DIRECT_VIDEO, VIDEO_RESOLUTIONS } from "@/config/video-direct";
import { adObjective } from "@/core/plans/ad-objective";
import type { SubjectKind } from "@/core/brand/subjects";
import { AD_TEXT } from "@/core/creative/ad-text";

const schema = z.object({
  format: z.enum(FORMATS),
  platforms: z.array(z.string()).min(1, "Pick at least one platform"),
  /** What the ad is about, in the client's words */
  /** Not needed when copying a reference video */
  idea: z.string().trim().max(10000).default(""),
  offeringId: z.string().uuid().nullish(),
  /** Copy a video: several products, in the order they appear in the video (the first is the post's product) */
  offeringIds: z.array(z.string().uuid()).max(DIRECT_VIDEO.maxProducts, `Pick at most ${DIRECT_VIDEO.maxProducts} products`).nullish(),
  /** A brand subject the ad is about (the place, a collection, an experience, the story); with or without a product */
  subjectId: z.string().uuid().nullish(),
  personaId: z.string().uuid().nullish(),
  /** When it should go out (ISO); default tomorrow at the same time */
  slotAt: z.string().datetime().nullish(),
  /** A content style (image or video style id); default the client's top pick for the format */
  style: z.string().nullish(),
  /** A video to make again with this product (a storage key the browser uploaded); everything else comes from it */
  referenceVideoKey: z.string().trim().min(1).nullish(),
  /** Or a link to it: a Meta Ad Library ad, an Instagram, TikTok or YouTube post, or a video file */
  referenceUrl: z.string().trim().min(5).max(2000).nullish(),
  /** Image ads: an ad the owner likes (a storage key the browser uploaded); the new ad is made the same way */
  referenceImageKey: z.string().trim().min(1).nullish(),
  /** Videos: the resolution to make it in (720p costs more credits); default 480p */
  videoResolution: z.enum(VIDEO_RESOLUTIONS).nullish(),
  /** Images and videos: the words on it (with a price, without one, or none); default with */
  adText: z.enum(AD_TEXT).nullish(),
});

/**
 * The style for a one-off ad: the one asked for whenever it fits the format (the client picked it for
 * this ad, so it isn't limited to their onboarding picks), else their top pick. Auto-create (the
 * Planner) keeps to the onboarding picks.
 */
async function styleFor(db: SupabaseClient, format: Format, asked: string | null | undefined, subjectKind: SubjectKind | null): Promise<string | null> {
  if (format === "text") return null;
  const rules = await loadContentRules(db);
  const talking = await hasTalkingFootage(db, rules.people);
  // An ad about a brand subject may take the styles made for its kind (atmosphere for a place…)
  const kinds = subjectKind ? [subjectKind] : [];
  const options = stylesFor(format, { image: rules.imageStyles, video: rules.videoStyles }, rules.people, talking, kinds);
  // Videos: any video style; one that needs the client's talking footage becomes a voice-over explainer without it (videoPlan)
  if (format === "video") return asked && isVideoStyle(asked) ? asked : (options[0] ?? null);
  // Images: any style the format can take (none with people when the client wants none)
  const possible = stylesFor(format, { image: [], video: [] }, rules.people, talking, kinds) as string[];
  if (asked && possible.includes(asked)) return asked;
  return options[0] ?? null;
}

/** The ad's brand subject: only one of this business's active subjects (RLS limits the read to the business). */
async function assertSubject(db: SupabaseClient, id: string): Promise<{ name: string; kind: SubjectKind }> {
  const { data, error } = await db.from("brand_subjects").select("name, kind, active").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError("That brand subject couldn't be found. Pick another, or none.", "INVALID_INPUT", false);
  if (!data.active) throw new AppError(`"${data.name}" isn't confirmed or is archived. Confirm it in Brand → Brand subjects, or pick another.`, "INVALID_INPUT", false);
  return { name: data.name, kind: data.kind as SubjectKind };
}

/**
 * The products picked for a copied video: each must be one of the business's active products or services (RLS
 * limits the read to the business). Their names come back in the order picked, for a plain message if one is gone.
 */
async function assertOfferings(db: SupabaseClient, ids: string[]): Promise<void> {
  const { data, error } = await db.from("offerings").select("id, name, active").in("id", ids);
  if (error) throw error;
  const found = new Map((data ?? []).map((o) => [o.id, o]));
  const missing = ids.filter((id) => !found.has(id)).length;
  if (missing) throw new AppError(`${missing === 1 ? "One of the products" : `${missing} of the products`} you picked couldn't be found. Pick them again.`, "INVALID_INPUT", false);
  const archived = ids.map((id) => found.get(id)!).filter((o) => !o.active);
  if (archived.length) throw new AppError(`"${archived.map((o) => o.name).join('", "')}" ${archived.length === 1 ? "is" : "are"} archived. Bring ${archived.length === 1 ? "it" : "them"} back in Brand → Offerings, or pick another.`, "INVALID_INPUT", false);
}

/**
 * A review ad needs a confirmed review and an offer ad a price to show; without them the only way
 * to make one is to invent it, so say so before anything is paid for.
 */
async function assertStyleHasFacts(db: SupabaseClient, style: string | null, offeringId: string | null): Promise<void> {
  if (style === "review") {
    const { count, error } = await db.from("proof_items").select("id", { count: "exact", head: true }).eq("verified", true);
    if (error) throw error;
    if (!count) throw new AppError("A review ad needs a confirmed customer review, and there isn't one yet. Add or confirm one in Brand → Proof, or pick another style.", "INVALID_INPUT", false);
  }
  if (style === "promo") {
    const { data, error } = offeringId ? await db.from("offerings").select("price").eq("id", offeringId).maybeSingle() : { data: null, error: null };
    if (error) throw error;
    if (data?.price == null) throw new AppError("An offer ad shows a price: pick a product that has one, or another style.", "INVALID_INPUT", false);
  }
}

// "Create ad for…": one slot through the full chain (Creative Director → QA → Producer → QA)
export const POST = apiHandler(async (req: NextRequest) => {
  const input = schema.parse(await req.json());
  const { db, businessId } = await currentBusiness();
  await approvedBible(db);
  if (!allowedFormats(input.platforms).includes(input.format)) {
    throw new AppError("That format doesn't work on every platform you picked (TikTok and YouTube take video only; text posts don't work on Instagram).", "INVALID_INPUT", false);
  }

  // Videos need our renderer; say so now instead of after paying for a brief
  if (input.format === "video") await assertVideoReady();

  const copying = !!(input.referenceVideoKey || input.referenceUrl);
  if (!copying && input.idea.length < 3) throw new AppError("Say what the ad is about.", "INVALID_INPUT", false);
  // Products in order, once each: several only for a copied video (the first is the post's product)
  const offeringIds = [...new Set([...(input.offeringIds ?? []), ...(input.offeringId ? [input.offeringId] : [])])];
  if (offeringIds.length > 1 && !copying) throw new AppError("Several products go only in Copy a video. Pick one product for this ad.", "INVALID_INPUT", false);
  if (offeringIds.length > DIRECT_VIDEO.maxProducts) throw new AppError(`Pick at most ${DIRECT_VIDEO.maxProducts} products for one video.`, "INVALID_INPUT", false);
  if (copying && !offeringIds.length && !input.subjectId) throw new AppError("Pick the products in this video, or a brand subject.", "INVALID_INPUT", false);
  if (offeringIds.length > 1) await assertOfferings(db, offeringIds);
  const offeringId = offeringIds[0] ?? null;
  // Words on it: only images and videos have any; "full" is stored as null, like every planned post
  const adText = (input.format === "static" || input.format === "video") && input.adText && input.adText !== "full" ? input.adText : null;
  const subject = input.subjectId ? await assertSubject(db, input.subjectId) : null;
  // A copied video follows the reference, not a content style
  const style = copying ? null : await styleFor(db, input.format, input.style, subject?.kind ?? null);
  await assertStyleHasFacts(db, style, offeringId);
  // Only a video has a resolution; the default is stored as null, like every planned video
  const videoResolution = input.format === "video" && input.videoResolution && input.videoResolution !== DIRECT_VIDEO.resolution ? input.videoResolution : null;
  // Enough credits for this post before anything is downloaded or started (its run takes them)
  await assertItemCredits(businessId, { format: input.format, reference_image_key: input.referenceImageKey, reference_video_id: copying ? "copy" : null, video_resolution: videoResolution });

  // A reference video: a reference_videos row linked to this post. Its breakdown is kept for good; the file
  // only waits in tmp/ while it's read
  let referenceVideoId: string | null = null;
  if (copying) {
    if (input.format !== "video") throw new AppError("A reference video is only for video posts.", "INVALID_INPUT", false);
    // A pasted or picked link: the video is found and downloaded first
    const linked = input.referenceVideoKey ? null : await referenceFromLink(db, businessId, input.referenceUrl!);
    const referenceKey = input.referenceVideoKey ?? linked!.key;
    if (!referenceKey.startsWith(referenceFolder(businessId)) || referenceKey.includes("..")) {
      throw new AppError("This reference video couldn't be found. Please upload it again.", "INVALID_INPUT", false);
    }
    // Copied before from the same link: its breakdown comes along, so the video isn't watched (and paid for) again
    const earlier = linked ? await earlierBreakdown(db, linked.sourceUrl) : null;
    const { data: reference, error: referenceError } = await db
      .from("reference_videos")
      .insert({
        source: linked ? "link" : "upload",
        source_url: linked?.sourceUrl ?? null,
        platform: linked?.platform ?? null,
        source_meta: linked?.meta ?? {},
        storage_key: referenceKey,
        offering_id: offeringId,
        offering_ids: offeringIds,
        ...(earlier ?? {}),
      })
      .select("id")
      .single();
    if (referenceError) throw referenceError;
    referenceVideoId = reference.id;
  }

  // A reference image: only for an image ad, and only the business's own upload
  const referenceImageKey = input.referenceImageKey ?? null;
  if (referenceImageKey) {
    if (input.format !== "static") throw new AppError("A reference image is only for image ads.", "INVALID_INPUT", false);
    if (!referenceImageKey.startsWith(referenceFolder(businessId)) || referenceImageKey.includes("..")) {
      throw new AppError("This reference image couldn't be found. Please upload it again.", "INVALID_INPUT", false);
    }
  }

  const clock = await weekClock(db);
  const slotAt = input.slotAt ? new Date(input.slotAt) : new Date(Date.now() + 24 * 3600_000);
  if (slotAt.getTime() < Date.now()) throw new AppError("Pick a time in the future.", "INVALID_INPUT", false);
  const plan = await planForWeek(db, weekStartOf(zonedParts(slotAt, safeZone(clock.timezone)).day));

  const goal = adObjective(offeringId, subject);
  const { data: item, error } = await db
    .from("plan_items")
    .insert({
      plan_id: plan.id,
      slot_at: slotAt.toISOString(),
      platforms: input.platforms,
      format: input.format,
      style,
      offering_id: offeringId,
      offering_ids: offeringIds.length > 1 ? offeringIds : [],
      subject_id: input.subjectId ?? null,
      persona_id: copying ? null : (input.personaId ?? null),
      // A copy keeps the owner's changes with it; the video writer makes them over the reference
      angle: copying
        ? `The reference video, made again with ${offeringIds.length > 1 ? `these ${offeringIds.length} products` : offeringId ? "this product" : "this brand subject"}${input.idea ? `. The owner's changes: ${input.idea}` : ""}`
        : input.idea,
      // What the ad should achieve. The Creative Director and QA read it, so it must never read like a
      // product fact ("Made on request" was printed on ads and judged as a promise)
      objective: goal.objective,
      funnel_stage: goal.funnel,
      rationale: "You asked for this ad.",
      status: "planned",
      ...(referenceVideoId ? { reference_video_id: referenceVideoId } : {}),
      ...(referenceImageKey ? { reference_image_key: referenceImageKey } : {}),
      ...(videoResolution ? { video_resolution: videoResolution } : {}),
      ...(adText ? { ad_text: adText } : {}),
    })
    .select("id")
    .single();
  if (error) throw error;

  try {
    await inngest.send({ name: "plan-item/produce", id: `produce-${item.id}`, data: { businessId, itemId: item.id, planId: plan.id, oneOff: true } });
  } catch (err) {
    // The post is saved but its run never started: failed with the reason (Make again works), never "planned" forever
    await db.from("plan_items").update({ status: "failed", error: userMessage(err) }).eq("id", item.id);
    throw err;
  }
  return NextResponse.json(await getItemView(db, item.id), { status: 201 });
});
