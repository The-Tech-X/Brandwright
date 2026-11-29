import type { SupabaseClient } from "@supabase/supabase-js";
import type { Task } from "@/agents/weekly/task";
import { userMessage } from "@/core/errors";
import type { VideoQa } from "@/core/creative/video-qa";
import { ai } from "@/providers/ai/registry";
import { VIDEO_CHECK_JSON_SCHEMA, videoCheckPrompt, videoCheckSchema } from "@/prompts/agents/video-check";
import type { Treatment } from "@/prompts/agents/video-treatment";

// After a directed video is saved, the video watcher compares it with its treatment and real pictures and the report
// goes on media.video_qa. It never re-renders and never fails the post: any error is saved as the report instead.

export async function checkDirectedVideo(
  qa: Task,
  db: () => SupabaseClient,
  mediaId: string,
  videoUrl: string,
  brief: { treatment?: Treatment; references?: { label: string; description: string }[] }
): Promise<VideoQa | null> {
  if (!brief.treatment) return null;
  const treatment = brief.treatment;
  return qa(
    "director-quality-check",
    async (track) => {
      let report: VideoQa;
      try {
        const res = await ai.analyzeVideo(videoUrl, videoCheckPrompt(treatment, brief.references ?? []), VIDEO_CHECK_JSON_SCHEMA);
        track(res.usage);
        const parsed = videoCheckSchema.safeParse(res.data);
        report = parsed.success
          ? { ...parsed.data, checkedAt: new Date().toISOString() }
          : { error: `The video watcher's answer had no usable score (${parsed.error.issues[0]?.message ?? "unreadable"}).`, checkedAt: new Date().toISOString() };
      } catch (err) {
        report = { error: userMessage(err), checkedAt: new Date().toISOString() };
      }
      const { error } = await db().from("media").update({ video_qa: report }).eq("id", mediaId);
      if (error) report = { error: `Couldn't save the check: ${userMessage(error)}`, checkedAt: report.checkedAt };
      return report;
    },
    (r) =>
      "error" in r
        ? `Couldn't check the finished video: ${r.error}`
        : `Checked the finished video against its treatment: ${r.score}/10${r.drift.length ? `; drift: ${r.drift.map((d) => d.kind.replace("_", " ")).join(", ")}` : ", no drift"}`
  );
}
