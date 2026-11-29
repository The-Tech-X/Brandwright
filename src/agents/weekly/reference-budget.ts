import { PRICING } from "@/config/pricing";
import { REFERENCE_VIDEO, type VideoResolution } from "@/config/video-direct";

// How many seconds of the client's real footage a direct video may send as reference clips. With reference video Kie
// charges a lower rate on the reference seconds plus the video's own, so a few seconds of real footage cost less than
// none; the cap stops where they would start to cost more.

/** What Seedance charges for one video, with `refSec` seconds of reference video (0 = text and images only). */
export function directVideoCostUsd(outSec: number, refSec: number, resolution: VideoResolution): number {
  const k = PRICING.kie;
  return refSec > 0 ? k.seedance25WithVideoPerSecond[resolution] * (refSec + outSec) : k.seedance25PerSecond[resolution] * outSec;
}

/**
 * The most reference video (in half seconds) that keeps the video no dearer than without it, within Kie's total.
 * Less than one shortest clip is none.
 */
export function referenceSecondsCap(outSec: number, resolution: VideoResolution): number {
  const k = PRICING.kie;
  const evenAt = outSec * (k.seedance25PerSecond[resolution] / k.seedance25WithVideoPerSecond[resolution] - 1);
  const cap = Math.min(REFERENCE_VIDEO.maxTotalSec, Math.floor(evenAt * 2) / 2);
  return cap >= REFERENCE_VIDEO.minClipSec ? cap : 0;
}
