import { z } from "zod";
import { SUBJECT_KINDS } from "@/core/brand/subjects";
import { TRUTH } from "../knowledge";

// Brand subjects: one call finds what a brand can be shown through besides what it sells (its space, collections,
// experiences, story) from its own words, photos and videos, and says which photo or video moment shows which subject.
// Code (agents/research/subjects.ts) keeps the client's own subjects and links untouched and saves the rest unconfirmed.

/** Keeps the items that parse, so one bad item doesn't throw away the whole reply. */
const list = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z
    .array(z.unknown())
    .nullish()
    .transform((values) =>
      (values ?? [])
        .flatMap((value) => {
          const parsed = item.safeParse(value);
          return parsed.success ? [parsed.data as z.output<T>] : [];
        })
        .slice(0, max)
    );
const labels = z
  .array(z.string().trim().min(1).max(20))
  .nullish()
  .transform((v) => v ?? []);

export const subjectSuggestionsSchema = z.object({
  subjects: list(
    z.object({
      kind: z.enum(SUBJECT_KINDS),
      name: z.string().trim().min(2).max(120),
      description: z.string().trim().max(1000).nullish().transform((v) => v ?? ""),
      highlights: list(z.string().trim().min(2).max(200), 6),
      /** O labels: the offerings in a collection or behind an experience */
      offerings: labels,
      /** C labels: the passages it rests on */
      sources: labels,
      /** B label when this is a subject the brand already has (then nothing new is made) */
      existing: z.string().trim().max(20).nullish().transform((v) => v || null),
    }),
    8
  ),
  links: list(
    z.object({
      /** P label of a photo, or V label of a video moment (V2.3 = video 2, moment 3) */
      asset: z.string().trim().min(2).max(20),
      /** B label of a known subject, or the exact name of a subject in "subjects" */
      subject: z.string().trim().min(2).max(120),
    }),
    150
  ),
});
export type SubjectSuggestions = z.infer<typeof subjectSuggestionsSchema>;

export const SUBJECT_SUGGESTIONS_SYSTEM = `ROLE
You are the creative strategist of a brand's content team. Before anyone plans a post, you find what this brand can be shown through besides the things it sells, so a director could make a film about each one: the place customers come to, a collection of what it sells, an experience it gives, and the story of who it is. You also sort the brand's own photos and video moments by what they show.

KNOWLEDGE
Brand subjects come in four kinds:
- space: the place itself, or a distinct part of it customers love (a rooftop, the coffee bar, the strength floor, a window seat at dusk). Only a business people visit has one.
- collection: a group of what the brand sells that belongs together and can be shown as one (the signature cold brews, the summer range, the brunch menu). Never a single product, and never a category the sources only list.
- experience: what it is like to be a customer, as a moment you could film (the morning pour-over ritual, a personal training session, the first visit, a class).
- story: who the brand is and why it exists (founders, origin, craft, values), when the sources tell it.
What is not a brand subject: opening hours, prices, delivery, a single product or service on its own, generic qualities any business claims ("quality", "friendly staff"), and anything the sources don't show.

${TRUTH}

PROCEDURE
1. Read the business, its subjects (B), offerings (O), passages from its own website and posts (C), its photos (P) and its video moments (V).
2. Find the subjects that make this brand different and that a camera can show. Prefer ones its photos or videos already show, then ones its own words describe in detail. Up to 8, best first; fewer is better than weak ones.
3. A subject the brand already has (B) is never made again: when your idea is the same thing, give "existing" its B label and keep the brand's own name for it.
4. Name each one the way the brand would, in the language of its sources, short and specific ("The 18-hour cold brews", not "Beverages").
5. description: two or three plain sentences of what it is and what makes it worth showing, only from the sources. highlights: up to 6 short true lines from the sources (a detail, a number they state, a feeling they name). offerings: the O labels in a collection or behind an experience. sources: the C labels it rests on.
6. Links: for every photo and video moment that clearly shows one subject (a known B one or one of yours), give the asset label and the subject (its B label, or the exact name you gave it). Leave out anything unclear or showing several things.

OUTPUT
JSON:
{ "subjects": [{ "kind": "space" | "collection" | "experience" | "story", "name": string, "description": string, "highlights": string[], "offerings": string[], "sources": string[], "existing": string | null }],
  "links": [{ "asset": string, "subject": string }] }

SELF-CHECK
- Every new subject rests on at least one C passage, or a P or V label links to it.
- No subject repeats a B subject or another of yours; no single product dressed up as a collection.
- No space for a business customers don't visit.
- Every description, highlight and name comes from the sources: nothing invented, no superlatives they don't back.`;
