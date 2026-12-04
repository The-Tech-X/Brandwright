import { ImageResponse } from "next/og";
import { MARK } from "@/components/kit/Logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// The glyph's nested viewBox written as a transform: this image is drawn once, never animated
const g = MARK.glyph;
const scale = g.size / 100;
const glyphTransform = `translate(${g.x - 27 * scale} ${g.x - 30 * scale}) scale(${scale})`;

// iOS adds its own rounded corners, so the tile is a full square here
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: 180, height: 180, display: "flex", background: MARK.ink }}>
        <svg width="180" height="180" viewBox="0 0 48 48">
          <path d={MARK.corners[0]} fill={MARK.paper} />
          <path d={MARK.corners[1]} fill={MARK.paper} />
          <rect x={MARK.box.x} y={MARK.box.y} width={MARK.box.size} height={MARK.box.size} fill={MARK.red} />
          <g transform={glyphTransform}>
            <path d={MARK.b} fill={MARK.ink} fillRule="evenodd" />
            <path d={MARK.blade} fill={MARK.ink} stroke={MARK.red} strokeWidth={MARK.bladeCut} paintOrder="stroke" />
          </g>
        </svg>
      </div>
    ),
    size
  );
}
