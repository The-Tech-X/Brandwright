import { adTextOf } from "@/core/creative/ad-text";
import type { SupabaseClient } from "@supabase/supabase-js";
import { activeSubject, loadCreativeContext, type CreativeContext } from "@/agents/creative-director/context";
import { directBrief, directContext } from "@/agents/creative-director/direct-context";
import { referenceSecondsCap } from "@/agents/weekly/reference-budget";
import type { Task } from "@/agents/weekly/task";
import type { Brief } from "@/core/creative/brief";
import { platformMeta } from "@/config/platforms";
import { DIRECT_VIDEO, DIRECTOR, isVideoResolution } from "@/config/video-direct";
import { isVideoStyle } from "@/core/content/styles";
import { getItem, updateItem } from "@/core/plans/plans";
import { pickedReferences, planReferenceClips, shortlistReferences, type RefCandidate } from "@/creative/video/references";
import { loadTheme } from "@/creative/theme";
import { ai } from "@/providers/ai/registry";
import { publicUrl } from "@/providers/storage/paths";
import {
  CRITIC_SYSTEM,
  critiquePrompt,
  critiqueSchema,
  passes,
  promptBudget,
  SEEDANCE_PROMPT_SYSTEM,
  seedancePromptRequest,
  seedancePromptSchema,
  TREATMENT_SYSTEM,
  treatmentPrompt,
  treatmentSchema,
  type Critique,
  type Treatment,
} from "@/prompts/agents/video-treatment";

// The director step of a video about a brand subject: a treatment on the subject's real pictures, a critic before
// any money is spent (one rewrite below the bar), then a compact Seedance prompt. Code decides which picked moments go
// as real clips (within the cost cap) and which as their still.

/** A video about an active brand subject, not a "Copy a video", is directed; products and services keep the single call. */
export function usesDirector(ctx: Pick<CreativeContext, "subject" | "reference">): boolean {
  return !!ctx.subject && !ctx.reference;
}

/** The same rule from the item and its subject row, without loading the whole context. */
export async function directorPath(db: SupabaseClient, itemId: string): Promise<boolean> {
  const item = await getItem(db, itemId);
  if (!item.subject_id || item.reference_video_id) return false;
  const { data, error } = await db.from("brand_subjects").select("*").eq("id", item.subject_id).maybeSingle();
  if (error) throw error;
  return usesDirector({ subject: activeSubject(data, []), reference: null });
}

/** The concepts of the brand's recent videos, newest first, so the next one is clearly different. */
export async function recentVideoConcepts(db: SupabaseClient, itemId: string): Promise<string[]> {
  const { data } = await db.from("plan_items").select("angle, brief").eq("format", "video").neq("id", itemId).order("created_at", { ascending: false }).limit(8);
  return (data ?? [])
    .map((r) => (r.brief as { videoConcept?: string } | null)?.videoConcept || (r.angle ?? "").split("\n")[0])
    .filter((t): t is string => !!t)
    .map((t) => t.replace(/\s+/g, " ").slice(0, 300));
}

export interface DirectedVideo {
  brief: Brief & Record<string, unknown>;
  prompt: string;
  durationSec: number;
  /** Reference images in the order they go (photos and stills, then the logo) */
  refs: string[];
  logo: boolean;
  /** Real footage cut as clips, and their billed seconds */
  clips: { storageKey: string; start: number; end: number }[];
  clipSec: number;
}

const imageUrls = (refs: RefCandidate[]) => refs.flatMap((r) => (r.imageKey ? [publicUrl(r.imageKey)] : []));

/** Treatment → critic → (rewrite) → Seedance prompt, each its own logged step. */
export async function writeTreatment(cd: Task, db: () => SupabaseClient, itemId: string, lessons: string[]): Promise<DirectedVideo> {
  // 1. The treatment, from the whole context and the subject's shortlisted real pictures
  const first = await cd(
    "director-treatment",
    async (track) => {
      const { ctx, usage } = await loadCreativeContext(db(), itemId);
      if (usage) track(usage);
      const theme = await loadTheme(db());
      const logo = ctx.rules.showLogo ? (theme.logo.onLight ?? theme.logo.onDark ?? null) : null;
      const shortlist = ctx.subject ? shortlistReferences(ctx.subject.id, ctx.assets, ctx.moments, DIRECTOR.shortlist, ctx.offering?.id ?? null) : [];
      const colours = { primary: theme.primary.bg, accent: theme.accent.bg, heading: theme.fonts.heading, body: theme.fonts.body };
      const context = directContext(ctx, colours, []);
      const input = {
        context,
        style: ctx.item.style && isVideoStyle(ctx.item.style) ? ctx.item.style : null,
        references: shortlist,
        platforms: ctx.item.platforms.map((p) => ({ key: p, label: platformMeta(p).label, captionMax: platformMeta(p).captionMaxLength })),
        language: ctx.business.language,
        musicMood: ctx.rules.musicMood,
        logo: !!logo,
        recent: await recentVideoConcepts(db(), itemId),
        lessons,
        // The words on the video, as the owner chose for a video made by hand
        words: adTextOf(ctx.item.ad_text),
      };
      const res = await ai.structured(treatmentSchema, treatmentPrompt({ ...input, critique: null }), { system: TREATMENT_SYSTEM, images: imageUrls(shortlist) });
      track(res.usage);
      const resolution = isVideoResolution(ctx.item.video_resolution) ? ctx.item.video_resolution : DIRECT_VIDEO.resolution;
      const firstPhoto = shortlist.find((r) => r.kind === "photo")?.assetId ?? null;
      return { treatment: res.data, input, logo, resolution, base: directBrief(ctx, firstPhoto) };
    },
    (r) => `Wrote the treatment: "${r.treatment.logline || r.treatment.concept.slice(0, 120)}", ${r.treatment.shots.length} shots, ${r.treatment.durationSec} seconds, from ${r.input.references.length} real pictures of the subject`
  );

  // 2. The critic, before any money is spent on the video
  const review = (id: string, t: Treatment) =>
    cd(
      id,
      async (track) => {
        const res = await ai.structured(critiqueSchema, critiquePrompt(t, first.input.references, first.input.context), { system: CRITIC_SYSTEM, images: imageUrls(first.input.references) });
        track(res.usage);
        return res.data;
      },
      (c: Critique) => `Checked the treatment: truth ${c.truth}, realism ${c.realism}, hook ${c.hook}, voice ${c.voice}${passes(c) ? " (passed)" : ` (below the bar: ${c.problems.slice(0, 2).join("; ")})`}`
    );
  const critique = await review("director-critique", first.treatment);

  // 3. One rewrite below the bar, with the critic's problems and fixes
  const final = passes(critique)
    ? first.treatment
    : await cd(
        "director-rewrite",
        async (track) => {
          const res = await ai.structured(treatmentSchema, treatmentPrompt({ ...first.input, critique: { treatment: first.treatment, critique } }), {
            system: TREATMENT_SYSTEM,
            images: imageUrls(first.input.references),
          });
          track(res.usage);
          return res.data;
        },
        (t) => `Rewrote the treatment after the critic: "${t.logline || t.concept.slice(0, 120)}", ${t.shots.length} shots`
      );

  // 4. Which references go and how, then the compact prompt for Seedance
  return cd(
    "director-prompt",
    async (track) => {
      const picks = pickedReferences(final, first.input.references);
      const plan = planReferenceClips(picks, referenceSecondsCap(final.durationSec, first.resolution));
      const images = plan.images.slice(0, DIRECTOR.maxImages);
      const describe = (r: RefCandidate) => ({ label: r.label, description: r.kind === "photo" ? `the business's own photo: ${r.description}` : `a still of the business's own video: ${r.description}` });
      const budget = promptBudget(final.shots.length);
      const res = await ai.structured(
        seedancePromptSchema,
        seedancePromptRequest(final, { images: images.map(describe), clips: plan.clips.map((r) => ({ label: r.label, description: `real footage of the business: ${r.description}` })), logo: !!first.logo }, budget, first.input.words),
        { system: SEEDANCE_PROMPT_SYSTEM, images: imageUrls(images) }
      );
      track(res.usage);
      const prompt = res.data.videoPrompt;

      const platforms = first.input.platforms;
      const captions = Object.fromEntries(platforms.map((p) => [p.key, (final.captions[p.key] || first.base.captions[p.key] || final.message).slice(0, p.captionMax)]));
      const brief = {
        ...first.base,
        message: final.message,
        hook: { ...first.base.hook, text: final.hook },
        headline: final.title.slice(0, 80),
        cta: { ...first.base.cta, label: final.ctaLabel },
        captions,
        videoPrompt: prompt,
        videoConcept: final.concept,
        videoAlternatives: final.alternatives,
        durationSec: final.durationSec,
        treatment: final,
        critique: { ...critique, rewritten: final !== first.treatment },
        references: picks.map((p) => ({ label: p.candidate.label, kind: p.candidate.kind, description: p.candidate.description, asClip: plan.clips.includes(p.candidate) })),
        clipPlan: { clips: plan.clips.map((c) => c.label), seconds: plan.clipSec },
      };
      await updateItem(db(), itemId, { brief, captions, hook_text: final.hook, status: "briefed", error: null });
      return {
        brief,
        prompt,
        durationSec: final.durationSec,
        refs: [...imageUrls(images), ...(first.logo ? [first.logo] : [])],
        logo: !!first.logo,
        clips: plan.clips.flatMap((c) => (c.clip ? [c.clip] : [])),
        clipSec: plan.clipSec,
        budget,
      };
    },
    (r) =>
      `Wrote the video prompt from the treatment: ${r.prompt.length} characters (aimed at ${r.budget}), ${r.refs.length} reference image${r.refs.length === 1 ? "" : "s"}${r.logo ? " (with the logo)" : ""}, ${r.clips.length} real clip${r.clips.length === 1 ? "" : "s"}${r.clips.length ? ` (${r.clipSec} s)` : ""}`
  );
}
