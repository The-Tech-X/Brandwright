import { NextResponse, type NextRequest } from "next/server";
import { adminHandler } from "@/core/admin/guard";
import { AppError } from "@/core/errors";
import { loadVideoQuality } from "@/core/admin/video-quality";

// GET /api/admin/video-quality?days=30|90: every video's quality check, overall, per brand and the latest one by one
export const GET = adminHandler(async (req: NextRequest) => {
  const days = Number(req.nextUrl.searchParams.get("days") ?? 30);
  if (days !== 30 && days !== 90) throw new AppError("Pick 30 or 90 days.", "INVALID_INPUT", false);
  return NextResponse.json(await loadVideoQuality(days));
});
