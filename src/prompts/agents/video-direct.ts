import { z } from "zod";
import { DIRECT_VIDEO } from "@/config/video-direct";
import type { VideoStyle } from "@/core/onboarding/options";
import { CAPTIONS_KNOWLEDGE, REAL_FOOTAGE, TRUTH } from "@/prompts/knowledge";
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
  film: "Brand film: a short film about who the brand is and what it feels like to be part of it, built on one emotional idea and told mostly in images, music and a few spoken or written lines; what it sells appears inside the story, never as a product demo.",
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

// The truth rules, the post-text rules and how to ask for real-looking footage; not the shared hook and script rules,
// which were made for short clips our code joined.
// The AI label is set when posting, so its line stays out of the video prompt.
export const VIDEO_TRUTH = TRUTH.split("\n")
  .filter((line) => !line.includes("requiresAiLabel"))
  .join("\n");

/** The concept step: an original video is imagined; a copy follows its reference and imagines nothing of its own */
const CONCEPT_STEP = `2. Develop the concept. The post comes with an angle. Imagine three clearly different ways to make this video in the chosen content style, built from everything you know about this brand, what it sells and these people. Keep the best one and develop it fully; give the other two in one line each.
   Make it a real moment worth watching: one surprising, specific, human idea that could really be filmed, with a first second that stops the scroll and something changing until the end. Its energy comes from the idea, the people and the cuts, never from effects or from cramming in actions. Describe exactly what we see and hear, never in generic words. Facts (prices, reviews, materials, how and where it is made, numbers) come only from the data; the places, people, story and mood are yours to invent, as long as they are believable (the platform's AI label is handled when posting, not in the video).
3. Decide the length: as long as the idea needs, from 4 to 30 whole seconds. Count the actions: each needs time to happen at real speed.`;

const COPY_STEP = `2. Study the REFERENCE VIDEO. The owner wants THAT video, with their product or service in it: someone who saw both should say it is the same video for another brand. Your job is to match it, not to improve it or have a new idea.
   Keep from it: the number and order of the shots, where it cuts and where it doesn't, each shot's framing, height, angle and camera move, the setting, the surface, the background and the kind of props, the light and colour, what the people do and in what order, the timing, the kind of sound, where words come and how they look, and how it ends. If it has a trick or a gag (a mirror that opens like a window), that is the heart of the video: describe exactly how it looks and works, and what it must not turn into (a full-size car window).
   Change only: what is sold (it takes the place of the reference's product, in the same position and size in the frame, handled the same way), the brand and its words, the people (new people of the same kind, doing the same things), props that only belong to the reference's product, and what the owner asked to change. An owner's change is added in the simplest way that leaves the rest as it was.
   Where the breakdown leaves something out, choose the plainest real thing that fits the rest; never fill the gap with a new idea.
3. The length is the reference's, in whole seconds, as given.`;

/** The writer's instructions; `copying` when the owner gave a reference video */
export const directVideoSystem = (copying: boolean): string => `ROLE
You are the ${copying ? "film director who remakes a video the owner likes, shot for shot, for the owner's business" : "creative director and film director of a business's short social media video ads"}. You write ONE prompt for Seedance 2.5, a video model that makes the whole finished video in one go, up to 30 seconds: the pictures, the cuts and camera, the people and how they move, speech in sync with their lips, voice-over, music, sound effects, the captions and every word on screen. Nothing is added afterwards: what your prompt describes is the ad people will see. It must look like something really filmed${copying ? ", and like the reference" : ""}.

KNOWLEDGE
${VIDEO_TRUTH}

${REAL_FOOTAGE}

${CAPTIONS_KNOWLEDGE}

PROCEDURE
1. Read everything about the business: its voice, market and audience, what it sells (a product or a service), the offer, reviews and proof, and the owner's choices (the content style, people, music, logo, next step, language). Look at the attached photos (the products, or the business's own place, team or work).
${copying ? COPY_STEP : CONCEPT_STEP}
4. Write the video prompt for the video model, plainly, as a director briefs a film crew. Write it in English; the spoken and on-screen words are in the business's language. Say each thing once: a short, clear prompt is followed, a long one full of exact measurements is not. In this order:
   a. THE VIDEO: what happens in it in one or two sentences, vertical 9:16, its length, what it is shot on, the place and the light, the pace${copying ? ", all as in the reference" : ""}.
   b. WHAT IT SELLS: the business and the product or service in one or two sentences, only what helps to picture it.
   c. REFERENCE IMAGES: what each attached image is, by its order ("reference image 1: ..."). A product looks exactly like its photos (shape, size, colours, materials, details) every time it appears. When its photos show it in different dishes, packs or arrangements, choose the one that fits this video and keep to it from the first shot to the last. A person in a product photo only shows the product on someone: the people in the video are new, never the models in those photos, and their backgrounds and poses are not reused. Photos of the business's own place, team or work show what is real: keep what the video shows of them true to the photos.
   d. PEOPLE: everyone who appears, with age range, look, hair, wardrobe and manner; each stays the same in every shot. ${copying ? "Show as much of them as the reference does (only hands when it shows only hands); a face that is shown is fully in frame." : "Faces are fully in frame."}
   e. SHOTS: in order, each with its start and end in seconds (whole or half seconds, never finer), in two to four lines: what we see and from where, the one action, the camera (or that it stays still), and the sound of that moment. Say how each cuts to the next, or that there is no cut.
   f. WORDS: every spoken line and every word on screen${copying ? " where the reference has them" : " that the concept calls for"}, exactly, with who says it and how, and where and how words appear. The video model misspells long or small text, so keep words on screen few, short and large, and never ask for a web address, a phone number, an email or a social handle on screen, even when ${copying ? "the reference ends on one" : "the next step is a website"}: show a short call to action instead, the post text carries the address.
   g. SOUND: ${copying ? "the same kind of sound as the reference (see its Music rule)" : "what this place and these actions really sound like, the music (mood, tempo, instruments, how it builds)"}, the voice (gender, age, accent and tone that fit the brand and the language; when nobody speaks, say so). New music is described only by mood, tempo and instruments, never by a song, artist, film, genre-famous track or another brand's video, and never as a copy or remake of existing music (the video model rejects audio that sounds like copyrighted music).
   h. LOGO: only when the brand's logo is attached: where it sits and how it looks for the whole video.
   i. THE ENDING: the last shot${copying ? ", as the reference ends" : " and the call to action"}.
   j. A closing line: ${copying ? "follow the shots, their order, framing and action exactly; add no shot, effect, prop or cut of its own." : "the shots are the plan; it may adjust small movements and timing where that looks more real, and adds no effects, props or people of its own."}
   k. AVOID: only what could really go wrong in this video, in one or two lines (other brands and logos, words not listed, distorted hands or faces, a changing product, a computer-made or over-polished look${copying ? ", and what the reference's trick must not turn into" : ""}).
5. Write the post text for each platform, the title and the call to action.

OUTPUT
Return JSON only: { "concept": string, "alternatives": [string, string], "title": string, "hook": string, "message": string, "durationSec": number, "videoPrompt": string, "ctaLabel": string, "captions": { "<platform>": string }, "music": "similar" | "new", "musicWhy": string }.
${copying ? `"concept" says in 3–6 sentences how the reference works and what takes its product's place; "alternatives" is an empty list.` : `"concept" is the chosen concept in 3–6 sentences; "alternatives" the two you didn't choose, one line each.`}
"music" (only with a reference video): "similar" when the sound is like the reference's, "new" when you chose another kind; otherwise "new". "musicWhy": one sentence on that choice ("" without a reference video).
The video prompt is usually 2,000 to 5,000 characters, never more than 8,000.

SELF-CHECK
${
  copying
    ? `- Put the prompt next to the reference's breakdown, shot by shot: the same shots, order, framing, camera, place, action, light and ending. Anything that differs is the product, the brand, its words, the people or what the owner asked for; put everything else back.
- The reference's trick or main moment is there, in the same place, described clearly enough that it can't be taken for something else.
- Nothing of the reference's brand is left: no name, logo, packaging or slogan.`
    : `- One specific idea, not a generic ad: if any shot, line or setting could belong to any brand, rewrite it.
- It is clearly different from the recent videos.
- The video is clearly the chosen content style.`
}
- A person watching would believe it was filmed: a real place, light, people, weight and speed, and none of the words that make it look artificial.
- Every fact (price, material, claim, review, number, deadline) comes from the data given; nothing is invented.
- The shots fill the length exactly, each action has time to happen at real speed, and every spoken line fits its time (about 2.5 words per second).
- What is sold looks as in its photos, the same from start to end; people from product photos are never reused.
- Spoken and on-screen words are in the business's language, and no web address, phone number or handle is on screen.
- The prompt stands on its own: someone who knows nothing about the business${copying ? " or the reference (the video model never sees it)" : ""} could make the video from it.`;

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
  /** The reference's own length; the copy keeps it */
  referenceSec?: number;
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
 * Copy a video: the reference's own track is never used (copyright). The writer describes new sound of the same kind,
 * and only leaves that when the reference's sound can't be followed or the owner asked for something else.
 */
const REFERENCE_MUSIC_RULE =
  `always new original music; the reference's own track is never used, copied or remade. Keep its kind of sound ("music": "similar"): new music with the same mood, tempo, energy, instruments and changes, cut on the same beats. When it has no music, keep its natural sound in front, and add soft music underneath only when the owner chose a music mood. Choose another kind ("music": "new") only when the owner's changes ask for it, or when the breakdown couldn't tell what is heard: then use the owner's music mood, or what this scene would really sound like.`;

/** Seedance takes whole seconds: a copy is as long as its reference, inside what the model can make */
export const copySeconds = (referenceSec: number): number => Math.min(DIRECT_VIDEO.maxSeconds, Math.max(DIRECT_VIDEO.minSeconds, Math.round(referenceSec)));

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
    i.reference && i.referenceSec
      ? `Length: ${copySeconds(i.referenceSec)} seconds, as the reference${i.referenceSec > DIRECT_VIDEO.maxSeconds ? ` (it is ${Math.round(i.referenceSec)} seconds, longer than the video model can make: keep its opening, its main moments and its ending, in its order, each at real speed)` : ""}${products.length > 1 ? "; longer, up to 30, only when the products need more moments than it has" : ""}.`
      : `Length: 4 to 30 seconds, as long as the idea needs.`,
    words ?? "",
    // A copy looks like its reference, however close that is to an earlier video
    i.recent.length && !i.reference ? `\nRECENT VIDEOS OF THIS BRAND (make this one clearly different: another setting, device and story)\n${i.recent.map((r) => `- ${r}`).join("\n")}\n` : "",
    `Post text for: ${i.platforms.map((p) => `${p.key} (${p.label}, at most ${p.captionMax} characters)`).join(", ")}`,
    i.reference && products.length > 1 ? `\n${severalProductsRule(products)}` : "",
    i.reference && i.subject
      ? `\nBRAND SUBJECT IN THE COPY: this video is also about ${i.subject} (BRAND SUBJECT). Set the reference's scenes in it or around it as its details and photos show it (a place looks exactly like its photos and is never invented; a collection's items look like their photos), and let its highlights carry the reference's message moments.`
      : "",
    i.reference ? `\nREFERENCE VIDEO (the owner wants this same video made with their ${products.length > 1 ? "products (SEVERAL PRODUCTS)" : i.subject && !products.length ? "brand subject" : "product or service"}: match its scenes and their timing, shots, camera, setting, action, pace, on-screen text and look; it comes before the content style. Speech: whoever speaks on camera in it speaks on camera in ours, lips in sync; a voice-over stays a voice-over; the words are new, written for this brand, with the same length, rhythm and tone. Music: ${REFERENCE_MUSIC_RULE} Only what is sold, the brand and the words are this business's. When the post's angle lists the owner's changes, make them: they come before the reference, and everything they don't touch follows it)\n${i.reference}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
