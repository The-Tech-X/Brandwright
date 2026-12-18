// How videos are made.
// "direct" (now): one OpenAI call writes the whole video prompt from the business context, the post and the
// owner's choices; then Seedance 2.5 on Kie makes the finished video in one go (picture, cuts, speech with lip
// sync, voice-over, music, captions and the logo), up to 30 seconds. No scenes, no Remotion, no worker. Afterwards the
// video watcher checks it against its plan and stores the report (agents/qa-critic/video-check.ts); it never remakes it.
// "scenes": the earlier pipeline (Creative Director scenes, AI clips, voice, music, Remotion on the worker).

export const VIDEO_MODE: "direct" | "scenes" = "direct";

export const isDirectVideo = (format: string): boolean => format === "video" && VIDEO_MODE === "direct";

/**
 * Seedance 2.5 settings. On Kie 720p costs about $0.315 per second of video (a 30-second video about $9.45),
 * 480p $0.14 and 1080p $0.79 per second. Every platform gets the one vertical video.
 */
/** What the owner can pick when making a video by hand (plan_items.video_resolution); 720p costs its own credits */
export const VIDEO_RESOLUTIONS = ["480p", "720p"] as const;
export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number];
export const isVideoResolution = (v: unknown): v is VideoResolution => VIDEO_RESOLUTIONS.includes(v as VideoResolution);

export const DIRECT_VIDEO = {
  /** Every video without a picked resolution (all of Auto-create and the weekly plan) */
  resolution: "480p" as VideoResolution,
  aspectRatio: "9:16",
  minSeconds: 4,
  maxSeconds: 30,
  /** Product photos sent as references, besides the logo */
  maxPhotos: 4,
  /** Copy a video with several products: one photo of each first, then more; Seedance takes up to 9 images */
  maxPhotosSeveral: 6,
  /** Copy a video: products the owner may pick (plan_items.offering_ids; the database allows no more) */
  maxProducts: 5,
};

/**
 * The director step for brand-subject videos (agents/creative-director/treatment.ts): a treatment passes its critic
 * with every score at `passScore` or more (truth at 8 or more), else it is rewritten once. The Seedance prompt's
 * length target grows with the shots (`promptBudget()`): a compact prompt, the look, casting and sound once and a
 * line or two per shot. Starting values, to be tuned against real renders.
 */
export const DIRECTOR = {
  passScore: 7,
  truthScore: 8,
  promptBase: 900,
  promptPerShot: 280,
  promptMax: 4500,
  maxShots: 10,
  /** References the treatment chooses from (the subject's photos and moments, best first) */
  shortlist: 12,
  /** Reference images sent to Seedance (photos and stills the shots use), besides the logo */
  maxImages: 6,
};

/**
 * What Kie takes as a Seedance reference video (docs.kie.ai, bytedance/seedance-2-5): clips of 2–30 s, 30 s in all,
 * 480p or 720p (a pixel count in this range), 24–60 fps, between 0.4 and 2.5 wide per high. Clips are cut and
 * converted to this by our ffmpeg (creative/video/reference-clip.ts).
 */
export const REFERENCE_VIDEO = {
  minClipSec: 2,
  maxClipSec: 30,
  maxTotalSec: 30,
  maxClips: 10,
  minPixels: 409_600,
  maxPixels: 927_408,
  minAspect: 0.4,
  maxAspect: 2.5,
  fps: 30,
};
