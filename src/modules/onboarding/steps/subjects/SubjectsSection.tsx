"use client";

import { LIMITS } from "@/config/limits";
import { AddButton, FromSiteBadge, OptionalBadge, Section } from "../../components/blocks";
import { newSubject } from "../../lib/factories";
import { useOnboarding, useSlice } from "../../store/OnboardingStoreProvider";
import { SubjectCard } from "./SubjectCard";

/**
 * Brand subjects in the business step: the place, collections, experiences and story. A place sees this first and
 * starts with a Space; products and services see it last, as an optional extra.
 */
export function SubjectsSection({ slice }: { slice: "products" | "services" }) {
  // Both slices carry the same `subjects` list (core/onboarding/load.ts), so the products typing covers either
  const list = slice as "products";
  const { addItem, updateItem, removeItem } = useSlice(list);
  const subjects = useOnboarding((s) => s.draft[slice].subjects);
  const offerings = useOnboarding((s) => (slice === "services" ? s.draft.services.services : s.draft.products.products));
  const isPlace = useOnboarding((s) => s.draft.content.isPlace);
  const word = slice === "services" ? "services" : "products";
  const found = subjects.some((s) => s.found);
  const room = LIMITS.subjectsMax - subjects.length;
  // The likeliest next one: a place starts with its space, a shop or service with its story
  const firstKind = isPlace ? (subjects.length ? "experience" : "space") : subjects.length ? "collection" : "story";

  return (
    <Section
      title={isPlace ? "Your place and what makes it special" : `Beyond your ${word}`}
      description={
        isPlace
          ? "The space, the experiences and the story people come for. Posts can be about these as well as what you sell."
          : `Anything about your brand you want promoted besides ${word}: your space, a collection, an experience or your story.`
      }
      badge={found ? <FromSiteBadge /> : isPlace ? undefined : <OptionalBadge />}
      path="subjects"
    >
      <div className="flex flex-col gap-3">
        {subjects.map((s, i) => (
          <SubjectCard
            key={s.id}
            index={i}
            subject={s}
            offerings={offerings.map((o) => ({ id: o.id, name: o.name }))}
            offeringWord={word}
            onChange={(patch) => updateItem(list, "subjects", i, patch)}
            onRemove={() => removeItem(list, "subjects", i)}
          />
        ))}
      </div>
      {room > 0 ? (
        <AddButton onClick={() => addItem(list, "subjects", newSubject(firstKind))}>Add brand subject</AddButton>
      ) : (
        <p className="m-0 text-[13px] text-ob-muted">You&apos;ve added the most brand subjects ({LIMITS.subjectsMax}). Remove one to add another.</p>
      )}
    </Section>
  );
}
