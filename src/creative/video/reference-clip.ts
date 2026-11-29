import { REFERENCE_VIDEO } from "@/config/video-direct";

// The size a moment of the client's video is converted to before it goes to the video model as a reference clip:
// 720p on the short side, its own shape kept, within the pixel count Kie takes (config/video-direct.ts).

const SHORT_SIDE = 720;
const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

/** The clip's size, or null for a shape Kie doesn't take (wider or taller than 2.5 to 1). */
export function clipSize(width: number, height: number): { width: number; height: number } | null {
  const aspect = width / height;
  if (!(aspect >= REFERENCE_VIDEO.minAspect && aspect <= REFERENCE_VIDEO.maxAspect)) return null;
  let short = SHORT_SIDE;
  // Very long shapes at 720 go over the pixel cap: shrink until they fit
  const pixelsAt = (s: number) => (aspect >= 1 ? even(s * aspect) * even(s) : even(s) * even(s / aspect));
  while (pixelsAt(short) > REFERENCE_VIDEO.maxPixels) short -= 2;
  return aspect >= 1 ? { width: even(short * aspect), height: even(short) } : { width: even(short), height: even(short / aspect) };
}
