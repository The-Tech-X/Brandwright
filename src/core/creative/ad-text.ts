// The words on a post made by hand (Create an ad, Media → Create): the owner says whether the image or video
// carries words, and whether a price is among them. Saved on plan_items.ad_text; null is "full", as every planned post.

export const AD_TEXT = ["full", "no_price", "none"] as const;
export type AdText = (typeof AD_TEXT)[number];

export const isAdText = (v: unknown): v is AdText => AD_TEXT.includes(v as AdText);

/** What the stored value means (null and unknown values are "full") */
export const adTextOf = (v: unknown): AdText => (isAdText(v) ? v : "full");

/** The choice as the forms show it */
export const AD_TEXT_CHOICES: Record<AdText, { label: string; description: string }> = {
  full: { label: "Text and price", description: "Headline, offer and price where you have one" },
  no_price: { label: "Text, no price", description: "Headline and message, never a price" },
  none: { label: "No text", description: "Just the picture, no words on it" },
};

/** The image model's Words line in a direct image ad (direct-context.ts → directRequest) */
export function imageWordsRule(text: AdText): string {
  if (text === "none")
    return "- Words: none. The owner wants no words on this ad: no headline, line, letters, numbers, price, label or sign anywhere; the picture alone carries the idea. Only writing that is really on the product, as in its photo, stays as it is.";
  const base =
    "- Words: a short headline (3–8 words) that carries the angle, and at most one short supporting line (the offer, the price as given, or the next step). Write them in the business's language, spelled exactly, large, crisp and easy to read against what is behind them, in a typeface that suits the brand. Only facts from the details: no invented prices, discounts, ratings, reviews or claims. No buttons, links, web addresses, phone numbers or hashtags, and none of the labels below (Angle, Objective, Desire…); nothing else is written anywhere.";
  if (text === "full") return base;
  return base.replace("(the offer, the price as given, or the next step)", "(the offer or the next step)") + " The owner wants no price on this ad: no price, amount or discount figure anywhere.";
}

/** The video writer's line for the words in the video (prompts/agents/video-direct.ts); null when the usual rules apply */
export function videoWordsRule(text: AdText): string | null {
  if (text === "none")
    return "Words on screen: NONE, the owner's choice, and it comes before every other rule here (the captions rules, the reference video's on-screen text, the call to action): no titles, captions, subtitles, prices, labels, end card text or any other words on screen. People may still speak and a voice-over is fine, but nothing is written. The call to action lives in the post text.";
  if (text === "no_price")
    return "Price: the owner wants no price in this video: no price, amount or discount figure is shown on screen or said, even when the data has one (it comes before the reference video and the offer). Every other word follows the usual rules.";
  return null;
}
