import type { SupabaseClient } from "@supabase/supabase-js";

// The quality check of every video, after it is made (agents/qa-critic/video-check.ts): what kinds of drift
// from its plan it found. A kind that keeps coming back in a business's videos becomes a rule its next
// treatments plan around; across businesses only the counts reach the admin panel.

export const DRIFT_KINDS = [
  "invented_detail",
  "space_changed",
  "product_changed",
  "extra_people",
  "identity_drift",
  "stiff_motion",
  "unreadable_text",
  "wrong_length",
  "off_brief",
  "other",
] as const;
export type DriftKind = (typeof DRIFT_KINDS)[number];

/** Each kind in a few words (the check's prompt and the admin panel) */
export const DRIFT_LABELS: Record<DriftKind, string> = {
  invented_detail: "Invented details",
  space_changed: "The place changed",
  product_changed: "A product looked different",
  extra_people: "People nobody cast",
  identity_drift: "People changed between shots",
  stiff_motion: "Stiff or slow motion",
  unreadable_text: "Garbled words",
  wrong_length: "Length or pacing off",
  off_brief: "Drifted from the idea",
  other: "Other",
};

/** What the next treatment does about a kind that keeps coming back ("other" has no rule) */
const DRIFT_RULES: Partial<Record<DriftKind, string>> = {
  invented_detail: "The video model added details that aren't real (signs, objects, features): describe only what the references show, and keep shots close where no reference shows the rest.",
  space_changed: "The video model changed the real place (layout, colours, furniture, windows): tie every shot of the place to the reference that shows it, and avoid wide moves into parts no reference covers.",
  product_changed: "Products didn't look like their photos: show each close to how its reference shows it, held still or moved gently.",
  extra_people: "People appeared that nobody cast: say exactly who is in each shot, and say so when a shot has nobody.",
  identity_drift: "People changed their look between shots: describe each person once, exactly, and keep wardrobe, hair and light the same.",
  stiff_motion: "Motion looked stiff or slowed down: give each shot one natural, real-time action, and use real clips for movement where there are some.",
  unreadable_text: "Words came out garbled: keep words on screen few and short, and never ask for text inside the scene (signs, menus, labels).",
  wrong_length: "The length or pacing missed the plan: use few enough shots to fit the length, with times that add up exactly.",
  off_brief: "The video drifted from the treatment's idea: keep the shots in order, each tied to its reference.",
};

/** `against`: what the video was checked against (missing on older checks, which were all treatments) */
export type VideoQa = { against?: "treatment" | "prompt" } & (
  | { score: number; summary: string; shots: { index: number; match: "yes" | "partly" | "no"; note: string }[]; drift: { kind: DriftKind; note: string }[]; checkedAt: string }
  | { error: string; checkedAt: string }
);

/** Lessons for the next treatment: kinds found in 2 or more of the last 8 checks, most frequent first. */
export function driftLessons(reports: VideoQa[], max = 3): string[] {
  const counts = new Map<DriftKind, number>();
  for (const r of reports.slice(0, 8)) {
    if (!("drift" in r)) continue;
    for (const kind of new Set(r.drift.map((d) => d.kind))) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return [...counts]
    .filter(([kind, n]) => n >= 2 && DRIFT_RULES[kind])
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([kind]) => DRIFT_RULES[kind]!);
}

/** The business's last 8 checks, newest first, as lessons. */
export async function loadDriftLessons(db: SupabaseClient): Promise<string[]> {
  const { data, error } = await db.from("media").select("video_qa").not("video_qa", "is", null).order("created_at", { ascending: false }).limit(8);
  if (error) throw error;
  return driftLessons((data ?? []).map((r) => r.video_qa as VideoQa));
}
