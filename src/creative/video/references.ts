import type { CreativeContext } from "@/agents/creative-director/context";
import { REFERENCE_VIDEO } from "@/config/video-direct";
import { MIN_QUALITY, type Moment } from "@/core/brand/footage";

// The real pictures a brand-subject video can use: the subject's own photos and moments of the client's videos.
// Code shortlists them (best first, varied angles), the treatment picks a few, and code decides which picked moments
// go as clips within the cost cap; the rest go as their still.

export interface RefCandidate {
  /** R1, R2… in shortlist order: the label the treatment names */
  label: string;
  kind: "photo" | "moment";
  assetId: string;
  description: string;
  quality: number;
  angle: string | null;
  /** The picture sent as a reference image: the photo, or the moment's still (null for an old moment without one) */
  imageKey: string | null;
  /** The source video and times of a moment, for cutting it as a clip */
  clip: { storageKey: string; start: number; end: number } | null;
}

/**
 * The subject's photos and good moments (and, for a post with a product, that product's photos), best quality first,
 * with no angle repeated before every angle had a turn.
 */
export function shortlistReferences(subjectId: string, assets: CreativeContext["assets"], moments: Moment[], max = 12, offeringId: string | null = null): RefCandidate[] {
  const photos = assets
    .filter((a) => a.subjectId === subjectId || (!!offeringId && a.offeringId === offeringId))
    .map((a) => ({
      kind: "photo" as const,
      assetId: a.id,
      description: a.kind === "product_photo" && a.offeringName ? `real product photo of "${a.offeringName}"${a.description ? `: ${a.description}` : ""}` : (a.description ?? `the business's own ${a.kind.replace("_", " ")} photo`),
      quality: a.look?.quality ?? MIN_QUALITY,
      angle: a.look?.angle ?? null,
      imageKey: a.storageKey,
      clip: null,
    }));
  const clips = moments
    .filter((m) => m.subjectId === subjectId)
    .map((m) => ({
      kind: "moment" as const,
      assetId: m.assetId,
      description: m.shows,
      quality: m.quality,
      angle: m.shot ?? null,
      imageKey: m.still ?? null,
      clip: { storageKey: m.storageKey, start: m.start, end: m.end },
    }));
  const ranked = [...photos, ...clips].filter((c) => c.quality >= MIN_QUALITY).sort((x, y) => y.quality - x.quality);

  // Round by round, one per angle, so a shortlist isn't six wide shots of the same room
  const picked: Omit<RefCandidate, "label">[] = [];
  const left = [...ranked];
  while (left.length && picked.length < max) {
    const seen = new Set<string | null>();
    for (let i = 0; i < left.length && picked.length < max; ) {
      if (seen.has(left[i].angle)) i++;
      else {
        seen.add(left[i].angle);
        picked.push(left.splice(i, 1)[0]);
      }
    }
  }
  return picked.map((c, i) => ({ ...c, label: `R${i + 1}` }));
}

/** A clip's billed length: Kie takes 2–30 s per clip. */
export const clipLength = (c: { start: number; end: number }) => Math.min(REFERENCE_VIDEO.maxClipSec, Math.max(REFERENCE_VIDEO.minClipSec, c.end - c.start));

/**
 * Which picked moments go as clips: in order, while the clips' total stays within `capSec` (so they never make the
 * video dearer) and Kie's clip count. A moment that doesn't fit goes as its still, or is dropped without one.
 */
export function planReferenceClips(picks: { candidate: RefCandidate; asClip: boolean }[], capSec: number): { clips: RefCandidate[]; images: RefCandidate[]; clipSec: number } {
  const clips: RefCandidate[] = [];
  const images: RefCandidate[] = [];
  let clipSec = 0;
  for (const { candidate: c, asClip } of picks) {
    const length = c.clip ? clipLength(c.clip) : 0;
    if (asClip && c.clip && clips.length < REFERENCE_VIDEO.maxClips && clipSec + length <= capSec) {
      clips.push(c);
      clipSec += length;
    } else if (c.imageKey) images.push(c);
  }
  return { clips, images, clipSec };
}

/**
 * The references a treatment's shots name, in shot order without repeats; unknown labels and "AI" are dropped. A
 * moment goes as a clip when any shot using it asks for its movement; a photo never does.
 */
export function pickedReferences(t: { shots: { reference: string; asClip: boolean }[] }, shortlist: RefCandidate[]): { candidate: RefCandidate; asClip: boolean }[] {
  const byLabel = new Map(shortlist.map((c) => [c.label, c]));
  const picks = new Map<string, { candidate: RefCandidate; asClip: boolean }>();
  for (const s of t.shots) {
    const c = byLabel.get(s.reference);
    if (!c) continue;
    const pick = picks.get(c.label) ?? { candidate: c, asClip: false };
    pick.asClip ||= s.asClip && c.kind === "moment";
    picks.set(c.label, pick);
  }
  return [...picks.values()];
}
