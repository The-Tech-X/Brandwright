// Offline checks of the media library (no vendor calls, no database): what a reference video may cost, the size a
// reference clip is converted to, a clip and a frame cut by our ffmpeg from a local test video, what is stored
// about each photo and video moment, and which files go when an asset is deleted.
// Run: npm run smoke scripts/check/media-library.ts
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { directVideoCostUsd, referenceSecondsCap } from "@/agents/weekly/reference-budget";
import { runEstimateUsd } from "@/agents/weekly/estimate";
import { PRICING } from "@/config/pricing";
import { DIRECT_VIDEO, REFERENCE_VIDEO, VIDEO_RESOLUTIONS } from "@/config/video-direct";
import { clipSize } from "@/creative/video/reference-clip";
import { frameAt, probeVideo, trimClip } from "@/providers/ffmpeg/local";
import { photoDescriptionsSchema, photoLook } from "@/prompts/agents/photo-descriptions";
import { footageSchema } from "@/prompts/agents/footage";
import { tidy } from "@/agents/footage/watch";
import { assetFileKeys } from "@/core/brand/footage";

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) =>
  Promise.resolve()
    .then(fn)
    .then(
      () => {
        passed++;
        console.log(`ok   ${name}`);
      },
      (e) => {
        console.error(`FAIL ${name}\n     ${e instanceof Error ? e.message : e}`);
        process.exitCode = 1;
      }
    );

async function main() {
  // What a reference video may cost
  await check("cap: 20 s at 480p allows about 13 s of reference video", () => {
    const cap = referenceSecondsCap(20, "480p");
    assert.ok(cap >= 12.5 && cap <= 13, `cap ${cap}`);
  });
  await check("cap: references never make the video dearer", () => {
    for (const r of VIDEO_RESOLUTIONS)
      for (const out of [4, 10, 20, 30]) {
        const cap = referenceSecondsCap(out, r);
        assert.ok(directVideoCostUsd(out, cap, r) <= directVideoCostUsd(out, 0, r) + 1e-9, `${out} s at ${r}: ${cap} s of reference`);
      }
  });
  await check("cap: never above Kie's 30 s total", () => {
    for (const r of VIDEO_RESOLUTIONS) assert.ok(referenceSecondsCap(30, r) <= 30);
  });
  await check("cap: under 2 s of reference video is none", () => {
    assert.equal(referenceSecondsCap(3, "480p"), 0);
    assert.equal(referenceSecondsCap(0, "480p"), 0);
  });
  await check("estimate: covers the dearest direct video", () => {
    const k = PRICING.kie;
    const worst = Math.max(k.seedance25PerSecond["480p"] * DIRECT_VIDEO.maxSeconds, k.seedance25WithVideoPerSecond["480p"] * (30 + DIRECT_VIDEO.maxSeconds));
    assert.ok(runEstimateUsd({ format: "video", video_resolution: "480p" }) >= worst);
  });

  // The size a reference clip is converted to
  const fits = (s: { width: number; height: number } | null) => {
    assert.ok(s, "no size");
    assert.equal(s.width % 2, 0, "odd width");
    assert.equal(s.height % 2, 0, "odd height");
    const px = s.width * s.height;
    assert.ok(px >= REFERENCE_VIDEO.minPixels && px <= REFERENCE_VIDEO.maxPixels, `${s.width}×${s.height} = ${px} px`);
    return s;
  };
  await check("clip size: a 1080×1920 phone video becomes 720×1280", () => {
    assert.deepEqual(clipSize(1080, 1920), { width: 720, height: 1280 });
  });
  await check("clip size: 4K landscape fits and keeps its shape", () => {
    const s = fits(clipSize(3840, 2160));
    assert.ok(Math.abs(s.width / s.height - 16 / 9) < 0.016, `${s.width}×${s.height}`);
  });
  await check("clip size: a small 360×640 video is scaled up into range", () => {
    fits(clipSize(360, 640));
  });
  await check("clip size: a 3:1 panorama can't be sent", () => {
    assert.equal(clipSize(3000, 1000), null);
  });

  // A clip and a frame cut from a local test video by the bundled ffmpeg (free)
  await check("trim: a clip of a local test video is one Kie accepts", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "bw-check-"));
    try {
      const source = path.join(dir, "source.mp4");
      await new Promise<void>((resolve, reject) => {
        const p = spawn(ffmpegPath as string, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=25", "-f", "lavfi", "-i", "sine", "-t", "6", "-pix_fmt", "yuv420p", source]);
        p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}`))));
      });
      const size = clipSize(1080, 1920)!;
      const clipFile = path.join(dir, "clip.mp4");
      await writeFile(clipFile, await trimClip(source, 1, 4, size, "check"));
      const info = await probeVideo(clipFile, "check");
      assert.ok(Math.abs(info.duration - 3) <= 0.2, `duration ${info.duration}`);
      assert.deepEqual({ width: info.width, height: info.height }, size);
      assert.equal(info.hasAudio, false);
      const frame = await frameAt(source, 2, 640, "check");
      assert.deepEqual([...frame.subarray(0, 2)], [0xff, 0xd8]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  // What is stored about each photo
  await check("photo look: a full answer is kept", () => {
    const p = photoDescriptionsSchema.parse({
      photos: [{ image: 1, description: "Window seats at dusk", tags: ["place"], angle: "wide", light: "warm low sun from the left", people: "group", quality: 5, hero: true }],
    }).photos[0];
    assert.deepEqual({ angle: p.angle, light: p.light, people: p.people, quality: p.quality, hero: p.hero }, { angle: "wide", light: "warm low sun from the left", people: "group", quality: 5, hero: true });
  });
  await check("photo look: an old-style answer still parses with defaults", () => {
    const p = photoDescriptionsSchema.parse({ photos: [{ image: 1, description: "x", tags: [] }] }).photos[0];
    assert.deepEqual(photoLook(p), { angle: "medium", light: "", people: "none", quality: 3, hero: false });
  });

  // What is stored about each video moment, and which files go with an asset
  const rawMoment = (start: number, end: number, extra: Record<string, unknown> = {}) => ({
    start, end, shows: "the coffee bar, wide", shot: "wide", people: "none", talking: false, product: false, quality: 4, use: "place",
    subject: { x: "center", y: "middle" }, textArea: "top", lines: [], ...extra,
  });
  await check("moments: a best frame outside its moment moves to the middle", () => {
    const a = tidy(footageSchema.parse({ duration: 20, summary: "", orientation: "vertical", moments: [rawMoment(2, 6, { bestAt: 15 })] }));
    assert.equal(a.moments[0].bestAt, 4);
  });
  await check("moments: an old moment without bestAt or still still works", () => {
    const a = tidy(footageSchema.parse({ duration: 20, summary: "", orientation: "vertical", moments: [rawMoment(2, 6)] }));
    assert.ok(a.moments[0].bestAt >= 2 && a.moments[0].bestAt <= 6, `bestAt ${a.moments[0].bestAt}`);
    assert.equal(a.moments[0].still, null);
  });
  await check("files: a video's stills are deleted with it", () => {
    assert.deepEqual(
      assetFileKeys({ storage_key: "b/brand/videos/a.mp4", analysis: { moments: [{ still: "b/brand/videos/a-m0.jpg" }, { still: null }] } }),
      ["b/brand/videos/a.mp4", "b/brand/videos/a-m0.jpg"]
    );
    assert.deepEqual(assetFileKeys({ storage_key: "b/brand/photos/p.jpg", analysis: null }), ["b/brand/photos/p.jpg"]);
  });

  console.log(`\n${passed} passed${process.exitCode ? ", some failed" : ""}`);
}

main();
