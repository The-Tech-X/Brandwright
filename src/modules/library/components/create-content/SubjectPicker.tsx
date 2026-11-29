"use client";

import { Field } from "@/components/kit/Field";
import { Select } from "@/components/kit/Select";
import { SUBJECT_KIND_LABELS, type SubjectKind } from "@/core/brand/subjects";
import { useResource } from "@/modules/brand/hooks/useResource";

/**
 * Brand subject picker (Brand → Brand subjects): the place, a collection, an experience or the story the ad is about.
 * Only confirmed subjects are listed; with none it shows nothing. "" is none.
 */
export function SubjectPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data } = useResource("subjects");
  const subjects = (data ?? []).filter((s) => s.active === true);
  if (!subjects.length) return null;
  return (
    <Field label="Brand subject" htmlFor="subject" optional hint="Your place, a collection, an experience or your story. Ads use its real details and photos.">
      <Select
        id="subject"
        searchable={subjects.length > 8}
        value={value}
        onValueChange={onChange}
        options={[
          { value: "", label: "None" },
          ...subjects.map((s) => ({ value: String(s.id), label: String(s.name), hint: SUBJECT_KIND_LABELS[s.kind as SubjectKind]?.label })),
        ]}
      />
    </Field>
  );
}
