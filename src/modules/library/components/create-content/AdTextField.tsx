"use client";

import { ImageIcon, Tag, Type } from "lucide-react";
import { ChoiceCards } from "@/components/kit/choices";
import { Field } from "@/components/kit/Field";
import { AD_TEXT, AD_TEXT_CHOICES, type AdText } from "@/core/creative/ad-text";

const ICONS: Record<AdText, React.ReactNode> = { full: <Tag size={18} />, no_price: <Type size={18} />, none: <ImageIcon size={18} /> };

export const DEFAULT_AD_TEXT: AdText = "full";

/** Words on the image or video: with the price, without it, or none at all (plan_items.ad_text). */
export function AdTextField({ value, onChange, video = false }: { value: AdText; onChange: (v: AdText) => void; video?: boolean }) {
  const options = AD_TEXT.map((t) => ({
    value: t,
    label: AD_TEXT_CHOICES[t].label,
    // A video without words can still have people speaking; only the screen stays clear
    description: video && t === "none" ? "No words on screen; people may still speak" : AD_TEXT_CHOICES[t].description,
    icon: ICONS[t],
  }));
  return (
    <Field label={video ? "Text on the video" : "Text on the image"} hint="Prices only ever come from your products. The post's caption is written either way.">
      <ChoiceCards options={options} value={value} onChange={onChange} label={video ? "Text on the video" : "Text on the image"} />
    </Field>
  );
}
