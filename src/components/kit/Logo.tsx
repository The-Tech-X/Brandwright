import { cn } from "@/lib/utils";

// The Brandwright mark: a viewfinder (two crop corners) framing a red box that holds an italic B with a blade.
// Geometry and colours live here once; src/app/icon.svg and apple-icon.tsx repeat them.

/** Shapes and colours on a 48×48 grid, shared by every version of the mark. */
export const MARK = {
  corners: ["M6 19V6h13v4.5h-8.5V19Z", "M42 29v13H29v-4.5h8.5V29Z"],
  box: { x: 15, y: 15, size: 18 },
  /** The B and blade are drawn on their own grid and placed with a nested viewBox (a transform could shift under CSS animation) */
  glyph: { x: 16.75, size: 14.5, viewBox: "27 30 100 100" },
  b: "M55.63 30L108.63 30L119.65 44L115.4 64L104.85 76L115.87 90L110.35 116L93.37 130L34.37 130ZM71.44 45L99.44 45L101.01 47L97.83 62L89.34 69L66.34 69ZM63.36 83L96.36 83L98.72 86L93.2 112L89.56 115L56.56 115Z",
  /** The blade is edged in the box colour so it reads as a cut through the B */
  blade: "M38 25 87.5 74.5 128 134 72.5 87.5Z",
  bladeCut: 6,
  ink: "#0b0b0d",
  red: "#e0242f",
  paper: "#ffffff",
} as const;

/**
 * auto: corners follow the text colour (black on light pages, white in dark mode and in `.ob-on-dark` areas).
 * onRed: for a red background, everything flips to white with a red B.
 */
type Tone = "auto" | "onRed";

export function LogoMark({
  size = 32,
  className,
  title,
  animate = false,
  tone = "auto",
}: {
  size?: number;
  className?: string;
  title?: string;
  /** Plays the intro once: corners lock on, the box snaps in, the B wipes in and the blade cuts */
  animate?: boolean;
  tone?: Tone;
}) {
  const box = tone === "onRed" ? MARK.paper : MARK.red;
  const letter = tone === "onRed" ? MARK.red : MARK.ink;
  const g = MARK.glyph;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={cn("shrink-0", tone === "onRed" ? "text-white" : "text-ob-ink", animate && "bw-animate", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path className="bw-c1" d={MARK.corners[0]} fill="currentColor" />
      <path className="bw-c2" d={MARK.corners[1]} fill="currentColor" />
      <rect className="bw-box" x={MARK.box.x} y={MARK.box.y} width={MARK.box.size} height={MARK.box.size} fill={box} />
      <svg x={g.x} y={g.x} width={g.size} height={g.size} viewBox={g.viewBox} overflow="visible">
        <path className="bw-b" d={MARK.b} fill={letter} fillRule="evenodd" />
        <path className="bw-blade" d={MARK.blade} fill={letter} stroke={box} strokeWidth={MARK.bladeCut} paintOrder="stroke" />
      </svg>
    </svg>
  );
}

const WORD_SIZE = { sm: "text-[17px]", md: "text-[19px]", lg: "text-[27px]" } as const;
const MARK_SIZE = { sm: 28, md: 34, lg: 46 } as const;

/** Mark + "Brandwright" wordmark. `onDark` forces white for places that are dark in both themes. */
export function Logo({
  size = "md",
  tone = "default",
  animate = false,
  className,
}: {
  size?: keyof typeof WORD_SIZE;
  tone?: "default" | "onDark";
  animate?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-ob", tone === "onDark" ? "text-white" : "text-ob-ink", className)}>
      <LogoMark size={MARK_SIZE[size]} animate={animate} className="text-inherit" />
      <span className="overflow-hidden">
        <span className={cn("block font-extrabold leading-[1.15] tracking-[-0.035em]", animate && "bw-word", WORD_SIZE[size])}>Brandwright</span>
      </span>
    </span>
  );
}
