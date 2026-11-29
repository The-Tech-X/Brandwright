import type { SupabaseClient } from "@supabase/supabase-js";
import { MIN_QUALITY } from "@/core/brand/footage";
import { AppError, userMessage } from "@/core/errors";
import { ai } from "@/providers/ai/registry";
import { frameAt, withVideo } from "@/providers/ffmpeg/local";
import { brandKey, publicUrl } from "@/providers/storage/paths";
import { upload } from "@/providers/storage/r2";
import type { Usage } from "@/providers/usage";
import { FOOTAGE_JSON_SCHEMA, footagePrompt, footageSchema, type FootageAnalysis } from "@/prompts/agents/footage";

// The client's own videos (onboarding "your own photos and videos", Brand → Assets), watched once:
// The video watcher (ai.analyzeVideo: frames and sound) logs the usable moments, saved on brand_assets.analysis. The Creative Director picks
// moments for scenes and the renderer cuts them in. Other brands' videos (reference_video) are
// studied by the Social & Market Analyst instead and never used as footage.

/** Videos watched per run (each one is a few paid OpenAI calls) */
export const MAX_VIDEOS_PER_RUN = 6;

const VIDEO = /\.(mp4|mov)$/i;
/** Stills are kept 1080 px wide: sharp enough to lead a picture, small enough to send */
const STILL_WIDTH = 1080;
/** Kinds that are the client's own footage */
export const FOOTAGE_KINDS = ["general", "product_photo", "team", "location", "work", "person"];

export interface UnwatchedVideo {
  id: string;
  storage_key: string;
  kind: string;
  product: string | null;
}

/** The client's own videos without an analysis yet, oldest first. */
export async function unwatchedVideos(db: SupabaseClient, limit = MAX_VIDEOS_PER_RUN): Promise<UnwatchedVideo[]> {
  const { data, error } = await db
    .from("brand_assets")
    .select("id, storage_key, kind, offerings(name)")
    .in("kind", FOOTAGE_KINDS)
    .is("analysis", null)
    .order("created_at")
    .limit(200);
  if (error) throw error;
  return (data ?? [])
    .filter((a) => VIDEO.test(a.storage_key))
    .slice(0, limit)
    .map((a) => ({ id: a.id, storage_key: a.storage_key, kind: a.kind, product: (a.offerings as unknown as { name: string } | null)?.name ?? null }));
}

/** Moments inside the video, in order, with their times (and best frame) kept within its length. */
export function tidy(a: FootageAnalysis): FootageAnalysis {
  const duration = a.duration || Math.max(0, ...a.moments.map((m) => m.end));
  const moments = a.moments
    .map((m) => ({ ...m, start: Math.max(0, m.start), end: Math.min(duration || m.end, m.end) }))
    .filter((m) => m.end - m.start >= 1)
    .sort((x, y) => x.start - y.start)
    .map((m) => ({
      ...m,
      lines: m.lines.filter((l) => l.end > l.start && l.start >= m.start - 0.5 && l.end <= m.end + 0.5),
      // A best frame the watcher left out or put outside its moment: the middle is the safest still
      bestAt: m.bestAt >= m.start && m.bestAt <= m.end ? m.bestAt : Math.round(((m.start + m.end) / 2) * 100) / 100,
    }));
  return { ...a, duration, moments };
}

/**
 * Keeps a still of each usable moment at its best frame, next to the video (brandKey "videos", <asset id>-m<n>.jpg),
 * so the frame can be sent as a reference image without cutting the video again. One download for all of them.
 * A still that can't be made leaves its moment without one; the watch itself still counts.
 */
async function saveStills(businessId: string, video: UnwatchedVideo, analysis: FootageAnalysis): Promise<FootageAnalysis> {
  const wanted = analysis.moments.map((m, i) => ({ m, i })).filter(({ m }) => m.quality >= MIN_QUALITY);
  if (!wanted.length) return analysis;
  const stills = new Map<number, string>();
  try {
    await withVideo(publicUrl(video.storage_key), "keeping stills of your video's best moments", async ({ file }) => {
      for (const { m, i } of wanted) {
        const key = brandKey(businessId, "videos", `${video.id}-m${i}`, "jpg");
        await upload(key, await frameAt(file, m.bestAt, STILL_WIDTH, "keeping a still of a moment"), "image/jpeg");
        stills.set(i, key);
      }
    });
  } catch (err) {
    // Never thrown: the watch is already paid for and a retry would pay for it again. The reason is kept instead.
    return { ...analysis, moments: analysis.moments.map((m, i) => ({ ...m, still: stills.get(i) ?? null })), stillsError: userMessage(err).slice(0, 300) };
  }
  return { ...analysis, moments: analysis.moments.map((m, i) => ({ ...m, still: stills.get(i) ?? null })) };
}

/**
 * Watches one video and saves what it shows. A video that can't be read is saved with an
 * error, so it isn't paid for again on every run.
 */
export async function watchVideo(
  db: SupabaseClient,
  video: UnwatchedVideo,
  business: string,
  businessId: string
): Promise<{ analysis: FootageAnalysis | null; usage: Usage | null }> {
  const context = [business, video.product && `This video is about: ${video.product}`].filter(Boolean).join("\n");
  try {
    const res = await ai.analyzeVideo(publicUrl(video.storage_key), footagePrompt(context), FOOTAGE_JSON_SCHEMA);
    const watched = tidy(footageSchema.parse(res.data));
    // Saved before the stills, so the paid watch is never lost
    const { error } = await db.from("brand_assets").update({ analysis: watched, ai_description: watched.summary || null }).eq("id", video.id);
    if (error) throw error;
    // The stills are extra: a failed save keeps the watched analysis (throwing here would replace it with an error
    // below, or pay for the watch again on a retry)
    const analysis = await saveStills(businessId, video, watched);
    const { error: stillsError } = await db.from("brand_assets").update({ analysis }).eq("id", video.id);
    return { analysis: stillsError ? watched : analysis, usage: res.usage };
  } catch (err) {
    // A passing outage is tried again by the step and an account-wide stop (no credit, wrong key) stops the agent;
    // only a video that can't be read is set aside
    if (err instanceof AppError && (err.retryable || err.type !== "INVALID_INPUT")) throw err;
    const message = err instanceof Error ? err.message.slice(0, 200) : "unreadable";
    await db.from("brand_assets").update({ analysis: { duration: 0, summary: "", orientation: "vertical", moments: [], error: message } }).eq("id", video.id);
    return { analysis: null, usage: null };
  }
}
