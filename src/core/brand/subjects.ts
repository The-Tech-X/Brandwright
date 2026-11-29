import type { SupabaseClient } from "@supabase/supabase-js";

// Brand subjects: what a brand can be shown through besides what it sells (brand_subjects). A post is about an
// offering, a subject, or both. Any business can have them; a place people visit (business_profile.is_place) leads
// with them.

export const SUBJECT_KINDS = ["space", "collection", "experience", "story"] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];

export const SUBJECT_KIND_LABELS: Record<SubjectKind, { label: string; description: string }> = {
  space: { label: "Space", description: "The place itself: a room, a view, a corner people love" },
  collection: { label: "Collection", description: "A group of what you sell: our coffees, the summer range" },
  experience: { label: "Experience", description: "What it feels like: a class, a ritual, personal training" },
  story: { label: "Brand story", description: "Who you are and why: the whole brand" },
};

/** A `subject_kind` learning's value in words: a subject kind, or a post about an offering or the brand in general. */
export function subjectKindName(value: string): string | null {
  if (value === "offering") return "Posts about a product or service";
  if (value === "brand") return "Posts about the brand in general";
  const kind = SUBJECT_KIND_LABELS[value as SubjectKind];
  return kind ? `Posts about a brand subject: ${kind.label.toLowerCase()}` : null;
}

export interface BrandSubject {
  id: string;
  kind: SubjectKind;
  name: string;
  description: string | null;
  /** What makes it special, in the client's or the website's words */
  highlights: string[];
  /** The products or services in a collection, or behind an experience */
  offeringIds: string[];
  isHero: boolean;
  active: boolean;
  /** False while a subject the AI found waits for the client */
  verified: boolean;
}

export function subjectFromRow(row: Record<string, unknown>): BrandSubject {
  return {
    id: String(row.id),
    kind: row.kind as SubjectKind,
    name: String(row.name),
    description: (row.description as string | null) ?? null,
    highlights: (row.highlights as string[] | null) ?? [],
    offeringIds: (row.offering_ids as string[] | null) ?? [],
    isHero: !!row.is_hero,
    active: !!row.active,
    verified: !!row.verified,
  };
}

/** The business's subjects, hero first; with `pending`, also the ones found by the AI and not confirmed yet. */
export async function loadSubjects(db: SupabaseClient, opts: { pending?: boolean } = {}): Promise<BrandSubject[]> {
  let query = db.from("brand_subjects").select("*");
  query = opts.pending ? query.or("active.eq.true,verified.eq.false") : query.eq("active", true);
  const { data, error } = await query.order("is_hero", { ascending: false }).order("priority", { ascending: false }).order("created_at");
  if (error) throw error;
  return (data ?? []).map(subjectFromRow);
}
