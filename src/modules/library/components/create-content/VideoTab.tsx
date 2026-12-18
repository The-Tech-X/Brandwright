"use client";

import { useState } from "react";
import { useMakeAd } from "../../hooks/useMedia";
import { AdTextField, DEFAULT_AD_TEXT } from "./AdTextField";
import { FormFooter } from "./FormFooter";
import { IdeaField } from "./IdeaField";
import { NO_PRODUCT, ProductPicker, hasProduct, productFields } from "./ProductPicker";
import { StyleField } from "./StyleField";
import { SubjectPicker } from "./SubjectPicker";
import { DEFAULT_VIDEO_RESOLUTION, VideoQualityField } from "./VideoQualityField";

/** A video ad, made by the same chain as the ones in This week: Creative Director, QA, Producer, QA. */
export function VideoTab({ onDone }: { onDone: () => void }) {
  const [idea, setIdea] = useState("");
  const [product, setProduct] = useState(NO_PRODUCT);
  const [subjectId, setSubjectId] = useState("");
  const [style, setStyle] = useState<string | null>(null);
  const [text, setText] = useState(DEFAULT_AD_TEXT);
  const [resolution, setResolution] = useState(DEFAULT_VIDEO_RESOLUTION);
  const make = useMakeAd();

  async function submit() {
    const { offering_id, product_name } = productFields(product);
    await make.mutateAsync({ format: "video", idea: product_name ? `${idea.trim()} (about: ${product_name})` : idea.trim(), offeringId: offering_id, subjectId: subjectId || null, style, adText: text, videoResolution: resolution });
    onDone();
  }

  // A video is about a product or service, or about a brand subject (the place, a collection…)
  const missing = idea.trim().length < 3 ? "Add your idea" : !hasProduct(product) && !subjectId ? "Pick a product, a service or a brand subject" : null;

  return (
    <div className="flex flex-col gap-6">
      <IdeaField value={idea} onChange={setIdea} format="video" placeholder="e.g. A quick before-and-after showing how our cleaning service transforms a messy kitchen" />
      <ProductPicker value={product} onChange={setProduct} required={!subjectId} />
      <SubjectPicker value={subjectId} onChange={setSubjectId} />
      <StyleField format="video" value={style} onChange={setStyle} />
      <AdTextField value={text} onChange={setText} video />
      <VideoQualityField value={resolution} onChange={setResolution} />
      <FormFooter
        note={missing ?? "The voice, music, length and look come from your content settings. About 10 minutes; it shows here and in This week."}
        label="Create video"
        busy={make.isPending}
        disabled={!!missing}
        error={make.error?.message}
        onSubmit={() => submit().catch(() => undefined)}
      />
    </div>
  );
}
