import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { apiHandler } from "@/lib/api-handler";
import { currentBusiness } from "@/core/business";
import { withCredits } from "@/core/credits/ledger";
import { inngest } from "@/jobs/client";

// Brand → Brand subjects → Suggest. Its credit goes back when it can't start or the job fails (suggest-subjects onFailure)
export const POST = apiHandler(async () => {
  const { businessId } = await currentBusiness();
  const creditKey = `subjects:${randomUUID()}`;
  await withCredits(businessId, { action: "brand_subjects", label: "Suggest brand subjects", key: creditKey }, "Suggesting brand subjects", async () => {
    await inngest.send({ name: "brand/suggest-subjects", data: { businessId, creditKey } });
  });
  return NextResponse.json({ started: true });
});
