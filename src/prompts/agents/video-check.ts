import { z } from "zod";
import { DRIFT_KINDS, DRIFT_LABELS } from "@/core/creative/video-qa";
import { REALISM_CHECKLIST } from "@/prompts/knowledge";
import type { Treatment } from "./video-treatment";

// The quality check of a directed video after it is made: the video watcher (ai.analyzeVideo) compares the finished
// film with its treatment and the business's real pictures. It is a report for learning, never a reason to re-render.

const shotSchema = z.object({ index: z.coerce.number().int().min(1), match: z.enum(["yes", "partly", "no"]).catch("partly"), note: z.string().trim().max(300).catch("") });
const driftSchema = z.object({ kind: z.enum(DRIFT_KINDS).catch("other"), note: z.string().trim().max(300).catch("") });
/** Items that don't parse are dropped, so a partly broken answer keeps the rest */
const keep = <T extends z.ZodTypeAny>(item: T) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((list) => list.flatMap((x) => (item.safeParse(x).success ? [item.parse(x) as z.infer<T>] : [])));

export const videoCheckSchema = z.object({
  score: z.coerce.number().min(0).max(10),
  summary: z.string().trim().max(600).catch(""),
  shots: keep(shotSchema),
  drift: keep(driftSchema),
});
export type VideoCheck = z.infer<typeof videoCheckSchema>;

export const VIDEO_CHECK_JSON_SCHEMA = {
  type: "object",
  properties: {
    score: { type: "number" },
    summary: { type: "string" },
    shots: { type: "array", items: { type: "object", properties: { index: { type: "integer" }, match: { type: "string", enum: ["yes", "partly", "no"] }, note: { type: "string" } }, required: ["index", "match", "note"] } },
    drift: { type: "array", items: { type: "object", properties: { kind: { type: "string", enum: [...DRIFT_KINDS] }, note: { type: "string" } }, required: ["kind", "note"] } },
  },
  required: ["score", "summary", "shots", "drift"],
};

export function videoCheckPrompt(t: Treatment, references: { label: string; description: string }[]): string {
  return `You check a finished short brand film against the treatment it was made from and the business's real pictures it used. The film was made in one go by a video model; nothing will be re-made, so judge plainly: this report teaches the next film.

The treatment: ${t.concept}
Length planned: ${t.durationSec} seconds. Casting: ${t.casting || "nobody"}. Sound: ${t.sound.mode}${t.sound.why ? ` (${t.sound.why})` : ""}.
Words on screen planned: ${t.words.onScreen.length ? t.words.onScreen.map((w) => `"${w}"`).join(", ") : "none"}. Spoken: ${t.words.spoken.length ? t.words.spoken.map((w) => `"${w}"`).join(" ") : "none"}.
Shots:
${t.shots.map((s, i) => `${i + 1}. ${s.start}–${s.end} s: ${s.shows}; ${s.action}${s.reference !== "AI" ? ` (from ${s.reference})` : ""}`).join("\n")}

The real pictures it used:
${references.length ? references.map((r) => `${r.label}: ${r.description}`).join("\n") : "none"}

For each planned shot: match "yes", "partly" or "no", with a short note.
List every drift from the plan or from reality, each with one kind and a short note (what and when):
${DRIFT_KINDS.map((k) => `- ${k}: ${DRIFT_LABELS[k]}`).join("\n")}
A real place that looks different from its pictures is space_changed; a sign, object or feature that isn't real is invented_detail.
Use this realism checklist too:
${REALISM_CHECKLIST}

score 0–10 for the whole film against its treatment: 7 = a real brand would post it.
Answer in JSON: { "score": n, "summary": string, "shots": [{ "index": 1, "match": "yes" | "partly" | "no", "note": string }], "drift": [{ "kind": string, "note": string }] }`;
}
