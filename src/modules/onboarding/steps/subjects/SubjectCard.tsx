"use client";

import { SUBJECT_KIND_LABELS, SUBJECT_KINDS, type SubjectKind } from "@/core/brand/subjects";
import type { SubjectDraft } from "@/core/onboarding/schemas";
import { ChoiceCards } from "@/components/kit/choices";
import { Switch } from "@/components/kit/controls";
import { TextArea, TextInput } from "@/components/kit/inputs";
import { MultiSelect } from "@/components/kit/MultiSelect";
import { TagInput } from "@/components/kit/TagInput";
import { FromSiteBadge, ItemCard } from "../../components/blocks";
import { Field } from "../../components/form/Field";

const KIND_OPTIONS = SUBJECT_KINDS.map((k) => ({ value: k, label: SUBJECT_KIND_LABELS[k].label, description: SUBJECT_KIND_LABELS[k].description }));

/** Words that make each kind's fields easy to fill in */
const PLACEHOLDER: Record<SubjectKind, { name: string; description: string }> = {
  space: { name: "e.g. The rooftop terrace", description: "What it looks and feels like, and when it's at its best" },
  collection: { name: "e.g. Signature cold brews", description: "What's in it and what ties it together" },
  experience: { name: "e.g. Personal training", description: "What happens, how it feels, who it's for" },
  story: { name: "e.g. Why we started", description: "Who you are, where you come from and what you stand for" },
};

interface SubjectCardProps {
  index: number;
  subject: SubjectDraft;
  /** The products or services on this step, for collections and experiences */
  offerings: { id: string; name: string }[];
  /** "products" or "services": the word used for them */
  offeringWord: string;
  onChange: (patch: Partial<SubjectDraft>) => void;
  onRemove: () => void;
}

export function SubjectCard({ index, subject: s, offerings, offeringWord, onChange, onRemove }: SubjectCardProps) {
  const path = (field: string) => `subjects.${index}.${field}`;
  const id = (field: string) => `subject-${s.id}-${field}`;
  const kind = s.kind as SubjectKind;
  const linksOfferings = kind === "collection" || kind === "experience";

  return (
    <ItemCard
      index={index}
      title={s.name || `Brand subject ${index + 1}`}
      pathPrefix={`subjects.${index}`}
      onRemove={onRemove}
      aside={
        <>
          {s.found && <FromSiteBadge>Found by Brandwright</FromSiteBadge>}
          <Switch label="Feature most" checked={s.isHero} onChange={(isHero) => onChange({ isHero })} />
        </>
      }
    >
      <Field label="What is it?" path={path("kind")}>
        <ChoiceCards label="What is it?" options={KIND_OPTIONS} value={kind} onChange={(k) => onChange({ kind: k })} />
      </Field>
      <Field label="Name" htmlFor={id("name")} path={path("name")}>
        <TextInput id={id("name")} value={s.name} onValueChange={(name) => onChange({ name })} placeholder={PLACEHOLDER[kind].name} />
      </Field>
      <Field label="Describe it" htmlFor={id("description")} path={path("description")} optional>
        <TextArea id={id("description")} rows={3} value={s.description ?? ""} onValueChange={(description) => onChange({ description })} placeholder={PLACEHOLDER[kind].description} />
      </Field>
      <Field label="What makes it special" htmlFor={id("highlights")} path={path("highlights")} optional hint="Short lines, one at a time. Only what's true: posts quote these.">
        <TagInput id={id("highlights")} value={s.highlights ?? []} max={8} onChange={(highlights) => onChange({ highlights })} />
      </Field>
      {linksOfferings && offerings.length > 0 && (
        <Field label={kind === "collection" ? `${offeringWord[0].toUpperCase()}${offeringWord.slice(1)} in it` : `${offeringWord[0].toUpperCase()}${offeringWord.slice(1)} behind it`} htmlFor={id("offerings")} path={path("offeringIds")} optional>
          <MultiSelect
            id={id("offerings")}
            value={s.offeringIds ?? []}
            onChange={(offeringIds) => onChange({ offeringIds })}
            options={offerings.map((o, i) => ({ value: o.id, label: o.name || `Item ${i + 1}` }))}
            placeholder={`Pick ${offeringWord}…`}
            searchPlaceholder={`Search ${offeringWord}…`}
          />
        </Field>
      )}
    </ItemCard>
  );
}
