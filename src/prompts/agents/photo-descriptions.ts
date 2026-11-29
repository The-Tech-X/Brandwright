import { z } from "zod";
import { MOMENT_PEOPLE } from "@/prompts/agents/footage";

// Visual Identity Analyst: one line about each of the client's photos, plus how it was shot and how good it is
// (brand_assets.photo_analysis), so the Creative Director and the video writer can pick the right real photo.

export const PHOTO_ANGLES = ["wide", "medium", "close-up", "detail", "flat-lay"] as const;

export const photoDescriptionsSchema = z.object({
  photos: z.array(
    z.object({
      /** 1-based, in the order the images were given */
      image: z.number().int().min(1),
      description: z.string().trim().min(1).max(300),
      tags: z.array(z.string().trim().min(1).max(30)).max(6),
      // How it was shot; each has a default so a partial answer still saves
      angle: z.enum(PHOTO_ANGLES).catch("medium"),
      light: z.string().trim().max(120).catch(""),
      people: z.enum(MOMENT_PEOPLE).catch("none"),
      quality: z.coerce.number().int().min(1).max(5).catch(3),
      hero: z.boolean().catch(false),
    })
  ),
});

export type PhotoDescriptions = z.infer<typeof photoDescriptionsSchema>;
type DescribedPhoto = PhotoDescriptions["photos"][number];

/** What brand_assets.photo_analysis keeps about one photo */
export type PhotoLook = Pick<DescribedPhoto, "angle" | "light" | "people" | "quality" | "hero">;

export function photoLook(p: DescribedPhoto): PhotoLook {
  return { angle: p.angle, light: p.light, people: p.people, quality: p.quality, hero: p.hero };
}

export const PHOTO_DESCRIPTIONS_SYSTEM = `You describe a brand's own photos so an art director can find the right one later.
For each image write one plain sentence of what is in it: the subject (which product, person, place), setting, light, framing (close-up, full body, flat lay), and colours.
Add up to 6 short lowercase tags (e.g. "close-up", "model", "beach", "studio", "red dress").
For an image marked "reference", describe what makes the post work instead: layout, text placement, mood, colours, how the product is shown.
Describe only what you can see. Never guess names or prices.

Then judge each photo as a photographer would:
- angle: wide (the whole place or scene), medium, close-up, detail (a texture or small part) or flat-lay
- light: a few words on its direction, softness and time of day (e.g. "soft window light from the left, morning")
- people: none, hands, person or group
- quality: 1–5 (5 = sharp, well exposed, well framed and composed; 1 = blurry, dark or badly framed)
- hero: true only when the photo is strong enough to lead an ad on its own

Return JSON: { "photos": [{ "image": number, "description": string, "tags": string[], "angle": string, "light": string, "people": string, "quality": number, "hero": boolean }] }`;

export function photoDescriptionsPrompt(brief: string, labels: string[]): string {
  return `${brief}

Images, in order:
${labels.map((l, i) => `${i + 1}. ${l}`).join("\n")}`;
}
