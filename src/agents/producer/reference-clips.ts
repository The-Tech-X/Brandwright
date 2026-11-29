import { REFERENCE_VIDEO } from "@/config/video-direct";
import { userMessage } from "@/core/errors";
import { clipSize } from "@/creative/video/reference-clip";
import { clipLength } from "@/creative/video/references";
import { trimClip, withVideo } from "@/providers/ffmpeg/local";
import { publicUrl, workKey } from "@/providers/storage/paths";
import { upload } from "@/providers/storage/r2";

// The moments the director sends as real clips, cut from the client's own videos by our bundled ffmpeg into what Kie
// takes (creative/video/reference-clip.ts) and kept with the video's in-between files. A clip that can't be cut is
// left out with its reason; the video is still made with the rest.

export async function cutReferenceClips(
  businessId: string,
  mediaId: string,
  clips: { storageKey: string; start: number; end: number }[]
): Promise<{ urls: string[]; seconds: number; skipped: string[] }> {
  const urls: string[] = [];
  const skipped: string[] = [];
  let seconds = 0;
  // Each source video is downloaded once, however many of its moments go
  const bySource = new Map<string, { index: number; start: number; end: number }[]>();
  clips.forEach((c, index) => bySource.set(c.storageKey, [...(bySource.get(c.storageKey) ?? []), { index, start: c.start, end: c.end }]));
  const done: { index: number; url: string; length: number }[] = [];

  for (const [storageKey, moments] of bySource) {
    try {
      await withVideo(publicUrl(storageKey), "cutting a reference clip of your video", async ({ file, info }) => {
        const size = info.width && info.height ? clipSize(info.width, info.height) : null;
        if (!size) {
          skipped.push(`a clip of a video shaped ${info.width ?? "?"}×${info.height ?? "?"}, which the video model doesn't take`);
          return;
        }
        for (const m of moments) {
          // The clip can't run past the video's end, and Kie takes nothing under its shortest clip
          const length = Math.min(clipLength(m), info.duration - m.start);
          if (length < REFERENCE_VIDEO.minClipSec) {
            skipped.push(`the moment at ${m.start.toFixed(1)} s, too close to the video's end`);
            continue;
          }
          const key = workKey(businessId, mediaId, `clip-${m.index + 1}.mp4`);
          await upload(key, await trimClip(file, m.start, m.start + length, size, "cutting a reference clip of your video"), "video/mp4");
          done.push({ index: m.index, url: publicUrl(key), length });
        }
      });
    } catch (err) {
      skipped.push(`clips of one video (${userMessage(err)})`);
    }
  }
  for (const d of done.sort((a, b) => a.index - b.index)) {
    urls.push(d.url);
    seconds += d.length;
  }
  return { urls, seconds: Math.round(seconds * 10) / 10, skipped };
}
