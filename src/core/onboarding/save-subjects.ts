import type { SupabaseClient } from "@supabase/supabase-js";
import type { Subject } from "./schemas";
import { rejectFound, removeMissing, upsertRows } from "./sync";

/**
 * Brand subjects from the business step (products or services). Saving confirms the ones the research found;
 * subjects taken out are archived (posts may point at them), and found ones left out are rejected.
 */
export async function saveSubjects(db: SupabaseClient, subjects: Subject[]) {
  const { data, error } = await db.from("brand_subjects").select("id, active").or("active.eq.true,verified.eq.false");
  if (error) throw error;
  const rows = data ?? [];

  await upsertRows(
    db,
    "brand_subjects",
    subjects.map((s, i) => ({
      id: s.id,
      kind: s.kind,
      name: s.name,
      description: s.description || null,
      highlights: s.highlights,
      offering_ids: s.offeringIds,
      is_hero: s.isHero,
      priority: subjects.length - i,
      active: true,
      verified: true,
    }))
  );

  const keep = subjects.map((s) => s.id);
  await Promise.all([
    removeMissing(db, "brand_subjects", rows.filter((r) => r.active).map((r) => r.id), keep, "archive"),
    rejectFound(db, "brand_subjects", rows.filter((r) => !r.active).map((r) => r.id), keep),
  ]);
}
