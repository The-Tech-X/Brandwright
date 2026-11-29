"use client";

import { SUBJECT_KIND_LABELS, type SubjectKind } from "@/core/brand/subjects";
import { useOnboarding } from "../../store/OnboardingStoreProvider";
import { Badge, BulletList, Group, Item, ReviewCard, Row, Rows } from "./ReviewCard";

/** Brand subjects from the business step; shown only when there are some. */
export function SubjectsReview() {
  const isService = useOnboarding((s) => s.draft.content.businessType === "service");
  const isPlace = useOnboarding((s) => s.draft.content.isPlace);
  const subjects = useOnboarding((s) => (isService ? s.draft.services.subjects : s.draft.products.subjects));
  const offerings = useOnboarding((s) => (isService ? s.draft.services.services : s.draft.products.products));
  if (!subjects.length) return null;
  const nameOf = (id: string) => offerings.find((o) => o.id === id)?.name;

  return (
    <ReviewCard title={isPlace ? "Your place" : "Brand subjects"} step="business">
      <Group title="Brand subjects" count={subjects.length}>
        {subjects.map((s, i) => (
          <Item key={s.id} index={i} title={s.name} badge={s.isHero ? <Badge>Feature most</Badge> : undefined}>
            <Rows>
              <Row label="What it is">{SUBJECT_KIND_LABELS[s.kind as SubjectKind].label}</Row>
              <Row label="Description">{s.description && <span className="whitespace-pre-line">{s.description}</span>}</Row>
              <Row label="What makes it special">
                <BulletList items={s.highlights ?? []} />
              </Row>
              <Row label={isService ? "Services" : "Products"}>{(s.offeringIds ?? []).map(nameOf).filter(Boolean).join(", ")}</Row>
            </Rows>
          </Item>
        ))}
      </Group>
    </ReviewCard>
  );
}
