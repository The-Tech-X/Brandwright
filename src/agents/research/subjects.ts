import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MODELS } from "@/config/models";
import { loadSubjects, type BrandSubject } from "@/core/brand/subjects";
import { FOOTAGE_KINDS } from "@/agents/footage/watch";
import { ai } from "@/providers/ai/registry";
import type { Usage } from "@/providers/usage";
import { SUBJECT_SUGGESTIONS_SYSTEM, subjectSuggestionsSchema, type SubjectSuggestions } from "@/prompts/agents/brand-subjects";
import type { FootageAnalysis } from "@/prompts/agents/footage";
import { sameName } from "./text";
import { businessBrief, type ResearchContext } from "./context";

// Brand subjects found by one AI call (prompts/agents/brand-subjects.ts) from the brand's own words, photos and videos,
// plus which photo or video moment shows which subject. The client's own subjects and links are never changed; new
// subjects wait for the client (active = false, verified = false). Runs in the Brand Strategist and from Brand → Brand
// subjects → Suggest.

/** Passages read: enough to see the brand, not the whole site */
const MAX_PASSAGES = 24;
const MAX_PASSAGE_CHARS = 900;
const MAX_PHOTOS = 60;
const MAX_MOMENTS = 60;
const PASSAGE_QUERY = "the place, the atmosphere, signature products or ranges, the customer experience, the brand's story, founders and craft";

export interface SubjectInput {
  business: string;
  subjects: BrandSubject[];
  offerings: { id: string; name: string; kind: string }[];
  passages: { id: string; text: string; sourceId: string | null }[];
  photos: { id: string; description: string; subjectId: string | null }[];
  /** `index` is the moment's place in its video's analysis.moments */
  moments: { assetId: string; index: number; shows: string; subjectId: string | null }[];
  /** Names of subjects the client rejected or archived: never suggested again */
  dismissed: string[];
}

export interface SubjectBook {
  text: string;
  subject: (label: string) => BrandSubject | null;
  offering: (label: string) => string | null;
  sourceOf: (label: string) => string | null;
  photo: (label: string) => SubjectInput["photos"][number] | null;
  moment: (label: string) => SubjectInput["moments"][number] | null;
}

const clean = (label: string) => label.trim().replace(/^\[|\]$/g, "").toUpperCase();
const at = <T>(items: T[], label: string, prefix: string): T | null => {
  const m = clean(label).match(new RegExp(`^${prefix}(\\d+)$`));
  return m ? (items[Number(m[1]) - 1] ?? null) : null;
};

/** The numbered sources the model reads ([B1] subjects, [O1] offerings, [C1] passages, [P1] photos, [V1.2] moments). */
export function subjectBook(input: SubjectInput): SubjectBook {
  const lines: string[] = [input.business];

  lines.push("", "BRAND SUBJECTS IT ALREADY HAS");
  if (!input.subjects.length) lines.push("none yet");
  input.subjects.forEach((s, i) => lines.push(`[B${i + 1}] ${s.name} (${s.kind}${s.verified ? "" : ", suggested earlier, not confirmed"})${s.description ? ` · ${s.description}` : ""}`));

  lines.push("", "OFFERINGS");
  if (!input.offerings.length) lines.push("none listed");
  input.offerings.forEach((o, i) => lines.push(`[O${i + 1}] ${o.name} (${o.kind})`));

  lines.push("", "PASSAGES FROM ITS OWN WEBSITE AND POSTS");
  if (!input.passages.length) lines.push("none");
  input.passages.forEach((p, i) => lines.push(`[C${i + 1}] ${p.text.replace(/\s+/g, " ").slice(0, MAX_PASSAGE_CHARS)}`));

  lines.push("", "ITS OWN PHOTOS");
  if (!input.photos.length) lines.push("none");
  input.photos.forEach((p, i) => lines.push(`[P${i + 1}] ${p.description}`));

  // One number per video, then the moment's place in it (1-based), so a label reads as "video 2, moment 3"
  const videos = [...new Set(input.moments.map((m) => m.assetId))];
  lines.push("", "MOMENTS FROM ITS OWN VIDEOS");
  if (!input.moments.length) lines.push("none");
  input.moments.forEach((m) => lines.push(`[V${videos.indexOf(m.assetId) + 1}.${m.index + 1}] ${m.shows}`));

  return {
    text: lines.join("\n"),
    subject: (label) => at(input.subjects, label, "B"),
    offering: (label) => at(input.offerings, label, "O")?.id ?? null,
    sourceOf: (label) => at(input.passages, label, "C")?.sourceId ?? null,
    photo: (label) => at(input.photos, label, "P"),
    moment: (label) => {
      const m = clean(label).match(/^V(\d+)\.(\d+)$/);
      if (!m) return null;
      const assetId = videos[Number(m[1]) - 1];
      return input.moments.find((x) => x.assetId === assetId && x.index === Number(m[2]) - 1) ?? null;
    },
  };
}

export interface SubjectRow {
  id: string;
  kind: BrandSubject["kind"];
  name: string;
  description: string | null;
  highlights: string[];
  offering_ids: string[];
  source_id: string | null;
  active: false;
  verified: false;
}

/** Turns the model's answer into rows to write: new subjects (unconfirmed) and links only where none was set. */
export function applySubjectSuggestions(input: SubjectInput, book: SubjectBook, reply: SubjectSuggestions) {
  const inserts: SubjectRow[] = [];
  // Every name the answer may link to: the brand's subjects, then the new ones
  const byName = new Map<string, string>();
  const idFor = (name: string) => [...byName.entries()].find(([n]) => sameName(n, name))?.[1] ?? null;
  for (const s of input.subjects) byName.set(s.name, s.id);

  for (const s of reply.subjects) {
    const known = (s.existing && book.subject(s.existing)) || input.subjects.find((x) => sameName(x.name, s.name)) || null;
    if (known) {
      byName.set(s.name, known.id);
      continue;
    }
    if (idFor(s.name) || input.dismissed.some((n) => sameName(n, s.name))) continue;
    const row: SubjectRow = {
      id: randomUUID(),
      kind: s.kind,
      name: s.name,
      description: s.description || null,
      highlights: s.highlights,
      offering_ids: [...new Set(s.offerings.map(book.offering).filter((id): id is string => !!id))],
      source_id: s.sources.map(book.sourceOf).find((id): id is string => !!id) ?? null,
      active: false,
      verified: false,
    };
    inserts.push(row);
    byName.set(s.name, row.id);
  }

  const assetLinks: { assetId: string; subjectId: string }[] = [];
  const momentLinks: { assetId: string; index: number; subjectId: string }[] = [];
  for (const link of reply.links) {
    const subjectId = book.subject(link.subject)?.id ?? idFor(link.subject);
    if (!subjectId) continue;
    const photo = book.photo(link.asset);
    if (photo && !photo.subjectId && !assetLinks.some((l) => l.assetId === photo.id)) assetLinks.push({ assetId: photo.id, subjectId });
    const moment = book.moment(link.asset);
    if (moment && !moment.subjectId && !momentLinks.some((l) => l.assetId === moment.assetId && l.index === moment.index)) {
      momentLinks.push({ assetId: moment.assetId, index: moment.index, subjectId });
    }
  }
  return { inserts, assetLinks, momentLinks };
}

/** Everything the call reads, from the database. */
async function loadInput(db: SupabaseClient, ctx: ResearchContext): Promise<{ input: SubjectInput; usage: Usage }> {
  const [subjects, dismissed, offerings, assets] = await Promise.all([
    loadSubjects(db, { pending: true }),
    db.from("brand_subjects").select("name").eq("active", false).eq("verified", true),
    db.from("offerings").select("id, name, kind").eq("active", true).order("priority", { ascending: false }),
    db.from("brand_assets").select("id, kind, subject_id, ai_description, analysis").in("kind", FOOTAGE_KINDS).order("created_at"),
  ]);
  if (dismissed.error) throw dismissed.error;
  if (offerings.error) throw offerings.error;
  if (assets.error) throw assets.error;

  // The brand's own passages closest to what subjects are made of; competitor text is never a fact about us
  const vector = await ai.embed([PASSAGE_QUERY]);
  const { data: chunks, error } = await db.rpc("match_brand_chunks", { query_embedding: JSON.stringify(vector.data[0]), match_count: MAX_PASSAGES + 8, filter: {} });
  if (error) throw error;
  const passages = ((chunks ?? []) as { id: string; source_id: string | null; content: string; metadata: { kind?: string } | null }[])
    .filter((c) => c.metadata?.kind !== "competitor")
    .slice(0, MAX_PASSAGES)
    .map((c) => ({ id: c.id, text: c.content, sourceId: c.source_id }));

  const rows = assets.data ?? [];
  const photos = rows
    .filter((a) => !a.analysis && a.ai_description)
    .slice(0, MAX_PHOTOS)
    .map((a) => ({ id: a.id, description: a.ai_description as string, subjectId: a.subject_id }));
  const moments = rows
    .flatMap((a) => {
      const analysis = a.analysis as (FootageAnalysis & { error?: string }) | null;
      if (!analysis || analysis.error) return [];
      return (analysis.moments ?? []).map((m, index) => ({ assetId: a.id as string, index, shows: m.shows, subjectId: m.subjectId ?? null }));
    })
    .slice(0, MAX_MOMENTS);

  return { input: { business: businessBrief(ctx), subjects, offerings: offerings.data ?? [], passages, photos, moments, dismissed: (dismissed.data ?? []).map((d) => d.name) }, usage: vector.usage };
}

/** Suggests brand subjects and links photos and moments to them. Returns what it added. */
export async function suggestSubjects(db: SupabaseClient, ctx: ResearchContext, track: (usage: Usage) => void): Promise<{ added: number; linked: number }> {
  const { input, usage } = await loadInput(db, ctx);
  if (usage) track(usage);
  // Nothing to read: no call
  if (!input.passages.length && !input.photos.length && !input.moments.length) return { added: 0, linked: 0 };

  const book = subjectBook(input);
  const res = await ai.structured(subjectSuggestionsSchema, book.text, { system: SUBJECT_SUGGESTIONS_SYSTEM, model: MODELS.analyze });
  track(res.usage);
  const { inserts, assetLinks, momentLinks } = applySubjectSuggestions(input, book, res.data);

  if (inserts.length) {
    const { error } = await db.from("brand_subjects").insert(inserts);
    if (error) throw error;
  }
  for (const link of assetLinks) {
    // Only where the client hasn't linked one meanwhile
    const { error } = await db.from("brand_assets").update({ subject_id: link.subjectId }).eq("id", link.assetId).is("subject_id", null);
    if (error) throw error;
  }
  const byVideo = Map.groupBy(momentLinks, (l) => l.assetId);
  for (const [assetId, links] of byVideo) {
    const { data, error } = await db.from("brand_assets").select("analysis").eq("id", assetId).single();
    if (error) throw error;
    const analysis = data.analysis as FootageAnalysis;
    const moments = analysis.moments.map((m, i) => {
      const link = links.find((l) => l.index === i);
      return link && !m.subjectId ? { ...m, subjectId: link.subjectId } : m;
    });
    const { error: saveError } = await db.from("brand_assets").update({ analysis: { ...analysis, moments } }).eq("id", assetId);
    if (saveError) throw saveError;
  }
  return { added: inserts.length, linked: assetLinks.length + momentLinks.length };
}
