"use client";

import { useState } from "react";
import type { Upload } from "@/core/onboarding/schemas";
import { Field } from "@/components/kit/Field";
import { MediaUploader } from "@/components/kit/MediaUploader";
import { useMakeAd } from "../../hooks/useMedia";
import { AdTextField, DEFAULT_AD_TEXT } from "./AdTextField";
import { FormFooter } from "./FormFooter";
import { IdeaField } from "./IdeaField";
import { NO_PRODUCT, ProductPicker, productFields } from "./ProductPicker";
import { StyleField } from "./StyleField";
import { SubjectPicker } from "./SubjectPicker";

/** An image ad, made by the same chain as the ones in This week: Creative Director, QA, Producer, QA. */
export function ImageTab({ onDone }: { onDone: () => void }) {
  const [idea, setIdea] = useState("");
  const [product, setProduct] = useState(NO_PRODUCT);
  const [subjectId, setSubjectId] = useState("");
  const [style, setStyle] = useState<string | null>(null);
  const [text, setText] = useState(DEFAULT_AD_TEXT);
  const [liked, setLiked] = useState<Upload[]>([]);
  const make = useMakeAd();

  async function submit() {
    const { offering_id, product_name } = productFields(product);
    await make.mutateAsync({
      format: "static",
      idea: product_name ? `${idea.trim()} (about: ${product_name})` : idea.trim(),
      offeringId: offering_id,
      subjectId: subjectId || null,
      style,
      adText: text,
      referenceImageKey: liked[0]?.key ?? null,
    });
    onDone();
  }

  return (
    <div className="flex flex-col gap-6">
      <IdeaField value={idea} onChange={setIdea} format="image" placeholder="e.g. Our iced latte on a sunny café table, morning light, fresh and inviting" />
      <ProductPicker value={product} onChange={setProduct} />
      <SubjectPicker value={subjectId} onChange={setSubjectId} />
      <StyleField format="static" value={style} onChange={setStyle} />
      <AdTextField value={text} onChange={setText} />
      <Field label="Reference image" optional hint="An ad you like. Yours is made the same way (layout, style, colours, mood) with your brand and product; its words and brand are never copied.">
        <MediaUploader purpose="referenceImage" max={1} value={liked} onChange={setLiked} />
      </Field>
      <FormFooter
        note="Made from your brand, photos and content settings. Ready in 2–4 minutes; it shows here and in This week."
        label="Create image"
        busy={make.isPending}
        disabled={idea.trim().length < 3}
        error={make.error?.message}
        onSubmit={() => submit().catch(() => undefined)}
      />
    </div>
  );
}
