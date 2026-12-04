import type { SupabaseClient } from "@supabase/supabase-js";
import type { Task } from "@/agents/weekly/task";
import { userMessage } from "@/core/errors";
import type { VideoQa } from "@/core/creative/video-qa";
import { ai } from "@/providers/ai/registry";
import { VIDEO_CHECK_JSON_SCHEMA, videoCheckPrompt, videoCheckSchema, type VideoCheckPlan } from "@/prompts/agents/video-check";

// After every video is saved, the video watcher compares it with its plan (a brand-subject video's treatment, else the
// prompt it was made from) and the report goes on media.video_qa. It is stored for learning (the admin panel's Video
// quality, the director's lessons): it never re-renders and never fails the post, and any error is saved as the report.

export async function checkVideo(
  qa: Task,
  db: () => SupabaseClient,
  mediaId: string,
  videoUrl: string,
  plan: VideoCheckPlan,
  references: { label: string; description: string }[] = []
): Promise<VideoQa> {
  const against = "treatment" in plan ? "treatment" : "prompt";
  return qa(
    "video-quality-check",
    async (track) => {
      const checkedAt = new Date().toISOString();
      let report: VideoQa;
      try {
        const res = await ai.analyzeVideo(videoUrl, videoCheckPrompt(plan, references), VIDEO_CHECK_JSON_SCHEMA);
        track(res.usage);
        const parsed = videoCheckSchema.safeParse(res.data);
        report = parsed.success
          ? { against, ...parsed.data, checkedAt }
          : { against, error: `The video watcher's answer had no usable score (${parsed.error.issues[0]?.message ?? "unreadable"}).`, checkedAt };
      } catch (err) {
        report = { against, error: userMessage(err), checkedAt };
      }
      const { error } = await db().from("media").update({ video_qa: report }).eq("id", mediaId);
      if (error) report = { against, error: `Couldn't save the check: ${userMessage(error)}`, checkedAt };
      return report;
    },
    (r) =>
      "error" in r
        ? `Couldn't check the finished video: ${r.error}`
        : `Checked the finished video against its ${against}: ${r.score}/10${r.drift.length ? `; drift: ${r.drift.map((d) => d.kind.replace("_", " ")).join(", ")}` : ", no drift"}`
  );
}
