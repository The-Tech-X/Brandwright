"use client";

import { useState } from "react";
import { Field } from "@/components/kit/Field";
import { TextArea } from "@/components/kit/inputs";
import { useMakeAd } from "../../hooks/useMedia";
import { EMPTY_VIDEO_TO_COPY, VideoToCopy, videoToCopyInput, videoToCopyMissing } from "../ad-library/VideoToCopy";
import { AdTextField, DEFAULT_AD_TEXT } from "./AdTextField";
import { FormFooter } from "./FormFooter";
import { ProductsPicker } from "./ProductsPicker";
import { SubjectPicker } from "./SubjectPicker";
import { DEFAULT_VIDEO_RESOLUTION, VideoQualityField } from "./VideoQualityField";

/** A video the owner likes, made again with their products (up to 5, in order) or a brand subject: the rest follows the video. */
export function CopyTab({ onDone }: { onDone: () => void }) {
  const [video, setVideo] = useState(EMPTY_VIDEO_TO_COPY);
  const [products, setProducts] = useState<string[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [changes, setChanges] = useState("");
  const [text, setText] = useState(DEFAULT_AD_TEXT);
  const [resolution, setResolution] = useState(DEFAULT_VIDEO_RESOLUTION);
  const make = useMakeAd();

  async function submit() {
    await make.mutateAsync({
      format: "video",
      idea: changes.trim(),
      offeringId: products[0] ?? null,
      offeringIds: products,
      subjectId: subjectId || null,
      adText: text,
      ...videoToCopyInput(video),
      videoResolution: resolution,
    });
    onDone();
  }

  const missing = videoToCopyMissing(video) ?? (!products.length && !subjectId ? "Pick your products, or a brand subject" : null);

  return (
    <div className="flex flex-col gap-6">
      <VideoToCopy id="copy-link" value={video} onChange={setVideo} />
      <ProductsPicker value={products} onChange={setProducts} optional={!!subjectId} />
      <SubjectPicker value={subjectId} onChange={setSubjectId} />
      <Field label="Changes you want" htmlFor="copy-changes" optional hint="Anything to do differently from the video, e.g. a different setting, a woman speaking, an offer at the end. The rest follows the video.">
        <TextArea id="copy-changes" rows={3} value={changes} onValueChange={setChanges} placeholder="e.g. Shoot it in a modern kitchen and end on our 10% launch offer" />
      </Field>
      <AdTextField value={text} onChange={setText} video />
      <VideoQualityField value={resolution} onChange={setResolution} copying />
      <FormFooter
        note={missing ?? "About 10 minutes; it shows here and in This week."}
        label="Create video"
        busy={make.isPending}
        disabled={!!missing}
        error={make.error?.message}
        onSubmit={() => submit().catch(() => undefined)}
      />
    </div>
  );
}
