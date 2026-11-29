// What a one-off ad (Create an ad, Media → Create) should achieve. The Creative Director and QA read it, so it must
// never read like a fact ("Made on request" was once printed on an ad and judged as a promise); the subject's own
// details reach the post through its BRAND SUBJECT section instead.

export function adObjective(offeringId: string | null, subject: { name: string } | null): { objective: string; funnel: "bofu" | "tofu" } {
  if (offeringId) return { objective: "Sell this product", funnel: "bofu" };
  if (subject) return { objective: "Make people want to experience this side of the brand", funnel: "tofu" };
  return { objective: "Make people want to discover the brand", funnel: "tofu" };
}
