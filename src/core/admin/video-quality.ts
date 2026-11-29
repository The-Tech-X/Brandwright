import { createAdminClient } from "@/lib/supabase/admin";
import { DRIFT_LABELS, type DriftKind, type VideoQa } from "@/core/creative/video-qa";

// The admin panel's Video quality: how directed videos drifted from their treatments, across every business, so a
// person can decide on prompt changes. Only counts and scores leave here: no notes, summaries, names or media.

export interface VideoQualityView {
  days: number;
  /** Videos checked, and checks that couldn't run */
  checked: number;
  failed: number;
  averageScore: number | null;
  /** Each drift kind: in how many videos and how many businesses, most videos first */
  kinds: { kind: DriftKind; label: string; videos: number; businesses: number }[];
}

export function summariseVideoQuality(rows: { businessId: string; qa: VideoQa }[]): Omit<VideoQualityView, "days"> {
  const done = rows.flatMap((r) => ("drift" in r.qa ? [{ businessId: r.businessId, qa: r.qa }] : []));
  const kinds = new Map<DriftKind, { videos: number; businesses: Set<string> }>();
  for (const { businessId, qa } of done) {
    for (const kind of new Set(qa.drift.map((d) => d.kind))) {
      const k = kinds.get(kind) ?? { videos: 0, businesses: new Set<string>() };
      k.videos++;
      k.businesses.add(businessId);
      kinds.set(kind, k);
    }
  }
  const scores = done.map((d) => d.qa.score);
  return {
    checked: done.length,
    failed: rows.length - done.length,
    averageScore: scores.length ? Math.round((scores.reduce((s, n) => s + n, 0) / scores.length) * 10) / 10 : null,
    kinds: [...kinds]
      .map(([kind, k]) => ({ kind, label: DRIFT_LABELS[kind], videos: k.videos, businesses: k.businesses.size }))
      .sort((a, b) => b.videos - a.videos || b.businesses - a.businesses),
  };
}

/** Every business's checks of the last `days` days. */
export async function loadVideoQuality(days: number): Promise<VideoQualityView> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await createAdminClient().from("media").select("business_id, video_qa").not("video_qa", "is", null).gte("created_at", since).limit(5000);
  if (error) throw error;
  return { days, ...summariseVideoQuality((data ?? []).map((r) => ({ businessId: r.business_id as string, qa: r.video_qa as VideoQa }))) };
}
