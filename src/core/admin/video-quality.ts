import { createAdminClient } from "@/lib/supabase/admin";
import { DRIFT_LABELS, type DriftKind, type VideoQa } from "@/core/creative/video-qa";

// The admin panel's Video quality: every video's quality check (against its treatment or its prompt), overall, per
// brand and one by one with the checker's notes, so a person can read them and decide on prompt changes.

export interface VideoQualityView {
  days: number;
  /** Videos checked, and checks that couldn't run */
  checked: number;
  failed: number;
  averageScore: number | null;
  /** Each drift kind: in how many videos and how many businesses, most videos first */
  kinds: { kind: DriftKind; label: string; videos: number; businesses: number }[];
  /** One row per brand, most videos first */
  brands: { businessId: string; name: string; checked: number; failed: number; averageScore: number | null; topKinds: string[] }[];
  /** The latest checks, newest first, with the checker's own words */
  recent: {
    mediaId: string;
    businessId: string;
    name: string;
    createdAt: string;
    against: "treatment" | "prompt";
    score: number | null;
    summary: string;
    error: string | null;
    drift: { label: string; note: string }[];
    storageKey: string | null;
  }[];
}

const RECENT = 40;

export function summariseVideoQuality(rows: { businessId: string; qa: VideoQa }[]): Pick<VideoQualityView, "checked" | "failed" | "averageScore" | "kinds"> {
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

/** The same summary per brand, most videos first; each brand's three most frequent drift kinds. */
export function summariseBrands(rows: { businessId: string; qa: VideoQa }[], names: Map<string, string>): VideoQualityView["brands"] {
  const groups = new Map<string, { businessId: string; qa: VideoQa }[]>();
  for (const r of rows) groups.set(r.businessId, [...(groups.get(r.businessId) ?? []), r]);
  return [...groups]
    .map(([businessId, list]) => {
      const s = summariseVideoQuality(list);
      return { businessId, name: names.get(businessId) || "Unnamed business", checked: s.checked, failed: s.failed, averageScore: s.averageScore, topKinds: s.kinds.slice(0, 3).map((k) => k.label) };
    })
    .sort((a, b) => b.checked + b.failed - (a.checked + a.failed));
}

/** Every business's checks of the last `days` days. */
export async function loadVideoQuality(days: number): Promise<VideoQualityView> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("media")
    .select("id, business_id, created_at, storage_key, video_qa")
    .not("video_qa", "is", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) throw error;
  const rows = (data ?? []).map((r) => ({ ...r, businessId: r.business_id as string, qa: r.video_qa as VideoQa }));

  const ids = [...new Set(rows.map((r) => r.businessId))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profiles, error: namesError } = await admin.from("business_profile").select("business_id, name").in("business_id", ids);
    if (namesError) throw namesError;
    for (const p of profiles ?? []) names.set(p.business_id as string, (p.name as string | null) ?? "");
  }

  return {
    days,
    ...summariseVideoQuality(rows),
    brands: summariseBrands(rows, names),
    recent: rows.slice(0, RECENT).map((r) => ({
      mediaId: r.id as string,
      businessId: r.businessId,
      name: names.get(r.businessId) || "Unnamed business",
      createdAt: r.created_at as string,
      against: r.qa.against ?? "treatment",
      score: "score" in r.qa ? r.qa.score : null,
      summary: "summary" in r.qa ? r.qa.summary : "",
      error: "error" in r.qa ? r.qa.error : null,
      drift: "drift" in r.qa ? r.qa.drift.map((d) => ({ label: DRIFT_LABELS[d.kind] ?? d.kind, note: d.note })) : [],
      storageKey: (r.storage_key as string | null) ?? null,
    })),
  };
}
