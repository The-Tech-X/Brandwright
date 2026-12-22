import { NonRetriableError } from "inngest";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { directBrief, directContext, directPhotos, type DirectImage } from "@/agents/creative-director/direct-context";
import { loadCreativeContext } from "@/agents/creative-director/context";
import { studyReference } from "@/agents/creative-director/reference";
import { copyToStorage, markMediaReady, syncCost } from "@/agents/producer/media";
import type { Step } from "@/agents/producer/types";
import { LIMITS } from "@/config/limits";
import { platformMeta } from "@/config/platforms";
import { DIRECT_VIDEO, isVideoResolution } from "@/config/video-direct";
import { isVideoStyle } from "@/core/content/styles";
import { AppError } from "@/core/errors";
import { getItem, updateItem } from "@/core/plans/plans";
import { trace } from "@/lib/trace";
import type { PlanItem } from "@/core/plans/types";
import { loadTheme } from "@/creative/theme";
import { ai } from "@/providers/ai/registry";
import { request } from "@/providers/http";
import { finalName, mediaKey, publicUrl, ratioName, workKey } from "@/providers/storage/paths";
import { upload } from "@/providers/storage/r2";
import type { ReferenceVideo } from "@/prompts/agents/reference-video";
import { copySeconds, directVideoPrompt, directVideoSchema, directVideoSystem } from "@/prompts/agents/video-direct";
import { logUsage, taskFor } from "./task";
import { directorPath, recentVideoConcepts, writeTreatment, type DirectedVideo } from "@/agents/creative-director/treatment";
import { cutReferenceClips } from "@/agents/producer/reference-clips";
import { checkVideo } from "@/agents/qa-critic/video-check";
import type { Treatment } from "@/prompts/agents/video-treatment";
import { loadDriftLessons } from "@/core/creative/video-qa";
import { adTextOf } from "@/core/creative/ad-text";

/** What the prompt step hands the video step: the single call's or the director's */
type Written = DirectedVideo & { music?: { similar: boolean; why: string } | null };

// Direct video (config/video-direct.ts): two steps. OpenAI writes one detailed prompt from everything the business,
// the post and the owner's choices are; Seedance 2.5 on Kie makes the finished video from it in one go, with the
// real product photos (and the logo, when the owner wants it) as reference images. Its video is final: no scenes,
// no Remotion, no worker. A video about a brand subject is directed instead (creative-director/treatment.ts):
// treatment, critic, a compact prompt, the subject's real photos, stills and clips, and a quality check afterwards
// that never re-renders. Every other video gets the same check against its prompt.

export async function produceDirectVideo(
  step: Step,
  db: () => SupabaseClient,
  scope: { businessId: string; planId: string; itemId: string; oneOff: boolean; runId: string },
  settle: (status: "ready") => Promise<unknown>
): Promise<{ status: "ready" }> {
  const { businessId, planId, itemId, oneOff } = scope;
  // produce-item checked every limit before this run; its steps don't stop on them, so a sent video is always kept
  const run = { inngestRunId: scope.runId, checked: true };
  const cd = taskFor(step, "creative_director", { businessId, planId, itemId, ...run });

  // "Copy a video": the reference is broken down scene by scene first (once)
  const referenceId = await step.run("direct-video-reference", async () => (await getItem(db(), itemId)).reference_video_id ?? null);
  if (referenceId) await studyReference(cd, db, referenceId);

  // A video about an active brand subject (not a copy) is directed; products and services keep the single call
  const directed = !referenceId && (await step.run("direct-video-path", () => directorPath(db(), itemId)));

  // 1. One prompt for the video model, written from the whole context
  const written: Written = directed
    ? await writeTreatment(cd, db, itemId, await step.run("director-lessons", () => loadDriftLessons(db())))
    : await cd(
    "direct-video-prompt",
    async (track) => {
      const { ctx, usage } = await loadCreativeContext(db(), itemId);
      if (usage) track(usage);
      const theme = await loadTheme(db());
      const logo = ctx.rules.showLogo ? (theme.logo.onLight ?? theme.logo.onDark ?? null) : null;
      // The product's own photos, or for a post about the brand a mix of the brand's and each product's (directPhotos)
      // Several products (Copy a video): one photo of each first, so every one is seen as it really is
      const several = ctx.products.length > 1;
      const photos = directPhotos(ctx, several ? DIRECT_VIDEO.maxPhotosSeveral : DIRECT_VIDEO.maxPhotos);
      const order = (id: string | null) => (several && id ? ctx.products.findIndex((p) => p.id === id) + 1 : 0);
      const images: DirectImage[] = [
        ...photos.map((a) => ({
          url: publicUrl(a.storageKey),
          offeringId: a.offeringId,
          what:
            a.offeringName && (a.kind === "product_photo" || order(a.offeringId))
              ? `real product photo of "${a.offeringName}"${order(a.offeringId) ? ` (product ${order(a.offeringId)} in PRODUCTS)` : ""}${a.description ? `: ${a.description}` : ""}`
              : `the business's own ${a.kind.replace("_", " ")} photo${ctx.subject && a.subjectId === ctx.subject.id ? ` of ${ctx.subject.name} (BRAND SUBJECT)` : ""}${a.description ? `: ${a.description}` : ""}`,
        })),
        ...(logo ? [{ url: logo, what: "the brand's logo" }] : []),
      ];
      const colours = { primary: theme.primary.bg, accent: theme.accent.bg, heading: theme.fonts.heading, body: theme.fonts.body };
      const platforms = ctx.item.platforms.map((p) => ({ key: p, label: platformMeta(p).label, captionMax: platformMeta(p).captionMaxLength }));
      // The brand's recent videos, so this one is clearly different
      const recent = await recentVideoConcepts(db(), itemId);
      const res = await ai.structured(
        directVideoSchema,
        directVideoPrompt({
          context: directContext(ctx, colours, images),
          style: ctx.item.style && isVideoStyle(ctx.item.style) ? ctx.item.style : null,
          platforms,
          language: ctx.business.language,
          musicMood: ctx.rules.musicMood,
          logo: !!logo,
          reference: ctx.reference ? referenceText(ctx.reference) : null,
          referenceSec: ctx.reference?.duration,
          products: ctx.products.map((p) => p.name),
          subject: ctx.subject?.name ?? null,
          words: adTextOf(ctx.item.ad_text),
          recent,
        }),
        { system: directVideoSystem(!!ctx.reference), images: photos.map((a) => publicUrl(a.storageKey)) }
      );
      track(res.usage);
      // A copy is as long as its reference, whatever the writer answers (several products may need more moments)
      const v = ctx.reference?.duration && !several ? { ...res.data, durationSec: copySeconds(ctx.reference.duration) } : res.data;

      // The post's brief for the app (title, hook, call to action, post text), keeping the full video prompt
      const base = directBrief(ctx, photos[0]?.id ?? null);
      const captions = Object.fromEntries(platforms.map((p) => [p.key, (v.captions[p.key] || base.captions[p.key] || v.message).slice(0, p.captionMax)]));
      const brief = {
        ...base,
        message: v.message,
        hook: { ...base.hook, text: v.hook },
        headline: v.title.slice(0, 80),
        cta: { ...base.cta, label: v.ctaLabel },
        captions,
        videoPrompt: v.videoPrompt,
        videoConcept: v.concept,
        videoAlternatives: v.alternatives,
        durationSec: v.durationSec,
      };
      await updateItem(db(), itemId, { brief, captions, hook_text: v.hook, status: "briefed", error: null });
      // Copy a video: whether the writer made music like the reference's or new music, and why (its track is never used)
      const music = ctx.reference ? { similar: v.music === "similar", why: v.musicWhy } : null;
      return { brief, prompt: v.videoPrompt, durationSec: v.durationSec, refs: images.map((i) => i.url), logo: !!logo, music, clips: [], clipSec: 0 };
    },
    (r) =>
      `Wrote the video prompt: ${r.durationSec} seconds, ${r.prompt.length} characters, ${r.refs.length} reference image${r.refs.length === 1 ? "" : "s"}${r.logo ? " (with the logo)" : ""}` +
      (r.music ? `. Music: ${r.music.similar ? "new music like the reference's" : "new music unlike the reference's"}${r.music.why ? ` (${r.music.why})` : ""}` : "")
  );

  const item = (await step.run("load-item", () => getItem(db(), itemId))) as PlanItem;
  // The resolution the owner picked for a video made by hand (charged at its own price); otherwise the default
  const resolution = isVideoResolution(item.video_resolution) ? item.video_resolution : DIRECT_VIDEO.resolution;
  const mediaId = await step.run("start-media", async () => {
    const { data, error } = await db()
      .from("media")
      .insert({
        type: "video",
        source: "generated",
        status: "generating",
        idea: written.brief.message,
        aspect_ratio: DIRECT_VIDEO.aspectRatio,
        use_logo: written.logo,
        plan_item_id: itemId,
        offering_id: item.offering_id,
        subject_id: item.subject_id ?? null,
        creative_spec: written.brief,
      })
      .select("id")
      .single();
    if (error) throw error;
    await updateItem(db(), itemId, { selected_media_id: data.id, status: "producing" });
    return data.id as string;
  });
  const producer = taskFor(step, "producer", { businessId, planId, itemId, mediaId, ...run });

  // The director's real clips, cut by our ffmpeg (a clip that can't be cut is left out, never the video)
  const clips = written.clips.length
    ? await producer(
        "direct-video-clips",
        () => cutReferenceClips(businessId, mediaId, written.clips),
        (r) => `Cut ${r.urls.length} real clip${r.urls.length === 1 ? "" : "s"} of your videos (${r.seconds} s)${r.skipped.length ? `; left out ${r.skipped.join("; ")}` : ""}`
      )
    : { urls: [], seconds: 0, skipped: [] };

  // 2. One request to Seedance 2.5: the prompt and the reference images. It makes all the sound itself (voices, new
  // music, effects); no audio is ever attached, so no one else's music is used.
  const started = await producer(
    "direct-video-start",
    async () => {
      const refs: string[] = [];
      for (const [i, url] of written.refs.entries()) refs.push(await fitReference(url, workKey(businessId, mediaId, `ref-${i + 1}.jpg`)));
      const res = await ai.videoFull(written.prompt, {
        referenceImageUrls: refs,
        referenceVideoUrls: clips.urls,
        referenceVideoSec: clips.seconds,
        durationSec: written.durationSec,
        aspectRatio: DIRECT_VIDEO.aspectRatio,
        resolution,
      });
      // The cost is logged once the video is made: a failed job is free
      return { taskId: res.data, usage: res.usage, refs: refs.length };
    },
    (r) =>
      `Sent the prompt and ${r.refs} reference image${r.refs === 1 ? "" : "s"}${clips.urls.length ? ` and ${clips.urls.length} real clip${clips.urls.length === 1 ? "" : "s"}` : ""} to Seedance 2.5 (${written.durationSec} seconds, ${resolution})`
  );

  const made = await waitForVideo(step, planId, "direct-video", started.taskId);
  if ("fail" in made) throw new NonRetriableError(made.fail);
  const videoUrl = made.url;
  // The video exists and is paid for: from here its credits are used, even if saving it fails
  await step.run("direct-video-cost", () => logUsage({ agent: "producer", businessId, planId, itemId, mediaId, ...run }, started.usage, "Seedance 2.5 made the video", true));

  // 3. Its video is the final post
  const keptKey = await producer(
    "direct-video-keep",
    async () => {
      const key = mediaKey(businessId, mediaId, finalName(ratioName(DIRECT_VIDEO.aspectRatio), 0, "mp4"));
      await copyToStorage(videoUrl, key);
      await markMediaReady(db(), mediaId, key);
      // The reference remembers the video made from it
      if (referenceId) {
        const { error } = await db().from("reference_videos").update({ media_id: mediaId }).eq("id", referenceId);
        if (error) throw error;
      }
      return key;
    },
    () => "Saved the finished video"
  );

  await step.run("sync-cost", () => syncCost(db(), mediaId));
  await settle("ready");
  await step.sendEvent("settled", { name: "plan-item/settled", data: { businessId, itemId, planId, oneOff } });

  // Every video is checked once it is ready (a directed one against its treatment, the rest against their prompt):
  // a stored report for learning, never a remake
  const qa = taskFor(step, "qa_critic", { businessId, planId, itemId, mediaId, ...run });
  const { treatment, references } = written.brief as { treatment?: Treatment; references?: { label: string; description: string }[] };
  const plan = treatment ? { treatment } : { prompt: written.prompt, concept: String(written.brief.videoConcept ?? ""), durationSec: written.durationSec };
  await checkVideo(qa, db, mediaId, publicUrl(keptKey), plan, references);
  await step.run("sync-cost-check", () => syncCost(db(), mediaId));
  return { status: "ready" };
}

/** Waits for the Seedance job: first after 90 s, then every 30 s, up to 20 minutes. A failure comes back as its message. */
async function waitForVideo(step: Step, planId: string, prefix: string, taskId: string): Promise<{ url: string } | { fail: string }> {
  for (let i = 0; i < 40; i++) {
    await step.sleep(`${prefix}-wait-${i}`, i ? "30s" : "90s");
    const id = `${prefix}-poll-${i}`;
    // Traced with the plan's run, so the trace log shows Seedance's answers next to the request
    const result = await step.run(id, () =>
      trace.scope({ runId: planId, agent: "producer", step: id }, async (): Promise<{ url: string } | { fail: string } | null> => {
        const status = await ai.image.status(taskId);
        if (status.state === "success") return { url: ai.task.resultUrl(status) };
        if (status.state === "fail") return { fail: ai.task.error(status, "video").message };
        return null;
      })
    );
    if (result) return result;
  }
  return { fail: "Seedance didn't finish the video within 20 minutes. Try again." };
}

/** Seedance takes images 300–6000 px a side and 0.4–2.5 wide to tall: each reference is redrawn to fit and kept in our storage. */
async function fitReference(url: string, key: string): Promise<string> {
  const res = await request("File storage", url, {}, LIMITS.downloadTimeoutMs);
  if (!res.ok) throw new AppError(`Couldn't read a reference image for the video (status ${res.status}).`, "PROVIDER_DOWN", true);
  const source = sharp(Buffer.from(await res.arrayBuffer())).rotate();
  const { width = 1, height = 1 } = await source.metadata();
  const ratio = width / height;
  const fitted = ratio < 0.45 || ratio > 2.2 ? source.resize(1280, 1280, { fit: "contain", background: "#ffffff" }) : source.resize(1280, 1280, { fit: "inside" });
  const jpg = await fitted.flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer();
  await upload(key, jpg, "image/jpeg");
  return publicUrl(key);
}

/** The reference video's breakdown as plain lines for the prompt writer. */
function referenceText(r: ReferenceVideo): string {
  return [
    `${Math.round(r.duration)} seconds. ${r.summary}`,
    r.format && `Format: ${r.format}`,
    r.pacing && `Pacing: ${r.pacing}`,
    r.look && `Look: ${r.look}`,
    `Sound: voice ${r.sound.voice || "none"}; music ${r.sound.music || "none"}; effects ${r.sound.effects || "none"}`,
    r.captions && `Captions: ${r.captions}`,
    r.ending && `Ending: ${r.ending}`,
    ...r.scenes.map((s, i) => {
      const text = s.onScreenText ? `on screen "${s.onScreenText}"${s.textPosition || s.textStyle ? ` (${[s.textPosition, s.textStyle].filter(Boolean).join(", ")})` : ""}` : "";
      return `${i + 1}. ${s.start.toFixed(1)}–${s.end.toFixed(1)} s: ${[s.shows, s.shot, s.camera && `camera ${s.camera}`, s.people && `people ${s.people}`, s.action, text, s.spoken && `said "${s.spoken}"`, s.transition && `then ${s.transition}`].filter(Boolean).join(" · ")}`;
    }),
  ]
    .filter(Boolean)
    .join("\n");
}
