import type { ContentMix, ImageStyle, PeopleChoice, VideoStyle } from "@/core/onboarding/options";
import { IMAGE_STYLES, VIDEO_STYLE_SOUND, VIDEO_STYLES } from "@/core/onboarding/options";
import type { TemplateId } from "@/core/creative/brief";
import type { SubjectKind } from "@/core/brand/subjects";

// What each content style from onboarding means for the agents: which formats can carry it, how a
// video sounds, whether it needs people, and a plain description the Creative Director works from.

export type StyleFormat = "static" | "carousel" | "video";

/** Formats an image style can be made in. */
export const IMAGE_STYLE_FORMATS: Record<ImageStyle, StyleFormat[]> = {
  product: ["static", "carousel"],
  life: ["static", "carousel"],
  people: ["static", "carousel"],
  promo: ["static"],
  tips: ["carousel"],
  review: ["static", "carousel"],
  ba: ["static", "carousel"],
  bts: ["static", "carousel"],
  atmosphere: ["static", "carousel"],
  collection: ["carousel", "static"],
  ritual: ["static", "carousel"],
};

/** Styles about a brand subject rather than one product or service (image and video share an id when it's the same idea) */
export const SUBJECT_STYLES = ["film", "atmosphere", "walkthrough", "ritual", "collection"] as const;
export type SubjectStyle = (typeof SUBJECT_STYLES)[number];

/**
 * The brand subjects each subject style can be about. With no style picks, a subject style only rotates in when the
 * business has an active subject of one of these kinds, so a brand without subjects plans as before.
 */
export const SUBJECT_STYLE_KINDS: Record<SubjectStyle, readonly SubjectKind[]> = {
  film: ["space", "collection", "experience", "story"],
  atmosphere: ["space"],
  walkthrough: ["space", "experience"],
  ritual: ["experience", "collection", "story"],
  collection: ["collection"],
};

export const isSubjectStyle = (s: string | null | undefined): s is SubjectStyle => !!s && (SUBJECT_STYLES as readonly string[]).includes(s);

/** Styles that put people on screen: left out when the client wants no people. */
export const PEOPLE_STYLES: readonly (ImageStyle | VideoStyle)[] = ["people", "talking", "ugc"];

/**
 * Talking to camera and customer videos need real footage of someone speaking (a talking moment in
 * the client's own videos, see agents/footage). Without it they're made as a voice-over video.
 */
const NEEDS_TALKING_FOOTAGE: readonly VideoStyle[] = ["talking", "ugc"];

export function videoStyleWeMake(style: VideoStyle, talkingFootage = false): VideoStyle {
  return NEEDS_TALKING_FOOTAGE.includes(style) && !talkingFootage ? "faceless" : style;
}

/**
 * How a video sounds: music only, a made voice-over (with or without music), or real speech (the
 * client's talking moments with their own sound, soft music under). Natural sound needs real
 * footage of the work, so it gets music.
 */
export type VideoSound = "music" | "voice" | "voice_music" | "speech";

export function videoSound(style: VideoStyle, talkingFootage = false): VideoSound {
  const made = videoStyleWeMake(style, talkingFootage);
  if (NEEDS_TALKING_FOOTAGE.includes(made)) return "speech";
  const sound = VIDEO_STYLE_SOUND[made];
  return sound === "natural" ? "music" : sound;
}

/** Share of slots that are videos for each content mix (the rest are images, carousels and text). */
export const MIX_VIDEO_SHARE: Record<ContentMix, number> = {
  images: 0,
  "mostly-images": 0.15,
  balanced: 0.45,
  "mostly-videos": 0.7,
};

// Each line covers a product and a service (the screens name them "Product photo" or "Your work" and so on)
const IMAGE_BRIEFS: Record<ImageStyle, string> = {
  product:
    "Product or work photo: the product, or a service's finished result, alone is the hero, on a clean, simple backdrop or styled flat, close enough to see its material and details. No person, or only hands. Calm and premium; the words stay short.",
  life: "Lifestyle or service in action: the product in the life it belongs to, or the service being given to a client, in a real place, moment and mood. The setting tells a small story; what is sold stays clearly visible.",
  people: "In use, or the team: a person using or holding the product, or the owner or staff at work, natural and candid. The person fits the persona.",
  promo: "Offer ad: the product or service clear and simple, with the price or the live deal as the loudest thing on the ad. Only with a real price or a live offer.",
  tips: "Tips: useful tips, steps, myths vs facts or a list, one idea per slide.",
  review: "Review: a real customer's or client's words from a stored review are the hero, set big; a photo of the product or the work supports them. Only with a stored review.",
  ba: "Before and after: the difference the product or service makes, side by side or as a reveal.",
  bts: "Behind the scenes: how it's made, packed or run, or a day at work: hands at work, tools, materials, the place. Documentary and unposed.",
  atmosphere:
    "Atmosphere: the feel of the business's own place, photographed as it really is: its light, textures, a corner people love, life in it. The space is always the real one from its photos, never an invented interior.",
  collection:
    "Collection: a group that belongs together (a range, a menu, a set, a programme) shown as one, each item recognisable from its own photos. A carousel gives each its slide, with the whole set on the cover.",
  ritual: "Ritual: the craft up close, hands and tools at the moment of making or giving it (a pour, a fold, a final touch), with texture and light. Intimate and real.",
};

/**
 * The layouts each image style is drawn with, most typical first. The style keeps its look; within
 * it the layout, alignment, headline case and price treatment change from ad to ad.
 */
export const IMAGE_STYLE_LAYOUTS: Record<ImageStyle, TemplateId[]> = {
  product: ["poster", "split", "frame", "editorial"],
  life: ["spotlight", "editorial", "frame", "poster"],
  people: ["spotlight", "editorial", "split", "frame"],
  promo: ["offer", "bold", "split"],
  tips: ["split", "frame"],
  review: ["quote", "frame"],
  ba: ["split", "bold"],
  bts: ["frame", "editorial", "spotlight"],
  atmosphere: ["spotlight", "editorial", "frame"],
  collection: ["editorial", "frame", "split"],
  ritual: ["frame", "spotlight", "editorial"],
};

/**
 * Layouts a static ad may use: its style's, narrowed to the ones the brand chose in its brand kit
 * when any of them fit (the style the client picked for the ad wins over the kit).
 */
export function layoutsFor(style: string | null | undefined, brandLayouts: readonly TemplateId[]): TemplateId[] {
  const forStyle = style && isImageStyle(style) ? IMAGE_STYLE_LAYOUTS[style] : (["spotlight", "split", "frame", "editorial", "poster", "bold"] as TemplateId[]);
  const both = forStyle.filter((l) => brandLayouts.includes(l));
  return both.length ? both : forStyle;
}

const VIDEO_BRIEFS: Record<VideoStyle, string> = {
  showcase: "Showcase: close-ups and details of the product or finished work, cut to music. No voice-over.",
  faceless: "Voice-over explainer: clips that illustrate a voice telling a short story or explaining the benefit.",
  talking: "Talking to camera: a real person from the client's own videos speaks to the viewer in their own voice, with cutaways of the product or work.",
  ugc: "Customer video: a real customer's own words from the client's videos, the product or service in use, and a review card. Feels real and unpolished.",
  howto: "How-to: show how it works or how to use it, step by step, with a voice guiding each step.",
  bts: "Behind the scenes: the making, packing or work process, set to music. No voice-over.",
  ba: "Before and after: a quick transformation reveal, set to music. No voice-over.",
  slides: "Photo slideshow: still pictures of the product or work made for the ad, with gentle motion, set to music. No voice-over.",
  film: "Brand film: who the brand is and what it feels like to be part of it, told in images, music and a few spoken lines; what it sells appears as part of the story, not as the star.",
  atmosphere: "Atmosphere: the business's own place and its mood: light changing, details, the sound of the room, people living in it. Music carries it; no voice-over.",
  walkthrough: "A day here: moving through the real place, from arriving to its best moment, through a guest's eyes or following someone (a person only when people are allowed).",
  ritual: "Ritual: the craft up close in real time, the sounds and motions of making or giving it; natural sound under soft music.",
  collection: "Collection: the range together: each item gets its own moment, cut on the beat, ending on the whole set.",
};

export function styleBrief(style: string, format: StyleFormat): string {
  return format === "video" ? VIDEO_BRIEFS[style as VideoStyle] : IMAGE_BRIEFS[style as ImageStyle];
}

/** Short names for screens (This week, learnings). Same id = same idea in images and videos. */
export const STYLE_NAMES: Record<ImageStyle | VideoStyle, string> = {
  product: "Product photo",
  life: "Lifestyle",
  people: "In use",
  promo: "Offer",
  tips: "Tips",
  review: "Review",
  ba: "Before and after",
  bts: "Behind the scenes",
  showcase: "Showcase",
  faceless: "Voice-over",
  talking: "Talking to camera",
  ugc: "Customer video",
  howto: "How-to",
  slides: "Photo slideshow",
  film: "Brand film",
  atmosphere: "Atmosphere",
  walkthrough: "A day here",
  ritual: "Ritual",
  collection: "Collection",
};

export function styleName(style: string | null | undefined): string | null {
  return style ? (STYLE_NAMES[style as ImageStyle | VideoStyle] ?? null) : null;
}

export const isImageStyle =(s: string): s is ImageStyle => (IMAGE_STYLES as readonly string[]).includes(s);
export const isVideoStyle = (s: string): s is VideoStyle => (VIDEO_STYLES as readonly string[]).includes(s);

/**
 * Styles a format may use, in the client's order of priority. No picks means any style. Styles that
 * need people are left out when the client wants none.
 */
export function stylesFor(
  format: StyleFormat,
  picked: { image: ImageStyle[]; video: VideoStyle[] },
  people: PeopleChoice | null,
  /** The client has a video of someone talking to camera (talking and customer-video styles) */
  talkingFootage = false,
  /** Kinds of the business's active brand subjects: with no picks, the subject styles that fit them join in */
  subjectKinds: readonly SubjectKind[] = []
): (ImageStyle | VideoStyle)[] {
  const fitsSubjects = (s: string) => !isSubjectStyle(s) || SUBJECT_STYLE_KINDS[s].some((k) => subjectKinds.includes(k));
  const any = (styles: readonly string[]) => styles.filter(fitsSubjects);
  const all = (format === "video" ? (picked.video.length ? picked.video : any(VIDEO_STYLES)) : picked.image.length ? picked.image : any(IMAGE_STYLES)) as (ImageStyle | VideoStyle)[];
  const fits = all.filter((s) => (format === "video" ? isVideoStyle(s) : IMAGE_STYLE_FORMATS[s as ImageStyle]?.includes(format)));
  const usable = people === "none" ? fits.filter((s) => !PEOPLE_STYLES.includes(s)) : fits;
  // Videos: styles without the footage they need are made as their stand-in, so drop duplicates
  return format === "video" ? [...new Set((usable as VideoStyle[]).map((s) => videoStyleWeMake(s, talkingFootage)))] : usable;
}

/** The styles a person can pick for one ad of a format (the style pickers of Create an ad and Media → Create). */
export function styleChoices(format: StyleFormat): { id: string; label: string }[] {
  const ids: string[] = format === "video" ? [...VIDEO_STYLES] : IMAGE_STYLES.filter((s) => IMAGE_STYLE_FORMATS[s].includes(format));
  return ids.map((id) => ({ id, label: STYLE_NAMES[id as ImageStyle | VideoStyle] }));
}
