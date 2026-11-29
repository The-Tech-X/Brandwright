import { inngest } from "./client";
import { businessDb } from "@/lib/supabase/business";
import { agentStep } from "@/agents/run";
import { loadResearchContext } from "@/agents/research/context";
import { suggestSubjects } from "@/agents/research/subjects";
import { refundCredits } from "@/core/credits/ledger";

// Brand → Brand subjects → Suggest: one AI call finds brand subjects in the brand's own words, photos and videos and
// links photos and moments to them (the Brand Strategist does the same during research). Logged as the Strategist.

export const suggestSubjectsJob = inngest.createFunction(
  {
    id: "suggest-subjects",
    retries: 1,
    concurrency: [{ limit: 1, key: "event.data.businessId" }],
    // Nothing came of it: its credit goes back
    onFailure: async ({ event }) => {
      const { businessId, creditKey } = event.data.event.data;
      await refundCredits(businessId, creditKey);
    },
  },
  { event: "brand/suggest-subjects" },
  async ({ event, step }) => {
    const { businessId } = event.data;
    const db = () => businessDb(businessId);
    return agentStep(
      step,
      "suggest-subjects",
      {
        businessId,
        agent: "brand_strategist",
        runId: `subjects-${event.id ?? Date.now()}`,
        summary: (r: { added: number; linked: number }) =>
          r.added || r.linked ? `Suggested ${r.added} brand subjects and linked ${r.linked} of your photos and video moments to them` : "Found no new brand subjects",
      },
      async (track) => suggestSubjects(db(), await loadResearchContext(db()), track)
    );
  }
);
