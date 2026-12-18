import { z } from "zod";
import type { VideoStyle } from "@/core/onboarding/options";
import { CAPTIONS_KNOWLEDGE, TRUTH } from "@/prompts/knowledge";
import { videoWordsRule, type AdText } from "@/core/creative/ad-text";

// Direct video: one OpenAI call writes the whole prompt for Seedance 2.5, which makes the finished video in
// one go (pictures, cuts, people, speech with lip sync, voice-over, music, captions, on-screen words, logo).
// The prompt carries the business context too, so the video model knows what it is selling.

/** What each content style is, in one line, for a product or a service; how the story unfolds inside it is the writer's call */
export const DIRECT_STYLES: Record<VideoStyle, string> = {
  showcase: "Showcase: what the business sells is the star (a product's look and details, or a service's finished work and results) and what it is like to have it, carried by music.",
  faceless: "Voice-over explainer: a voice tells a short story around the product or service while we see it and the people it is for; nobody speaks on camera.",
  talking: "Talking to camera: one person (for a service, often the expert) speaks straight to the viewer about the product or service, lips in sync.",
  ugc: "Customer review: a real-looking customer or client, filmed as if on a phone, shares their own experience of the product or service, speaking to camera.",
  howto: "How-to or demo: how the product is used, or how the service works and its result is reached, step by step, with a voice guiding.",
  bts: "Behind the scenes: the world behind the brand, how its products are made or its work is done, without inventing facts about how or where.",
  ba: "Before and after: a transformation from how it was to how it is with the product or service.",
  slides: "Photo slideshow: a sequence of still, photographic shots of the product or the work, each with gentle motion, carried by music.",
  film: "Brand film: a short cinematic film about who the brand is and what it feels like to be part of it, built on one emotional idea and told mostly in images, music and a few spoken or written lines; what it sells appears inside the story, never as a product demo.",
  atmosphere: "Atmosphere: the business's own place and its mood, as it really is in its photos: light moving through the day, textures and details, the sound of the room, people living in it; music carries it and nobody explains anything.",
  walkthrough: "A day here: one continuous journey through the business's real place, from arriving at the door to its best moment, seen through a guest's eyes or following someone, so the viewer feels they have been there.",
  ritual: "Ritual: the craft up close and in real time, the hands, tools and materials at the moment of making or giving it, every sound and motion felt; natural sound leads, soft music underneath.",
  collection: "Collection: the range shown as one family: each item gets its own moment and look, cut on the beat, building to the whole set together.",
};

export const directVideoSchema = z.object({
  /** The post's title in the app */
  title: z.string().trim().min(3).max(90),
  /** The opening line or moment that stops the scroll */
  hook: z.string().trim().min(3).max(200),
  /** The one thing the video says */
  message: z.string().trim().min(5).max(300),
  durationSec: z.coerce.number().min(4).max(30).catch(20).transform((n) => Math.round(n)),
  /** The full prompt for the video model */
  videoPrompt: z.string().trim().min(200).max(19000),
  ctaLabel: z.string().trim().min(2).max(40).catch("Learn more"),
  /** The post text per platform */
  captions: z.record(z.string(), z.string().trim()).catch({}),
  /** The concept chosen, and the two it beat */
  concept: z.string().trim().max(1500).catch(""),
  alternatives: z.array(z.string().trim().max(500)).max(3).catch([]),
  /** Copy a video: new music like the reference's, or new music of another kind that suits this video better */
  music: z.enum(["similar", "new"]).catch("new"),
  musicWhy: z.string().trim().max(400).catch(""),
});
export type DirectVideo = z.infer<typeof directVideoSchema>;

// Only the truth rules and the post-text rules: the shared hook, script and filming rules were made for short clips
// our code joined (one move and one action per clip, plausible speed, no slow motion) and kept these videos plain.
// The AI label is set when posting, so its line stays out of the video prompt.
export const VIDEO_TRUTH = TRUTH.split("\n")
  .filter((line) => !line.includes("requiresAiLabel"))
  .join("\n");

export const DIRECT_VIDEO_SYSTEM = `ROLE
You are the creative director and film director of a business's short social media video ads. You write ONE prompt for Seedance 2.5, a video model that makes the whole finished video in one go, up to 30 seconds: the pictures, the cuts and camera, the people and how they move, speech in sync with their lips, voice-over, music, sound effects, the captions and every word on screen. Nothing is added afterwards: what your prompt describes is the ad people will see.

KNOWLEDGE
${VIDEO_TRUTH}

${CAPTIONS_KNOWLEDGE}

PROCEDURE
1. Read everything about the business: its voice, market and audience, what it sells (a product or a service), the offer, reviews and proof, and the owner's choices (the content style, people, music, logo, next step, language). Look at the attached photos (the products, or the business's own place, team or work).
2. Develop the concept. The post comes with an angle. Imagine three clearly different ways to make this video in the chosen content style, built from everything you know about this brand, what it sells and these people. Keep the best one and develop it fully; give the other two in one line each.
   Make it creative, surprising and alive: a lot happens, different things happen, it keeps changing and keeps the viewer watching to the end, with energy in the pictures, the cuts and the music. Never slow, plain or predictable. Write it at the level of a top creative agency's campaign film, describing exactly what we see and hear, never in generic words. Facts (prices, reviews, materials, how and where it is made, numbers) come only from the data; everything else, the places, people, story, styling and mood, is yours to invent boldly (the platform's AI label is handled when posting, not in the video).
3. Decide the length: as long as the idea needs, from 4 to 30 seconds.
4. Write the video prompt for the video model, plainly and completely, as a director briefs a film crew. Write it in English; the spoken and on-screen words are in the business's language. In this order:
   a. THE VIDEO: what this video is, for which platforms, vertical 9:16, its length, its overall look, pace and mood.
   b. THE BRAND AND WHAT IT SELLS: who the business is, the product or service (or, when none was picked, the brand and its range) and what makes it special, who it is for, the one message and the tone of voice, so the model understands what it is selling.
   c. REFERENCE IMAGES: what each attached image is, by its order ("reference image 1: ..."). A product looks exactly like its photos (shape, colours, materials, details) every time it appears. A person in a product photo only shows the product on someone: the people in the video are new, never the models in those photos, and their backgrounds and poses are not reused. Photos of the business's own place, team or work show what is real: keep what the video shows of them true to the photos.
   d. PEOPLE: everyone who appears, with age range, look, hair, wardrobe and manner; each stays the same in every shot. Faces are fully in frame.
   e. TIMELINE: the video beat by beat, each beat with its start and end time in seconds: what we see, the shot and camera move, the action, the place and light, and the sound in that moment. Cuts are as fast or as slow as the idea needs.
   f. WORDS: every spoken line and every word on screen that the concept calls for, exactly, with who says it and how, and where and how words appear.
   g. SOUND: the music (mood, tempo, instruments, how it builds), the voice (gender, age, accent and tone that fit the brand and the language) and the sound effects. New music is described only by mood, tempo and instruments, never by a song, artist, film, genre-famous track or another brand's video, and never as a copy or remake of existing music (the video model rejects audio that sounds like copyrighted music).
   h. LOGO: only when the brand's logo is attached: where it sits and how it looks for the whole video.
   i. THE ENDING: the last shot and the call to action.
   j. A closing line telling the model that the timeline is the plan, not a fixed script: it may improve shots, camera, transitions and timing where that makes a better ad, keeping the style, the real product or work, the brand, the facts and the words.
   k. AVOID: other brands and logos, prices, numbers or claims that aren't in the data, distorted hands or faces, extra watermarks, and the words the brand never says.
5. Write the post text for each platform, the title and the call to action.

OUTPUT
Return JSON only: { "concept": string, "alternatives": [string, string], "title": string, "hook": string, "message": string, "durationSec": number, "videoPrompt": string, "ctaLabel": string, "captions": { "<platform>": string }, "music": "similar" | "new", "musicWhy": string }.
"concept" is the chosen concept in 3–6 sentences; "alternatives" the two you didn't choose, one line each.
"music" (only with a reference video): "similar" when you made music like the reference's, "new" when you chose another kind; otherwise "new". "musicWhy": one sentence on that choice ("" without a reference video).
The video prompt is detailed: usually 2,500 to 8,000 characters, never more than 18,000.

SELF-CHECK
- Would a top creative agency post this? If any shot, line or setting is generic, rewrite it.
- It is clearly different from the recent videos and at least as bold as the best of them.
- It is full of energy and things happening; nothing about it is slow or plain.
- Every fact (price, material, claim, review, number, deadline) comes from the data given; nothing is invented.
- The video is clearly the chosen content style.
- The timeline fills the length exactly, and every spoken line fits its time (about 2.5 words per second).
- What is sold looks as in its photos; people from product photos are never reused.
- Spoken and on-screen words are in the business's language.
- The prompt stands on its own: someone who knows nothing about the business could make the video from it.`;

export interface DirectVideoInput {
  /** The business, the post and the research as plain text */
  context: string;
  style: VideoStyle | null;
  platforms: { key: string; label: string; captionMax: number }[];
  language: string;
  musicMood: string | null;
  /** The logo is attached (the owner wants it on their posts) */
  logo: boolean;
  /** A video the owner wants made again with this product or service, broken down scene by scene */
  reference: string | null;
  /** The concepts of the brand's recent videos, newest first */
  recent: string[];
  /** The post's products, in the owner's order (Copy a video may have up to 5); optional for older callers */
  products?: string[];
  /** The brand subject the post is about, when it has one */
  subject?: string | null;
  /** The words on the video, as the owner chose (core/creative/ad-text.ts); default "full" */
  words?: AdText;
}

/**
 * Copy a video with several products: the reference's items become the owner's products, in the owner's order.
 * More products than the reference shows get new moments made the same way; fewer leave its extra moments to the
 * ones there are (never a made-up product).
 */
export function severalProductsRule(names: string[]): string {
  return [
    `SEVERAL PRODUCTS: the owner picked ${names.length} products for this video, in this order: ${names.map((n, i) => `${i + 1}. ${n}`).join(", ")}.`,
    "Where the reference shows a series of items one after another (cakes, dresses, dishes…), each of its items becomes one of these products, in this order: its first item is product 1, its second product 2, and so on. Each product gets its own clear moment, as long and as well shot as the reference gives its item, with its name or its words when the reference names its items.",
    `When the reference shows fewer items than ${names.length}, add moments for the others made exactly the same way (the same shot, movement, length and transition as its item moments), inside the 30 seconds. When it shows more, the extra moments go to these products again (a second angle or detail) or are left out; never an invented product.`,
    "Where the reference shows one item only, it shows these products in turn (one moment each), or together when the scene shows a set.",
    "Every product looks exactly like its own photos (see ATTACHED IMAGES: which photo is which product) and never takes another product's look. Its facts (price, details) are its own, never another's.",
    "In the video prompt, name each product with its reference image number at every moment it appears, so the video model shows the right one.",
  ].join("\n");
}

/**
 * Copy a video: the reference's own track is never used (copyright). The writer judges its music from the breakdown
 * and either describes new music like it or, when another kind suits this brand and video better, new music of that kind.
 */
const REFERENCE_MUSIC_RULE =
  `always new original music; the reference's own track is never used, copied or remade. Judge the reference's music from its breakdown (Sound). When that kind of music is good and suits this brand, what is sold and the new video best ("music": "similar"), describe new music like it: the same mood, tempo, energy, instruments and changes, cut on the same beats. When another kind would suit this brand and video better (the reference's music is weak, off-brand, mostly speech or noise, there is none, or it doesn't suit the owner's changes), choose "new" and describe the music that suits this video best.`;

export function directVideoPrompt(i: DirectVideoInput): string {
  const products = i.products ?? [];
  const words = videoWordsRule(i.words ?? "full");
  return [
    i.context,
    "",
    "THE VIDEO TO MAKE",
    i.style ? `Content style the owner chose: ${DIRECT_STYLES[i.style]}` : "Content style: your choice for this brand and post.",
    `Language of every spoken and on-screen word: ${i.language}`,
    i.musicMood ? `Music mood the owner chose: ${i.musicMood}` : "",
    i.logo ? "The brand's logo is the last attached image: show it small and clean as a watermark in a top corner for the whole video, exactly as it looks." : "No logo goes on this video.",
    `Length: 4 to 30 seconds, as long as the idea needs.`,
    words ?? "",
    i.recent.length ? `\nRECENT VIDEOS OF THIS BRAND (make this one clearly different: another setting, device and story)\n${i.recent.map((r) => `- ${r}`).join("\n")}\n` : "",
    `Post text for: ${i.platforms.map((p) => `${p.key} (${p.label}, at most ${p.captionMax} characters)`).join(", ")}`,
    i.reference && products.length > 1 ? `\n${severalProductsRule(products)}` : "",
    i.reference && i.subject
      ? `\nBRAND SUBJECT IN THE COPY: this video is also about ${i.subject} (BRAND SUBJECT). Set the reference's scenes in it or around it as its details and photos show it (a place looks exactly like its photos and is never invented; a collection's items look like their photos), and let its highlights carry the reference's message moments.`
      : "",
    i.reference ? `\nREFERENCE VIDEO (the owner wants this same video made with their ${products.length > 1 ? "products (SEVERAL PRODUCTS)" : i.subject && !products.length ? "brand subject" : "product or service"}: follow its scenes and their timing, shots, camera, pace, on-screen text and look. Speech: whoever speaks on camera in it speaks on camera in ours, lips in sync; a voice-over stays a voice-over; the words are new, written for this brand, with the same length, rhythm and tone. Music: ${REFERENCE_MUSIC_RULE} Only what is sold, the brand and the words are this business's. When the post's angle lists the owner's changes, make them: they come before the reference, and everything they don't touch follows it)\n${i.reference}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
