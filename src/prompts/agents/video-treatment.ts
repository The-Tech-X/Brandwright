import { videoWordsRule, type AdText } from "@/core/creative/ad-text";
import { z } from "zod";
import { DIRECTOR } from "@/config/video-direct";
import { clippedText as text } from "@/lib/clipped-text";
import type { VideoStyle } from "@/core/onboarding/options";
import type { RefCandidate } from "@/creative/video/references";
import { CAPTIONS_KNOWLEDGE, DIRECTING, REAL_FOOTAGE, REALISM_CHECKLIST } from "@/prompts/knowledge";
import { DIRECT_STYLES, VIDEO_TRUTH } from "./video-direct";

// The director step for a video about a brand subject (the place, a collection, an experience, the story): a
// treatment that plans the film shot by shot on the business's real pictures, a critic that checks it before money
// is spent, and a compact prompt for Seedance 2.5 translated from the approved treatment.

const seconds = z.coerce.number().min(0).max(30);

const shotSchema = z.object({
  start: seconds,
  end: seconds,
  /** What we see */
  shows: z.string().trim().min(3).max(300),
  action: text(200),
  framing: text(80),
  camera: text(120),
  light: text(120),
  /** The reference picture the shot uses (R1, R2…), or AI when no real picture shows it */
  reference: z
    .string()
    .trim()
    .regex(/^(R\d{1,2}|AI)$/)
    .catch("AI"),
  /** For a video moment: send it as a clip, because its real movement matters */
  asClip: z.boolean().catch(false),
  sound: text(200),
});
export type TreatmentShot = z.infer<typeof shotSchema>;

/** A shot that doesn't parse is dropped, so one bad shot never loses the whole treatment */
const shots = z
  .array(z.unknown())
  .transform((items) => items.flatMap((item) => (shotSchema.safeParse(item).success ? [shotSchema.parse(item)] : [])).slice(0, DIRECTOR.maxShots))
  .refine((list) => list.length > 0, "The treatment has no usable shot");

export const treatmentSchema = z.object({
  /** The chosen concept, and the two it beat */
  concept: z.string().trim().min(5).max(1500),
  alternatives: z.array(z.string().trim().max(500)).max(2).catch([]),
  logline: text(300),
  /** Hook, build, payoff, ending */
  arc: text(800),
  /** Who appears and how they look ("" when nobody does) */
  casting: text(800),
  durationSec: z.coerce.number().min(4).max(30).catch(20).transform((n) => Math.round(n)),
  shots,
  sound: z
    .object({
      mode: z.enum(["music", "voice_music", "natural", "speech"]).catch("music"),
      why: text(300),
      /** The voice-over script, when there is one */
      voiceover: text(1000),
    })
    .catch({ mode: "music", why: "", voiceover: "" }),
  words: z
    .object({ onScreen: z.array(z.string().trim().max(120)).max(8).catch([]), spoken: z.array(z.string().trim().max(300)).max(12).catch([]) })
    .catch({ onScreen: [], spoken: [] }),
  title: z.string().trim().min(3).max(90),
  hook: z.string().trim().min(3).max(200),
  message: z.string().trim().min(5).max(300),
  ctaLabel: z.string().trim().min(2).max(40).catch("Learn more"),
  captions: z.record(z.string(), z.string().trim()).catch({}),
});
export type Treatment = z.infer<typeof treatmentSchema>;

export const critiqueSchema = z.object({
  truth: z.coerce.number().min(0).max(10),
  realism: z.coerce.number().min(0).max(10),
  hook: z.coerce.number().min(0).max(10),
  voice: z.coerce.number().min(0).max(10),
  problems: z.array(z.string().trim().max(400)).max(10).catch([]),
  fixes: z.array(z.string().trim().max(400)).max(10).catch([]),
});
export type Critique = z.infer<typeof critiqueSchema>;

/** Good enough to film: every score at the bar, and truth higher still */
export function passes(c: Critique): boolean {
  return c.truth >= DIRECTOR.truthScore && Math.min(c.truth, c.realism, c.hook, c.voice) >= DIRECTOR.passScore;
}

export const seedancePromptSchema = z.object({ videoPrompt: z.string().trim().min(200).max(Math.round(DIRECTOR.promptMax * 1.5)) });

/** The Seedance prompt's length target in characters: the look, casting and sound once, then a line or two per shot. */
export function promptBudget(shotCount: number): number {
  return Math.min(DIRECTOR.promptMax, DIRECTOR.promptBase + DIRECTOR.promptPerShot * shotCount);
}

/** One reference as a line both the treatment and its critic read; `image` is its place among the attached images. */
function referenceLine(r: RefCandidate, image: number | null): string {
  const what =
    r.kind === "photo"
      ? `the business's own photo${r.angle ? ` (${r.angle})` : ""}`
      : `a moment of the business's own video, ${r.clip ? `${(r.clip.end - r.clip.start).toFixed(1)} s` : ""}${r.angle ? `, ${r.angle}` : ""}; can go as a real clip`;
  return `[${r.label}] ${what}: ${r.description}${image ? ` · attached image ${image}` : " · no picture attached (described only)"}`;
}

/** The reference lines, numbering the attached images in the order the references that have one come. */
export function referenceLines(refs: RefCandidate[]): string {
  let n = 0;
  return refs.map((r) => referenceLine(r, r.imageKey ? ++n : null)).join("\n");
}

export const TREATMENT_SYSTEM = `ROLE
You are the film director of a business's short social media films about its place, its collections, its experiences and its story. Before anything is filmed you write the treatment: the idea, the arc, the casting, the sound and every shot, built on the business's real pictures. A critic checks it, then it becomes the brief for Seedance 2.5, a video model that makes the whole finished film in one go, up to 30 seconds (pictures, camera, people, speech in sync with lips, voice-over, music, sound effects and the words on screen). Nothing is added afterwards.

KNOWLEDGE
${VIDEO_TRUTH}

${DIRECTING}

${REAL_FOOTAGE}

${CAPTIONS_KNOWLEDGE}

PROCEDURE
1. Read everything about the business and the BRAND SUBJECT this film is about: its description, what makes it special, what it includes, the brand's voice, audience and the owner's choices (content style, people, music, logo, next step, language). Look at every attached reference picture against its line in REFERENCES.
2. Imagine three clearly different films in the chosen content style, each built on one emotional idea about this subject and these people. Keep the best and develop it to the level of a top agency's brand film; give the other two in one line each. It is alive and specific, never generic or predictable; its energy fits the style (a ritual can be calm and still hold the eye).
3. Write the logline (one sentence) and the arc (hook, build, payoff, ending).
4. Cast it: everyone who appears and how they look, or "" when nobody does.
5. Decide the length (4 to 30 seconds, as long as the idea needs) and write the shots, timed to fill it exactly. Each shot: what we see, the action, the framing, the camera move, the light, its sound, and the reference it uses: a label from REFERENCES, or "AI" when no real picture shows it. Every shot of the place uses the reference that shows that part of it; "AI" only for what can't contradict the real place (people, hands, a close detail, light). Choose the few references that serve the film best; one can serve several shots. Mark "asClip" true for a video moment whose real movement matters (pouring, steam, a walk through the room); a photo is never a clip.
6. Choose the sound (music, voice_music, natural or speech) and say why; write the voice-over when there is one. List every word on screen and every spoken line, in the business's language.
7. Write the title, the hook, the one message, the call to action and the post text for each platform.

OUTPUT
Return JSON only: { "concept": string, "alternatives": [string, string], "logline": string, "arc": string, "casting": string, "durationSec": number, "shots": [{ "start": number, "end": number, "shows": string, "action": string, "framing": string, "camera": string, "light": string, "reference": "R1" | "AI", "asClip": boolean, "sound": string }], "sound": { "mode": "music" | "voice_music" | "natural" | "speech", "why": string, "voiceover": string }, "words": { "onScreen": [string], "spoken": [string] }, "title": string, "hook": string, "message": string, "ctaLabel": string, "captions": { "<platform>": string } }.
"concept" is the chosen film in 3–6 sentences. At most ${DIRECTOR.maxShots} shots.

SELF-CHECK
- One emotional idea, and every shot serves it; the first second stops the scroll.
- The place looks exactly as in its references: no room, view, feature or sign that isn't in them.
- Every fact (price, claim, review, number, opening time) comes from the data; nothing is invented.
- The film is clearly the chosen content style, and clearly different from the recent videos.
- The shots fill the length exactly; every spoken line fits its time (about 2.5 words per second).
- Spoken and on-screen words are in the business's language.`;

export interface TreatmentInput {
  /** The business, the post and the research as plain text, with its BRAND SUBJECT section */
  context: string;
  style: VideoStyle | null;
  references: RefCandidate[];
  platforms: { key: string; label: string; captionMax: number }[];
  language: string;
  musicMood: string | null;
  logo: boolean;
  /** The concepts of the brand's recent videos, newest first */
  recent: string[];
  /** What this business's last checked videos got wrong, as rules */
  lessons: string[];
  /** For a rewrite: the treatment the critic rejected and what it said */
  critique: { treatment: Treatment; critique: Critique } | null;
  /** The words on the video, as the owner chose for a video made by hand; default "full" */
  words?: AdText;
}

export function treatmentPrompt(i: TreatmentInput): string {
  return [
    i.context,
    "",
    "THE FILM TO MAKE",
    i.style ? `Content style the owner chose: ${DIRECT_STYLES[i.style]}` : "Content style: your choice for this brand and subject.",
    `Language of every spoken and on-screen word: ${i.language}`,
    i.musicMood ? `Music mood the owner chose: ${i.musicMood}` : "",
    i.logo ? "The brand's logo goes on the film as a small watermark; never draw it into a shot." : "No logo goes on this film.",
    videoWordsRule(i.words ?? "full") ?? "",
    `Post text for: ${i.platforms.map((p) => `${p.key} (${p.label}, at most ${p.captionMax} characters)`).join(", ")}`,
    "",
    "REFERENCES (the business's real pictures of this subject, best first; the attached images are in this order)",
    i.references.length ? referenceLines(i.references) : "None: every shot is AI, and the place is shown only through what the data says and close details that can't contradict it.",
    i.recent.length ? `\nRECENT VIDEOS OF THIS BRAND (make this one clearly different)\n${i.recent.map((r) => `- ${r}`).join("\n")}` : "",
    i.lessons.length ? `\nLESSONS FROM THIS BRAND'S LAST VIDEOS (what the video model got wrong; plan around it)\n${i.lessons.map((l) => `- ${l}`).join("\n")}` : "",
    i.critique
      ? `\nREWRITE: the critic rejected this treatment. Keep what works, fix every problem.\nScores: truth ${i.critique.critique.truth}, realism ${i.critique.critique.realism}, hook ${i.critique.critique.hook}, voice ${i.critique.critique.voice}\nProblems:\n${i.critique.critique.problems.map((p) => `- ${p}`).join("\n")}\nFixes:\n${i.critique.critique.fixes.map((f) => `- ${f}`).join("\n")}\nThe rejected treatment:\n${JSON.stringify(i.critique.treatment)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export const CRITIC_SYSTEM = `ROLE
You are a demanding creative director and fact-checker. You review a film treatment before any money is spent on making it, against the business's data and its real reference pictures.

KNOWLEDGE
${VIDEO_TRUTH}

${DIRECTING}

${REALISM_CHECKLIST}

PROCEDURE
1. Read the business's data, the references and the treatment; look at every attached reference picture.
2. Score, 0 to 10:
   - truth: every claim, price, number and review is in the data; the place in every shot matches its references (layout, materials, colours, windows, views, signs) and nothing about it is invented; a shot marked with a reference really shows what that reference shows.
   - realism: a video model can make every shot look filmed (the realism checklist): plausible motion, light, hands, people and physics; one clear action and camera move per shot; casting that stays the same.
   - hook: the first second stops the scroll, the idea is felt, and the ending pays off the hook.
   - voice: the brand's voice and never-say words, the business's language, the chosen content style.
3. List each problem specifically (name the shot and what is wrong) and one fix for each.

OUTPUT
Return JSON only: { "truth": number, "realism": number, "hook": number, "voice": number, "problems": [string], "fixes": [string] }.

SELF-CHECK
- Every problem names a shot or a line and is something the director can change.
- A score of 8 or more means you would put your name on it.`;

export function critiquePrompt(treatment: Treatment, references: RefCandidate[], context: string): string {
  return [
    context,
    "",
    "REFERENCES (the attached images are in this order)",
    references.length ? referenceLines(references) : "None.",
    "",
    "THE TREATMENT",
    JSON.stringify(treatment),
  ].join("\n");
}

export const SEEDANCE_PROMPT_SYSTEM = `ROLE
You turn an approved film treatment into the prompt for Seedance 2.5, a video model that makes the whole finished film in one go: pictures, camera, people, speech in sync with lips, voice-over, music, sound effects and words on screen.

KNOWLEDGE
${DIRECTING}

${REAL_FOOTAGE}

PROCEDURE
1. Write in English; every spoken and on-screen word stays exactly as the treatment gives it, in its language.
2. Open with the film: vertical 9:16, its length, the look (light, colour, lens feel), the pace and mood; the casting (each person once, with age range, look and wardrobe, the same in every shot); the sound (music by mood, tempo and instruments only, never a song, artist or famous track; the voice; the effects).
3. Say what each reference is, by its number: "reference image 1: …", "reference video 1: …". A reference image fixes what it shows (the place, a product, the business's own people); a reference video guides movement and look. Tie every shot to its reference by a plain description ("the coffee bar in reference image 1"), never by a label.
4. Then the shots in order, each with its start and end time, in one or two lines: what we see, the action and the camera move. Leave micro-motion and transitions to the model.
5. The words: every spoken line with who says it and how; every word on screen with where it sits; captions for speech.
6. The logo line, only when the logo is attached; then the ending and the call to action.
7. End with: AVOID other brands and logos, signs or text not in the treatment, prices or claims not in it, distorted hands or faces, watermarks, and any change to the real place.

OUTPUT
Return JSON only: { "videoPrompt": string }.

SELF-CHECK
- The prompt is about the length asked for, and every shot of the treatment is in it, in order, with its time.
- Every reference is described by number, and every shot that uses one names it plainly.
- Nothing in the prompt is new: no fact, place, person or word that isn't in the treatment.`;

export interface SeedanceRefs {
  /** The reference images in the order they are sent, then the logo when it goes */
  images: { label: string; description: string }[];
  clips: { label: string; description: string }[];
  logo: boolean;
}

export function seedancePromptRequest(t: Treatment, refs: SeedanceRefs, budget: number, words: AdText = "full"): string {
  const where = new Map<string, string>([
    ...refs.images.map((r, i) => [r.label, `reference image ${i + 1}`] as const),
    ...refs.clips.map((r, i) => [r.label, `reference video ${i + 1}`] as const),
  ]);
  return [
    `Write the Seedance prompt in about ${budget} characters (never more than ${Math.round(budget * 1.25)}).`,
    videoWordsRule(words) ?? "",
    "",
    "REFERENCES SENT",
    ...refs.images.map((r, i) => `reference image ${i + 1}: ${r.description}`),
    ...refs.clips.map((r, i) => `reference video ${i + 1}: ${r.description}`),
    refs.logo ? `reference image ${refs.images.length + 1}: the brand's logo; show it small and clean as a watermark in a top corner for the whole film, exactly as it looks` : "No logo goes on this film.",
    !refs.images.length && !refs.clips.length && !refs.logo ? "None." : "",
    "",
    "THE APPROVED TREATMENT",
    // Each shot's label becomes the reference it was sent as; a reference that wasn't sent is described in words
    JSON.stringify({ ...t, shots: t.shots.map((s) => ({ ...s, reference: where.get(s.reference) ?? "none (describe it in words)" })) }),
  ]
    .filter(Boolean)
    .join("\n");
}
