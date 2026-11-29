import { imageEngine, isDirectImageAd } from "@/config/image-ads";
import { PRICING } from "@/config/pricing";
import { DIRECT_VIDEO, isDirectVideo, isVideoResolution, REFERENCE_VIDEO } from "@/config/video-direct";
import type { PlanItem } from "@/core/plans/types";

// The most one post's production run can cost us, checked against the monthly safety limit before the run
// starts (produce-item.ts). It is an upper bound on purpose: once the run starts, nothing stops it halfway.

/** The writing, checking and embedding calls around the paid picture or video */
const TEXT_CALLS_USD = 0.15;
/** A brand-subject video's director calls (treatment, critic, a rewrite, the prompt) and the quality check after it */
const DIRECTOR_CALLS_USD = 0.35;

export function runEstimateUsd(item: Pick<PlanItem, "format" | "video_resolution">): number {
  if (isDirectVideo(item.format)) {
    const resolution = isVideoResolution(item.video_resolution) ? item.video_resolution : DIRECT_VIDEO.resolution;
    // The longest video, with or without the most reference video Kie takes (which is billed too)
    const plain = PRICING.kie.seedance25PerSecond[resolution] * DIRECT_VIDEO.maxSeconds;
    const withClips = PRICING.kie.seedance25WithVideoPerSecond[resolution] * (REFERENCE_VIDEO.maxTotalSec + DIRECT_VIDEO.maxSeconds);
    return Math.max(plain, withClips) + TEXT_CALLS_USD + DIRECTOR_CALLS_USD;
  }
  if (isDirectImageAd(item.format)) {
    const engine = imageEngine();
    const perImage = engine === "openai" ? PRICING.openaiImage.high : engine === "kie" ? PRICING.kie.imagePerTask : PRICING.kie.gptImage["2K"];
    // The first ad and one remake after QA
    return perImage * 2 + TEXT_CALLS_USD;
  }
  // The scene pipeline and designed layouts (not in use): up to 3 makes of the pictures or scenes
  if (item.format === "video") return 6;
  if (item.format === "text") return TEXT_CALLS_USD;
  return 1;
}
